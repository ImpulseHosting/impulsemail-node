import type { WebhookVerifyOptions } from "./types.js";
/**
 * Computes the `X-Impulse-Signature` header value (`sha256=<hex>`) matching the
 * mail gateway's `webhook_signature()` function:
 * `HMAC-SHA256(secret, "<timestamp>." + rawBody)`.
 */
export declare function signWebhook(rawBody: string | Buffer | Uint8Array, timestamp: string | number, secret: string): string;
/**
 * Verifies a signed webhook delivery using constant-time comparison and a
 * mandatory positive timestamp replay window check (default: 300 seconds;
 * non-positive tolerance values fail closed and return false).
 */
export declare function verifyWebhook(rawBody: string | Buffer | Uint8Array, timestamp: string | number, signature: string, secret: string, toleranceSecondsOrOptions?: number | WebhookVerifyOptions): boolean;
/**
 * Convenience wrapper that reads `X-Impulse-Timestamp` and `X-Impulse-Signature`
 * case-insensitively from an HTTP headers map.
 */
export declare function verifyWebhookHeaders(rawBody: string | Buffer | Uint8Array, headers: Record<string, string | string[] | undefined>, secret: string, toleranceSecondsOrOptions?: number | WebhookVerifyOptions): boolean;
export declare class WebhooksClient {
    verify(rawBody: string | Buffer | Uint8Array, timestamp: string | number, signature: string, secret: string, toleranceSecondsOrOptions?: number | WebhookVerifyOptions): boolean;
    verifyHeaders(rawBody: string | Buffer | Uint8Array, headers: Record<string, string | string[] | undefined>, secret: string, toleranceSecondsOrOptions?: number | WebhookVerifyOptions): boolean;
    sign(rawBody: string | Buffer | Uint8Array, timestamp: string | number, secret: string): string;
}
