import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/requireAdmin";
import { getFailedJobs, getQueueOverview } from "@/lib/services/job-monitor.service";
import { captureError } from "@/lib/observability/log";

export async function GET() {
  const session = await requireAdmin();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const [queues, failed] = await Promise.all([getQueueOverview(), getFailedJobs()]);
    return NextResponse.json({ queues, failed });
  } catch (error) {
    captureError(error, { tags: { feature: "monitoring", operation: "list-jobs" } });
    return NextResponse.json({ error: "Queue backend unavailable" }, { status: 503 });
  }
}
