import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

const request = (path, init = {}) => new Request(`https://mark-ai-agent.test${path}`, init);

test("health endpoint reports MARK AI online", async () => {
  const response = await worker.fetch(request("/health"), {});
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: "online", agent: "MARK AI" });
});

test("home page serves the chat interface", async () => {
  const response = await worker.fetch(request("/"), {});
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") || "", /text\/html/i);
  const html = await response.text();
  assert.match(html, /MARK AI/);
  assert.match(html, /api\/chat/);
  assert.match(response.headers.get("content-security-policy") || "", /default-src 'self'/);
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.equal(response.headers.get("x-frame-options"), "DENY");
  assert.equal(response.headers.get("referrer-policy"), "no-referrer");
  assert.match(response.headers.get("permissions-policy") || "", /camera=\(\)/);
});

test("unknown routes return 404", async () => {
  const response = await worker.fetch(request("/not-a-real-route"), {});
  assert.equal(response.status, 404);
});

test("chat fails closed when the OpenRouter secret is missing", async () => {
  const response = await worker.fetch(request("/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: "Hello" }] }] })
  }), {});
  assert.equal(response.status, 500);
  assert.match((await response.json()).error, /OPENROUTER_API_KEY secret is missing/);
});

test("task endpoint rejects requests without the private memory key", async () => {
  const response = await worker.fetch(request("/api/tasks"), {});
  assert.equal(response.status, 401);
});


test("private memories reject requests without the access key", async () => {
  const response = await worker.fetch(request("/api/memory"), {});
  assert.equal(response.status, 401);
});

test("GitHub change approval rejects requests without the access key", async () => {
  const response = await worker.fetch(request("/api/changes/approve", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ id: "00000000-0000-4000-8000-000000000000" })
  }), {});
  assert.equal(response.status, 401);
});

test("chat rejects an empty conversation before calling the AI provider", async () => {
  const response = await worker.fetch(request("/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ contents: [] })
  }), { OPENROUTER_API_KEY: "test-key" });
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /Please enter a message/);
});

test("chat rejects malformed JSON with a controlled error response", async () => {
  const response = await worker.fetch(request("/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{not-json"
  }), { OPENROUTER_API_KEY: "test-key" });
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /Unable to process the request/);
});
