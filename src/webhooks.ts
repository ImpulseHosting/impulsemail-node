import { createHmac, timingSafeEqual } from "node:crypto";
import type { WebhookVerifyOptions } from "./types.js";

const DEFAULT_TOLERANCE_SECONDS = 300;
const SIGNATURE_PREFIX = "sha256=";

function toRawBuffer(rawBody: string | Buffer | Uint8Array): Buffer {
  if (Buffer.isBuffer(rawBody)) {
    return rawBody;
  }
  if (rawBody instanceof Uint8Array) {
    return Buffer.from(rawBody.buffer, rawBody.byteOffset, rawBody.byteLength);
  }
  return Buffer.from(String(rawBody), "utf8");
}

function parseTimestamp(timestamp: string | number): number | null {
  if (typeof timestamp === "number") {
    if (!Number.isFinite(timestamp) || timestamp <= 0) {
      return null;
    }
    return Math.trunc(timestamp);
  }
  const trimmed = String(timestamp ?? "").trim();
  if (!/^\d+$/.test(trimmed)) {
    return null;
  }
  const parsed = Number.parseInt(trimmed, 10);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

/**
 * Computes the `X-Impulse-Signature` header value (`sha256=<hex>`) matching the
 * mail gateway's `webhook_signature()` function:
 * `HMAC-SHA256(secret, "<timestamp>." + rawBody)`.
 */
export function signWebhook(
  rawBody: string | Buffer | Uint8Array,
  timestamp: string | number,
  secret: string,
): string {
  const ts = parseTimestamp(timestamp);
  if (ts === null) {
    throw new Error("Invalid webhook timestamp");
  }
  if (!secret) {
    throw new Error("Webhook signing secret is required");
  }
  const bodyBuf = toRawBuffer(rawBody);
  const prefixBuf = Buffer.from(`${ts}.`, "ascii");
  const digest = createHmac("sha256", Buffer.from(secret, "utf8"))
    .update(prefixBuf)
    .update(bodyBuf)
    .digest("hex");
  return `${SIGNATURE_PREFIX}${digest}`;
}

/**
 * Verifies a signed webhook delivery using constant-time comparison and a
 * mandatory positive timestamp replay window check (default: 300 seconds;
 * non-positive tolerance values fail closed and return false).
 */
export function verifyWebhook(
  rawBody: string | Buffer | Uint8Array,
  timestamp: string | number,
  signature: string,
  secret: string,
  toleranceSecondsOrOptions: number | WebhookVerifyOptions = DEFAULT_TOLERANCE_SECONDS,
): boolean {
  if (!secret || typeof signature !== "string") {
    return false;
  }
  const trimmedSig = signature.trim();
  if (!trimmedSig.startsWith(SIGNATURE_PREFIX)) {
    return false;
  }

  const ts = parseTimestamp(timestamp);
  if (ts === null) {
    return false;
  }

  const opts: WebhookVerifyOptions =
    typeof toleranceSecondsOrOptions === "number"
      ? { toleranceSeconds: toleranceSecondsOrOptions }
      : (toleranceSecondsOrOptions ?? {});

  const tolerance = opts.toleranceSeconds ?? DEFAULT_TOLERANCE_SECONDS;
  if (!Number.isFinite(tolerance) || tolerance <= 0) {
    return false;
  }
  const now = opts.nowSeconds ?? Math.floor(Date.now() / 1000);
  if (Math.abs(now - ts) > tolerance) {
    return false;
  }

  const expected = signWebhook(rawBody, ts, secret);
  const expectedBuf = Buffer.from(expected, "utf8");
  const actualBuf = Buffer.from(trimmedSig, "utf8");
  if (expectedBuf.length !== actualBuf.length) {
    return false;
  }
  return timingSafeEqual(expectedBuf, actualBuf);
}

/**
 * Convenience wrapper that reads `X-Impulse-Timestamp` and `X-Impulse-Signature`
 * case-insensitively from an HTTP headers map.
 */
export function verifyWebhookHeaders(
  rawBody: string | Buffer | Uint8Array,
  headers: Record<string, string | string[] | undefined>,
  secret: string,
  toleranceSecondsOrOptions: number | WebhookVerifyOptions = DEFAULT_TOLERANCE_SECONDS,
): boolean {
  let ts = "";
  let sig = "";
  for (const [k, v] of Object.entries(headers ?? {})) {
    const lk = k.toLowerCase();
    const val = Array.isArray(v) ? v[0] : v;
    if (lk === "x-impulse-timestamp" && typeof val === "string") {
      ts = val;
    } else if (lk === "x-impulse-signature" && typeof val === "string") {
      sig = val;
    }
  }
  return verifyWebhook(rawBody, ts, sig, secret, toleranceSecondsOrOptions);
}

export class WebhooksClient {
  verify(
    rawBody: string | Buffer | Uint8Array,
    timestamp: string | number,
    signature: string,
    secret: string,
    toleranceSecondsOrOptions: number | WebhookVerifyOptions = DEFAULT_TOLERANCE_SECONDS,
  ): boolean {
    return verifyWebhook(rawBody, timestamp, signature, secret, toleranceSecondsOrOptions);
  }

  verifyHeaders(
    rawBody: string | Buffer | Uint8Array,
    headers: Record<string, string | string[] | undefined>,
    secret: string,
    toleranceSecondsOrOptions: number | WebhookVerifyOptions = DEFAULT_TOLERANCE_SECONDS,
  ): boolean {
    return verifyWebhookHeaders(rawBody, headers, secret, toleranceSecondsOrOptions);
  }

  sign(rawBody: string | Buffer | Uint8Array, timestamp: string | number, secret: string): string {
    return signWebhook(rawBody, timestamp, secret);
  }
}
