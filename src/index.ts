import type {
  BatchSendResponse,
  BimiConfig,
  BimiDeleteResponse,
  CancelMessageResponse,
  CreateCredentialParams,
  Credential,
  CredentialsListResponse,
  DmarcReportsParams,
  DmarcReportsResponse,
  Domain,
  DomainAuditResponse,
  DomainDeleteResponse,
  DomainListResponse,
  DomainUpdateParams,
  DomainVerifyResponse,
  EmailTag,
  EmailTagsInput,
  EventsListParams,
  EventsListResponse,
  HealthResponse,
  ImpulseMailOptions,
  InboundDeleteResponse,
  InboundListResponse,
  InboundRoute,
  ListUnsubMode,
  MessageResponse,
  ReportsChartsParams,
  ReportsChartsResponse,
  ReportsSummaryParams,
  ReportsSummaryResponse,
  ResendMessageResponse,
  RevokeCredentialResponse,
  ScheduledListResponse,
  SendEmailParams,
  SendEmailResponse,
  SuppressionMutationResponse,
  SuppressionsListParams,
  SuppressionsListResponse,
  TeamListResponse,
  TeamMember,
  TeamRemoveResponse,
  TeamRole,
  Template,
  TemplateDeleteResponse,
  TemplateListResponse,
  TemplateSaveParams,
  TestingAuditResponse,
  TrackingSettings,
  UpdateTrackingSettingsParams,
} from "./types.js";
import { WebhooksClient, signWebhook, verifyWebhook, verifyWebhookHeaders } from "./webhooks.js";
import {
  buildNodemailerTransport,
  type CreateNodemailerTransportOptions,
  type ImpulseMailNodemailerTransport,
} from "./nodemailer.js";

export type * from "./types.js";
export type * from "./nodemailer.js";
export { WebhooksClient, signWebhook, verifyWebhook, verifyWebhookHeaders };

const DEFAULT_TIMEOUT_MS = 30_000;
const SDK_USER_AGENT = "impulsemail-node/0.3.1";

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

function safePathSegment(val: string, label = "id"): string {
  const clean = String(val ?? "").trim();
  if (
    !clean ||
    clean.length > 254 ||
    clean.includes("..") ||
    clean.includes("/") ||
    clean.includes("\\") ||
    /[\x00-\x1f\x7f]/.test(clean)
  ) {
    throw new TypeError(`Invalid ${label}`);
  }
  return encodeURIComponent(clean);
}

function safeDomain(domain: string): string {
  const clean = String(domain ?? "").trim().replace(/\.+$/, "").toLowerCase();
  if (
    !clean ||
    clean.length > 253 ||
    clean.includes("..") ||
    clean.includes("/") ||
    clean.includes("\\") ||
    !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]{2,59})$/.test(clean)
  ) {
    throw new TypeError("Invalid domain name");
  }
  return encodeURIComponent(clean);
}

