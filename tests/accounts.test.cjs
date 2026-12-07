const assert = require("node:assert/strict");
const { scryptSync, randomBytes } = require("node:crypto");
const { test } = require("node:test");
const { parseContact, parseCredentials, parseRegistration } = require("../dist/services/account-input.js");
const { hashPassword, needsPasswordRehash, verifyPassword } = require("../dist/services/passwords.js");
const { createEmailService, createMockEmailTransport } = require("../dist/services/email.js");

test("registration validates and normalizes app credentials", () => {
  assert.deepEqual(parseRegistration({
    username: "Horizon_User", email: " PERSON@example.test ", password: "a secure password"
  }), {
    username: "horizon_user", email: "person@example.test", password: "a secure password"
  });
  assert.equal(parseRegistration({
    username: "horizon", email: "person@example.test", password: "short"
  }), undefined);
  assert.equal(parseRegistration({
    username: "bad name", email: "person@example.test", password: "a secure password"
  }), undefined);
});

test("login validation keeps passwords unchanged", () => {
  assert.deepEqual(parseCredentials({ email: " PERSON@example.test ", password: "  unchanged  " }), {
    email: "person@example.test", password: "  unchanged  "
  });
  assert.equal(parseCredentials({ email: "not-an-email", password: "anything" }), undefined);
});

test("contact updates accept only bounded address and phone strings", () => {
  assert.deepEqual(parseContact({ address: "  42 Rue Test  ", phone: "+33 1 23 45 67 89" }), {
    address: "42 Rue Test", phone: "+33 1 23 45 67 89"
  });
  assert.deepEqual(parseContact({ address: "", phone: "" }), { address: null, phone: null });
  assert.equal(parseContact({ address: "valid", phone: "call me" }), undefined);
});

test("password hashes use a unique salt and verify without storing plaintext", async () => {
  const first = await hashPassword("a secure password");
  const second = await hashPassword("a secure password");
  assert.equal(first.salt.length, 16);
  assert.match(first.hash.toString(), /^\$argon2id\$/);
  assert.notDeepEqual(first.salt, second.salt);
  assert.notDeepEqual(first.hash, second.hash);
  assert.equal(needsPasswordRehash(first.hash), false);
  assert.equal(await verifyPassword("a secure password", first.salt, first.hash), true);
  assert.equal(await verifyPassword("another password", first.salt, first.hash), false);
});

test("legacy scrypt hashes can be verified and marked for upgrade", async () => {
  const salt = randomBytes(16);
  const hash = scryptSync("legacy password", salt, 64, {
    N: 16384, r: 8, p: 1, maxmem: 32 * 1024 * 1024
  });
  assert.equal(await verifyPassword("legacy password", salt, hash), true);
  assert.equal(needsPasswordRehash(hash), true);
});

test("email templates support English, French, and Arabic on the trusted origin", async () => {
  const transport = createMockEmailTransport();
  const email = createEmailService(transport, "https://frontend.example.test");
  await email.sendVerification("student@example.test", "a".repeat(64), "en");
  await email.sendPasswordReset("student@example.test", "b".repeat(64), "fr");
  await email.sendVerification("student@example.test", "c".repeat(64), "ar");
  assert.equal(transport.messages.length, 3);
  assert.match(transport.messages[0].text, /^Open 42 Horizon/);
  assert.match(transport.messages[1].subject, /Réinitialisez/);
  assert.match(transport.messages[2].html, /lang="ar" dir="rtl"/);
  for (const mail of transport.messages) {
    assert.match(mail.text, /^https:\/\/frontend\.example\.test\/#/m);
    assert.doesNotMatch(mail.text, /https:\/\/attacker\.test/);
  }
});
