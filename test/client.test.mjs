import assert from "node:assert/strict";
import http from "node:http";
import { after, before, describe, it } from "node:test";
import {
  ImpulseMail,
  ImpulseMailError,
  signWebhook,
  verifyWebhook,
  verifyWebhookHeaders,
} from "../dist/index.js";

describe("@impulsemail/sdk", () => {
  let server;
  let baseUrl;
  let lastRequest = null;
  let nextResponse = null;

  before(async () => {
    server = http.createServer((req, res) => {
      const chunks = [];
      req.on("data", (c) => chunks.push(c));
      req.on("end", () => {
        const rawBody = Buffer.concat(chunks).toString("utf8");
        let parsedBody = null;
        if (rawBody) {
          try {
            parsedBody = JSON.parse(rawBody);
          } catch {
            parsedBody = rawBody;
          }
        }
        lastRequest = {
          method: req.method,
          url: req.url,
          headers: req.headers,
          rawBody,
          body: parsedBody,
        };

        if (nextResponse) {
          const custom = nextResponse;
          nextResponse = null;
          const finish = () => {
            res.writeHead(custom.status, custom.headers ?? { "Content-Type": "application/json" });
            res.end(typeof custom.body === "string" ? custom.body : JSON.stringify(custom.body));
          };
          if (custom.delayMs) {
            setTimeout(finish, custom.delayMs);
          } else {
            finish();
          }
          return;
        }

        const sendJson = (status, body, extraHeaders = {}) => {
          res.writeHead(status, { "Content-Type": "application/json", ...extraHeaders });
          res.end(JSON.stringify(body));
        };

        if (req.method === "POST" && req.url === "/v1/send") {
          return sendJson(202, {
            message_uid: "m_01abc123",
            accepted: 1,
            suppressed: [],
          });
        }
        if (req.method === "POST" && req.url === "/v1/send/batch") {
          return sendJson(202, {
            results: [
              { index: 0, status: 202, message_uid: "m_b1", accepted: 1, suppressed: [] },
              { index: 1, status: 202, message_uid: "m_b2", accepted: 1, suppressed: [] },
            ],
            accepted: 2,
            failed: 0,
          });
        }
        if (req.method === "GET" && req.url === "/v1/messages/m_01abc123") {
          return sendJson(200, {
            message_uid: "m_01abc123",
            events: [{ type: "accepted", ts: "2026-12-06T12:00:00Z", recipient: "u@example.org", smtp_code: 250 }],
          });
        }
        if (req.method === "DELETE" && req.url === "/v1/messages/m_01abc123/schedule") {
          return sendJson(200, { message_uid: "m_01abc123", status: "cancelled" });
        }
        if (req.method === "POST" && req.url === "/v1/messages/m_01abc123/resend") {
          return sendJson(202, {
            message_uid: "m_02new999",
            resent_from: "m_01abc123",
            accepted: 1,
            suppressed: [],
          });
        }
        if (req.method === "GET" && req.url === "/v1/templates") {
          return sendJson(200, {
            templates: [{ slug: "welcome", name: "Welcome", subject: "Hi {{name}}", updated_at: "2026-12-06T00:00:00Z" }],
            total: 1,
          });
        }
        if (req.method === "GET" && req.url === "/v1/templates/welcome") {
          return sendJson(200, {
            slug: "welcome",
            name: "Welcome",
            subject: "Hi {{name}}",
            html: "<p>Hello {{name}}</p>",
            text: "Hello {{name}}",
            updated_at: "2026-12-06T00:00:00Z",
          });
        }
        if (req.method === "POST" && req.url === "/v1/templates") {
          return sendJson(201, {
            slug: parsedBody.slug,
            name: parsedBody.name ?? parsedBody.slug,
            subject: parsedBody.subject ?? "",
            html: parsedBody.html ?? "",
            text: parsedBody.text ?? "",
            updated_at: "2026-12-06T00:00:00Z",
          });
        }
        if (req.method === "DELETE" && req.url === "/v1/templates/welcome") {
          return sendJson(200, { slug: "welcome", deleted: true });
        }
        if (req.method === "GET" && req.url === "/v1/domains") {
          return sendJson(200, {
            domains: [{ domain: "example.com", status: "verified", verified: true }],
            total: 1,
          });
        }
        if (req.method === "POST" && req.url === "/v1/domains") {
          return sendJson(201, { domain: parsedBody.domain, list_unsub_mode: parsedBody.list_unsub_mode ?? "off", verified: false });
        }
        if (req.method === "GET" && req.url === "/v1/domains/example.com") {
          return sendJson(200, { domain: "example.com", status: "verified", verified: true });
        }
        if (req.method === "PATCH" && req.url === "/v1/domains/example.com") {
          return sendJson(200, { domain: "example.com", ...parsedBody });
        }
        if (req.method === "DELETE" && req.url === "/v1/domains/example.com") {
          return sendJson(200, { domain: "example.com", deleted: true });
        }
        if (req.method === "POST" && req.url === "/v1/domains/example.com/verify") {
          return sendJson(200, { domain: "example.com", verified: true });
        }
        if (req.method === "GET" && req.url === "/v1/domains/example.com/audit") {
          return sendJson(200, { domain: "example.com", audit: { score: 95 } });
        }
        if (req.method === "GET" && req.url === "/v1/domains/example.com/bimi") {
          return sendJson(200, { domain: "example.com", enabled: true, svg_url: "https://example.com/logo.svg" });
        }
        if (req.method === "DELETE" && req.url === "/v1/domains/example.com/bimi") {
          return sendJson(200, { domain: "example.com", deleted: true });
        }
        if (req.method === "GET" && req.url === "/v1/webhooks") {
          return sendJson(200, { webhooks: [{ id: 7, url: "https://hooks.example.com/ev", events: ["delivered"] }], total: 1 });
        }
        if (req.method === "POST" && req.url === "/v1/webhooks") {
          return sendJson(201, { id: 7, url: parsedBody.url, events: parsedBody.events ?? [], secret: "whsec_new" });
        }
        if (req.method === "GET" && req.url === "/v1/webhooks/7") {
          return sendJson(200, { id: 7, url: "https://hooks.example.com/ev", events: ["delivered"] });
        }
        if (req.method === "PATCH" && req.url === "/v1/webhooks/7") {
          return sendJson(200, { id: 7, ...parsedBody });
        }
        if (req.method === "DELETE" && req.url === "/v1/webhooks/7") {
          return sendJson(200, { id: 7, deleted: true });
        }
        if (req.method === "POST" && req.url === "/v1/webhooks/7/test") {
          return sendJson(200, { id: 7, delivered: true, status_code: 200 });
        }
        if (req.method === "GET" && req.url.startsWith("/v1/webhooks/7/deliveries")) {
          return sendJson(200, { deliveries: [{ id: 91, webhook_id: 7, event_type: "delivered", status_code: 200, ok: true }], total: 1 });
        }
        if (req.method === "POST" && req.url === "/v1/webhooks/deliveries/91/replay") {
          return sendJson(200, { ok: true, delivered: true, status_code: 200, delivery_id: 92 });
        }
        if (req.method === "POST" && req.url === "/v1/webhooks/7/replay-event") {
          return sendJson(200, { ok: true, delivered: true, status_code: 200 });
        }
        if (req.method === "GET" && req.url.startsWith("/v1/events")) {
          return sendJson(200, { events: [{ event_uid: "ev_1", type: "bounced" }], cursor: 0 });
        }
        if (req.method === "GET" && req.url.startsWith("/v1/suppressions")) {
          return sendJson(200, { suppressions: [{ email: "bad@example.org", reason: "manual" }], total: 1 });
        }
        if (req.method === "POST" && req.url === "/v1/suppressions") {
          return sendJson(201, { email: parsedBody.email, reason: parsedBody.reason, suppressed: true });
        }
        if (req.method === "DELETE" && req.url === "/v1/suppressions/bad%40example.org") {
          return sendJson(200, { email: "bad@example.org", deleted: true });
        }
        if (req.method === "GET" && req.url.startsWith("/v1/dmarc/reports")) {
          return sendJson(200, { total_reports: 3, summary: { pass_rate: 99.5 } });
        }
        if (req.method === "GET" && req.url === "/v1/settings/tracking") {
          return sendJson(200, { track_opens: true, track_clicks: false, tracking_domain: "track.example.com" });
        }
        if (req.method === "PATCH" && req.url === "/v1/settings/tracking") {
          return sendJson(200, { track_opens: parsedBody.track_opens ?? true, track_clicks: parsedBody.track_clicks ?? true, tracking_domain: parsedBody.tracking_domain ?? null });
        }
        if (req.method === "GET" && req.url.startsWith("/v1/reports/summary")) {
          return sendJson(200, { days: 30, totals: { accepted: 100, delivered: 98 } });
        }
        if (req.method === "GET" && req.url.startsWith("/v1/reports/charts")) {
          return sendJson(200, { days: 7, series: [{ date: "2026-12-20", delivered: 42 }] });
        }
        if (req.method === "POST" && req.url === "/v1/testing/audit") {
          return sendJson(200, { domain: parsedBody.domain, score: 92 });
        }
        if (req.method === "GET" && req.url === "/v1/credentials") {
          return sendJson(200, { credentials: [{ id: 12, kind: "api", scope: "full", label: "CI" }], total: 1 });
        }
        if (req.method === "POST" && req.url === "/v1/credentials") {
          return sendJson(201, { id: 13, ...parsedBody, secret: "imk_new_secret" });
        }
        if (req.method === "DELETE" && req.url === "/v1/credentials/13") {
          return sendJson(200, { id: 13, revoked: true });
        }
        if (req.method === "GET" && req.url === "/v1/inbound") {
          return sendJson(200, { routes: [{ domain: "example.com", webhook_url: "https://hooks.example.com/in", enabled: true }], total: 1 });
        }
        if (req.method === "PUT" && req.url === "/v1/inbound/example.com") {
          return sendJson(200, { domain: "example.com", webhook_url: parsedBody.webhook_url, enabled: parsedBody.enabled ?? true });
        }
        if (req.method === "DELETE" && req.url === "/v1/inbound/example.com") {
          return sendJson(200, { domain: "example.com", deleted: true });
        }
        if (req.method === "GET" && req.url === "/v1/team") {
          return sendJson(200, { members: [{ id: 5, email: "dev@example.com", role: "developer" }], total: 1 });
        }
        if (req.method === "POST" && req.url === "/v1/team") {
          return sendJson(201, { id: 6, email: parsedBody.email, role: parsedBody.role, display_name: parsedBody.display_name });
        }
        if (req.method === "PATCH" && req.url === "/v1/team/6") {
          return sendJson(200, { id: 6, email: "new@example.com", role: parsedBody.role });
        }
        if (req.method === "DELETE" && req.url === "/v1/team/6") {
          return sendJson(200, { id: 6, removed: true });
        }
        if (req.method === "GET" && req.url === "/healthz") {
          return sendJson(200, { ok: true, status: "healthy" });
        }

        return sendJson(404, { error: "not_found" });
      });
    });

    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address();
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  it("validates constructor config and supports positional, options, env, and /v1 baseUrl normalization", async () => {
    const prevKey = process.env.IMPULSEMAIL_API_KEY;
    const prevUrl = process.env.IMPULSEMAIL_BASE_URL;
    delete process.env.IMPULSEMAIL_API_KEY;
    delete process.env.IMPULSEMAIL_BASE_URL;
    try {
      assert.throws(() => new ImpulseMail({ baseUrl }), /API key is required/);
      let capturedUrl = "";
      const defaultClient = new ImpulseMail({
        apiKey: "imk_default_url",
        fetch: async (url) => {
          capturedUrl = String(url);
          return new Response(JSON.stringify({ domains: [], total: 0 }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        },
      });
      await defaultClient.domains.list();
      assert.equal(capturedUrl, "https://api.impulsemail.io/v1/domains");

      process.env.IMPULSEMAIL_API_KEY = "imk_env";
      process.env.IMPULSEMAIL_BASE_URL = `${baseUrl}/v1/`;
      const envClient = new ImpulseMail({});
      const doms = await envClient.domains.list();
      assert.equal(doms.domains.length, 1);
      assert.equal(lastRequest.url, "/v1/domains");
      assert.equal(lastRequest.headers.authorization, "Bearer imk_env");

      const posClient = new ImpulseMail("imk_pos", baseUrl);
      await posClient.domains.list();
      assert.equal(lastRequest.headers.authorization, "Bearer imk_pos");
    } finally {
      if (prevKey !== undefined) process.env.IMPULSEMAIL_API_KEY = prevKey;
      else delete process.env.IMPULSEMAIL_API_KEY;
      if (prevUrl !== undefined) process.env.IMPULSEMAIL_BASE_URL = prevUrl;
      else delete process.env.IMPULSEMAIL_BASE_URL;
    }
  });

  it("sends an email with full fields, map tags, and Idempotency-Key header", async () => {
    const client = new ImpulseMail({ apiKey: "imk_live_123", baseUrl });
    const res = await client.emails.send({
      from: "Acme <hello@example.com>",
      to: ["a@example.org", "b@example.org"],
      cc: "cc@example.org",
      bcc: ["bcc@example.org"],
      reply_to: "reply@example.com",
      subject: "Order #42",
      html: "<p>Receipt</p>",
      text: "Receipt",
      headers: { "X-Order-Id": "42" },
      attachments: [
        { filename: "invoice.txt", content: Buffer.from("paid").toString("base64"), content_type: "text/plain" },
      ],
      tags: { campaign: "receipt", env: "prod" },
      stream: "transactional",
      send_at: "2026-12-07T12:00:00Z",
      template_id: "receipt",
      template_vars: { order: "42" },
      idempotency_key: "order-42-receipt",
    });

    assert.equal(res.message_uid, "m_01abc123");
    assert.equal(lastRequest.method, "POST");
    assert.equal(lastRequest.url, "/v1/send");
    assert.equal(lastRequest.headers.authorization, "Bearer imk_live_123");
    assert.equal(lastRequest.headers["idempotency-key"], "order-42-receipt");
    assert.equal("idempotency_key" in lastRequest.body, false);
    assert.deepEqual(lastRequest.body.tags, [
      { name: "campaign", value: "receipt" },
      { name: "env", value: "prod" },
    ]);
    assert.equal(lastRequest.body.template_id, "receipt");
    assert.deepEqual(lastRequest.body.template_vars, { order: "42" });
  });

  it("preserves array-style tags [{name, value}]", async () => {
    const client = new ImpulseMail("imk_live_123", baseUrl);
    await client.emails.send({
      from: "hello@example.com",
      to: "u@example.org",
      subject: "Hi",
      text: "Hello",
      tags: [{ name: "category", value: "welcome" }],
    });
    assert.deepEqual(lastRequest.body.tags, [{ name: "category", value: "welcome" }]);
    assert.equal(lastRequest.headers["idempotency-key"], undefined);
  });

  it("sends batch emails with per-message and batch-level idempotency keys", async () => {
    const client = new ImpulseMail("imk_live_123", baseUrl);
    const res = await client.emails.batch(
      [
        {
          from: "hello@example.com",
          to: "one@example.org",
          subject: "One",
          text: "1",
          tags: { batch: "a" },
          idempotency_key: "item-1",
        },
        {
          from: "hello@example.com",
          to: "two@example.org",
          subject: "Two",
          text: "2",
        },
      ],
      "batch-001",
    );

    assert.equal(res.accepted, 2);
    assert.equal(res.failed, 0);
    assert.equal(lastRequest.url, "/v1/send/batch");
    assert.equal(lastRequest.headers["idempotency-key"], "batch-001");
    assert.equal(lastRequest.body.messages.length, 2);
    assert.equal(lastRequest.body.messages[0].idempotency_key, "item-1");
    assert.deepEqual(lastRequest.body.messages[0].tags, [{ name: "batch", value: "a" }]);
  });

  it("gets, cancels, and resends a message", async () => {
    const client = new ImpulseMail("imk_live_123", baseUrl);

    const msg = await client.emails.get("m_01abc123");
    assert.equal(msg.message_uid, "m_01abc123");
    assert.equal(msg.events[0].type, "accepted");
    assert.equal(lastRequest.method, "GET");

    const cancelled = await client.emails.cancel("m_01abc123");
    assert.equal(cancelled.status, "cancelled");
    assert.equal(lastRequest.method, "DELETE");
    assert.equal(lastRequest.url, "/v1/messages/m_01abc123/schedule");

    const resent = await client.emails.resend("m_01abc123");
    assert.equal(resent.message_uid, "m_02new999");
    assert.equal(resent.resent_from, "m_01abc123");
  });

  it("supports templates CRUD (list, get, save, delete) and domains.list", async () => {
    const client = new ImpulseMail("imk_live_123", baseUrl);

    const listed = await client.templates.list();
    assert.equal(listed.total, 1);
    assert.equal(listed.templates[0].slug, "welcome");

    const fetched = await client.templates.get("welcome");
    assert.equal(fetched.html, "<p>Hello {{name}}</p>");

    const saved = await client.templates.save("welcome", {
      name: "Welcome Email",
      subject: "Hi {{name}}",
      html: "<h1>Hi {{name}}</h1>",
      text: "Hi {{name}}",
    });
    assert.equal(lastRequest.method, "POST");
    assert.equal(lastRequest.url, "/v1/templates");
    assert.equal(lastRequest.body.slug, "welcome");
    assert.equal(saved.slug, "welcome");

    const deleted = await client.templates.delete("welcome");
    assert.equal(lastRequest.method, "DELETE");
    assert.equal(lastRequest.url, "/v1/templates/welcome");
    assert.equal(deleted.deleted, true);

    const doms = await client.domains.list();
    assert.equal(doms.domains[0].domain, "example.com");
    assert.equal(doms.domains[0].verified, true);
  });

  it("raises structured ImpulseMailError on HTTP errors and timeouts", async () => {
    const client = new ImpulseMail({ apiKey: "imk_bad", baseUrl, timeoutMs: 80 });

    nextResponse = {
      status: 429,
      headers: { "Content-Type": "application/json", "Retry-After": "60" },
      body: { error: "hourly_burst_exceeded", detail: "slow down" },
    };
    await assert.rejects(
      () => client.emails.send({ from: "a@example.com", to: "b@example.org", subject: "s", text: "t" }),
      (err) => {
        assert(err instanceof ImpulseMailError);
        assert.equal(err.status, 429);
        assert.equal(err.code, "hourly_burst_exceeded");
        assert.equal(err.detail, "slow down");
        assert.equal(err.retryAfter, 60);
        return true;
      },
    );

    nextResponse = {
      status: 502,
      headers: { "Content-Type": "text/plain" },
      body: "Bad Gateway",
    };
    await assert.rejects(
      () => client.domains.list(),
      (err) => {
        assert(err instanceof ImpulseMailError);
        assert.equal(err.status, 502);
        assert.equal(err.code, "http_502");
        assert.equal(err.detail, "Bad Gateway");
        return true;
      },
    );

    nextResponse = {
      status: 200,
      delayMs: 250,
      body: { domains: [] },
    };
    await assert.rejects(
      () => client.domains.list(),
      (err) => {
        assert(err instanceof ImpulseMailError);
        assert.equal(err.code, "timeout");
        return true;
      },
    );
  });

  it("verifies webhook HMAC signatures with replay protection", () => {
    const secret = "whsec_test_secret_123";
    const rawBody = JSON.stringify({ event_uid: "ev_1", type: "delivered", message_uid: "m_1" });
    const now = 1765000000;
    const sig = signWebhook(rawBody, now, secret);

    assert.match(sig, /^sha256=[0-9a-f]{64}$/);
    assert.equal(verifyWebhook(rawBody, String(now), sig, secret, { toleranceSeconds: 300, nowSeconds: now + 10 }), true);
    assert.equal(
      verifyWebhook(Buffer.from(rawBody, "utf8"), now, sig, secret, { toleranceSeconds: 300, nowSeconds: now }),
      true,
    );

    // Bad signature
    assert.equal(
      verifyWebhook(rawBody, now, "sha256=" + "0".repeat(64), secret, { toleranceSeconds: 300, nowSeconds: now }),
      false,
    );
    // Tampered body
    assert.equal(
      verifyWebhook(rawBody + " ", now, sig, secret, { toleranceSeconds: 300, nowSeconds: now }),
      false,
    );
    // Expired timestamp
    assert.equal(
      verifyWebhook(rawBody, now, sig, secret, { toleranceSeconds: 300, nowSeconds: now + 301 }),
      false,
    );
    // Future timestamp beyond tolerance
    assert.equal(
      verifyWebhook(rawBody, now, sig, secret, { toleranceSeconds: 300, nowSeconds: now - 301 }),
      false,
    );
    // Invalid timestamp / empty secret
    assert.equal(verifyWebhook(rawBody, "not-a-ts", sig, secret), false);
    assert.equal(verifyWebhook(rawBody, now, sig, ""), false);

    // Header helper (case-insensitive)
    assert.equal(
      verifyWebhookHeaders(
        rawBody,
        { "X-Impulse-Timestamp": String(now), "x-impulse-signature": sig },
        secret,
        { toleranceSeconds: 300, nowSeconds: now + 5 },
      ),
      true,
    );

    // Instance helper & leading/trailing whitespace on signature header
    const client = new ImpulseMail("imk_test", baseUrl);
    assert.equal(client.webhooks.verify(rawBody, now, sig, secret, { toleranceSeconds: 300, nowSeconds: now }), true);
    assert.equal(verifyWebhook(rawBody, now, `  ${sig}  `, secret, { toleranceSeconds: 300, nowSeconds: now }), true);
    assert.equal(verifyWebhook(rawBody, now, sig, secret, { toleranceSeconds: 0, nowSeconds: now }), false);
  });

  it("refuses HTTP redirects and sends SDK v0.2.0 User-Agent", async () => {
    let capturedInit = null;
    const mockClient = new ImpulseMail({
      apiKey: "imk_test",
      baseUrl: "https://api.example.test",
      fetch: async (_url, init) => {
        capturedInit = init;
        return new Response(JSON.stringify({ domains: [], total: 0 }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      },
    });
    await mockClient.domains.list();
    assert.equal(capturedInit.redirect, "error");
    assert.equal(capturedInit.headers["User-Agent"], "impulsemail-node/0.2.0");

    const client = new ImpulseMail("imk_test", baseUrl);
    nextResponse = {
      status: 302,
      headers: { Location: "https://attacker.example/steal" },
      body: "",
    };
    await assert.rejects(
      () => client.domains.list(),
      (err) => err instanceof ImpulseMailError && err.code === "network_error",
    );
  });

  it("supports full v1.1 API parity across domains, webhooks, events, suppressions, dmarc, settings, reports, testing, credentials, inbound, team, and health", async () => {
    const client = new ImpulseMail("imk_full_parity", baseUrl);

    // Domains full CRUD + verify + audit + BIMI
    const createdDom = await client.domains.create("Example.COM.", "oneclick");
    assert.equal(lastRequest.method, "POST");
    assert.equal(lastRequest.url, "/v1/domains");
    assert.deepEqual(lastRequest.body, { domain: "example.com", list_unsub_mode: "oneclick" });
    assert.equal(createdDom.domain, "example.com");

    const gotDom = await client.domains.get("example.com");
    assert.equal(lastRequest.method, "GET");
    assert.equal(lastRequest.url, "/v1/domains/example.com");
    assert.equal(gotDom.verified, true);

    const updDom = await client.domains.update("example.com", { list_unsub_mode: "mailto", is_default: true });
    assert.equal(lastRequest.method, "PATCH");
    assert.equal(lastRequest.url, "/v1/domains/example.com");
    assert.deepEqual(lastRequest.body, { list_unsub_mode: "mailto", is_default: true });
    assert.equal(updDom.is_default, true);

    const verDom = await client.domains.verify("example.com");
    assert.equal(lastRequest.method, "POST");
    assert.equal(lastRequest.url, "/v1/domains/example.com/verify");
    assert.equal(verDom.verified, true);

    const audDom = await client.domains.audit("example.com");
    assert.equal(lastRequest.method, "GET");
    assert.equal(lastRequest.url, "/v1/domains/example.com/audit");
    assert.equal(audDom.audit.score, 95);

    const bimi = await client.domains.bimiGet("example.com");
    assert.equal(lastRequest.method, "GET");
    assert.equal(lastRequest.url, "/v1/domains/example.com/bimi");
    assert.equal(bimi.enabled, true);

    const bimiDel = await client.domains.bimiDelete("example.com");
    assert.equal(lastRequest.method, "DELETE");
    assert.equal(lastRequest.url, "/v1/domains/example.com/bimi");
    assert.equal(bimiDel.deleted, true);

    const delDom = await client.domains.delete("example.com");
    assert.equal(lastRequest.method, "DELETE");
    assert.equal(lastRequest.url, "/v1/domains/example.com");
    assert.equal(delDom.deleted, true);

    // Webhooks CRUD + test + deliveries + replay
    const whList = await client.webhooks.list();
    assert.equal(lastRequest.url, "/v1/webhooks");
    assert.equal(whList.webhooks.length, 1);

    const whNew = await client.webhooks.create("https://hooks.example.com/ev", ["delivered", "bounced"]);
    assert.equal(lastRequest.method, "POST");
    assert.deepEqual(lastRequest.body, { url: "https://hooks.example.com/ev", events: ["delivered", "bounced"] });
    assert.equal(whNew.secret, "whsec_new");

    const whGet = await client.webhooks.get(7);
    assert.equal(lastRequest.url, "/v1/webhooks/7");
    assert.equal(whGet.id, 7);

    const whUpd = await client.webhooks.update(7, { events: ["bounced"] });
    assert.equal(lastRequest.method, "PATCH");
    assert.equal(lastRequest.url, "/v1/webhooks/7");
    assert.deepEqual(lastRequest.body, { events: ["bounced"] });
    assert.deepEqual(whUpd.events, ["bounced"]);

    const whTest = await client.webhooks.test(7, "delivered");
    assert.equal(lastRequest.method, "POST");
    assert.equal(lastRequest.url, "/v1/webhooks/7/test");
    assert.deepEqual(lastRequest.body, { event_type: "delivered" });
    assert.equal(whTest.delivered, true);

    const whDels = await client.webhooks.listDeliveries(7, 25);
    assert.equal(lastRequest.method, "GET");
    assert.equal(lastRequest.url, "/v1/webhooks/7/deliveries?limit=25");
    assert.equal(whDels.deliveries[0].id, 91);

    const whRepDel = await client.webhooks.replayDelivery(91);
    assert.equal(lastRequest.method, "POST");
    assert.equal(lastRequest.url, "/v1/webhooks/deliveries/91/replay");
    assert.equal(whRepDel.delivery_id, 92);

    const whRepEv = await client.webhooks.replayEvent(7, "ev_1");
    assert.equal(lastRequest.method, "POST");
    assert.equal(lastRequest.url, "/v1/webhooks/7/replay-event");
    assert.deepEqual(lastRequest.body, { event_uid: "ev_1" });
    assert.equal(whRepEv.ok, true);

    const whDel = await client.webhooks.delete(7);
    assert.equal(lastRequest.method, "DELETE");
    assert.equal(lastRequest.url, "/v1/webhooks/7");
    assert.equal(whDel.deleted, true);

    // Events
    const evs = await client.events.list({
      type: "bounced",
      domain: "example.com",
      recipient: "bad@example.org",
      message_uid: "m_1",
      tag: "campaign:promo",
      limit: 50,
      cursor: 10,
    });
    assert.equal(lastRequest.method, "GET");
    assert.equal(
      lastRequest.url,
      "/v1/events?type=bounced&domain=example.com&recipient=bad%40example.org&message_uid=m_1&tag=campaign%3Apromo&limit=50&cursor=10",
    );
    assert.equal(evs.events.length, 1);

    // Suppressions
    const sups = await client.suppressions.list({ search: "bad@", limit: 20, cursor: 0 });
    assert.equal(lastRequest.url, "/v1/suppressions?search=bad%40&limit=20&cursor=0");
    assert.equal(sups.suppressions.length, 1);

    const supAdd = await client.suppressions.add("bad@example.org", "manual");
    assert.equal(lastRequest.method, "POST");
    assert.deepEqual(lastRequest.body, { email: "bad@example.org", reason: "manual" });
    assert.equal(supAdd.suppressed, true);

    const supRem = await client.suppressions.remove("bad@example.org");
    assert.equal(lastRequest.method, "DELETE");
    assert.equal(lastRequest.url, "/v1/suppressions/bad%40example.org");
    assert.equal(supRem.deleted, true);

    // DMARC
    const dmarc = await client.dmarc.reports({ domain: "example.com", days: 14, limit: 30 });
    assert.equal(lastRequest.url, "/v1/dmarc/reports?domain=example.com&days=14&limit=30");
    assert.equal(dmarc.total_reports, 3);

    // Settings
    const trkGet = await client.settings.getTracking();
    assert.equal(lastRequest.url, "/v1/settings/tracking");
    assert.equal(trkGet.track_opens, true);

    const trkUpd = await client.settings.updateTracking({ track_opens: false, track_clicks: true, tracking_domain: "t.example.com" });
    assert.equal(lastRequest.method, "PATCH");
    assert.deepEqual(lastRequest.body, { track_opens: false, track_clicks: true, tracking_domain: "t.example.com" });
    assert.equal(trkUpd.track_opens, false);

    // Reports
    const rSum = await client.reports.summary({ days: 30, domain: "example.com" });
    assert.equal(lastRequest.url, "/v1/reports/summary?days=30&domain=example.com");
    assert.equal(rSum.totals.delivered, 98);

    const rCh = await client.reports.charts({ days: 7, domain: "example.com", tag: "env:prod" });
    assert.equal(lastRequest.url, "/v1/reports/charts?days=7&domain=example.com&tag=env%3Aprod");
    assert.equal(rCh.series[0].delivered, 42);

    // Testing
    const tAud = await client.testing.audit("Example.COM.");
    assert.equal(lastRequest.method, "POST");
    assert.equal(lastRequest.url, "/v1/testing/audit");
    assert.deepEqual(lastRequest.body, { domain: "example.com" });
    assert.equal(tAud.score, 92);

    // Credentials
    const creds = await client.credentials.list();
    assert.equal(lastRequest.url, "/v1/credentials");
    assert.equal(creds.credentials[0].id, 12);

    const credNew = await client.credentials.create({ kind: "api", scope: "send", label: "Worker" });
    assert.equal(lastRequest.method, "POST");
    assert.deepEqual(lastRequest.body, { kind: "api", scope: "send", label: "Worker" });
    assert.equal(credNew.id, 13);

    const credRev = await client.credentials.revoke(13);
    assert.equal(lastRequest.method, "DELETE");
    assert.equal(lastRequest.url, "/v1/credentials/13");
    assert.equal(credRev.revoked, true);

    // Inbound
    const inbList = await client.inbound.list();
    assert.equal(lastRequest.url, "/v1/inbound");
    assert.equal(inbList.routes.length, 1);

    const inbSet = await client.inbound.set("example.com", "https://hooks.example.com/in", true);
    assert.equal(lastRequest.method, "PUT");
    assert.equal(lastRequest.url, "/v1/inbound/example.com");
    assert.deepEqual(lastRequest.body, { webhook_url: "https://hooks.example.com/in", enabled: true });
    assert.equal(inbSet.enabled, true);

    const inbDel = await client.inbound.delete("example.com");
    assert.equal(lastRequest.method, "DELETE");
    assert.equal(lastRequest.url, "/v1/inbound/example.com");
    assert.equal(inbDel.deleted, true);

    // Team
    const teamList = await client.team.list();
    assert.equal(lastRequest.url, "/v1/team");
    assert.equal(teamList.members[0].role, "developer");

    const teamInv = await client.team.invite("new@example.com", "admin", "Ada");
    assert.equal(lastRequest.method, "POST");
    assert.deepEqual(lastRequest.body, { email: "new@example.com", role: "admin", display_name: "Ada" });
    assert.equal(teamInv.id, 6);

    const teamUpd = await client.team.updateRole(6, "viewer");
    assert.equal(lastRequest.method, "PATCH");
    assert.equal(lastRequest.url, "/v1/team/6");
    assert.deepEqual(lastRequest.body, { role: "viewer" });
    assert.equal(teamUpd.role, "viewer");

    const teamRem = await client.team.remove(6);
    assert.equal(lastRequest.method, "DELETE");
    assert.equal(lastRequest.url, "/v1/team/6");
    assert.equal(teamRem.removed, true);

    // Health
    const health = await client.health();
    assert.equal(lastRequest.method, "GET");
    assert.equal(lastRequest.url, "/healthz");
    assert.equal(health.ok, true);
  });

  it("rejects path traversal and invalid dynamic path segments", async () => {
    const client = new ImpulseMail("imk_test", baseUrl);
    await assert.rejects(() => client.domains.get("../etc/passwd"), TypeError);
    await assert.rejects(() => client.domains.bimiGet("evil.com/../../x"), TypeError);
    await assert.rejects(() => client.suppressions.remove("../admin"), TypeError);
    await assert.rejects(() => client.templates.get("foo/bar"), TypeError);
    await assert.rejects(() => client.emails.get("..\\secret"), TypeError);
    await assert.rejects(() => client.webhooks.get("../1"), TypeError);
    await assert.rejects(() => client.webhooks.get(0), TypeError);
    await assert.rejects(() => client.webhooks.replayDelivery(-5), TypeError);
    await assert.rejects(() => client.credentials.revoke("1/2"), TypeError);
    await assert.rejects(() => client.team.remove("0"), TypeError);
    await assert.rejects(() => client.inbound.delete("../bad"), TypeError);
  });
});