function safeIntId(id: number | string, label = "id"): string {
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

function buildQuery(params?: Record<string, string | number | boolean | undefined | null>): string {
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
    return this.#request<MessageResponse>("GET", `/v1/messages/${safePathSegment(messageUid, "message_uid")}`);
  }

  /** DELETE /v1/messages/{messageUid}/schedule */
  async cancel(messageUid: string): Promise<CancelMessageResponse> {
    return this.#request<CancelMessageResponse>(
      "DELETE",
      `/v1/messages/${safePathSegment(messageUid, "message_uid")}/schedule`,
    );
  }

  /** POST /v1/messages/{messageUid}/resend */
  async resend(messageUid: string): Promise<ResendMessageResponse> {
    return this.#request<ResendMessageResponse>(
      "POST",
      `/v1/messages/${safePathSegment(messageUid, "message_uid")}/resend`,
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
    return this.#request<Template>("GET", `/v1/templates/${safePathSegment(slug, "slug")}`);
  }

  /** POST /v1/templates (creates or updates the template identified by `slug`) */
  async save(slug: string, params: TemplateSaveParams): Promise<Template> {
    return this.#request<Template>("POST", "/v1/templates", {
      body: { ...params, slug },
    });
  }

  /** DELETE /v1/templates/{slug} */
  async delete(slug: string): Promise<TemplateDeleteResponse> {
    return this.#request<TemplateDeleteResponse>("DELETE", `/v1/templates/${safePathSegment(slug, "slug")}`);
  }

  /** POST /v1/templates/compile (Visual Blocks, MJML, or Master Layout composition) */
  async compile(params: {
    blocks?: Array<Record<string, unknown>>;
    mjml?: string;
    html?: string;
    text?: string;
    layout_slug?: string;
    accent_color?: string;
  }): Promise<Record<string, unknown>> {
    return this.#request<Record<string, unknown>>("POST", "/v1/templates/compile", { body: params });
  }

  /** GET /v1/layouts */
  async listLayouts(): Promise<Record<string, unknown>> {
    return this.#request<Record<string, unknown>>("GET", "/v1/layouts");
  }

  /** POST /v1/layouts */
  async saveLayout(params: {
    slug: string;
    name?: string;
    description?: string;
    html: string;
    text?: string;
    is_default?: boolean;
  }): Promise<Record<string, unknown>> {
    return this.#request<Record<string, unknown>>("POST", "/v1/layouts", { body: params });
  }

  /** GET /v1/layouts/{slug} */
  async getLayout(slug: string): Promise<Record<string, unknown>> {
    return this.#request<Record<string, unknown>>("GET", `/v1/layouts/${safePathSegment(slug, "slug")}`);
  }

  /** DELETE /v1/layouts/{slug} */
  async deleteLayout(slug: string): Promise<Record<string, unknown>> {
    return this.#request<Record<string, unknown>>("DELETE", `/v1/layouts/${safePathSegment(slug, "slug")}`);
  }

  /** GET /v1/topics */
  async listTopics(): Promise<Record<string, unknown>> {
    return this.#request<Record<string, unknown>>("GET", "/v1/topics");
  }

  /** POST /v1/topics */
  async saveTopic(params: {
    slug: string;
    name: string;
    description?: string;
    default_opt_in?: boolean;
    sort_order?: number;
  }): Promise<Record<string, unknown>> {
    return this.#request<Record<string, unknown>>("POST", "/v1/topics", { body: params });
  }

  /** DELETE /v1/topics/{slug} */
  async deleteTopic(slug: string): Promise<Record<string, unknown>> {
    return this.#request<Record<string, unknown>>("DELETE", `/v1/topics/${safePathSegment(slug, "slug")}`);
  }

  /** GET /v1/preferences/{email} */
  async getPreferences(email: string): Promise<Record<string, unknown>> {
    return this.#request<Record<string, unknown>>("GET", `/v1/preferences/${encodeURIComponent(email.trim())}`);
  }

  /** PUT /v1/preferences/{email} */
  async updatePreferences(
    email: string,
    topics: Record<string, "subscribed" | "unsubscribed" | boolean>,
  ): Promise<Record<string, unknown>> {
    return this.#request<Record<string, unknown>>("PUT", `/v1/preferences/${encodeURIComponent(email.trim())}`, {
      body: { topics },
    });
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

  /** POST /v1/domains */
  async create(domain: string, listUnsubMode?: ListUnsubMode): Promise<Domain> {
    const clean = decodeURIComponent(safeDomain(domain));
    const body: Record<string, unknown> = { domain: clean };
    if (listUnsubMode !== undefined) {
      body.list_unsub_mode = listUnsubMode;
    }
    return this.#request<Domain>("POST", "/v1/domains", { body });
  }

  /** GET /v1/domains/{domain} */
  async get(domain: string): Promise<Domain> {
    return this.#request<Domain>("GET", `/v1/domains/${safeDomain(domain)}`);
  }

  /** PATCH /v1/domains/{domain} */
  async update(domain: string, opts: DomainUpdateParams): Promise<Domain> {
    const body: Record<string, unknown> = {};
    if (opts.list_unsub_mode !== undefined) body.list_unsub_mode = opts.list_unsub_mode;
    if (opts.is_default !== undefined) body.is_default = opts.is_default;
    return this.#request<Domain>("PATCH", `/v1/domains/${safeDomain(domain)}`, { body });
  }

  /** DELETE /v1/domains/{domain} */
  async delete(domain: string): Promise<DomainDeleteResponse> {
    return this.#request<DomainDeleteResponse>("DELETE", `/v1/domains/${safeDomain(domain)}`);
  }

  /** POST /v1/domains/{domain}/verify */
  async verify(domain: string): Promise<DomainVerifyResponse> {
    return this.#request<DomainVerifyResponse>("POST", `/v1/domains/${safeDomain(domain)}/verify`, { body: {} });
  }

  /** GET /v1/domains/{domain}/audit */
  async audit(domain: string): Promise<DomainAuditResponse> {
    return this.#request<DomainAuditResponse>("GET", `/v1/domains/${safeDomain(domain)}/audit`);
  }

  /** GET /v1/domains/{domain}/bimi */
  async bimiGet(domain: string): Promise<BimiConfig> {
    return this.#request<BimiConfig>("GET", `/v1/domains/${safeDomain(domain)}/bimi`);
  }

  /** DELETE /v1/domains/{domain}/bimi */
  async bimiDelete(domain: string): Promise<BimiDeleteResponse> {
    return this.#request<BimiDeleteResponse>("DELETE", `/v1/domains/${safeDomain(domain)}/bimi`);
  }

  /** GET /v1/domains/{domain}/mtasts */
  async mtastsGet(domain: string): Promise<Record<string, unknown>> {
    return this.#request<Record<string, unknown>>("GET", `/v1/domains/${safeDomain(domain)}/mtasts`);
  }

  /** PUT /v1/domains/{domain}/mtasts */
  async mtastsSet(domain: string, body: Record<string, unknown>): Promise<Record<string, unknown>> {
    return this.#request<Record<string, unknown>>("PUT", `/v1/domains/${safeDomain(domain)}/mtasts`, { body });
  }

  /** DELETE /v1/domains/{domain}/mtasts */
  async mtastsDelete(domain: string): Promise<{ domain: string; deleted: boolean }> {
    return this.#request<{ domain: string; deleted: boolean }>("DELETE", `/v1/domains/${safeDomain(domain)}/mtasts`);
  }
}

