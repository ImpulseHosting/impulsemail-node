# `@impulsemail/sdk` (Node.js / TypeScript)

Zero-dependency TypeScript & ESM SDK for the ImpulseMail HTTP API and signed webhooks (Node.js 18+).

## Quickstart

```ts
import { ImpulseMail } from "@impulsemail/sdk";

const mail = new ImpulseMail({
  apiKey: process.env.IMPULSEMAIL_API_KEY,
  baseUrl: process.env.IMPULSEMAIL_BASE_URL ?? "https://mail.example.com",
});

const sent = await mail.emails.send({
  from: "Acme <hello@example.com>",
  to: "user@example.org",
  subject: "Welcome aboard",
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
