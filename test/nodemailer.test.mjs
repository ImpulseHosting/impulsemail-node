import assert from "node:assert/strict";
import test from "node:test";
import { ImpulseMail, createNodemailerTransport } from "../dist/index.js";

test("createNodemailerTransport sends via POST /v1/send and verifies /healthz", async () => {
  const calls = [];
  const fakeFetch = async (url, init) => {
    calls.push({ url, method: init.method, headers: init.headers, body: init.body ? JSON.parse(init.body) : null });
    if (url.endsWith("/healthz")) {
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    return new Response(
      JSON.stringify({ message_uid: "m_nm_01", accepted: 1, suppressed: [] }),
      { status: 202, headers: { "Content-Type": "application/json" } },
    );
  };

  const client = new ImpulseMail({ apiKey: "imk_nm", baseUrl: "https://api.impulsemail.io", fetch: fakeFetch });
  const transport = createNodemailerTransport({
    client,
    defaultStream: "transactional",
    defaultListUnsubscribe: false,
  });

  const ok = await transport.verify();
  assert.equal(ok, true);
  assert.equal(calls[0].url, "https://api.impulsemail.io/healthz");

  const info = await new Promise((resolve, reject) => {
    transport.send(
      {
        data: {
          from: { name: "Acme", address: "hello@example.com" },
          to: [{ name: "Ada", address: "ada@example.org" }],
          replyTo: "support@example.com",
          subject: "Welcome",
          html: "<p>Hello</p>",
          text: "Hello",
          attachments: [{ filename: "hello.txt", content: Buffer.from("world"), contentType: "text/plain" }],
          tags: { flow: "onboarding" },
          idempotency_key: "nm-1",
        },
      },
      (err, res) => (err ? reject(err) : resolve(res)),
    );
  });

  assert.equal(info.messageId, "m_nm_01");
  assert.equal(info.message_uid, "m_nm_01");
  assert.deepEqual(info.accepted, ["Ada <ada@example.org>"]);
  assert.equal(calls[1].method, "POST");
  assert.equal(calls[1].headers["Idempotency-Key"], "nm-1");
  assert.equal(calls[1].body.from, "Acme <hello@example.com>");
  assert.equal(calls[1].body.stream, "transactional");
  assert.equal(calls[1].body.list_unsubscribe, false);
  assert.equal(calls[1].body.attachments[0].content, Buffer.from("world").toString("base64"));
});