export class EventsClient {
  readonly #request: RequestFn;

  constructor(request: RequestFn) {
    this.#request = request;
  }

  /** GET /v1/events */
  async list(params?: EventsListParams): Promise<EventsListResponse> {
    const qs = buildQuery(params as Record<string, string | number | boolean | undefined | null> | undefined);
    return this.#request<EventsListResponse>("GET", `/v1/events${qs}`);
  }
}

export class SuppressionsClient {
  readonly #request: RequestFn;

  constructor(request: RequestFn) {
    this.#request = request;
  }

  /** GET /v1/suppressions */
  async list(params?: SuppressionsListParams): Promise<SuppressionsListResponse> {
    const qs = buildQuery(params as Record<string, string | number | boolean | undefined | null> | undefined);
    return this.#request<SuppressionsListResponse>("GET", `/v1/suppressions${qs}`);
  }

  /** POST /v1/suppressions */
  async add(email: string, reason = "manual"): Promise<SuppressionMutationResponse> {
    const clean = String(email ?? "").trim();
    if (!clean) {
      throw new TypeError("Invalid email");
    }
    return this.#request<SuppressionMutationResponse>("POST", "/v1/suppressions", {
      body: { email: clean, reason: reason || "manual" },
    });
  }

  /** DELETE /v1/suppressions/{email} */
  async remove(email: string): Promise<SuppressionMutationResponse> {
    return this.#request<SuppressionMutationResponse>(
      "DELETE",
      `/v1/suppressions/${safePathSegment(email, "email")}`,
    );
  }
}

export class DmarcClient {
  readonly #request: RequestFn;

  constructor(request: RequestFn) {
    this.#request = request;
  }

  /** GET /v1/dmarc/reports */
  async reports(params?: DmarcReportsParams): Promise<DmarcReportsResponse> {
    const qs = buildQuery(params as Record<string, string | number | boolean | undefined | null> | undefined);
    return this.#request<DmarcReportsResponse>("GET", `/v1/dmarc/reports${qs}`);
  }

  /** GET /v1/shield/summary */
  async shieldSummary(domain?: string): Promise<Record<string, unknown>> {
    const qs = buildQuery(domain ? { domain } : undefined);
    return this.#request<Record<string, unknown>>("GET", `/v1/shield/summary${qs}`);
  }

  /** GET /v1/tlsrpt/reports */
  async tlsrptReports(params?: { domain?: string; limit?: number }): Promise<Record<string, unknown>> {
    const qs = buildQuery(params as Record<string, string | number | boolean | undefined | null> | undefined);
    return this.#request<Record<string, unknown>>("GET", `/v1/tlsrpt/reports${qs}`);
  }

