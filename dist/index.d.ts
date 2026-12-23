import type { BatchSendResponse, BimiConfig, BimiDeleteResponse, CancelMessageResponse, CreateCredentialParams, Credential, CredentialsListResponse, DmarcReportsParams, DmarcReportsResponse, Domain, DomainAuditResponse, DomainDeleteResponse, DomainListResponse, DomainUpdateParams, DomainVerifyResponse, EventsListParams, EventsListResponse, HealthResponse, ImpulseMailOptions, InboundDeleteResponse, InboundListResponse, InboundRoute, ListUnsubMode, MessageResponse, ReportsChartsParams, ReportsChartsResponse, ReportsSummaryParams, ReportsSummaryResponse, ResendMessageResponse, RevokeCredentialResponse, ScheduledListResponse, SendEmailParams, SendEmailResponse, SuppressionMutationResponse, SuppressionsListParams, SuppressionsListResponse, TeamListResponse, TeamMember, TeamRemoveResponse, TeamRole, Template, TemplateDeleteResponse, TemplateListResponse, TemplateSaveParams, TestingAuditResponse, TrackingSettings, UpdateTrackingSettingsParams } from "./types.js";
import { WebhooksClient, signWebhook, verifyWebhook, verifyWebhookHeaders } from "./webhooks.js";
export type * from "./types.js";
export { WebhooksClient, signWebhook, verifyWebhook, verifyWebhookHeaders };
export declare class ImpulseMailError extends Error {
    readonly status: number;
    readonly code: string;
    readonly detail: string;
    readonly body: unknown;
    readonly headers: Record<string, string>;
    readonly retryAfter?: number;
    constructor(message: string, status: number, code?: string, detail?: string, body?: unknown, headers?: Record<string, string>);
}
type RequestFn = <T>(method: string, path: string, options?: {
    body?: unknown;
    headers?: Record<string, string>;
}) => Promise<T>;
export declare class EmailsClient {
    #private;
    constructor(request: RequestFn);
    /** POST /v1/send */
    send(params: SendEmailParams): Promise<SendEmailResponse>;
    /** POST /v1/send/batch */
    batch(messages: SendEmailParams[], idempotencyKey?: string): Promise<BatchSendResponse>;
    /** GET /v1/messages/{messageUid} */
    get(messageUid: string): Promise<MessageResponse>;
    /** DELETE /v1/messages/{messageUid}/schedule */
    cancel(messageUid: string): Promise<CancelMessageResponse>;
    /** POST /v1/messages/{messageUid}/resend */
    resend(messageUid: string): Promise<ResendMessageResponse>;
    /** GET /v1/scheduled */
    listScheduled(): Promise<ScheduledListResponse>;
}
export declare class TemplatesClient {
    #private;
    constructor(request: RequestFn);
    /** GET /v1/templates */
    list(): Promise<TemplateListResponse>;
    /** GET /v1/templates/{slug} */
    get(slug: string): Promise<Template>;
    /** POST /v1/templates (creates or updates the template identified by `slug`) */
    save(slug: string, params: TemplateSaveParams): Promise<Template>;
    /** DELETE /v1/templates/{slug} */
    delete(slug: string): Promise<TemplateDeleteResponse>;
    /** POST /v1/templates/compile (Visual Blocks, MJML, or Master Layout composition) */
    compile(params: {
        blocks?: Array<Record<string, unknown>>;
        mjml?: string;
        html?: string;
        text?: string;
        layout_slug?: string;
        accent_color?: string;
    }): Promise<Record<string, unknown>>;
    /** GET /v1/layouts */
    listLayouts(): Promise<Record<string, unknown>>;
    /** POST /v1/layouts */
    saveLayout(params: {
        slug: string;
        name?: string;
        description?: string;
        html: string;
        text?: string;
        is_default?: boolean;
    }): Promise<Record<string, unknown>>;
    /** GET /v1/layouts/{slug} */
    getLayout(slug: string): Promise<Record<string, unknown>>;
    /** DELETE /v1/layouts/{slug} */
    deleteLayout(slug: string): Promise<Record<string, unknown>>;
    /** GET /v1/topics */
    listTopics(): Promise<Record<string, unknown>>;
    /** POST /v1/topics */
    saveTopic(params: {
        slug: string;
        name: string;
        description?: string;
        default_opt_in?: boolean;
        sort_order?: number;
    }): Promise<Record<string, unknown>>;
    /** DELETE /v1/topics/{slug} */
    deleteTopic(slug: string): Promise<Record<string, unknown>>;
    /** GET /v1/preferences/{email} */
    getPreferences(email: string): Promise<Record<string, unknown>>;
    /** PUT /v1/preferences/{email} */
    updatePreferences(email: string, topics: Record<string, "subscribed" | "unsubscribed" | boolean>): Promise<Record<string, unknown>>;
}
export declare class DomainsClient {
    #private;
    constructor(request: RequestFn);
    /** GET /v1/domains */
    list(): Promise<DomainListResponse>;
    /** POST /v1/domains */
    create(domain: string, listUnsubMode?: ListUnsubMode): Promise<Domain>;
    /** GET /v1/domains/{domain} */
    get(domain: string): Promise<Domain>;
    /** PATCH /v1/domains/{domain} */
    update(domain: string, opts: DomainUpdateParams): Promise<Domain>;
    /** DELETE /v1/domains/{domain} */
    delete(domain: string): Promise<DomainDeleteResponse>;
    /** POST /v1/domains/{domain}/verify */
    verify(domain: string): Promise<DomainVerifyResponse>;
    /** GET /v1/domains/{domain}/audit */
    audit(domain: string): Promise<DomainAuditResponse>;
    /** GET /v1/domains/{domain}/bimi */
    bimiGet(domain: string): Promise<BimiConfig>;
    /** DELETE /v1/domains/{domain}/bimi */
    bimiDelete(domain: string): Promise<BimiDeleteResponse>;
    /** GET /v1/domains/{domain}/mtasts */
    mtastsGet(domain: string): Promise<Record<string, unknown>>;
    /** PUT /v1/domains/{domain}/mtasts */
    mtastsSet(domain: string, body: Record<string, unknown>): Promise<Record<string, unknown>>;
    /** DELETE /v1/domains/{domain}/mtasts */
    mtastsDelete(domain: string): Promise<{
        domain: string;
        deleted: boolean;
    }>;
}
export declare class EventsClient {
    #private;
    constructor(request: RequestFn);
    /** GET /v1/events */
    list(params?: EventsListParams): Promise<EventsListResponse>;
}
export declare class SuppressionsClient {
    #private;
    constructor(request: RequestFn);
    /** GET /v1/suppressions */
    list(params?: SuppressionsListParams): Promise<SuppressionsListResponse>;
    /** POST /v1/suppressions */
    add(email: string, reason?: string): Promise<SuppressionMutationResponse>;
    /** DELETE /v1/suppressions/{email} */
    remove(email: string): Promise<SuppressionMutationResponse>;
}
export declare class DmarcClient {
    #private;
    constructor(request: RequestFn);
    /** GET /v1/dmarc/reports */
    reports(params?: DmarcReportsParams): Promise<DmarcReportsResponse>;
    /** GET /v1/shield/summary */
    shieldSummary(domain?: string): Promise<Record<string, unknown>>;
    /** GET /v1/tlsrpt/reports */
    tlsrptReports(params?: {
        domain?: string;
        limit?: number;
    }): Promise<Record<string, unknown>>;
    /** GET /v1/deliverability/advisor */
    deliverabilityAdvisor(params?: {
        domain?: string;
        days?: number;
    }): Promise<Record<string, unknown>>;
    /** GET /v1/reputation/postmaster */
    postmasterStats(params?: {
        domain?: string;
        days?: number;
    }): Promise<Record<string, unknown>>;
    /** GET /v1/reputation/snds */
    sndsStats(params?: {
        days?: number;
    }): Promise<Record<string, unknown>>;
}
export declare class SettingsClient {
    #private;
    constructor(request: RequestFn);
    /** GET /v1/settings/tracking */
    getTracking(): Promise<TrackingSettings>;
    /** PATCH /v1/settings/tracking */
    updateTracking(opts: UpdateTrackingSettingsParams): Promise<TrackingSettings>;
}
export declare class ReportsClient {
    #private;
    constructor(request: RequestFn);
    /** GET /v1/reports/summary */
    summary(params?: ReportsSummaryParams): Promise<ReportsSummaryResponse>;
    /** GET /v1/reports/charts */
    charts(params?: ReportsChartsParams): Promise<ReportsChartsResponse>;
}
export declare class TestingClient {
    #private;
    constructor(request: RequestFn);
    /** POST /v1/testing/audit */
    audit(domain: string): Promise<TestingAuditResponse>;
    /** POST /v1/validate */
    validateEmail(email: string, opts?: {
        check_mx?: boolean;
        check_suppression?: boolean;
    }): Promise<Record<string, unknown>>;
    /** POST /v1/validate/batch */
    validateEmailBatch(emails: string[], opts?: {
        check_mx?: boolean;
        check_suppression?: boolean;
    }): Promise<Record<string, unknown>>;
    /** POST /v1/tests/placement */
    runPlacementTest(params: {
        from?: string;
        reply_to?: string;
        subject?: string;
        html?: string;
        text?: string;
        headers?: Record<string, string>;
        mode?: "content_only" | "seed_live";
    }): Promise<Record<string, unknown>>;
    /** GET /v1/tests/placement */
    listPlacementTests(params?: {
        limit?: number;
    }): Promise<Record<string, unknown>>;
    /** GET /v1/tests/placement/{id} */
    getPlacementTest(testId: string, params?: {
        poll?: boolean;
    }): Promise<Record<string, unknown>>;
}
export declare class CredentialsClient {
    #private;
    constructor(request: RequestFn);
    /** GET /v1/credentials */
    list(): Promise<CredentialsListResponse>;
    /** POST /v1/credentials */
    create(opts: CreateCredentialParams): Promise<Credential>;
    /** DELETE /v1/credentials/{id} */
    revoke(id: number | string): Promise<RevokeCredentialResponse>;
}
export declare class InboundClient {
    #private;
    constructor(request: RequestFn);
    /** GET /v1/inbound */
    list(): Promise<InboundListResponse>;
    /** PUT /v1/inbound/{domain} */
    set(domain: string, webhookUrl: string, enabled?: boolean): Promise<InboundRoute>;
    /** DELETE /v1/inbound/{domain} */
    delete(domain: string): Promise<InboundDeleteResponse>;
}
export declare class TeamClient {
    #private;
    constructor(request: RequestFn);
    /** GET /v1/team */
    list(): Promise<TeamListResponse>;
    /** POST /v1/team */
    invite(email: string, role: TeamRole | string, displayName?: string): Promise<TeamMember>;
    /** PATCH /v1/team/{id} */
    updateRole(id: number | string, role: TeamRole | string): Promise<TeamMember>;
    /** DELETE /v1/team/{id} */
    remove(id: number | string): Promise<TeamRemoveResponse>;
}
export declare class ImpulseMail {
    #private;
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
    /** GET /healthz */
    health(): Promise<HealthResponse>;
}
export { ImpulseMail as ImpulseMailClient };
export default ImpulseMail;
