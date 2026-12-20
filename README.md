# `@impulsemail/sdk` (Node.js / TypeScript)

Official **zero-dependency** TypeScript & ESM SDK for the [ImpulseMail](https://impulsemail.io) transactional email REST API (11 sending, scheduling, template, and domain endpoints) and HMAC-SHA256 signed webhooks (Node.js 18+, native `fetch`). Defaults to `https://api.impulsemail.io` (override with `baseUrl` for self-hosted white-label ImpulseMail servers).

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

- `mail.emails.send(params)` — `POST /v1/send`
- `mail.emails.batch(messages, idempotencyKey?)` — `POST /v1/send/batch`
- `mail.emails.get(messageUid)` — `GET /v1/messages/{messageUid}`
- `mail.emails.cancel(messageUid)` — `DELETE /v1/messages/{messageUid}/schedule`
- `mail.emails.resend(messageUid)` — `POST /v1/messages/{messageUid}/resend`
- `mail.emails.listScheduled()` — `GET /v1/scheduled`
- `mail.templates.list()` — `GET /v1/templates`
- `mail.templates.get(slug)` — `GET /v1/templates/{slug}`
- `mail.templates.save(slug, params)` — `POST /v1/templates`
- `mail.templates.delete(slug)` — `DELETE /v1/templates/{slug}`
- `mail.domains.list()` — `GET /v1/domains`
- `mail.webhooks.verify(rawBody, timestamp, signature, secret, toleranceSeconds = 300)`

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
node --test test/client.test.mjs
```
