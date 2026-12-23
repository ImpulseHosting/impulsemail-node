import { WebhooksClient, signWebhook, verifyWebhook, verifyWebhookHeaders } from "./webhooks.js";
export { WebhooksClient, signWebhook, verifyWebhook, verifyWebhookHeaders };
const DEFAULT_TIMEOUT_MS = 30_000;
const SDK_USER_AGENT = "impulsemail-node/0.3.0";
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
function safePathSegment(val, label = "id") {
    const clean = String(val ?? "").trim();
    if (!clean ||
        clean.length > 254 ||
        clean.includes("..") ||
        clean.includes("/") ||
        clean.includes("\\") ||
        /[\x00-\x1f\x7f]/.test(clean)) {
        throw new TypeError(`Invalid ${label}`);
    }
    return encodeURIComponent(clean);
}
function safeDomain(domain) {
    const clean = String(domain ?? "").trim().replace(/\.+$/, "").toLowerCase();
    if (!clean ||
        clean.length > 253 ||
        clean.includes("..") ||
        clean.includes("/") ||
        clean.includes("\\") ||
        !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]{2,59})$/.test(clean)) {
        throw new TypeError("Invalid domain name");
    }
    return encodeURIComponent(clean);
}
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
function buildQuery(params) {
    if (!params) {
        return "";
    }
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
        if (v !== undefined && v !== null && v !== "") {
            qs.set(k, String(v));
        }
    }
    const str = qs.toString();
    return str ? `?${str}` : "";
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
        return this.#request("GET", `/v1/messages/${safePathSegment(messageUid, "message_uid")}`);
    }
    /** DELETE /v1/messages/{messageUid}/schedule */
    async cancel(messageUid) {
        return this.#request("DELETE", `/v1/messages/${safePathSegment(messageUid, "message_uid")}/schedule`);
    }
    /** POST /v1/messages/{messageUid}/resend */
    async resend(messageUid) {
        return this.#request("POST", `/v1/messages/${safePathSegment(messageUid, "message_uid")}/resend`);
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
        return this.#request("GET", `/v1/templates/${safePathSegment(slug, "slug")}`);
    }
    /** POST /v1/templates (creates or updates the template identified by `slug`) */
    async save(slug, params) {
        return this.#request("POST", "/v1/templates", {
            body: { ...params, slug },
        });
    }
    /** DELETE /v1/templates/{slug} */
    async delete(slug) {
        return this.#request("DELETE", `/v1/templates/${safePathSegment(slug, "slug")}`);
    }
    /** POST /v1/templates/compile (Visual Blocks, MJML, or Master Layout composition) */
    async compile(params) {
        return this.#request("POST", "/v1/templates/compile", { body: params });
    }
    /** GET /v1/layouts */
    async listLayouts() {
        return this.#request("GET", "/v1/layouts");
    }
    /** POST /v1/layouts */
    async saveLayout(params) {
        return this.#request("POST", "/v1/layouts", { body: params });
    }
    /** GET /v1/layouts/{slug} */
    async getLayout(slug) {
        return this.#request("GET", `/v1/layouts/${safePathSegment(slug, "slug")}`);
    }
    /** DELETE /v1/layouts/{slug} */
    async deleteLayout(slug) {
        return this.#request("DELETE", `/v1/layouts/${safePathSegment(slug, "slug")}`);
    }
    /** GET /v1/topics */
    async listTopics() {
        return this.#request("GET", "/v1/topics");
    }
    /** POST /v1/topics */
    async saveTopic(params) {
        return this.#request("POST", "/v1/topics", { body: params });
    }
    /** DELETE /v1/topics/{slug} */
    async deleteTopic(slug) {
        return this.#request("DELETE", `/v1/topics/${safePathSegment(slug, "slug")}`);
    }
    /** GET /v1/preferences/{email} */
    async getPreferences(email) {
        return this.#request("GET", `/v1/preferences/${encodeURIComponent(email.trim())}`);
    }
    /** PUT /v1/preferences/{email} */
    async updatePreferences(email, topics) {
        return this.#request("PUT", `/v1/preferences/${encodeURIComponent(email.trim())}`, {
            body: { topics },
        });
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
    /** POST /v1/domains */
    async create(domain, listUnsubMode) {
        const clean = decodeURIComponent(safeDomain(domain));
        const body = { domain: clean };
        if (listUnsubMode !== undefined) {
            body.list_unsub_mode = listUnsubMode;
        }
        return this.#request("POST", "/v1/domains", { body });
    }
    /** GET /v1/domains/{domain} */
    async get(domain) {
        return this.#request("GET", `/v1/domains/${safeDomain(domain)}`);
    }
    /** PATCH /v1/domains/{domain} */
    async update(domain, opts) {
        const body = {};
        if (opts.list_unsub_mode !== undefined)
            body.list_unsub_mode = opts.list_unsub_mode;
        if (opts.is_default !== undefined)
            body.is_default = opts.is_default;
        return this.#request("PATCH", `/v1/domains/${safeDomain(domain)}`, { body });
    }
    /** DELETE /v1/domains/{domain} */
    async delete(domain) {
        return this.#request("DELETE", `/v1/domains/${safeDomain(domain)}`);
    }
    /** POST /v1/domains/{domain}/verify */
    async verify(domain) {
        return this.#request("POST", `/v1/domains/${safeDomain(domain)}/verify`, { body: {} });
    }
    /** GET /v1/domains/{domain}/audit */
    async audit(domain) {
        return this.#request("GET", `/v1/domains/${safeDomain(domain)}/audit`);
    }
    /** GET /v1/domains/{domain}/bimi */
    async bimiGet(domain) {
        return this.#request("GET", `/v1/domains/${safeDomain(domain)}/bimi`);
    }
    /** DELETE /v1/domains/{domain}/bimi */
    async bimiDelete(domain) {
        return this.#request("DELETE", `/v1/domains/${safeDomain(domain)}/bimi`);
    }
    /** GET /v1/domains/{domain}/mtasts */
    async mtastsGet(domain) {
        return this.#request("GET", `/v1/domains/${safeDomain(domain)}/mtasts`);
    }
    /** PUT /v1/domains/{domain}/mtasts */
    async mtastsSet(domain, body) {
        return this.#request("PUT", `/v1/domains/${safeDomain(domain)}/mtasts`, { body });
    }
    /** DELETE /v1/domains/{domain}/mtasts */
    async mtastsDelete(domain) {
        return this.#request("DELETE", `/v1/domains/${safeDomain(domain)}/mtasts`);
    }
}
export class EventsClient {
    #request;
    constructor(request) {
        this.#request = request;
    }
    /** GET /v1/events */
    async list(params) {
        const qs = buildQuery(params);
        return this.#request("GET", `/v1/events${qs}`);
    }
}
export class SuppressionsClient {
    #request;
    constructor(request) {
        this.#request = request;
    }
    /** GET /v1/suppressions */
    async list(params) {
        const qs = buildQuery(params);
        return this.#request("GET", `/v1/suppressions${qs}`);
    }
    /** POST /v1/suppressions */
    async add(email, reason = "manual") {
        const clean = String(email ?? "").trim();
        if (!clean) {
            throw new TypeError("Invalid email");
        }
        return this.#request("POST", "/v1/suppressions", {
            body: { email: clean, reason: reason || "manual" },
        });
    }
    /** DELETE /v1/suppressions/{email} */
    async remove(email) {
        return this.#request("DELETE", `/v1/suppressions/${safePathSegment(email, "email")}`);
    }
}
export class DmarcClient {
    #request;
    constructor(request) {
        this.#request = request;
    }
    /** GET /v1/dmarc/reports */
    async reports(params) {
        const qs = buildQuery(params);
        return this.#request("GET", `/v1/dmarc/reports${qs}`);
    }
    /** GET /v1/shield/summary */
    async shieldSummary(domain) {
        const qs = buildQuery(domain ? { domain } : undefined);
        return this.#request("GET", `/v1/shield/summary${qs}`);
    }
    /** GET /v1/tlsrpt/reports */
    async tlsrptReports(params) {
        const qs = buildQuery(params);
        return this.#request("GET", `/v1/tlsrpt/reports${qs}`);
    }
    /** GET /v1/deliverability/advisor */
    async deliverabilityAdvisor(params) {
        const qs = buildQuery(params);
        return this.#request("GET", `/v1/deliverability/advisor${qs}`);
    }
    /** GET /v1/reputation/postmaster */
    async postmasterStats(params) {
        const qs = buildQuery(params);
        return this.#request("GET", `/v1/reputation/postmaster${qs}`);
    }
    /** GET /v1/reputation/snds */
    async sndsStats(params) {
        const qs = buildQuery(params);
        return this.#request("GET", `/v1/reputation/snds${qs}`);
    }
}
export class SettingsClient {
    #request;
    constructor(request) {
        this.#request = request;
    }
    /** GET /v1/settings/tracking */
    async getTracking() {
        return this.#request("GET", "/v1/settings/tracking");
    }
    /** PATCH /v1/settings/tracking */
    async updateTracking(opts) {
        const body = {};
        if (opts.track_opens !== undefined)
            body.track_opens = opts.track_opens;
        if (opts.track_clicks !== undefined)
            body.track_clicks = opts.track_clicks;
        if (opts.tracking_domain !== undefined)
            body.tracking_domain = opts.tracking_domain;
        return this.#request("PATCH", "/v1/settings/tracking", { body });
    }
}
export class ReportsClient {
    #request;
    constructor(request) {
        this.#request = request;
    }
    /** GET /v1/reports/summary */
    async summary(params) {
        const qs = buildQuery(params);
        return this.#request("GET", `/v1/reports/summary${qs}`);
    }
    /** GET /v1/reports/charts */
    async charts(params) {
        const qs = buildQuery(params);
        return this.#request("GET", `/v1/reports/charts${qs}`);
    }
}
export class TestingClient {
    #request;
    constructor(request) {
        this.#request = request;
    }
    /** POST /v1/testing/audit */
    async audit(domain) {
        const clean = decodeURIComponent(safeDomain(domain));
        return this.#request("POST", "/v1/testing/audit", {
            body: { domain: clean },
        });
    }
    /** POST /v1/validate */
    async validateEmail(email, opts) {
        return this.#request("POST", "/v1/validate", {
            body: { email, ...(opts ?? {}) },
        });
    }
    /** POST /v1/validate/batch */
    async validateEmailBatch(emails, opts) {
        return this.#request("POST", "/v1/validate/batch", {
            body: { emails, ...(opts ?? {}) },
        });
    }
    /** POST /v1/tests/placement */
    async runPlacementTest(params) {
        return this.#request("POST", "/v1/tests/placement", {
            body: params,
        });
    }
    /** GET /v1/tests/placement */
    async listPlacementTests(params) {
        const qs = buildQuery(params);
        return this.#request("GET", `/v1/tests/placement${qs}`);
    }
    /** GET /v1/tests/placement/{id} */
    async getPlacementTest(testId, params) {
        const seg = safePathSegment(testId, "testId");
        const qs = buildQuery(params);
        return this.#request("GET", `/v1/tests/placement/${seg}${qs}`);
    }
}
export class CredentialsClient {
    #request;
    constructor(request) {
        this.#request = request;
    }
    /** GET /v1/credentials */
    async list() {
        return this.#request("GET", "/v1/credentials");
    }
    /** POST /v1/credentials */
    async create(opts) {
        const body = {};
        for (const [k, v] of Object.entries(opts ?? {})) {
            if (v !== undefined) {
                body[k] = v;
            }
        }
        return this.#request("POST", "/v1/credentials", { body });
    }
    /** DELETE /v1/credentials/{id} */
    async revoke(id) {
        return this.#request("DELETE", `/v1/credentials/${safeIntId(id, "credential id")}`);
    }
}
export class InboundClient {
    #request;
    constructor(request) {
        this.#request = request;
    }
    /** GET /v1/inbound */
    async list() {
        return this.#request("GET", "/v1/inbound");
    }
    /** PUT /v1/inbound/{domain} */
    async set(domain, webhookUrl, enabled) {
        const body = { webhook_url: webhookUrl };
        if (enabled !== undefined) {
            body.enabled = enabled;
        }
        return this.#request("PUT", `/v1/inbound/${safeDomain(domain)}`, { body });
    }
    /** DELETE /v1/inbound/{domain} */
    async delete(domain) {
        return this.#request("DELETE", `/v1/inbound/${safeDomain(domain)}`);
    }
}
export class TeamClient {
    #request;
    constructor(request) {
        this.#request = request;
    }
    /** GET /v1/team */
    async list() {
        return this.#request("GET", "/v1/team");
    }
    /** POST /v1/team */
    async invite(email, role, displayName) {
        const body = { email, role };
        if (displayName !== undefined && displayName !== "") {
            body.display_name = displayName;
        }
        return this.#request("POST", "/v1/team", { body });
    }
    /** PATCH /v1/team/{id} */
    async updateRole(id, role) {
        return this.#request("PATCH", `/v1/team/${safeIntId(id, "team member id")}`, {
            body: { role },
        });
    }
    /** DELETE /v1/team/{id} */
    async remove(id) {
        return this.#request("DELETE", `/v1/team/${safeIntId(id, "team member id")}`);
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
    events;
    suppressions;
    dmarc;
    settings;
    reports;
    testing;
    credentials;
    inbound;
    team;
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
        this.webhooks = new WebhooksClient(req);
        this.events = new EventsClient(req);
        this.suppressions = new SuppressionsClient(req);
        this.dmarc = new DmarcClient(req);
        this.settings = new SettingsClient(req);
        this.reports = new ReportsClient(req);
        this.testing = new TestingClient(req);
        this.credentials = new CredentialsClient(req);
        this.inbound = new InboundClient(req);
        this.team = new TeamClient(req);
    }
    /** GET /healthz */
    async health() {
        return this.#request("GET", "/healthz");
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
