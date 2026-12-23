import type { ImpulseMail } from "./index.js";
import type { EmailAttachment, EmailTagsInput, ImpulseMailOptions, SendEmailParams, SendEmailResponse } from "./types.js";

export interface NodemailerAddressObject {
  name?: string;
  address: string;
}

export type NodemailerAddressInput =
  | string
  | NodemailerAddressObject
  | Array<string | NodemailerAddressObject>;

export interface NodemailerAttachment {
  filename?: string;
  content?: string | Uint8Array | Buffer;
  contentType?: string;
  encoding?: string;
  contentDisposition?: "attachment" | "inline";
  cid?: string;
}

export interface NodemailerMailData {
  from?: string | NodemailerAddressObject;
  to?: NodemailerAddressInput;
  cc?: NodemailerAddressInput;
  bcc?: NodemailerAddressInput;
  replyTo?: string | NodemailerAddressObject;
  subject?: string;
  html?: string | Buffer;
  text?: string | Buffer;
  headers?: Record<string, string | string[]>;
  attachments?: NodemailerAttachment[];
  // Optional ImpulseMail-specific pass-through fields
  stream?: "transactional" | "broadcast";
  list_unsubscribe?: boolean;
  tags?: EmailTagsInput;
  template_slug?: string;
  template_id?: string;
  template_vars?: Record<string, unknown>;
  send_at?: string | number;
  idempotency_key?: string;
}

export interface NodemailerMailMessage {
  data: NodemailerMailData;
}

export interface NodemailerSendInfo {
  envelope: { from: string; to: string[] };
  messageId: string;
  response: string;
  message_uid: string;
  accepted: string[];
  rejected: string[];
  suppressed: string[];
  raw: SendEmailResponse;
}

export interface ImpulseMailNodemailerTransport {
  readonly name: "ImpulseMail";
  readonly version: string;
  send(
    mail: NodemailerMailMessage,
    callback: (err: Error | null, info?: NodemailerSendInfo) => void,
  ): void;
  verify(): Promise<true>;
  verify(callback: (err: Error | null, success?: true) => void): void;
}

export interface CreateNodemailerTransportOptions extends ImpulseMailOptions {
  client?: ImpulseMail;
  defaultStream?: "transactional" | "broadcast";
  defaultListUnsubscribe?: boolean;
}

function formatAddress(addr: string | NodemailerAddressObject): string {
  if (typeof addr === "string") return addr.trim();
  const cleanEmail = String(addr.address || "").trim();
  const cleanName = String(addr.name || "").trim();
  return cleanName ? `${cleanName} <${cleanEmail}>` : cleanEmail;
}

function formatAddressList(input: NodemailerAddressInput | undefined): string[] {
  if (!input) return [];
  const items = Array.isArray(input) ? input : [input];
  return items.map(formatAddress).filter(Boolean);
}

function toBase64(content: string | Uint8Array | Buffer | undefined, encoding?: string): string {
  if (content === undefined) return "";
  if (typeof content === "string") {
    if (encoding && encoding.toLowerCase() === "base64") return content;
    return Buffer.from(content, (encoding as BufferEncoding) || "utf8").toString("base64");
  }
  return Buffer.from(content).toString("base64");
}

function mapAttachments(attachments: NodemailerAttachment[] | undefined): EmailAttachment[] | undefined {
  if (!attachments || attachments.length === 0) return undefined;
  const out: EmailAttachment[] = [];
  for (const att of attachments) {
    if (att.content === undefined) continue;
    const mapped: EmailAttachment = {
      filename: att.filename || "attachment",
      content: toBase64(att.content, att.encoding),
      content_type: att.contentType || "application/octet-stream",
      disposition: att.contentDisposition === "inline" ? "inline" : "attachment",
    };
    if (att.cid) {
      mapped.content_id = att.cid.replace(/^<|>$/g, "");
    }
    out.push(mapped);
  }
  return out.length > 0 ? out : undefined;
}

