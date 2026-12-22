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
  assert.match(html, /grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/);
  assert.match(html, /min-height:44px/);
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

test("chat enters Standalone Mode when no AI provider secrets are configured", async () => {
  const response = await worker.fetch(request("/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: "Hello" }] }] })
  }), {});
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.provider, "STANDALONE");
  assert.equal(data.mode, "standalone");
  assert.match(data.reply, /Standalone Mode/);
});

test("local task creation still returns its saved result without AI providers when authenticated", async () => {
  const db = {
    prepare() {
      const statement = {
        bind() { return this; },
        run: async () => ({ meta: { last_row_id: 7 } }),
        all: async () => ({ results: [] })
      };
      return statement;
    }
  };
  const response = await worker.fetch(request("/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json", "x-mark-memory-token": "test-private-key" },
    body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: "add task: Test offline task" }] }] })
  }), { DB: db, MARK_MEMORY_TOKEN: "test-private-key" });
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.provider, "LOCAL");
  assert.match(data.reply, /Task #7 was automatically saved/);
});

test("authenticated local task creation returns its saved result when all configured providers fail", async (t) => {
  const db = {
    prepare() {
      const statement = {
        bind() { return this; },
        run: async () => ({ meta: { last_row_id: 11 } }),
        all: async () => ({ results: [] })
      };
      return statement;
    }
  };
  t.mock.method(globalThis, "fetch", async () => new Response(JSON.stringify({
    error: { message: "simulated provider outage" }
  }), { status: 503, headers: { "content-type": "application/json" } }));
  const response = await worker.fetch(request("/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json", "x-mark-memory-token": "test-private-key" },
    body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: "add task: Save offline when providers fail" }] }] })
  }), {
    DB: db,
    MARK_MEMORY_TOKEN: "test-private-key",
    GEMINI_API_KEY: "test-gemini-key",
    GROQ_API_KEY: "test-groq-key"
  });
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.provider, "LOCAL");
  assert.equal(data.mode, "standalone");
  assert.match(data.reply, /Task #11 was automatically saved/);
  assert.equal(data.providerFallback.length, 2); // One summarized failure per provider; Gemini's model retry is internal.
});

test("unauthenticated chat cannot read or create private tasks", async () => {
  let databaseCalls = 0;
  const db = { prepare() { databaseCalls++; throw new Error("Private task database must not be accessed."); } };
  const response = await worker.fetch(request("/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: "add task: Private task" }] }] })
  }), { DB: db, MARK_MEMORY_TOKEN: "test-private-key" });
  assert.equal(response.status, 200);
  assert.equal(databaseCalls, 0);
  const data = await response.json();
  assert.notEqual(data.provider, "LOCAL");
  assert.match(data.reply, /Standalone Mode/);
});

test("unauthenticated chat cannot load private task context", async () => {
  let databaseCalls = 0;
  const db = { prepare() { databaseCalls++; throw new Error("Private task database must not be accessed."); } };
  const response = await worker.fetch(request("/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: "What are my tasks?" }] }] })
  }), { DB: db, MARK_MEMORY_TOKEN: "test-private-key" });
  assert.equal(response.status, 200);
  assert.equal(databaseCalls, 0);
  const data = await response.json();
  assert.equal(data.provider, "STANDALONE");
  assert.match(data.reply, /Standalone Mode/);
});

test("Gemini can answer without a Groq secret", async (t) => {
  let calledUrl = "";
  t.mock.method(globalThis, "fetch", async (url) => {
    calledUrl = String(url);
    return new Response(JSON.stringify({ choices: [{ message: { role: "assistant", content: "Gemini test reply" } }] }), {
      status: 200, headers: { "content-type": "application/json" }
    });
  });
  const response = await worker.fetch(request("/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: "Hello" }] }] })
  }), { GEMINI_API_KEY: "test-gemini-key" });
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.provider, "gemini");
  assert.equal(data.reply, "Gemini test reply");
  assert.match(calledUrl, /generativelanguage\.googleapis\.com/);
});

test("Groq is used when Gemini fails", async (t) => {
  const attempted = [];
  t.mock.method(globalThis, "fetch", async (url) => {
    const endpoint = String(url);
    attempted.push(endpoint);
    if (endpoint.includes("generativelanguage.googleapis.com")) {
      return new Response(JSON.stringify({ error: { message: "simulated Gemini outage" } }), {
        status: 503, headers: { "content-type": "application/json" }
      });
    }
    return new Response(JSON.stringify({ choices: [{ message: { role: "assistant", content: "Groq fallback reply" } }] }), {
      status: 200, headers: { "content-type": "application/json" }
    });
  });
  const response = await worker.fetch(request("/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: "Hello" }] }] })
  }), { GEMINI_API_KEY: "test-gemini-key", GROQ_API_KEY: "test-groq-key" });
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.provider, "groq");
  assert.equal(data.reply, "Groq fallback reply");
  assert.equal(attempted.length, 3);
  assert.ok(attempted.at(-1).includes("api.groq.com"));
});

test("chat falls back to Standalone Mode when Gemini and Groq both fail", async (t) => {
  const attempted = [];
  t.mock.method(globalThis, "fetch", async (url) => {
    attempted.push(String(url));
    return new Response(JSON.stringify({ error: { message: "simulated provider outage" } }), {
      status: 503, headers: { "content-type": "application/json" }
    });
  });
  const response = await worker.fetch(request("/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: "Hello" }] }] })
  }), { GEMINI_API_KEY: "test-gemini-key", GROQ_API_KEY: "test-groq-key" });
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.provider, "STANDALONE");
  assert.equal(data.mode, "standalone");
  assert.equal(attempted.length, 3); // Gemini tries its configured model and one retry before Groq.
  assert.ok(attempted.at(-1).includes("api.groq.com"));
  assert.match(data.reply, /Standalone Mode/);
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
  }), { GROQ_API_KEY: "test-key" });
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /Please enter a message/);
});

test("chat rejects malformed JSON with a controlled error response", async () => {
  const response = await worker.fetch(request("/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{not-json"
  }), { GROQ_API_KEY: "test-key" });
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /Unable to process the request/);
});
