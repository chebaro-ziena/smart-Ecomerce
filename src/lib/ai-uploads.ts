import { mkdir, readFile, unlink, writeFile } from "fs/promises";
import path from "path";
import { randomUUID } from "crypto";

/**
 * Images awaiting AI analysis. Stored outside /public (never served) in a
 * directory shared between the web app and workers (a volume in Docker).
 */
const uploadDir = () => path.resolve(process.env.AI_UPLOAD_DIR ?? path.join(process.cwd(), "storage", "ai-uploads"));

export const MAX_ANALYSIS_IMAGE_BYTES = 5 * 1024 * 1024;

const EXT_BY_MIME = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" } as const;
type ImageMime = keyof typeof EXT_BY_MIME;
const MIME_BY_EXT: Record<string, ImageMime> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif" };

const isImageMime = (mime: string): mime is ImageMime => Object.prototype.hasOwnProperty.call(EXT_BY_MIME, mime);

// Only names we generated are accepted, so a stored path can never escape the directory.
const FILE_NAME = /^[0-9a-f-]{36}\.(jpg|png|webp|gif)$/;

export class InvalidImageError extends Error {
  constructor(readonly reason: "unsupported_type" | "too_large" | "malformed") {
    super(`invalid image: ${reason}`);
    this.name = "InvalidImageError";
  }
}

export const saveAnalysisImage = async (dataUrl: string): Promise<string> => {
  const match = /^data:([^;]+);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!match) throw new InvalidImageError("malformed");
  const [, mime, base64] = match;
  if (!mime || !base64 || !isImageMime(mime)) throw new InvalidImageError("unsupported_type");

  const bytes = Buffer.from(base64, "base64");
  if (bytes.length === 0) throw new InvalidImageError("malformed");
  if (bytes.length > MAX_ANALYSIS_IMAGE_BYTES) throw new InvalidImageError("too_large");

  const fileName = `${randomUUID()}.${EXT_BY_MIME[mime]}`;
  // Runtime-only directory: keep the bundler from tracing the project tree.
  await mkdir(/*turbopackIgnore: true*/ uploadDir(), { recursive: true });
  await writeFile(/*turbopackIgnore: true*/ path.join(uploadDir(), fileName), bytes, { mode: 0o600 });
  return fileName;
};

const resolveName = (fileName: string) => {
  if (!FILE_NAME.test(fileName)) throw new InvalidImageError("malformed");
  return path.join(uploadDir(), fileName);
};

export const readAnalysisImageAsDataUrl = async (fileName: string) => {
  const ext = fileName.split(".").pop() ?? "";
  const mime = MIME_BY_EXT[ext];
  if (!mime) throw new InvalidImageError("unsupported_type");
  const bytes = await readFile(/*turbopackIgnore: true*/ resolveName(fileName));
  return `data:${mime};base64,${bytes.toString("base64")}`;
};

export const deleteAnalysisImage = async (fileName: string) => {
  await unlink(/*turbopackIgnore: true*/ resolveName(fileName)).catch(() => undefined);
};
