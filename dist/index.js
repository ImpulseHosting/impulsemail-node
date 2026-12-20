import { WebhooksClient, signWebhook, verifyWebhook, verifyWebhookHeaders } from "./webhooks.js";
export { WebhooksClient, signWebhook, verifyWebhook, verifyWebhookHeaders };
const DEFAULT_TIMEOUT_MS = 30_000;
const SDK_USER_AGENT = "impulsemail-node/0.1.2";
export class ImpulseMailError extends Error {
    status;
    code;
    detail;
    body;
    headers;
    retryAfter;
    constructor(message, status, code = "api_error", detail = "", body = null, headers = {}) {
        super(message);
        this.name = "ImpulseMailError";
        this.status = status;
        this.code = code;
        this.detail = detail;
        this.body = body;
        this.headers = headers;
        const ra = headers["retry-after"];
        if (ra && /^\d+$/.test(ra.trim())) {
            this.retryAfter = Number.parseInt(ra.trim(), 10);
        }
    }
}
function normalizeBaseUrl(rawUrl, allowInsecureHttp = false) {
    let clean = rawUrl.trim().replace(/\/+$/, "");
    if (clean.endsWith("/v1")) {
        clean = clean.slice(0, -3).replace(/\/+$/, "");
    }
    let parsed;
    try {
        parsed = new URL(clean);
    }
    catch {
        throw new Error(`Invalid baseUrl: ${clean}`);
    }
    const proto = parsed.protocol.toLowerCase();
    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
    const isLoopback = host === "localhost" || host === "127.0.0.1" || host === "::1";
    if (proto !== "https:") {
        if (!(proto === "http:" && (isLoopback || allowInsecureHttp))) {
            throw new Error("baseUrl must use https:// (pass allowInsecureHttp: true only for local development)");
        }
    }
    return clean;
}
function normalizeTags(tags) {
    if (tags === undefined || tags === null) {
        return undefined;
    }
    if (Array.isArray(tags)) {
        return tags.map((item) => ({
            name: String(item.name),
            value: String(item.value),
        }));
    }
    return Object.entries(tags).map(([name, value]) => ({
        name: String(name),
        value: String(value),
    }));
}
function buildSendPayload(params, keepIdempotencyKeyInBody) {
    const { idempotency_key, tags, ...rest } = params;
    const payload = {};
    for (const [k, v] of Object.entries(rest)) {
        if (v !== undefined) {
            payload[k] = v;
        }
    }
    const normalizedTags = normalizeTags(tags);
    if (normalizedTags !== undefined) {
        payload.tags = normalizedTags;
    }
    if (keepIdempotencyKeyInBody && idempotency_key !== undefined && idempotency_key !== "") {
        payload.idempotency_key = idempotency_key;
    }
    return { payload, idempotencyKey: idempotency_key };
}
export class EmailsClient {
    #request;
    constructor(request) {
        this.#request = request;
    }
    /** POST /v1/send */
    async send(params) {
        const { payload, idempotencyKey } = buildSendPayload(params, false);
        const headers = {};
        if (idempotencyKey && idempotencyKey.trim() !== "") {
            headers["Idempotency-Key"] = idempotencyKey.trim();
        }
        return this.#request("POST", "/v1/send", { body: payload, headers });
    }
    /** POST /v1/send/batch */
    async batch(messages, idempotencyKey) {
        const encoded = messages.map((msg) => buildSendPayload(msg, true).payload);
        const headers = {};
        if (idempotencyKey && idempotencyKey.trim() !== "") {
            headers["Idempotency-Key"] = idempotencyKey.trim();
        }
        return this.#request("POST", "/v1/send/batch", {
            body: { messages: encoded },
            headers,
        });
    }
    /** GET /v1/messages/{messageUid} */
    async get(messageUid) {
        return this.#request("GET", `/v1/messages/${encodeURIComponent(messageUid)}`);
    }
    /** DELETE /v1/messages/{messageUid}/schedule */
    async cancel(messageUid) {
        return this.#request("DELETE", `/v1/messages/${encodeURIComponent(messageUid)}/schedule`);
    }
    /** POST /v1/messages/{messageUid}/resend */
    async resend(messageUid) {
        return this.#request("POST", `/v1/messages/${encodeURIComponent(messageUid)}/resend`);
    }
    /** GET /v1/scheduled */
    async listScheduled() {
        return this.#request("GET", "/v1/scheduled");
    }
}
export class TemplatesClient {
    #request;
    constructor(request) {
        this.#request = request;
    }
    /** GET /v1/templates */
    async list() {
        return this.#request("GET", "/v1/templates");
    }
    /** GET /v1/templates/{slug} */
    async get(slug) {
        return this.#request("GET", `/v1/templates/${encodeURIComponent(slug)}`);
    }
    /** POST /v1/templates (creates or updates the template identified by `slug`) */
    async save(slug, params) {
        return this.#request("POST", "/v1/templates", {
            body: { ...params, slug },
        });
    }
    /** DELETE /v1/templates/{slug} */
    async delete(slug) {
        return this.#request("DELETE", `/v1/templates/${encodeURIComponent(slug)}`);
    }
}
export class DomainsClient {
    #request;
    constructor(request) {
        this.#request = request;
    }
    /** GET /v1/domains */
    async list() {
        return this.#request("GET", "/v1/domains");
    }
}
export class ImpulseMail {
    #apiKey;
    #baseUrl;
    #timeoutMs;
    #fetchImpl;
    #defaultHeaders;
    emails;
    templates;
    domains;
    webhooks;
    constructor(apiKeyOrOptions = {}, baseUrlArg, extraOptions) {
        const opts = typeof apiKeyOrOptions === "string"
            ? { ...(extraOptions ?? {}), apiKey: apiKeyOrOptions, baseUrl: baseUrlArg }
            : apiKeyOrOptions;
        const apiKey = (opts.apiKey ?? process.env.IMPULSEMAIL_API_KEY ?? "").trim();
        const rawBaseUrl = (opts.baseUrl ?? process.env.IMPULSEMAIL_BASE_URL ?? "https://api.impulsemail.io").trim() || "https://api.impulsemail.io";
        if (!apiKey) {
            throw new Error("API key is required (pass apiKey or set IMPULSEMAIL_API_KEY)");
        }
        this.#apiKey = apiKey;
        this.#baseUrl = normalizeBaseUrl(rawBaseUrl, Boolean(opts.allowInsecureHttp));
        this.#timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
        this.#fetchImpl = opts.fetch ?? globalThis.fetch;
        this.#defaultHeaders = { ...(opts.headers ?? {}) };
        if (typeof this.#fetchImpl !== "function") {
            throw new Error("Fetch API is unavailable; Node.js >= 18 or a custom fetch implementation is required");
        }
        const req = (method, path, reqOpts) => this.#request(method, path, reqOpts);
        this.emails = new EmailsClient(req);
        this.templates = new TemplatesClient(req);
        this.domains = new DomainsClient(req);
        this.webhooks = new WebhooksClient();
    }
    async #request(method, path, options = {}) {
        const url = `${this.#baseUrl}${path}`;
        const headers = {
            Accept: "application/json",
            Authorization: `Bearer ${this.#apiKey}`,
            "User-Agent": SDK_USER_AGENT,
            ...this.#defaultHeaders,
            ...(options.headers ?? {}),
        };
        const init = { method, headers, redirect: "error" };
        if (options.body !== undefined) {
            headers["Content-Type"] = "application/json";
            init.body = JSON.stringify(options.body);
        }
        const controller = new AbortController();
        const timer = this.#timeoutMs > 0
            ? setTimeout(() => controller.abort(new Error(`Request timed out after ${this.#timeoutMs}ms`)), this.#timeoutMs)
            : null;
        init.signal = controller.signal;
        let response;
        let rawText;
        try {
            response = await this.#fetchImpl(url, init);
            rawText = await response.text();
        }
        catch (err) {
            if (err instanceof Error && (err.name === "AbortError" || controller.signal.aborted)) {
                throw new ImpulseMailError(`Request to ${method} ${path} timed out after ${this.#timeoutMs}ms`, 0, "timeout", String(err.message || err));
            }
            throw new ImpulseMailError(`Network error calling ${method} ${path}: ${err instanceof Error ? err.message : String(err)}`, 0, "network_error");
        }
        finally {
            if (timer !== null) {
                clearTimeout(timer);
            }
        }
        const respHeaders = {};
        response.headers.forEach((value, key) => {
            respHeaders[key.toLowerCase()] = value;
        });
        let parsed = null;
        if (rawText !== "") {
            try {
                parsed = JSON.parse(rawText);
            }
            catch {
                parsed = rawText;
            }
        }
        if (!response.ok) {
            const obj = parsed && typeof parsed === "object" ? parsed : null;
            const code = obj && typeof obj.error === "string" ? obj.error : `http_${response.status}`;
            const detail = obj && typeof obj.detail === "string"
                ? obj.detail
                : typeof parsed === "string"
                    ? parsed
                    : "";
            const msg = detail ? `${code}: ${detail} (HTTP ${response.status})` : `${code} (HTTP ${response.status})`;
            throw new ImpulseMailError(msg, response.status, code, detail, parsed, respHeaders);
        }
        return parsed;
    }
}
export { ImpulseMail as ImpulseMailClient };
export default ImpulseMail;