function mapHeaders(headers: Record<string, string | string[]> | undefined): Record<string, string> | undefined {
  if (!headers) return undefined;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(headers)) {
    out[k] = Array.isArray(v) ? v.join(", ") : String(v);
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/**
 * Create a zero-dependency Nodemailer custom transport that sends over the
 * ImpulseMail HTTPS API (`POST /v1/send`) instead of SMTP.
 *
 * Usage:
 * ```ts
 * import nodemailer from "nodemailer";
 * import { createNodemailerTransport } from "@impulsemail/sdk";
 *
 * const transporter = nodemailer.createTransport(
 *   createNodemailerTransport({ apiKey: process.env.IMPULSEMAIL_API_KEY }),
 * );
 * ```
 */
export function buildNodemailerTransport(
  client: ImpulseMail,
  options: Pick<CreateNodemailerTransportOptions, "defaultStream" | "defaultListUnsubscribe"> = {},
): ImpulseMailNodemailerTransport {
  return {
    name: "ImpulseMail",
    version: "0.3.1",
    send(mail, callback) {
      const data = mail?.data ?? {};
      const from = data.from ? formatAddress(data.from) : "";
      const to = formatAddressList(data.to);
      const cc = formatAddressList(data.cc);
      const bcc = formatAddressList(data.bcc);
      const replyTo = data.replyTo ? formatAddress(data.replyTo) : undefined;

      const params: SendEmailParams = {
        from,
        to,
        subject: data.subject ?? "",
      };
      if (cc.length > 0) params.cc = cc;
      if (bcc.length > 0) params.bcc = bcc;
      if (replyTo) params.reply_to = replyTo;
      if (data.html !== undefined) params.html = Buffer.isBuffer(data.html) ? data.html.toString("utf8") : data.html;
      if (data.text !== undefined) params.text = Buffer.isBuffer(data.text) ? data.text.toString("utf8") : data.text;
      const mappedHeaders = mapHeaders(data.headers);
      if (mappedHeaders) params.headers = mappedHeaders;
      const mappedAtts = mapAttachments(data.attachments);
      if (mappedAtts) params.attachments = mappedAtts;

      const stream = data.stream ?? options.defaultStream;
      if (stream) params.stream = stream;
      const listUnsub = data.list_unsubscribe ?? options.defaultListUnsubscribe;
      if (listUnsub !== undefined) params.list_unsubscribe = listUnsub;
      if (data.tags !== undefined) params.tags = data.tags;
      if (data.template_slug !== undefined) params.template_slug = data.template_slug;
      if (data.template_id !== undefined) params.template_id = data.template_id;
      if (data.template_vars !== undefined) params.template_vars = data.template_vars;
      if (data.send_at !== undefined) params.send_at = data.send_at;
      if (data.idempotency_key !== undefined) params.idempotency_key = data.idempotency_key;

      client.emails
        .send(params)
        .then((res) => {
          const suppressed = Array.isArray(res.suppressed) ? res.suppressed : [];
          const allRcpts = [...to, ...cc, ...bcc];
          const accepted = allRcpts.filter((r) => !suppressed.includes(r));
          callback(null, {
            envelope: { from, to: allRcpts },
            messageId: res.message_uid,
            response: `250 OK ${res.message_uid}`,
            message_uid: res.message_uid,
            accepted,
            rejected: suppressed,
            suppressed,
            raw: res,
          });
        })
        .catch((err: unknown) => {
          callback(err instanceof Error ? err : new Error(String(err)));
        });
    },
    verify(callback?: (err: Error | null, success?: true) => void): any {
      const p = client.health().then(() => true as const);
      if (typeof callback === "function") {
        p.then(() => callback(null, true)).catch((err: unknown) =>
          callback(err instanceof Error ? err : new Error(String(err))),
        );
        return;
      }
      return p;
    },
  };
}
