const assert = require("node:assert/strict");
const test = require("node:test");
const { createResendTransport } = require("../dist/services/email");

test("Resend retries transient errors with one idempotency key", async () => {
  const calls = [];
  const client = { emails: { send: async (mail, options) => {
    calls.push({ mail, options });
    return calls.length === 1
      ? { data: null, error: { statusCode: 503 }, headers: { "retry-after": "0" } }
      : { data: { id: "email-id" }, error: null, headers: {} };
  } } };
  const transport = createResendTransport("test-key", "Horizon <accounts@example.test>", client);

  await transport.send({ to: "student@example.test", subject: "Verify", text: "Link", html: "<p>Link</p>" });

  assert.equal(calls.length, 2);
  assert.equal(calls[0].options.idempotencyKey, calls[1].options.idempotencyKey);
  assert.match(calls[0].options.idempotencyKey, /^[0-9a-f-]{36}$/);
  assert.equal(calls[0].mail.from, "Horizon <accounts@example.test>");
  assert.equal(calls[0].mail.to, "student@example.test");
  assert.ok(calls[0].options.signal instanceof AbortSignal);
});

test("Resend does not retry permanent client errors or expose provider details", async () => {
  let calls = 0;
  const client = { emails: { send: async () => {
    calls += 1;
    return { data: null, error: { statusCode: 422, message: "private provider detail" }, headers: {} };
  } } };
  const transport = createResendTransport("test-key", "Horizon <accounts@example.test>", client);

  await assert.rejects(transport.send({ to: "student@example.test", subject: "Verify", text: "Link", html: "Link" }),
    error => error.message === "Email delivery failed" && !error.message.includes("private"));
  assert.equal(calls, 1);
});
