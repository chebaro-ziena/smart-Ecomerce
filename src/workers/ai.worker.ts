import { createQueueWorker } from "./runtime";
import { analyzeProductImage } from "@/jobs/ai/analyze-product-image";

export const createAiWorker = () => createQueueWorker("ai", { "analyze-product-image": analyzeProductImage });
