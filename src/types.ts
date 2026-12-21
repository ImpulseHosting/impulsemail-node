export interface ImpulseMailOptions {
  /** Bearer API key (defaults to process.env.IMPULSEMAIL_API_KEY). */
  apiKey?: string;
  /** Base URL of the ImpulseMail API (defaults to process.env.IMPULSEMAIL_BASE_URL or "https://api.impulsemail.io"). */
  baseUrl?: string;
  /** Request timeout in milliseconds (default: 30000). */
  timeoutMs?: number;
  /** Optional custom fetch implementation (defaults to globalThis.fetch). */
  fetch?: typeof globalThis.fetch;
  /** Optional default headers merged into every request. */
  headers?: Record<string, string>;
  /** Opt-in to allow non-HTTPS baseUrl for non-loopback hosts (default: false). */
  allowInsecureHttp?: boolean;
}

export interface EmailTag {
  name: string;
  value: string;
}

export type EmailTagsInput = EmailTag[] | Record<string, string>;

export interface EmailAttachment {
  filename: string;
  /** Base64-encoded file contents. */
  content: string;
  content_type?: string;
  disposition?: "attachment" | "inline";
  content_id?: string;
}

export type MessageStream = "transactional" | "txn" | "broadcast";

export interface SendEmailParams {
  from: string;
  to: string | string[];
  cc?: string | string[];
  bcc?: string | string[];
  reply_to?: string | string[];
  subject?: string;
  html?: string;
  text?: string;
  headers?: Record<string, string>;
  attachments?: EmailAttachment[];
  tags?: EmailTagsInput;
  stream?: MessageStream;
  send_at?: string | number;
  template_id?: string;
  /** Alias for template_id. */
  template_slug?: string;
  template_vars?: Record<string, unknown>;
  track_opens?: boolean;
  track_clicks?: boolean;
  auto_submitted?: boolean;
  list_unsubscribe?: boolean | "off" | "mailto" | "oneclick";
  /** Sent via the Idempotency-Key HTTP header on single sends, or per-item in batch sends. */
  idempotency_key?: string;
}

export interface SendEmailResponse {
  ok?: boolean;
  id?: string;
  message_uid: string;
  accepted: number;
  suppressed: string[];
  deferred?: string[];
  status?: string;
  send_at?: string;
  replayed?: boolean;
  simulated?: boolean;
  sink_outcomes?: Record<string, string>;
}

export interface BatchItemResult {
  index: number;
  status: number;
  ok?: boolean;
  id?: string;
  message_uid?: string;
  accepted?: number;
  suppressed?: string[];
  deferred?: string[];
  error?: string;
  detail?: string;
  replayed?: boolean;
  simulated?: boolean;
  sink_outcomes?: Record<string, string>;
}

export interface BatchSendResponse {
  results: BatchItemResult[];
  accepted: number;
  failed: number;
}

export interface MessageEvent {
  type: string;
  ts: string;
  recipient?: string | null;
  smtp_code?: number | null;
  reason?: string | null;
}

export interface MessageResponse {
  message_uid: string;
  events: MessageEvent[];
  body?: string;
  content_retained?: boolean;
}

export interface CancelMessageResponse {
  message_uid: string;
  status: string;
}

export interface ResendMessageResponse {
  message_uid: string;
  resent_from: string;
  accepted: number;
  suppressed: string[];
  deferred?: string[];
}

export interface ScheduledMessage {
  message_uid: string;
  send_at: string;
  send_at_epoch: number;
  from_domain: string;
  recipients: string[];
  subject: string;
  stream: string;
  created_at: string;
}

export interface ScheduledListResponse {
  scheduled: ScheduledMessage[];
  total: number;
}

export interface TemplateSummary {
  slug: string;
  name: string;
  subject: string;
  updated_at: string;
}

export interface Template extends TemplateSummary {
  html: string;
  text: string;
}

export interface TemplateSaveParams {
  name?: string;
  subject?: string;
  html?: string;
  text?: string;
}

export interface TemplateListResponse {
  templates: TemplateSummary[];
  total: number;
}

export interface TemplateDeleteResponse {
  slug: string;
  deleted: boolean;
}

// ── Domains ────────────────────────────────────────────────────────────────

export type ListUnsubMode = "off" | "mailto" | "oneclick";

