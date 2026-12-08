import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/requireAdmin";
import { prisma } from "@/lib/prisma";

type Params = { params: Promise<{ jobId: string }> };

// Internal error codes mapped to safe, user-facing text.
const FAILURE_MESSAGES: Record<string, string> = {
  not_configured: "AI is not configured. Add GEMINI_API_KEY to the environment.",
  rate_limited: "The AI service is busy. Please try again later.",
  transient: "The AI service is temporarily unavailable. Please try again.",
  invalid_response: "The AI returned an unusable answer. Please try again.",
  image_missing: "The uploaded image is no longer available. Please upload it again.",
  enqueue_failed: "AI analysis is temporarily unavailable.",
};

export async function GET(_request: Request, { params }: Params) {
  const session = await requireAdmin();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { jobId } = await params;
  const job = await prisma.aiAnalysisJob.findFirst({
    where: { id: jobId, requestedById: session.user.id },
    select: { id: true, status: true, result: true, errorCode: true, createdAt: true, completedAt: true },
  });
  if (!job) return NextResponse.json({ error: "Not found" }, { status: 404 });

  return NextResponse.json({
    jobId: job.id,
    status: job.status,
    suggestion: job.status === "SUCCEEDED" ? job.result : null,
    error: job.status === "FAILED" ? (FAILURE_MESSAGES[job.errorCode ?? ""] ?? "Failed to analyze image with AI.") : null,
    createdAt: job.createdAt,
    completedAt: job.completedAt,
  });
}
