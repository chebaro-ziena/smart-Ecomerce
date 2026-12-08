import { beforeEach, describe, expect, it, vi } from "vitest";

const prismaMock = vi.hoisted(() => ({
  aiAnalysisJob: {
    findUnique: vi.fn(),
    update: vi.fn<(args: { data: { status?: string; result?: unknown } }) => Promise<{ attempts: number }>>(),
  },
}));
vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

import { createAnalyzeProductImage, type AnalyzeDeps } from "@/jobs/ai/analyze-product-image";
import { PermanentJobError, RateLimitedJobError } from "@/jobs/errors";
import { AiNotConfiguredError } from "@/lib/ai";
import { createLogger } from "@/lib/observability/log";

const suggestion = { name: "Mug", description: "A mug.", tags: ["mug"], category: "Home & Kitchen", suggestedPrice: 12 };

const context = (attempt = 1, maxAttempts = 4) => ({
  jobId: "j",
  attempt,
  maxAttempts,
  log: createLogger(),
  signal: new AbortController().signal,
});

const deps = (generate: AnalyzeDeps["generate"]): AnalyzeDeps => ({
  generate,
  readImage: vi.fn(async () => "data:image/png;base64,AAAA"),
  deleteImage: vi.fn(async () => undefined),
});

const statusUpdates = () =>
  prismaMock.aiAnalysisJob.update.mock.calls.map(([args]) => args.data.status);

describe("AI product analysis job", () => {
  beforeEach(() => {
    prismaMock.aiAnalysisJob.findUnique.mockReset().mockResolvedValue({ id: "a1", status: "QUEUED", imagePath: "x.png" });
    prismaMock.aiAnalysisJob.update.mockReset().mockResolvedValue({ attempts: 1 });
  });

  it("stores the result and deletes the image on success", async () => {
    const d = deps(vi.fn(async () => suggestion));
    await createAnalyzeProductImage(d)({ analysisJobId: "a1" }, context());

    expect(statusUpdates()).toEqual(["PROCESSING", "SUCCEEDED"]);
    expect(prismaMock.aiAnalysisJob.update).toHaveBeenLastCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ result: suggestion }) }),
    );
    expect(d.deleteImage).toHaveBeenCalledWith("x.png");
  });

  it("is idempotent for already finished analyses", async () => {
    prismaMock.aiAnalysisJob.findUnique.mockResolvedValue({ id: "a1", status: "SUCCEEDED", imagePath: "x.png" });
    const generate = vi.fn(async () => suggestion);
    await createAnalyzeProductImage(deps(generate))({ analysisJobId: "a1" }, context());
    expect(generate).not.toHaveBeenCalled();
  });

  it("pauses the queue on Gemini 429 and requeues the analysis", async () => {
    const d = deps(vi.fn(async () => Promise.reject({ status: 429 })));
    await expect(createAnalyzeProductImage(d)({ analysisJobId: "a1" }, context())).rejects.toBeInstanceOf(RateLimitedJobError);
    expect(statusUpdates()).toEqual(["PROCESSING", "QUEUED"]);
  });

  it("retries temporary failures by rethrowing", async () => {
    const d = deps(vi.fn(async () => Promise.reject({ status: 503 })));
    await expect(createAnalyzeProductImage(d)({ analysisJobId: "a1" }, context(1))).rejects.toEqual({ status: 503 });
    expect(statusUpdates()).toEqual(["PROCESSING", "QUEUED"]);
  });

  it("marks the analysis FAILED on the final attempt", async () => {
    const d = deps(vi.fn(async () => Promise.reject({ status: 503 })));
    await expect(createAnalyzeProductImage(d)({ analysisJobId: "a1" }, context(4, 4))).rejects.toBeInstanceOf(PermanentJobError);
    expect(statusUpdates()).toEqual(["PROCESSING", "FAILED"]);
    expect(d.deleteImage).toHaveBeenCalled();
  });

  it("fails immediately when AI is not configured", async () => {
    const d = deps(vi.fn(async () => Promise.reject(new AiNotConfiguredError())));
    await expect(createAnalyzeProductImage(d)({ analysisJobId: "a1" }, context())).rejects.toBeInstanceOf(PermanentJobError);
    expect(statusUpdates()).toEqual(["PROCESSING", "FAILED"]);
  });
});
