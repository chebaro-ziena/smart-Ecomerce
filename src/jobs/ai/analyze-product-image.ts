import { prisma } from "@/lib/prisma";
import { classifyAiError, generateProductFromImage, type AiProductSuggestion } from "@/lib/ai";
import { deleteAnalysisImage, readAnalysisImageAsDataUrl } from "@/lib/ai-uploads";
import { PermanentJobError, RateLimitedJobError } from "@/jobs/errors";
import type { JobHandler } from "@/workers/runtime";

const RATE_LIMIT_PAUSE_MS = 60_000;
// Rate-limit pauses don't consume BullMQ attempts, so cap total runs here.
const MAX_RUNS = 12;

export type AnalyzeDeps = {
  generate: (imageDataUrl: string) => Promise<AiProductSuggestion>;
  readImage: (fileName: string) => Promise<string>;
  deleteImage: (fileName: string) => Promise<void>;
};

const defaultDeps: AnalyzeDeps = {
  generate: generateProductFromImage,
  readImage: readAnalysisImageAsDataUrl,
  deleteImage: deleteAnalysisImage,
};

const isMissingFile = (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";

export const createAnalyzeProductImage =
  (deps: AnalyzeDeps = defaultDeps): JobHandler<"ai", "analyze-product-image"> =>
  async ({ analysisJobId }, context) => {
    const job = await prisma.aiAnalysisJob.findUnique({ where: { id: analysisJobId } });
    if (!job) throw new PermanentJobError("ANALYSIS_NOT_FOUND");
    if (job.status === "SUCCEEDED" || job.status === "FAILED") return { skipped: job.status };

    const markFailed = async (errorCode: string) => {
      await prisma.aiAnalysisJob.update({ where: { id: job.id }, data: { status: "FAILED", errorCode, completedAt: new Date() } });
      await deps.deleteImage(job.imagePath);
    };

    const { attempts } = await prisma.aiAnalysisJob.update({
      where: { id: job.id },
      data: { status: "PROCESSING", attempts: { increment: 1 } },
    });

    let imageDataUrl: string;
    try {
      imageDataUrl = await deps.readImage(job.imagePath);
    } catch (error) {
      if (!isMissingFile(error)) throw error;
      await markFailed("image_missing");
      throw new PermanentJobError("IMAGE_MISSING");
    }

    try {
      const suggestion = await deps.generate(imageDataUrl);
      await prisma.aiAnalysisJob.update({
        where: { id: job.id },
        data: { status: "SUCCEEDED", result: { ...suggestion, tags: [...suggestion.tags] }, errorCode: null, completedAt: new Date() },
      });
      await deps.deleteImage(job.imagePath);
      return { status: "SUCCEEDED" };
    } catch (error) {
      const kind = classifyAiError(error);
      context.log.warn("ai analysis attempt failed", { kind, runs: attempts });

      const outOfRuns = attempts >= MAX_RUNS || context.attempt >= context.maxAttempts;
      if (kind === "not_configured" || kind === "permanent" || outOfRuns) {
        await markFailed(kind);
        throw new PermanentJobError(`AI_${kind.toUpperCase()}`);
      }

      await prisma.aiAnalysisJob.update({ where: { id: job.id }, data: { status: "QUEUED", errorCode: kind } });
      if (kind === "rate_limited") throw new RateLimitedJobError(RATE_LIMIT_PAUSE_MS);
      throw error;
    }
  };

export const analyzeProductImage = createAnalyzeProductImage();
