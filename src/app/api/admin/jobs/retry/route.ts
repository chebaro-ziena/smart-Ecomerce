import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/requireAdmin";
import { isQueueName, retryFailedJob } from "@/lib/services/job-monitor.service";
import { captureError, log } from "@/lib/observability/log";

const bodySchema = z.object({ queue: z.string().refine(isQueueName), jobId: z.string().min(1).max(200) });

/** Re-runs a failed job. Processors are idempotent, so a manual retry is safe. */
export async function POST(request: Request) {
  const session = await requireAdmin();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success || !isQueueName(parsed.data.queue)) return NextResponse.json({ error: "Invalid request" }, { status: 400 });

  try {
    const outcome = await retryFailedJob(parsed.data.queue, parsed.data.jobId);
    log.info("admin retried job", { adminId: session.user.id, queue: parsed.data.queue, jobId: parsed.data.jobId, outcome });
    const status = outcome === "retried" ? 200 : outcome === "not_found" ? 404 : 409;
    return NextResponse.json({ outcome }, { status });
  } catch (error) {
    captureError(error, { tags: { feature: "monitoring", operation: "retry-job" } });
    return NextResponse.json({ error: "Queue backend unavailable" }, { status: 503 });
  }
}
