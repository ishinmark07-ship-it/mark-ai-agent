import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import productionWorker from "../src/index.js";
// Legacy provider-unit tests exercise the explicit guest-development mode. Release tests cover fail-closed defaults.
const worker = {fetch: (request, env) => productionWorker.fetch(request, {MARK_AI_REQUIRE_ACCESS:"false", ...env})};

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

test("authenticated local task creation skips unavailable providers and returns its saved result", async (t) => {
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
  assert.equal(data.mode, "local");
  assert.match(data.reply, /Task #11 was automatically saved/);
  assert.deepEqual(data.providerFallback, []);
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
  assert.match((await response.json()).error, /valid JSON object/);
});

const chatRequest = (text, token) => request("/api/chat", {
  method: "POST",
  headers: { "content-type": "application/json", ...(token ? {"x-mark-memory-token": token} : {}) },
  body: JSON.stringify({ contents: [{ role: "user", parts: [{ text }] }] })
});
const modelReply = (message) => Response.json({ choices: [{ message }] });
const toolCall = (name, args) => ({ role: "assistant", content: null, tool_calls: [
  { id: "test-call", type: "function", function: { name, arguments: JSON.stringify(args) } }
] });

test("read-only tool result survives Gemini failure after execution via Groq text-only recovery", async (t) => {
  let geminiCalls = 0, groqCalls = 0, githubCalls = 0;
  t.mock.method(globalThis, "fetch", async (url, opts) => {
    const endpoint = String(url);
    if (endpoint.includes("api.github.com")) {
      githubCalls++;
      assert.equal(opts.method || "GET", "GET");
      return Response.json({ type: "file", path: "README.md", sha: "test", content: btoa("Verified project README") });
    }
    const payload = JSON.parse(opts.body);
    if (endpoint.includes("generativelanguage.googleapis.com")) {
      if (++geminiCalls === 1) return modelReply(toolCall("read_project_file", {repository:"owner/repo",path:"README.md"}));
      return Response.json({error:{message:"simulated outage after tool"}},{status:503});
    }
    assert.match(endpoint, /api\.groq\.com/);
    groqCalls++;
    assert.equal(payload.tools, undefined);
    assert.match(payload.messages.at(-1).content, /Verified project README/);
    return modelReply({role:"assistant",content:"Verified project README"});
  });
  const response = await worker.fetch(chatRequest("Read README.md in GitHub repository owner/repo","key"), {
    GEMINI_API_KEY:"test", GROQ_API_KEY:"test", GITHUB_TOKEN:"test", GITHUB_ALLOWED_REPOS:"owner/repo", MARK_MEMORY_TOKEN:"key"
  });
  const data = await response.json();
  assert.equal(data.provider,"groq");
  assert.equal(data.reply,"Verified project README");
  assert.equal(githubCalls,1);
  assert.equal(groqCalls,1);
});

test("unadvertised proposal tool cannot access D1 or GitHub", async (t) => {
  let attempts=0, dbCalls=0, githubCalls=0;
  t.mock.method(globalThis,"fetch",async (url, opts)=>{
    if(String(url).includes("api.github.com")){githubCalls++;throw new Error("Unexpected GitHub request");}
    const payload=JSON.parse(opts.body);
    assert.ok(!(payload.tools||[]).some(tool=>tool.function.name==="propose_project_file_patch"));
    if(++attempts===1)return modelReply(toolCall("propose_project_file_patch",{
      repository:"owner/repo",path:"README.md",search_text:"old",replacement_text:"new",summary:"Unexpected proposal"
    }));
    assert.match(payload.messages.at(-1).content,/not permitted/i);
    return modelReply({role:"assistant",content:"No proposal created."});
  });
  const response=await worker.fetch(chatRequest("Read README.md in GitHub repository owner/repo"),{
    GROQ_API_KEY:"test",GITHUB_TOKEN:"test",GITHUB_ALLOWED_REPOS:"owner/repo",MARK_MEMORY_TOKEN:"key",
    DB:{prepare(){dbCalls++;throw new Error("Unexpected database access");}}
  });
  assert.equal(response.status,200);
  assert.equal((await response.json()).reply,"No proposal created.");
  assert.equal(dbCalls,0);
  assert.equal(githubCalls,0);
});

test("explicit proposal requires authentication before the provider receives the tool", async (t) => {
  t.mock.method(globalThis,"fetch",async (_url,opts)=>{
    const payload=JSON.parse(opts.body);
    assert.ok(!(payload.tools||[]).some(tool=>tool.function.name==="propose_project_file_patch"));
    return modelReply({role:"assistant",content:"Enter your private access key."});
  });
  const response=await worker.fetch(chatRequest("Create a code change proposal for GitHub repository owner/repo"),{
    GROQ_API_KEY:"test",GITHUB_TOKEN:"test",GITHUB_ALLOWED_REPOS:"owner/repo",MARK_MEMORY_TOKEN:"key",
    DB:{prepare(){throw new Error("Unexpected database access");}}
  });
  const data=await response.json();
  assert.equal(data.reply,"Enter your private access key.");
});

test("blank sanitized chat never invokes provider", async (t) => {
  t.mock.method(globalThis,"fetch",async()=>{throw new Error("Unexpected provider request");});
  const response=await worker.fetch(chatRequest("   "),{GROQ_API_KEY:"test"});
  assert.equal(response.status,400);
});


test("rendered browser scripts compile without syntax errors", async () => {
  const html = await (await worker.fetch(request("/"), {})).text();
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  assert.ok(scripts.length > 0);
  for (const [, source] of scripts) new vm.Script(source);
  assert.match(html, /copy-message/);
});

test("production and staging configs isolate Worker, database and private access", () => {
  const production = JSON.parse(readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8"));
  const staging = JSON.parse(readFileSync(new URL("../wrangler.staging.jsonc", import.meta.url), "utf8"));
  for (const config of [production, staging]) {
    assert.equal(config.vars.GITHUB_ALLOWED_REPOS, "ishinmark07-ship-it/mark-ai-agent");
    assert.equal(config.vars.MARK_AI_REQUIRE_ACCESS, "true");
  }
  assert.equal(production.name, "mark-ai-agent");
  assert.equal(production.vars.MARK_AI_PROVIDER_ORDER, "groq,gemini");
  assert.equal(production.vars.MARK_AI_MODEL, "openai/gpt-oss-20b");
  const prodDb = production.d1_databases.find(binding => binding.binding === "DB");
  assert.equal(prodDb.database_name, "mark-ai-memory");
  assert.equal(prodDb.database_id, "20465505-5179-44ca-89db-b84abe530a10");
  assert.notEqual(prodDb.migrations_dir, "migrations/staging");
  assert.equal(staging.name, "mark-ai-agent-staging");
  const stageDb = staging.d1_databases.find(binding => binding.binding === "DB");
  assert.equal(stageDb.database_name, "mark-ai-memory-staging");
  assert.equal(stageDb.database_id, "3054ae1f-b0d5-492f-90da-dfb1e25eea8b");
  assert.equal(stageDb.migrations_dir, "migrations/staging");
  assert.notEqual(prodDb.database_id, stageDb.database_id);
});

test("provider recovery on next request returns to Gemini without enabling Claude", async (t) => {
  let recovered=false;
  const endpoints=[];
  t.mock.method(globalThis,"fetch",async (url)=>{
    const endpoint=String(url);
    endpoints.push(endpoint);
    assert.doesNotMatch(endpoint,/anthropic/);
    if(recovered && endpoint.includes("generativelanguage.googleapis.com"))return modelReply({role:"assistant",content:"Gemini recovered"});
    return Response.json({error:{message:"temporary outage"}},{status:503});
  });
  const env={GEMINI_API_KEY:"test",GROQ_API_KEY:"test",ANTHROPIC_API_KEY:"test",MARK_AI_PROVIDER_ORDER:"claude,gemini,groq"};
  assert.equal((await (await worker.fetch(chatRequest("Hello"),env)).json()).provider,"STANDALONE");
  recovered=true;
  endpoints.length=0;
  const data=await (await worker.fetch(chatRequest("Hello again"),env)).json();
  assert.equal(data.provider,"gemini");
  assert.equal(data.reply,"Gemini recovered");
  assert.equal(endpoints.length,1);
});

test("GitHub read tool rejects an unallowlisted repository without contacting GitHub", async (t) => {
  let githubCalls=0, modelCalls=0;
  t.mock.method(globalThis,"fetch",async (url,opts)=>{
    if(String(url).includes("api.github.com")){githubCalls++;throw new Error("Unexpected GitHub call");}
    if(++modelCalls===1)return modelReply(toolCall("read_project_file",{repository:"outside/repo",path:"README.md"}));
    const payload=JSON.parse(opts.body);
    assert.match(payload.messages.at(-1).content,/not in the approved/);
    return modelReply({role:"assistant",content:"Repository not allowed."});
  });
  const response=await worker.fetch(chatRequest("Read README.md in GitHub repository outside/repo","key"),{
    GROQ_API_KEY:"test",GITHUB_TOKEN:"test",GITHUB_ALLOWED_REPOS:"owner/repo",MARK_MEMORY_TOKEN:"key"
  });
  assert.equal((await response.json()).reply,"Repository not allowed.");
  assert.equal(githubCalls,0);
});
