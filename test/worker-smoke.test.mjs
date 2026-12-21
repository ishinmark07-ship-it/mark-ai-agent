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
});

test("unknown routes return 404", async () => {
  const response = await worker.fetch(request("/not-a-real-route"), {});
  assert.equal(response.status, 404);
});

test("chat fails closed when the Gemini secret is missing", async () => {
  const response = await worker.fetch(request("/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: "Hello" }] }] })
  }), {});
  assert.equal(response.status, 500);
  assert.match((await response.json()).error, /GEMINI_API_KEY secret is missing/);
});

test("task endpoint rejects requests without the private memory key", async () => {
  const response = await worker.fetch(request("/api/tasks"), {});
  assert.equal(response.status, 401);
});
