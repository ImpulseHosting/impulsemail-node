import type {
  BatchSendResponse,
  CancelMessageResponse,
  DomainListResponse,
  EmailTag,
  EmailTagsInput,
  ImpulseMailOptions,
  MessageResponse,
  ResendMessageResponse,
  ScheduledListResponse,
  SendEmailParams,
  SendEmailResponse,
  Template,
  TemplateDeleteResponse,
  TemplateListResponse,
  TemplateSaveParams,
} from "./types.js";
import { WebhooksClient, signWebhook, verifyWebhook, verifyWebhookHeaders } from "./webhooks.js";

export type * from "./types.js";
export { WebhooksClient, signWebhook, verifyWebhook, verifyWebhookHeaders };

const DEFAULT_TIMEOUT_MS = 30_000;
const SDK_USER_AGENT = "impulsemail-node/0.1.2";

export class ImpulseMailError extends Error {
  readonly status: number;
  readonly code: string;
  readonly detail: string;
  readonly body: unknown;
  readonly headers: Record<string, string>;
  readonly retryAfter?: number;

  constructor(
    message: string,
    status: number,
    code = "api_error",
    detail = "",
    body: unknown = null,
    headers: Record<string, string> = {},
  ) {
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

function normalizeBaseUrl(rawUrl: string, allowInsecureHttp = false): string {
  let clean = rawUrl.trim().replace(/\/+$/, "");
  if (clean.endsWith("/v1")) {
    clean = clean.slice(0, -3).replace(/\/+$/, "");
  }
  let parsed: URL;
  try {
    parsed = new URL(clean);
  } catch {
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

function normalizeTags(tags?: EmailTagsInput): EmailTag[] | undefined {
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

function buildSendPayload(
  params: SendEmailParams,
  keepIdempotencyKeyInBody: boolean,
): { payload: Record<string, unknown>; idempotencyKey?: string } {
  const { idempotency_key, tags, ...rest } = params;
  const payload: Record<string, unknown> = {};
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

type RequestFn = <T>(
  method: string,
  path: string,
  options?: { body?: unknown; headers?: Record<string, string> },
) => Promise<T>;

export class EmailsClient {
  readonly #request: RequestFn;

  constructor(request: RequestFn) {
    this.#request = request;
  }

  /** POST /v1/send */
  async send(params: SendEmailParams): Promise<SendEmailResponse> {
    const { payload, idempotencyKey } = buildSendPayload(params, false);
    const headers: Record<string, string> = {};
    if (idempotencyKey && idempotencyKey.trim() !== "") {
      headers["Idempotency-Key"] = idempotencyKey.trim();
    }
    return this.#request<SendEmailResponse>("POST", "/v1/send", { body: payload, headers });
  }

  /** POST /v1/send/batch */
  async batch(messages: SendEmailParams[], idempotencyKey?: string): Promise<BatchSendResponse> {
    const encoded = messages.map((msg) => buildSendPayload(msg, true).payload);
    const headers: Record<string, string> = {};
    if (idempotencyKey && idempotencyKey.trim() !== "") {
      headers["Idempotency-Key"] = idempotencyKey.trim();
    }
    return this.#request<BatchSendResponse>("POST", "/v1/send/batch", {
      body: { messages: encoded },
      headers,
    });
  }

  /** GET /v1/messages/{messageUid} */
  async get(messageUid: string): Promise<MessageResponse> {
    return this.#request<MessageResponse>("GET", `/v1/messages/${encodeURIComponent(messageUid)}`);
  }

  /** DELETE /v1/messages/{messageUid}/schedule */
  async cancel(messageUid: string): Promise<CancelMessageResponse> {
    return this.#request<CancelMessageResponse>(
      "DELETE",
      `/v1/messages/${encodeURIComponent(messageUid)}/schedule`,
    );
  }

  /** POST /v1/messages/{messageUid}/resend */
  async resend(messageUid: string): Promise<ResendMessageResponse> {
    return this.#request<ResendMessageResponse>(
      "POST",
      `/v1/messages/${encodeURIComponent(messageUid)}/resend`,
    );
  }

  /** GET /v1/scheduled */
  async listScheduled(): Promise<ScheduledListResponse> {
    return this.#request<ScheduledListResponse>("GET", "/v1/scheduled");
  }
}

export class TemplatesClient {
  readonly #request: RequestFn;

  constructor(request: RequestFn) {
    this.#request = request;
  }

  /** GET /v1/templates */
  async list(): Promise<TemplateListResponse> {
    return this.#request<TemplateListResponse>("GET", "/v1/templates");
  }

  /** GET /v1/templates/{slug} */
  async get(slug: string): Promise<Template> {
    return this.#request<Template>("GET", `/v1/templates/${encodeURIComponent(slug)}`);
  }

  /** POST /v1/templates (creates or updates the template identified by `slug`) */
  async save(slug: string, params: TemplateSaveParams): Promise<Template> {
    return this.#request<Template>("POST", "/v1/templates", {
      body: { ...params, slug },
    });
  }

