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
export interface Domain {
    domain: string;
    status?: string;
    verified?: boolean;
    dkim_selector?: string;
    list_unsub_mode?: string;
    [key: string]: unknown;
}
export interface DomainListResponse {
    domains: Domain[];
    total?: number;
}
export interface WebhookVerifyOptions {
    /** Allowed clock skew / replay window in seconds (default: 300; must be > 0). */
    toleranceSeconds?: number;
    /** Current Unix timestamp in seconds (for deterministic testing). */
    nowSeconds?: number;
}
