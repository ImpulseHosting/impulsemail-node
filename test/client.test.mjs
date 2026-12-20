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

  it("refuses HTTP redirects and sends SDK v0.1.2 User-Agent", async () => {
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
    assert.equal(capturedInit.headers["User-Agent"], "impulsemail-node/0.1.2");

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
});
