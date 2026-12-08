import { createHash, createHmac, timingSafeEqual } from "crypto";
import { InvalidWebhookSignatureError } from "./types";

/**
 * Stripe-style signature: header `t=<unix seconds>,v1=<hex HMAC-SHA256(secret, "<t>.<body>")>`.
 * The timestamp is signed too, so captured requests cannot be replayed later.
 */
export const SIGNATURE_TOLERANCE_SECONDS = 300;

export const signPayload = (secret: string, rawBody: string, timestampSeconds: number) => {
  const signature = createHmac("sha256", secret).update(`${timestampSeconds}.${rawBody}`).digest("hex");
  return `t=${timestampSeconds},v1=${signature}`;
};

const parseHeader = (header: string) => {
  const parts = new Map(
    header.split(",").map((part) => {
      const [key, ...rest] = part.trim().split("=");
      return [key, rest.join("=")] as const;
    }),
  );
  const timestamp = Number(parts.get("t"));
  const signature = parts.get("v1");
  if (!Number.isInteger(timestamp) || !signature || !/^[0-9a-f]{64}$/.test(signature)) {
    throw new InvalidWebhookSignatureError("malformed_header");
  }
  return { timestamp, signature };
};

export const verifySignature = (secret: string, rawBody: string, header: string | null, nowSeconds = Math.floor(Date.now() / 1000)) => {
  if (!header) throw new InvalidWebhookSignatureError("missing_header");
  const { timestamp, signature } = parseHeader(header);

  if (Math.abs(nowSeconds - timestamp) > SIGNATURE_TOLERANCE_SECONDS) {
    throw new InvalidWebhookSignatureError("timestamp_out_of_tolerance");
  }

  const expected = createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest();
  const received = Buffer.from(signature, "hex");
  if (received.length !== expected.length || !timingSafeEqual(received, expected)) {
    throw new InvalidWebhookSignatureError("signature_mismatch");
  }
};

export const hashPayload = (rawBody: string) => createHash("sha256").update(rawBody).digest("hex");
