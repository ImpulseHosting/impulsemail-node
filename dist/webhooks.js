import { createHmac, timingSafeEqual } from "node:crypto";
const DEFAULT_TOLERANCE_SECONDS = 300;
const SIGNATURE_PREFIX = "sha256=";
function safeIntId(id, label = "id") {
    if (typeof id === "number") {
        if (!Number.isInteger(id) || id <= 0) {
            throw new TypeError(`Invalid ${label}`);
        }
        return String(id);
    }
    const clean = String(id ?? "").trim();
    if (!/^[1-9]\d*$/.test(clean)) {
        throw new TypeError(`Invalid ${label}`);
    }
    return clean;
}
function toRawBuffer(rawBody) {
    if (Buffer.isBuffer(rawBody)) {
        return rawBody;
    }
    if (rawBody instanceof Uint8Array) {
        return Buffer.from(rawBody.buffer, rawBody.byteOffset, rawBody.byteLength);
    }
    return Buffer.from(String(rawBody), "utf8");
}
function parseTimestamp(timestamp) {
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
export function signWebhook(rawBody, timestamp, secret) {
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
export function verifyWebhook(rawBody, timestamp, signature, secret, toleranceSecondsOrOptions = DEFAULT_TOLERANCE_SECONDS) {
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
    const opts = typeof toleranceSecondsOrOptions === "number"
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
export function verifyWebhookHeaders(rawBody, headers, secret, toleranceSecondsOrOptions = DEFAULT_TOLERANCE_SECONDS) {
    let ts = "";
    let sig = "";
    for (const [k, v] of Object.entries(headers ?? {})) {
        const lk = k.toLowerCase();
        const val = Array.isArray(v) ? v[0] : v;
        if (lk === "x-impulse-timestamp" && typeof val === "string") {
            ts = val;
        }
        else if (lk === "x-impulse-signature" && typeof val === "string") {
            sig = val;
        }
    }
    return verifyWebhook(rawBody, ts, sig, secret, toleranceSecondsOrOptions);
}
export class WebhooksClient {
    #request;
    constructor(request) {
        this.#request = request;
    }
    #req() {
        if (!this.#request) {
            throw new Error("WebhooksClient API methods require an ImpulseMail client instance");
        }
        return this.#request;
    }
    /** GET /v1/webhooks */
    async list() {
        return this.#req()("GET", "/v1/webhooks");
    }
    /** POST /v1/webhooks */
    async create(url, events) {
        const body = { url };
        if (events !== undefined) {
            body.events = events;
        }
        return this.#req()("POST", "/v1/webhooks", { body });
    }
    /** GET /v1/webhooks/{id} */
    async get(id) {
        return this.#req()("GET", `/v1/webhooks/${safeIntId(id, "webhook id")}`);
    }
    /** PATCH /v1/webhooks/{id} */
    async update(id, opts) {
        const body = {};
        if (opts.url !== undefined)
            body.url = opts.url;
        if (opts.events !== undefined)
            body.events = opts.events;
        return this.#req()("PATCH", `/v1/webhooks/${safeIntId(id, "webhook id")}`, { body });
    }
    /** DELETE /v1/webhooks/{id} */
    async delete(id) {
        return this.#req()("DELETE", `/v1/webhooks/${safeIntId(id, "webhook id")}`);
    }
    /** POST /v1/webhooks/{id}/test */
    async test(id, eventType) {
        const body = eventType !== undefined && eventType !== "" ? { event_type: eventType } : {};
        return this.#req()("POST", `/v1/webhooks/${safeIntId(id, "webhook id")}/test`, { body });
    }
    /** GET /v1/webhooks/{id}/deliveries */
    async listDeliveries(id, limit) {
        const seg = safeIntId(id, "webhook id");
        const qs = limit !== undefined ? `?limit=${encodeURIComponent(String(limit))}` : "";
        return this.#req()("GET", `/v1/webhooks/${seg}/deliveries${qs}`);
    }
    /** POST /v1/webhooks/deliveries/{deliveryId}/replay */
    async replayDelivery(deliveryId) {
        const seg = safeIntId(deliveryId, "delivery id");
        return this.#req()("POST", `/v1/webhooks/deliveries/${seg}/replay`, { body: {} });
    }
    /** POST /v1/webhooks/{id}/replay-event */
    async replayEvent(id, eventUid) {
        const seg = safeIntId(id, "webhook id");
        const cleanUid = String(eventUid ?? "").trim();
        if (!cleanUid) {
            throw new TypeError("Invalid event_uid");
        }
        return this.#req()("POST", `/v1/webhooks/${seg}/replay-event`, {
            body: { event_uid: cleanUid },
        });
    }
    verify(rawBody, timestamp, signature, secret, toleranceSecondsOrOptions = DEFAULT_TOLERANCE_SECONDS) {
        return verifyWebhook(rawBody, timestamp, signature, secret, toleranceSecondsOrOptions);
    }
    verifyHeaders(rawBody, headers, secret, toleranceSecondsOrOptions = DEFAULT_TOLERANCE_SECONDS) {
        return verifyWebhookHeaders(rawBody, headers, secret, toleranceSecondsOrOptions);
    }
    sign(rawBody, timestamp, secret) {
        return signWebhook(rawBody, timestamp, secret);
    }
}