  /** GET /v1/deliverability/advisor */
  async deliverabilityAdvisor(params?: { domain?: string; days?: number }): Promise<Record<string, unknown>> {
    const qs = buildQuery(params as Record<string, string | number | boolean | undefined | null> | undefined);
    return this.#request<Record<string, unknown>>("GET", `/v1/deliverability/advisor${qs}`);
  }

  /** GET /v1/reputation/postmaster */
  async postmasterStats(params?: { domain?: string; days?: number }): Promise<Record<string, unknown>> {
    const qs = buildQuery(params as Record<string, string | number | boolean | undefined | null> | undefined);
    return this.#request<Record<string, unknown>>("GET", `/v1/reputation/postmaster${qs}`);
  }

  /** GET /v1/reputation/snds */
  async sndsStats(params?: { days?: number }): Promise<Record<string, unknown>> {
    const qs = buildQuery(params as Record<string, string | number | boolean | undefined | null> | undefined);
    return this.#request<Record<string, unknown>>("GET", `/v1/reputation/snds${qs}`);
  }
}

export class SettingsClient {
  readonly #request: RequestFn;

  constructor(request: RequestFn) {
    this.#request = request;
  }

  /** GET /v1/settings/tracking */
  async getTracking(): Promise<TrackingSettings> {
    return this.#request<TrackingSettings>("GET", "/v1/settings/tracking");
  }

  /** PATCH /v1/settings/tracking */
  async updateTracking(opts: UpdateTrackingSettingsParams): Promise<TrackingSettings> {
    const body: Record<string, unknown> = {};
    if (opts.track_opens !== undefined) body.track_opens = opts.track_opens;
    if (opts.track_clicks !== undefined) body.track_clicks = opts.track_clicks;
    if (opts.tracking_domain !== undefined) body.tracking_domain = opts.tracking_domain;
    return this.#request<TrackingSettings>("PATCH", "/v1/settings/tracking", { body });
  }
}

export class ReportsClient {
  readonly #request: RequestFn;

  constructor(request: RequestFn) {
    this.#request = request;
  }

  /** GET /v1/reports/summary */
  async summary(params?: ReportsSummaryParams): Promise<ReportsSummaryResponse> {
    const qs = buildQuery(params as Record<string, string | number | boolean | undefined | null> | undefined);
    return this.#request<ReportsSummaryResponse>("GET", `/v1/reports/summary${qs}`);
  }

  /** GET /v1/reports/charts */
  async charts(params?: ReportsChartsParams): Promise<ReportsChartsResponse> {
    const qs = buildQuery(params as Record<string, string | number | boolean | undefined | null> | undefined);
    return this.#request<ReportsChartsResponse>("GET", `/v1/reports/charts${qs}`);
  }
}

export class TestingClient {
  readonly #request: RequestFn;

  constructor(request: RequestFn) {
    this.#request = request;
  }

  /** POST /v1/testing/audit */
  async audit(domain: string): Promise<TestingAuditResponse> {
    const clean = decodeURIComponent(safeDomain(domain));
    return this.#request<TestingAuditResponse>("POST", "/v1/testing/audit", {
      body: { domain: clean },
    });
  }

  /** POST /v1/validate */
  async validateEmail(
    email: string,
    opts?: { check_mx?: boolean; check_suppression?: boolean },
  ): Promise<Record<string, unknown>> {
    return this.#request<Record<string, unknown>>("POST", "/v1/validate", {
      body: { email, ...(opts ?? {}) },
    });
  }

  /** POST /v1/validate/batch */
  async validateEmailBatch(
    emails: string[],
    opts?: { check_mx?: boolean; check_suppression?: boolean },
  ): Promise<Record<string, unknown>> {
    return this.#request<Record<string, unknown>>("POST", "/v1/validate/batch", {
      body: { emails, ...(opts ?? {}) },
    });
  }

  /** POST /v1/tests/placement */
  async runPlacementTest(params: {
    from?: string;
    reply_to?: string;
    subject?: string;
    html?: string;
    text?: string;
    headers?: Record<string, string>;
    mode?: "content_only" | "seed_live";
  }): Promise<Record<string, unknown>> {
    return this.#request<Record<string, unknown>>("POST", "/v1/tests/placement", {
      body: params,
    });
  }

  /** GET /v1/tests/placement */
  async listPlacementTests(params?: { limit?: number }): Promise<Record<string, unknown>> {
    const qs = buildQuery(params as Record<string, string | number | boolean | undefined | null> | undefined);
    return this.#request<Record<string, unknown>>("GET", `/v1/tests/placement${qs}`);
  }

  /** GET /v1/tests/placement/{id} */
  async getPlacementTest(testId: string, params?: { poll?: boolean }): Promise<Record<string, unknown>> {
    const seg = safePathSegment(testId, "testId");
    const qs = buildQuery(params as Record<string, string | number | boolean | undefined | null> | undefined);
    return this.#request<Record<string, unknown>>("GET", `/v1/tests/placement/${seg}${qs}`);
  }
}

