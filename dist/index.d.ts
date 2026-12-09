import type { BatchSendResponse, CancelMessageResponse, DomainListResponse, ImpulseMailOptions, MessageResponse, ResendMessageResponse, ScheduledListResponse, SendEmailParams, SendEmailResponse, Template, TemplateDeleteResponse, TemplateListResponse, TemplateSaveParams } from "./types.js";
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
}
export declare class DomainsClient {
    #private;
    constructor(request: RequestFn);
    /** GET /v1/domains */
    list(): Promise<DomainListResponse>;
}
export declare class ImpulseMail {
    #private;
    readonly emails: EmailsClient;
    readonly templates: TemplatesClient;
    readonly domains: DomainsClient;
    readonly webhooks: WebhooksClient;
    constructor(options: ImpulseMailOptions);
    constructor(apiKey: string, baseUrl: string, options?: Omit<ImpulseMailOptions, "apiKey" | "baseUrl">);
}
export { ImpulseMail as ImpulseMailClient };
export default ImpulseMail;
