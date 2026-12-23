# `@impulsemail/sdk` (Node.js / TypeScript)

Official **zero-dependency** TypeScript & ESM SDK (`v0.2.0`) for the full [ImpulseMail](https://impulsemail.io) v1.1 REST API (sending, scheduling, templates, domains & BIMI, webhooks & delivery replay, events, suppressions, DMARC, tracking settings, reports, deliverability testing, credentials, inbound routes, team RBAC, and health) plus constant-time HMAC-SHA256 webhook verification (Node.js 18+, native `fetch`). Defaults to `https://api.impulsemail.io` (override with `baseUrl` for self-hosted white-label ImpulseMail servers).

- **Website & Pricing:** [impulsemail.io](https://impulsemail.io) · [Compare vs. Postmark / SendGrid / Resend / Mailgun](https://impulsemail.io/compare)
- **Framework Guides:** [Node.js & Nodemailer](https://impulsemail.io/integrations/nodejs) · [Next.js & Vercel](https://impulsemail.io/integrations/nextjs) · [Cloudflare Workers](https://impulsemail.io/integrations/cloudflare-workers)
- **Free Deliverability Tools:** [DNS Grader](https://impulsemail.io/tools/dns-check) · [BIMI SVG Tiny PS Converter](https://impulsemail.io/tools/bimi-converter) · [DMARC XML Viewer](https://impulsemail.io/tools/dmarc-viewer) · [SMTP Bounce Decoder](https://impulsemail.io/tools/smtp-codes)
- **Full Documentation:** [docs.impulsemail.io/developers/sdks](https://docs.impulsemail.io/developers/sdks)

## Install

```bash
npm install @impulsemail/sdk
```

## Quickstart

```ts
import { ImpulseMail } from "@impulsemail/sdk";

// Defaults to https://api.impulsemail.io automatically
const mail = new ImpulseMail({
  apiKey: process.env.IMPULSEMAIL_API_KEY!,
});

const sent = await mail.emails.send({
  from: "Acme <hello@example.com>",
  to: "user@example.org", // or "delivered@sink.test" in CI (0 quota burn)
  subject: "Welcome aboard",
  stream: "transactional",
  list_unsubscribe: false,
  html: "<h1>Hello!</h1>",
  text: "Hello!",
  tags: { campaign: "onboarding", tier: "pro" },
  idempotency_key: "welcome-user-42",
});

console.log(sent.message_uid);
```

Positional constructor is also supported:

```ts
const mail = new ImpulseMail("imk_live_xxx", "https://mail.example.com");
```

## API

- **Emails:** `emails.send(params)`, `emails.batch(messages, idempotencyKey?)`, `emails.get(messageUid)`, `emails.cancel(messageUid)`, `emails.resend(messageUid)`, `emails.listScheduled()`
- **Templates:** `templates.list()`, `templates.get(slug)`, `templates.save(slug, params)`, `templates.delete(slug)`
- **Domains & BIMI:** `domains.list()`, `domains.create(domain, listUnsubMode?)`, `domains.get(domain)`, `domains.update(domain, opts)`, `domains.delete(domain)`, `domains.verify(domain)`, `domains.audit(domain)`, `domains.bimiGet(domain)`, `domains.bimiDelete(domain)`
- **Webhooks:** `webhooks.list()`, `webhooks.create(url, events?)`, `webhooks.get(id)`, `webhooks.update(id, opts)`, `webhooks.delete(id)`, `webhooks.test(id, eventType?)`, `webhooks.listDeliveries(id, limit?)`, `webhooks.replayDelivery(deliveryId)`, `webhooks.replayEvent(id, eventUid)`, `webhooks.verify(...)`, `webhooks.verifyHeaders(...)`, `webhooks.sign(...)`
- **Events:** `events.list({ type?, domain?, recipient?, message_uid?, tag?, limit?, cursor? })`
- **Suppressions:** `suppressions.list({ search?, limit?, cursor? })`, `suppressions.add(email, reason?)`, `suppressions.remove(email)`
- **DMARC:** `dmarc.reports({ domain?, days?, limit? })`
- **Settings:** `settings.getTracking()`, `settings.updateTracking({ track_opens?, track_clicks?, tracking_domain? })`
- **Reports:** `reports.summary({ days?, domain? })`, `reports.charts({ days?, domain?, tag? })`
- **Testing:** `testing.audit(domain)`
- **Credentials:** `credentials.list()`, `credentials.create(opts)`, `credentials.revoke(id)`
- **Inbound:** `inbound.list()`, `inbound.set(domain, webhookUrl, enabled?)`, `inbound.delete(domain)`
- **Team:** `team.list()`, `team.invite(email, role, displayName?)`, `team.updateRole(id, role)`, `team.remove(id)`
- **Health:** `mail.health()` (`GET /healthz`)

## Webhook verification

```ts
import { verifyWebhook } from "@impulsemail/sdk";

const ok = verifyWebhook(
  rawBody,
  req.headers["x-impulse-timestamp"],
  req.headers["x-impulse-signature"],
  process.env.WEBHOOK_SECRET,
);
```

## Tests

```bash
npm test
```


## Nodemailer HTTP Transport

Swap existing Nodemailer apps from SMTP to the ImpulseMail HTTPS API in two lines:

```ts
import nodemailer from "nodemailer";
import { createNodemailerTransport } from "@impulsemail/sdk";

const transporter = nodemailer.createTransport(
  createNodemailerTransport({
    apiKey: process.env.IMPULSEMAIL_API_KEY,
    defaultStream: "transactional",
    defaultListUnsubscribe: false,
  }),
);
```
