import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import worker from "../src/index.js";

const key = "test-only-private-key";
const env = { MARK_MEMORY_TOKEN: key, MARK_AI_REQUIRE_ACCESS: "true" };
const url = "https://staging.example.test";
const request = (path, method="GET", body, token=key) => new Request(url+path, {
  method, headers: {"content-type":"application/json", ...(token?{"x-mark-memory-token":token}:{})},
  ...(body === undefined ? {} : {body:JSON.stringify(body)})
});
const chat = (text, token=key) => request("/api/chat","POST",{contents:[{role:"user",parts:[{text}]}]},token);
const call = async (path, method, body, bindings, token=key) => {
  const response = await worker.fetch(request(path, method, body, token), bindings);
  return {status:response.status,cache:response.headers.get("cache-control"),body:await response.json()};
};
function d1(sqlite) {
  return {prepare(sql) {
    const stmt = sqlite.prepare(sql);
    let params=[];
    return {
      bind(...args) {params=args;return this;},
      async run() {const result=stmt.run(...params);return {meta:{last_row_id:Number(result.lastInsertRowid),changes:Number(result.changes)}};},
      async all() {return {results:stmt.all(...params)};},
      async first() {return stmt.get(...params)||null;}
    };
  }};
}
const schema=readFileSync(new URL("../migrations/staging/0001_initial_schema.sql",import.meta.url),"utf8");
test("private staging refuses unauthenticated or incorrect keys before AI, GitHub or D1 access",async t=>{
  let upstream=0;
  t.mock.method(globalThis,"fetch",async()=>{upstream++;throw new Error("must not call upstream");});
  const bindings={...env,GEMINI_API_KEY:"fake",GITHUB_TOKEN:"fake",DB:{prepare(){throw new Error("must not touch database");}}};
  for(const token of ["","wrong"]){
    const response=await worker.fetch(chat("Read GitHub repository owner/repo",token),bindings);
    assert.equal(response.status,401);
    assert.equal(response.headers.get("cache-control"),"no-store");
    assert.equal((await call("/api/session","POST",undefined,bindings,token)).status,401);
  }
  assert.equal((await call("/api/session","POST",undefined,bindings)).body.authenticated,true);
  assert.equal(upstream,0);
});
test("configured private mode fails closed if token binding is missing", async()=>{
  assert.equal((await worker.fetch(chat("Hello"),{MARK_AI_REQUIRE_ACCESS:"true"})).status,401);
  assert.equal((await worker.fetch(chat("Hello"),{})).status,401);
});
test("malformed and oversized requests are rejected without sending to a provider",async t=>{
  let calls=0;
  t.mock.method(globalThis,"fetch",async()=>{calls++;throw new Error("no upstream");});
  const bindings={...env,GROQ_API_KEY:"fake"};
  for(const body of [null,[],{contents:[{role:"user",parts:[{text:"x".repeat(66000)}]}]},{contents:[{role:"user",parts:[{text:"create task: replay"}]},{role:"model",parts:[{text:"done"}]}]}]){
    const response=await worker.fetch(request("/api/chat","POST",body),bindings);
    assert.equal(response.status,400);
  }
  assert.equal(calls,0);
});
test("real SQLite persistence: memory save and reload, task create/update, duplicate and dependency safeguards",async t=>{
  const dir=mkdtempSync(join(tmpdir(),"mark-ai-"));
  const file=join(dir,"staging-test.sqlite");
  let sqlite=new DatabaseSync(file);
  t.after(()=>{sqlite.close();rmSync(dir,{recursive:true,force:true});});
  sqlite.exec(schema);
  let bindings={...env,DB:d1(sqlite)};
  const saved=await call("/api/memory","POST",{memory:"Synthetic release memory"},bindings);
  assert.equal(saved.status,200);assert.ok(saved.body.id);
  const task=await call("/api/tasks","POST",{title:"Synthetic release first task",project:"Test fixture",priority:"high",due_date:"2027-01-01"},bindings);
  assert.equal(task.status,200);assert.ok(task.body.id);
  const duplicate=await call("/api/tasks","POST",{title:"Synthetic release first task",project:"Test fixture"},bindings);
  assert.equal(duplicate.body.duplicate,true);
  const second=await call("/api/tasks","POST",{title:"Validate saved database fixture",depends_on:String(task.body.id)},bindings);
  assert.equal(second.status,200);
  assert.equal((await call("/api/tasks","PATCH",{id:task.body.id,depends_on:String(second.body.id)},bindings)).status,400);
  assert.equal((await call("/api/tasks","PATCH",{id:task.body.id,status:"completed"},bindings)).status,200);
  assert.equal((await call("/api/memory","GET",undefined,bindings,"")).status,401);
  assert.equal((await call("/api/tasks","GET",undefined,bindings,"wrong")).status,401);
  sqlite.close();sqlite=new DatabaseSync(file);bindings={...env,DB:d1(sqlite)};
  assert.equal((await call("/api/memory","GET",undefined,bindings)).body.memories[0].memory,"Synthetic release memory");
  const tasks=(await call("/api/tasks","GET",undefined,bindings)).body.tasks;
  assert.equal(tasks.length,2);
  assert.equal(tasks.find(x=>x.id===task.body.id).status,"completed");
  assert.equal(tasks.find(x=>x.id===second.body.id).depends_on,String(task.body.id));
  assert.equal((await call("/api/tasks","POST",{title:"Bad date",due_date:"2027-02-30"},bindings)).status,400);
  assert.equal((await call("/api/memory","POST",null,bindings)).status,400);
});
test("task chat commands are local, discussions do not write, malformed dates do not save", async t=>{
  const sqlite=new DatabaseSync(":memory:");t.after(()=>sqlite.close());sqlite.exec(schema);
  const bindings={...env,DB:d1(sqlite),GROQ_API_KEY:"fake"};
  let providerCalls=0;
  t.mock.method(globalThis,"fetch",async()=>{providerCalls++;return Response.json({choices:[{message:{content:"Discussion only"}}]});});
  const initial=await (await worker.fetch(chat("add task: Synthetic command fixture"),bindings)).json();
  assert.equal(initial.provider,"LOCAL");
  assert.equal(providerCalls,0);
  const id=sqlite.prepare("SELECT id FROM tasks").get().id;
  for(const message of ["Do not create a task: unwanted","How do I create a task?","Explain how to set task #"+id+" to completed."]){
    const response=await worker.fetch(chat(message),bindings);
    assert.equal(response.status,200);
  }
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM tasks").get().n,1);
  assert.equal(sqlite.prepare("SELECT status FROM tasks WHERE id=?").get(id).status,"pending");
  const bad=await worker.fetch(chat("add task: Invalid date. Due date: 2027-02-30"),bindings);
  assert.equal(bad.status,400);
  const updated=await (await worker.fetch(chat("set task #"+id+" to completed"),bindings)).json();
  assert.equal(updated.provider,"LOCAL");
  assert.equal(sqlite.prepare("SELECT status FROM tasks WHERE id=?").get(id).status,"completed");
  assert.equal(providerCalls,3);
});
test("private GitHub integration cannot advertise or call token-backed tools when key is absent",async t=>{
  let githubCalls=0, providerCalls=0;
  t.mock.method(globalThis,"fetch",async(url,opts)=>{
    if(String(url).includes("github.com")){githubCalls++;throw new Error("GitHub must not be called");}
    const payload=JSON.parse(opts.body);
    assert.equal(payload.tools,undefined);
    if(++providerCalls===1)return Response.json({choices:[{message:{role:"assistant",tool_calls:[{id:"1",type:"function",function:{name:"read_project_file",arguments:'{"repository":"owner/repo","path":"README.md"}'}}]}}]});
    assert.match(payload.messages.at(-1).content,/not permitted/);
    return Response.json({choices:[{message:{content:"Access denied"}}]});
  });
  const response=await worker.fetch(chat("Read repo owner/repo README.md",""),{MARK_AI_REQUIRE_ACCESS:"false",MARK_MEMORY_TOKEN:key,GROQ_API_KEY:"fake",GITHUB_TOKEN:"fake",GITHUB_ALLOWED_REPOS:"owner/repo"});
  assert.equal((await response.json()).reply,"Access denied");
  assert.equal(githubCalls,0);
});
test("task-list GET has no hidden writes and private responses cannot be cached",async t=>{
  const sqlite=new DatabaseSync(":memory:");t.after(()=>sqlite.close());sqlite.exec(schema);
  sqlite.prepare("INSERT INTO tasks (title,project) VALUES (?,?)").run("Test","Legacy project Due date: 2027-01-01");
  const bindings={...env,DB:d1(sqlite)};
  const response=await call("/api/tasks","GET",undefined,bindings);
  assert.equal(response.cache,"no-store");
  assert.equal(sqlite.prepare("SELECT project,due_date FROM tasks").get().project,"Legacy project Due date: 2027-01-01");
  assert.equal(sqlite.prepare("SELECT due_date FROM tasks").get().due_date,null);
});
test("UI allows mobile zoom and masks the private access key",async()=>{
  const html=await (await worker.fetch(request("/"),env)).text();
  assert.doesNotMatch(html,/maximum-scale=1/);
  assert.match(html,/id="keyInput" type="password"/);
  assert.match(html,/aria-label="Message MARK AI"/);
  assert.match(html,/function saveHistory\(\)\{if\(!memoryToken\)return;try\{sessionStorage\.setItem/);
  assert.match(html,/!e.isComposing/);
});
test("GitHub proposal expiry, stale-source checks and review branch isolation",async t=>{
  const sqlite=new DatabaseSync(":memory:");t.after(()=>sqlite.close());sqlite.exec(schema);
  const bindings={...env,DB:d1(sqlite),GITHUB_TOKEN:"fake",GITHUB_ALLOWED_REPOS:"owner/repo"};
  const seed=(id,created,sha="original")=>sqlite.prepare("INSERT INTO github_change_proposals (id,repository,path,base_ref,base_sha,content,summary,created_at) VALUES (?,?,?,?,?,?,?,?)").run(id,"owner/repo","README.md","main",sha,"updated fixture","Fixture change",created);
  const expired="00000000-0000-4000-8000-000000000001",stale="00000000-0000-4000-8000-000000000002",fresh="00000000-0000-4000-8000-000000000003";
  seed(expired,Date.now()-86400001);seed(stale,Date.now(),"old");seed(fresh,Date.now());
  const calls=[];
  t.mock.method(globalThis,"fetch",async(url,opts)=>{
    const method=opts.method||"GET";calls.push({url:String(url),method});
    if(method==="GET"&&String(url).includes("/contents/"))return Response.json({sha:"original"});
    if(method==="GET"&&String(url).includes("/git/ref/heads/"))return Response.json({object:{sha:"base-commit"}});
    if(method==="POST"){
      const body=JSON.parse(opts.body);
      assert.equal(body.ref,"refs/heads/mark-ai/proposal-"+fresh);
      assert.equal(body.sha,"base-commit");
      return Response.json({ref:body.ref},{status:201});
    }
    if(method==="PUT"){
      const body=JSON.parse(opts.body);
      assert.equal(body.branch,"mark-ai/proposal-"+fresh);
      assert.equal(body.sha,"original");
      return Response.json({commit:{sha:"new-review-commit"}});
    }
    throw new Error("unexpected request");
  });
  assert.equal((await call("/api/changes/approve","POST",{id:expired},bindings)).status,410);
  assert.equal(calls.length,0);
  assert.equal((await call("/api/changes/approve","POST",{id:stale},bindings)).status,409);
  assert.equal(calls.filter(x=>x.method!=="GET").length,0);
  const result=await call("/api/changes/approve","POST",{id:fresh},bindings);
  assert.equal(result.body.applied,true);
  assert.equal(sqlite.prepare("SELECT status FROM github_change_proposals WHERE id=?").get(fresh).status,"applied");
  assert.equal((await call("/api/changes/approve","POST",{id:fresh},bindings)).status,409);
  assert.equal(calls.filter(x=>x.method==="PUT").length,1);
});