export interface Domain {
  domain: string;
  domain_uid?: string;
  status?: string;
  verified?: boolean;
  is_default?: boolean;
  dkim_selector?: string;
  dkim_status?: string;
  rp_status?: string;
  verify_txt_status?: string;
  dmarc_found?: boolean;
  dmarc_policy?: string;
  list_unsub_mode?: string;
  dns_records?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface DomainListResponse {
  domains: Domain[];
  total?: number;
}

export interface DomainUpdateParams {
  list_unsub_mode?: ListUnsubMode;
  is_default?: boolean;
}

export interface DomainDeleteResponse {
  domain: string;
  deleted: boolean;
}

export interface DomainVerifyResponse {
  domain: string;
  domain_uid?: string;
  status?: string;
  verified: boolean;
  dkim_status?: string;
  rp_status?: string;
  verify_txt_status?: string;
  dmarc_found?: boolean;
  dmarc_policy?: string;
  message?: string;
  dns_records?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface DomainAuditResponse {
  domain: string;
  audit: Record<string, unknown>;
  [key: string]: unknown;
}

export interface BimiConfig {
  domain?: string;
  enabled?: boolean;
  svg_url?: string | null;
  vmc_url?: string | null;
  record_host?: string;
  record_value?: string;
  [key: string]: unknown;
}

export interface BimiDeleteResponse {
  domain?: string;
  deleted: boolean;
  [key: string]: unknown;
}

// ── Webhooks ───────────────────────────────────────────────────────────────

export interface WebhookVerifyOptions {
  /** Allowed clock skew / replay window in seconds (default: 300; must be > 0). */
  toleranceSeconds?: number;
  /** Current Unix timestamp in seconds (for deterministic testing). */
  nowSeconds?: number;
}

export interface Webhook {
  id: number;
  url: string;
  events: string[];
  status?: string;
  secret?: string;
  consecutive_failures?: number;
  last_success_at?: string | null;
  last_failure_at?: string | null;
  last_failure_code?: string | null;
  created_at?: string;
  updated_at?: string;
  [key: string]: unknown;
}

export interface WebhookListResponse {
  webhooks: Webhook[];
  total?: number;
}

export interface WebhookUpdateParams {
  url?: string;
  events?: string[];
}

export interface WebhookDeleteResponse {
  id: number;
  deleted: boolean;
}

export interface WebhookTestResponse {
  id?: number;
  delivered: boolean;
  status_code?: number | null;
  latency_ms?: number;
  error?: string | null;
  [key: string]: unknown;
}

export interface WebhookDelivery {
  id: number;
  webhook_id: number;
  delivery_uid?: string;
  event_type: string;
  url?: string;
  status_code: number;
  ok: boolean;
  latency_ms?: number;
  response_snippet?: string | null;
  error_text?: string | null;
  is_replay?: boolean;
  replayed_from_id?: number | null;
  created_at?: string;
  [key: string]: unknown;
}

export interface WebhookDeliveryListResponse {
  deliveries: WebhookDelivery[];
  total?: number;
  [key: string]: unknown;
}

export interface WebhookReplayResponse {
  ok?: boolean;
  delivered?: boolean;
  status_code?: number | null;
  delivery_id?: number;
  delivery?: WebhookDelivery;
  [key: string]: unknown;
}

// ── Events ─────────────────────────────────────────────────────────────────

export interface EventsListParams {
  type?: string;
  domain?: string;
  recipient?: string;
  message_uid?: string;
  tag?: string;
  limit?: number;
  cursor?: number | string;
}

export interface EventRecord {
  id?: number;
  event_uid?: string;
  type: string;
  ts?: string;
  created_at?: string;
  message_uid?: string;
  domain?: string;
  recipient?: string | null;
  smtp_code?: number | null;
  reason?: string | null;
  tags?: EmailTag[];
  [key: string]: unknown;
}

export interface EventsListResponse {
  events: EventRecord[];
  cursor?: number | string | null;
  total?: number;
  [key: string]: unknown;
}

// ── Suppressions ───────────────────────────────────────────────────────────

export interface SuppressionsListParams {
  search?: string;
  limit?: number;
  cursor?: number | string;
}

export interface Suppression {
  email: string;
  kind?: string;
  reason?: string;
  ts?: string;
  created_at?: string;
  [key: string]: unknown;
}

export interface SuppressionsListResponse {
  suppressions?: Suppression[];
  items?: Suppression[];
  cursor?: number | string | null;
  total?: number;
  [key: string]: unknown;
}

export interface SuppressionMutationResponse {
  email?: string;
  suppressed?: boolean;
  deleted?: boolean;
  released?: boolean;
  reason?: string;
  [key: string]: unknown;
}

// ── DMARC ──────────────────────────────────────────────────────────────────

export interface DmarcReportsParams {
  domain?: string;
  days?: number;
  limit?: number;
}

export interface DmarcReportsResponse {
  total_reports?: number;
  reports?: Record<string, unknown>[];
  summary?: {
    total_messages?: number;
    pass_count?: number;
    fail_count?: number;
    pass_rate?: number | null;
    dkim_pass_rate?: number | null;
    spf_pass_rate?: number | null;
    domains?: string[];
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

// ── Settings ───────────────────────────────────────────────────────────────

export interface TrackingDnsRecord {
  type: string;
  host: string;
  value: string;
}

export interface TrackingSettings {
  track_opens: boolean;
  track_clicks: boolean;
  tracking_domain?: string | null;
  custom_tracking_allowed?: boolean;
  cname_target?: string | null;
  hostname_status?: string | null;
  ssl_status?: string | null;
  dns_record?: TrackingDnsRecord | null;
  [key: string]: unknown;
}

export interface UpdateTrackingSettingsParams {
  track_opens?: boolean;
  track_clicks?: boolean;
  tracking_domain?: string | null;
}

// ── Reports ────────────────────────────────────────────────────────────────

export interface ReportsSummaryParams {
  days?: number;
  domain?: string;
}

export interface ReportsSummaryResponse {
  days?: number;
  domain?: string | null;
  totals?: Record<string, unknown>;
  rates?: Record<string, unknown>;
  top_reasons?: Record<string, unknown>[];
  [key: string]: unknown;
}

export interface ReportsChartsParams {
  days?: number;
  domain?: string;
  tag?: string;
}

export interface ReportsChartsResponse {
  days?: number;
  domain?: string | null;
  tag?: string | null;
  series?: Record<string, unknown>[];
  buckets?: Record<string, unknown>[];
  [key: string]: unknown;
}

// ── Testing ────────────────────────────────────────────────────────────────

export interface TestingAuditResponse {
  domain?: string;
  score?: number;
  checks?: Record<string, unknown>[] | Record<string, unknown>;
  [key: string]: unknown;
}

// ── Credentials ────────────────────────────────────────────────────────────

export interface Credential {
  id: number;
  kind?: "smtp" | "api" | string;
  scope?: "send" | "full" | string;
  label?: string;
  username?: string | null;
  key_prefix?: string | null;
  secret?: string;
  password?: string;
  allowed_domains?: string[] | string | null;
  allowed_ips?: string[] | string | null;
  status?: string;
  last_used_at?: string | null;
  created_at?: string;
  [key: string]: unknown;
}

export interface CredentialsListResponse {
  credentials: Credential[];
  total?: number;
  [key: string]: unknown;
}

export interface CreateCredentialParams {
  kind?: "smtp" | "api";
  scope?: "send" | "full";
  label?: string;
  allowed_domains?: string[];
  allowed_ips?: string[];
  [key: string]: unknown;
}

export interface RevokeCredentialResponse {
  id?: number;
  revoked?: boolean;
  deleted?: boolean;
  [key: string]: unknown;
}

// ── Inbound ────────────────────────────────────────────────────────────────

export interface InboundRoute {
  domain: string;
  webhook_url: string;
  enabled?: boolean;
  mx_records?: Record<string, unknown>[];
  [key: string]: unknown;
}

export interface InboundListResponse {
  routes?: InboundRoute[];
  inbound?: InboundRoute[];
  total?: number;
  [key: string]: unknown;
}

export interface InboundDeleteResponse {
  domain?: string;
  deleted: boolean;
  [key: string]: unknown;
}

// ── Team ───────────────────────────────────────────────────────────────────

export type TeamRole = "admin" | "developer" | "billing" | "viewer";

export interface TeamMember {
  id: number;
  email: string;
  display_name?: string | null;
  role: TeamRole | string;
  status?: string;
  invited_by_email?: string | null;
  last_login_at?: string | null;
  created_at?: string;
  [key: string]: unknown;
}

export interface TeamListResponse {
  members: TeamMember[];
  total?: number;
  [key: string]: unknown;
}

export interface TeamRemoveResponse {
  id?: number;
  removed?: boolean;
  deleted?: boolean;
  [key: string]: unknown;
}

// ── Health ─────────────────────────────────────────────────────────────────

export interface HealthResponse {
  ok?: boolean;
  status?: string;
  version?: string;
  [key: string]: unknown;
}
