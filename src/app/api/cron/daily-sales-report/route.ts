import { NextResponse } from "next/server";
import { getDailySalesSummary } from "@/lib/services/reports.service";
import { captureError } from "@/lib/observability/log";
import { isAuthorizedCron } from "@/lib/cron-auth";

/** Kept for compatibility; the worker's scheduler now emails this report daily. */
export async function GET(request: Request) {
  if (!isAuthorizedCron(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    return NextResponse.json({ success: true, ...(await getDailySalesSummary()) });
  } catch (error) {
    captureError(error, { tags: { feature: "reports", operation: "daily-sales" } });
    return NextResponse.json({ error: "Failed to generate daily sales report" }, { status: 500 });
  }
}
