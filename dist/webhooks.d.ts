import type { Webhook, WebhookDeleteResponse, WebhookDeliveryListResponse, WebhookListResponse, WebhookReplayResponse, WebhookTestResponse, WebhookUpdateParams, WebhookVerifyOptions } from "./types.js";
export type WebhookRequestFn = <T>(method: string, path: string, options?: {
    body?: unknown;
    headers?: Record<string, string>;
}) => Promise<T>;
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
    #private;
    constructor(request?: WebhookRequestFn);
    /** GET /v1/webhooks */
    list(): Promise<WebhookListResponse>;
    /** POST /v1/webhooks */
    create(url: string, events?: string[]): Promise<Webhook>;
    /** GET /v1/webhooks/{id} */
    get(id: number | string): Promise<Webhook>;
    /** PATCH /v1/webhooks/{id} */
    update(id: number | string, opts: WebhookUpdateParams): Promise<Webhook>;
    /** DELETE /v1/webhooks/{id} */
    delete(id: number | string): Promise<WebhookDeleteResponse>;
    /** POST /v1/webhooks/{id}/test */
    test(id: number | string, eventType?: string): Promise<WebhookTestResponse>;
    /** GET /v1/webhooks/{id}/deliveries */
    listDeliveries(id: number | string, limit?: number): Promise<WebhookDeliveryListResponse>;
    /** POST /v1/webhooks/deliveries/{deliveryId}/replay */
    replayDelivery(deliveryId: number | string): Promise<WebhookReplayResponse>;
    /** POST /v1/webhooks/{id}/replay-event */
    replayEvent(id: number | string, eventUid: string): Promise<WebhookReplayResponse>;
    verify(rawBody: string | Buffer | Uint8Array, timestamp: string | number, signature: string, secret: string, toleranceSecondsOrOptions?: number | WebhookVerifyOptions): boolean;
    verifyHeaders(rawBody: string | Buffer | Uint8Array, headers: Record<string, string | string[] | undefined>, secret: string, toleranceSecondsOrOptions?: number | WebhookVerifyOptions): boolean;
    sign(rawBody: string | Buffer | Uint8Array, timestamp: string | number, secret: string): string;
}
