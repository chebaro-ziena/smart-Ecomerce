import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/requireAdmin";
import { prisma } from "@/lib/prisma";
import { enforceRateLimit, rateLimiters } from "@/lib/rate-limit";
import { InvalidImageError, MAX_ANALYSIS_IMAGE_BYTES, deleteAnalysisImage, saveAnalysisImage } from "@/lib/ai-uploads";
import { queueProductImageAnalysis } from "@/lib/queues/ai.queue";
import { captureError } from "@/lib/observability/log";

// base64 inflates by 4/3; allow headroom for the data URL prefix.
const bodySchema = z.object({
  imageDataUrl: z.string().min(1).max(Math.ceil((MAX_ANALYSIS_IMAGE_BYTES * 4) / 3) + 100),
});

const IMAGE_ERRORS: Record<InvalidImageError["reason"], string> = {
  unsupported_type: "Use a JPEG, PNG, WebP or GIF image.",
  too_large: "Image must be 5 MB or smaller.",
  malformed: "The image could not be read.",
};

/** Queues analysis and returns immediately; poll GET /api/admin/analyze/:jobId. */
export async function POST(req: NextRequest) {
  const session = await requireAdmin();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const limited = await enforceRateLimit(rateLimiters.aiAnalyzer, session.user.id);
  if (limited) return limited;

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "imageDataUrl is required (max 5 MB)" }, { status: 400 });

  let imagePath: string;
  try {
    imagePath = await saveAnalysisImage(parsed.data.imageDataUrl);
  } catch (error) {
    if (error instanceof InvalidImageError) return NextResponse.json({ error: IMAGE_ERRORS[error.reason] }, { status: 400 });
    captureError(error, { tags: { feature: "ai-product-generation", operation: "save-image" } });
    return NextResponse.json({ error: "Failed to store image." }, { status: 500 });
  }

  const job = await prisma.aiAnalysisJob.create({
    data: { requestedById: session.user.id, imagePath },
    select: { id: true, status: true },
  });

  try {
    await queueProductImageAnalysis(job.id);
  } catch (error) {
    await prisma.aiAnalysisJob.update({ where: { id: job.id }, data: { status: "FAILED", errorCode: "enqueue_failed" } });
    await deleteAnalysisImage(imagePath);
    captureError(error, { tags: { feature: "ai-product-generation", operation: "enqueue" } });
    return NextResponse.json({ error: "AI analysis is temporarily unavailable." }, { status: 503 });
  }

  return NextResponse.json({ jobId: job.id, status: job.status }, { status: 202 });
}
