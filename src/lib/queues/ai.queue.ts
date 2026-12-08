import { enqueue } from "./producer";

export const queueProductImageAnalysis = (analysisJobId: string) =>
  enqueue("ai", "analyze-product-image", { analysisJobId }, { jobId: `ai-analysis:${analysisJobId}` });