export class CredentialsClient {
  readonly #request: RequestFn;

  constructor(request: RequestFn) {
    this.#request = request;
  }

  /** GET /v1/credentials */
  async list(): Promise<CredentialsListResponse> {
    return this.#request<CredentialsListResponse>("GET", "/v1/credentials");
  }

  /** POST /v1/credentials */
  async create(opts: CreateCredentialParams): Promise<Credential> {
    const body: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(opts ?? {})) {
      if (v !== undefined) {
        body[k] = v;
      }
    }
    return this.#request<Credential>("POST", "/v1/credentials", { body });
  }

  /** DELETE /v1/credentials/{id} */
  async revoke(id: number | string): Promise<RevokeCredentialResponse> {
    return this.#request<RevokeCredentialResponse>("DELETE", `/v1/credentials/${safeIntId(id, "credential id")}`);
  }
}

export class InboundClient {
  readonly #request: RequestFn;

  constructor(request: RequestFn) {
    this.#request = request;
  }

  /** GET /v1/inbound */
  async list(): Promise<InboundListResponse> {
    return this.#request<InboundListResponse>("GET", "/v1/inbound");
  }

  /** PUT /v1/inbound/{domain} */
  async set(domain: string, webhookUrl: string, enabled?: boolean): Promise<InboundRoute> {
    const body: Record<string, unknown> = { webhook_url: webhookUrl };
    if (enabled !== undefined) {
      body.enabled = enabled;
    }
    return this.#request<InboundRoute>("PUT", `/v1/inbound/${safeDomain(domain)}`, { body });
  }

  /** DELETE /v1/inbound/{domain} */
  async delete(domain: string): Promise<InboundDeleteResponse> {
    return this.#request<InboundDeleteResponse>("DELETE", `/v1/inbound/${safeDomain(domain)}`);
  }
}

export class TeamClient {
  readonly #request: RequestFn;

  constructor(request: RequestFn) {
    this.#request = request;
  }

  /** GET /v1/team */
  async list(): Promise<TeamListResponse> {
    return this.#request<TeamListResponse>("GET", "/v1/team");
  }

  /** POST /v1/team */
  async invite(email: string, role: TeamRole | string, displayName?: string): Promise<TeamMember> {
    const body: Record<string, unknown> = { email, role };
    if (displayName !== undefined && displayName !== "") {
      body.display_name = displayName;
    }
    return this.#request<TeamMember>("POST", "/v1/team", { body });
  }

  /** PATCH /v1/team/{id} */
  async updateRole(id: number | string, role: TeamRole | string): Promise<TeamMember> {
    return this.#request<TeamMember>("PATCH", `/v1/team/${safeIntId(id, "team member id")}`, {
      body: { role },
    });
  }

  /** DELETE /v1/team/{id} */
  async remove(id: number | string): Promise<TeamRemoveResponse> {
    return this.#request<TeamRemoveResponse>("DELETE", `/v1/team/${safeIntId(id, "team member id")}`);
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
  readonly events: EventsClient;
  readonly suppressions: SuppressionsClient;
  readonly dmarc: DmarcClient;
  readonly settings: SettingsClient;
  readonly reports: ReportsClient;
  readonly testing: TestingClient;
  readonly credentials: CredentialsClient;
  readonly inbound: InboundClient;
  readonly team: TeamClient;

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
  async health(): Promise<HealthResponse> {
    return this.#request<HealthResponse>("GET", "/healthz");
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

/**
 * Create a zero-dependency Nodemailer custom transport backed by ImpulseMail HTTPS API (`POST /v1/send`).
 */
export function createNodemailerTransport(
  options: CreateNodemailerTransportOptions = {},
): ImpulseMailNodemailerTransport {
  const client = options.client ?? new ImpulseMail(options);
  return buildNodemailerTransport(client, {
    defaultStream: options.defaultStream,
    defaultListUnsubscribe: options.defaultListUnsubscribe,
  });
}

export { ImpulseMail as ImpulseMailClient };
export default ImpulseMail;
