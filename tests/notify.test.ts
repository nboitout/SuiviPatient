import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { NotifyError, sendEmail } from "../lib/notify";

const KEYS = ["NOTIFY_TRANSPORT", "NOTIFY_FROM", "RESEND_API_KEY", "BREVO_API_KEY", "NODE_ENV"];
const env = process.env as Record<string, string | undefined>;
const realFetch = globalThis.fetch;
let saved: Record<string, string | undefined> = {};
let calls: { url: string; init: RequestInit }[] = [];

function respondWith(status: number) {
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    return new Response("{}", { status });
  }) as typeof fetch;
}

const message = { to: "patient@example.org", subject: "Rappel", text: "Lien : https://example.org/s/x" };

beforeEach(() => {
  saved = Object.fromEntries(KEYS.map((key) => [key, env[key]]));
  for (const key of KEYS) delete env[key];
  calls = [];
});

afterEach(() => {
  for (const key of KEYS) {
    if (saved[key] === undefined) delete env[key];
    else env[key] = saved[key];
  }
  globalThis.fetch = realFetch;
});

test("the Resend transport sends a text email with a bearer key and the configured sender", async () => {
  env.NOTIFY_TRANSPORT = "resend";
  env.RESEND_API_KEY = "re_test_key";
  env.NOTIFY_FROM = "Suivi ROP <suivi@example.org>";
  respondWith(200);
  await sendEmail(message);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://api.resend.com/emails");
  const headers = calls[0].init.headers as Record<string, string>;
  assert.equal(headers.authorization, "Bearer re_test_key");
  assert.deepEqual(JSON.parse(String(calls[0].init.body)), {
    from: "Suivi ROP <suivi@example.org>",
    to: ["patient@example.org"],
    subject: "Rappel",
    text: "Lien : https://example.org/s/x",
  });
});

test("the Resend transport fails without a key or when the provider refuses", async () => {
  env.NOTIFY_TRANSPORT = "resend";
  respondWith(200);
  await assert.rejects(sendEmail(message), NotifyError);
  assert.equal(calls.length, 0);
  env.RESEND_API_KEY = "re_test_key";
  respondWith(422);
  await assert.rejects(sendEmail(message), /HTTP 422/);
});

test("the Brevo transport keeps its request format", async () => {
  env.NOTIFY_TRANSPORT = "brevo";
  env.BREVO_API_KEY = "brevo-test-key";
  env.NOTIFY_FROM = "Suivi ROP <suivi@example.org>";
  respondWith(201);
  await sendEmail(message);
  assert.equal(calls[0].url, "https://api.brevo.com/v3/smtp/email");
  assert.equal((calls[0].init.headers as Record<string, string>)["api-key"], "brevo-test-key");
  const body = JSON.parse(String(calls[0].init.body));
  assert.deepEqual(body.sender, { name: "Suivi ROP", email: "suivi@example.org" });
  assert.deepEqual(body.to, [{ email: "patient@example.org" }]);
});

test("the console transport and unknown transports are refused in production", async () => {
  env.NODE_ENV = "production";
  await assert.rejects(sendEmail(message), NotifyError);
  env.NOTIFY_TRANSPORT = "smtp";
  await assert.rejects(sendEmail(message), /inconnu/);
});