  /** DELETE /v1/templates/{slug} */
  async delete(slug: string): Promise<TemplateDeleteResponse> {
    return this.#request<TemplateDeleteResponse>("DELETE", `/v1/templates/${encodeURIComponent(slug)}`);
  }
}

export class DomainsClient {
  readonly #request: RequestFn;

  constructor(request: RequestFn) {
    this.#request = request;
  }

  /** GET /v1/domains */
  async list(): Promise<DomainListResponse> {
    return this.#request<DomainListResponse>("GET", "/v1/domains");
  }
}

export class ImpulseMail {
  readonly #apiKey: string;
  readonly #baseUrl: string;
  readonly #timeoutMs: number;
  readonly #fetchImpl: typeof globalThis.fetch;
  readonly #defaultHeaders: Record<string, string>;

  readonly emails: EmailsClient;
  readonly templates: TemplatesClient;
  readonly domains: DomainsClient;
  readonly webhooks: WebhooksClient;

  constructor(options: ImpulseMailOptions);
  constructor(apiKey: string, baseUrl: string, options?: Omit<ImpulseMailOptions, "apiKey" | "baseUrl">);
  constructor(
    apiKeyOrOptions: string | ImpulseMailOptions = {},
    baseUrlArg?: string,
    extraOptions?: Omit<ImpulseMailOptions, "apiKey" | "baseUrl">,
  ) {
    const opts: ImpulseMailOptions =
      typeof apiKeyOrOptions === "string"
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

    const req: RequestFn = (method, path, reqOpts) => this.#request(method, path, reqOpts);
    this.emails = new EmailsClient(req);
    this.templates = new TemplatesClient(req);
    this.domains = new DomainsClient(req);
    this.webhooks = new WebhooksClient();
  }

  async #request<T>(
    method: string,
    path: string,
    options: { body?: unknown; headers?: Record<string, string> } = {},
  ): Promise<T> {
    const url = `${this.#baseUrl}${path}`;
    const headers: Record<string, string> = {
      Accept: "application/json",
      Authorization: `Bearer ${this.#apiKey}`,
      "User-Agent": SDK_USER_AGENT,
      ...this.#defaultHeaders,
      ...(options.headers ?? {}),
    };

    const init: RequestInit = { method, headers, redirect: "error" };
    if (options.body !== undefined) {
      headers["Content-Type"] = "application/json";
      init.body = JSON.stringify(options.body);
    }

    const controller = new AbortController();
    const timer =
      this.#timeoutMs > 0
        ? setTimeout(() => controller.abort(new Error(`Request timed out after ${this.#timeoutMs}ms`)), this.#timeoutMs)
        : null;
    init.signal = controller.signal;

    let response: Response;
    let rawText: string;
    try {
      response = await this.#fetchImpl(url, init);
      rawText = await response.text();
    } catch (err) {
      if (err instanceof Error && (err.name === "AbortError" || controller.signal.aborted)) {
        throw new ImpulseMailError(
          `Request to ${method} ${path} timed out after ${this.#timeoutMs}ms`,
          0,
          "timeout",
          String(err.message || err),
        );
      }
      throw new ImpulseMailError(
        `Network error calling ${method} ${path}: ${err instanceof Error ? err.message : String(err)}`,
        0,
        "network_error",
      );
    } finally {
      if (timer !== null) {
        clearTimeout(timer);
      }
    }

    const respHeaders: Record<string, string> = {};
    response.headers.forEach((value, key) => {
      respHeaders[key.toLowerCase()] = value;
    });

    let parsed: unknown = null;
    if (rawText !== "") {
      try {
        parsed = JSON.parse(rawText);
      } catch {
        parsed = rawText;
      }
    }

    if (!response.ok) {
      const obj = parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : null;
      const code = obj && typeof obj.error === "string" ? obj.error : `http_${response.status}`;
      const detail =
        obj && typeof obj.detail === "string"
          ? obj.detail
          : typeof parsed === "string"
            ? parsed
            : "";
      const msg = detail ? `${code}: ${detail} (HTTP ${response.status})` : `${code} (HTTP ${response.status})`;
      throw new ImpulseMailError(msg, response.status, code, detail, parsed, respHeaders);
    }

    return parsed as T;
  }
}

export { ImpulseMail as ImpulseMailClient };
export default ImpulseMail;
