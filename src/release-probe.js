// Temporary staging-only release probe. Removed after validation.
// Does not accept arbitrary input, return user records or disclose credentials.
const HOST = "mark-ai-agent-staging.businessmailaccs777.workers.dev";
const page = `<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><title>MARK AI Staging release probe</title><body style="font:16px system-ui;max-width:680px;margin:24px auto;padding:16px"><h1>Staging release checks</h1><p>Temporary, restricted diagnostic. Only synthetic test data is written and cleaned up.</p><label for="probeKey">Temporary diagnostic key</label><input id="probeKey" type="password" autocomplete="off"><p><button data-check="gemini">Gemini live</button> <button data-check="groq">Gemini failure → Groq</button> <button data-check="standalone">Both fail → Standalone</button> <button data-check="recovery">Gemini recovery</button> <button data-check="database">D1 round trip</button> <button data-check="github">GitHub read</button></p><pre id="result" role="status" style="white-space:pre-wrap"></pre><script>
const result=document.querySelector('#result');for(const button of document.querySelectorAll('[data-check]'))button.addEventListener('click',async()=>{for(const b of document.querySelectorAll('[data-check]'))b.disabled=true;result.textContent='Running '+button.dataset.check+'…';try{const r=await fetch('/__release_probe/'+button.dataset.check,{method:'POST',headers:{'x-mark-release-probe-key':document.querySelector('#probeKey').value}});result.textContent=JSON.stringify(await r.json(),null,2);}catch{result.textContent='Unable to complete check.';}finally{for(const b of document.querySelectorAll('[data-check]'))b.disabled=false;}});</script></body></html>`;
function response(data,status=200){return Response.json(data,{status,headers:{"cache-control":"no-store","x-content-type-options":"nosniff"}});}
export async function runReleaseProbe(request,env,invoke){
 const url=new URL(request.url);
 if(url.hostname!==HOST || !env.MARK_AI_RELEASE_PROBE_KEY || !env.MARK_MEMORY_TOKEN) return response({error:"Not found"},404);
 if(request.method==="GET"&&url.pathname==="/__release_probe")return new Response(page,{headers:{"content-type":"text/html;charset=utf-8","cache-control":"no-store","content-security-policy":"default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; form-action 'none'"}});
 if(request.method!=="POST" || request.headers.get("x-mark-release-probe-key")!==env.MARK_AI_RELEASE_PROBE_KEY)return response({error:"Not found"},404);
 const step=url.pathname.split("/").at(-1);
 const base={...env,DB:undefined,MARK_AI_REQUIRE_ACCESS:"true",MARK_AI_PROVIDER_ORDER:"gemini,groq"};
 const internal = async (path,method,body,bindings=base,token=env.MARK_MEMORY_TOKEN)=>{
  const res=await invoke(new Request("https://"+HOST+path,{method,headers:{"content-type":"application/json","x-mark-memory-token":token},...(body===undefined?{}:{body:JSON.stringify(body)})}),bindings);
  return {status:res.status,data:await res.json()};
 };
 const chat=(text,bindings=base)=>internal("/api/chat","POST",{contents:[{role:"user",parts:[{text}]}]},bindings);
 const auth=await internal("/api/session","POST",undefined,base,"synthetic-invalid-key");
 if(auth.status!==401)return response({check:step,pass:false,error:"Unauthorized session was not rejected."},500);
 try{
  if(["gemini","groq","standalone","recovery"].includes(step)){
   const settings={...base};
   // Inject deliberately invalid keys into this one internal request only. Existing secrets are unchanged.
   if(step==="groq"||step==="standalone")settings.GEMINI_API_KEY="intentional-invalid-release-probe-key";
   if(step==="standalone")settings.GROQ_API_KEY="intentional-invalid-release-probe-key";
   const r=await chat("Reply with just MARK_AI_OK.",settings);
   const provider=r.data.provider, fallback=r.data.providerFallback||[];
   const expected=step==="gemini"||step==="recovery"?"gemini":step==="groq"?"groq":"STANDALONE";
   const pass=r.status===200&&provider===expected&&(step==="standalone"?r.data.mode==="standalone"&&fallback.some(x=>x.startsWith("gemini"))&&fallback.some(x=>x.startsWith("groq")):String(r.data.reply).includes("MARK_AI_OK")&&(step!=="groq"||fallback.some(x=>x.startsWith("gemini"))));
   return response({check:step,pass,http:r.status,provider,model:r.data.model,fallback,mode:r.data.mode||r.data.providerDiagnostics?.mode},pass?200:500);
  }
  if(step==="github"){
   const r=await chat("Use your read-only GitHub tool to read scripts/verify-staging.mjs in repository ishinmark07-ship-it/mark-ai-agent, branch staging/v6-upgrade. Return only its first comment line exactly. Do not propose changes or modify anything.");
   const pass=r.status===200&&String(r.data.reply).includes("// Read-only verification against the named staging service; never accesses production.");
   return response({check:step,pass,http:r.status,provider:r.data.provider,model:r.data.model,exactKnownFileLine:pass},pass?200:500);
  }
  if(step==="database"){
   if(!env.DB)return response({check:step,pass:false,error:"D1 unavailable"},500);
   const marker="MARK-V6-RELEASE-"+crypto.randomUUID(), title=marker+" task", memory=marker+" memory";
   const databaseEnv={...env,MARK_AI_PROVIDER_ORDER:"disabled",MARK_AI_REQUIRE_ACCESS:"true"};
   let memorySaved=false,taskSaved=false,taskUpdated=false,localResult=false,cleaned=false;
   try{
    const m=await internal("/api/memory","POST",{memory},databaseEnv);
    const m2=await internal("/api/memory","GET",undefined,databaseEnv);
    memorySaved=m.status===200&&m2.status===200&&m2.data.memories?.some(row=>row.memory===memory&&row.id===m.data.id);
    const task=await chat("add task: "+title,databaseEnv);
    localResult=task.status===200&&task.data.provider==="LOCAL"&&String(task.data.reply).includes(title);
    const result=await internal("/api/tasks","GET",undefined,databaseEnv);
    const row=result.data.tasks?.find(item=>item.title===title);
    taskSaved=result.status===200&&!!row;
    if(row){
     const update=await internal("/api/tasks","PATCH",{id:row.id,status:"completed"},databaseEnv);
     const reread=await internal("/api/tasks","GET",undefined,databaseEnv);
     taskUpdated=update.status===200&&reread.data.tasks?.some(item=>item.id===row.id&&item.title===title&&item.status==="completed");
    }
   }finally{
    await env.DB.prepare("DELETE FROM memories WHERE memory = ?").bind(memory).run();
    await env.DB.prepare("DELETE FROM tasks WHERE title = ?").bind(title).run();
    cleaned=!(await env.DB.prepare("SELECT id FROM memories WHERE memory = ?").bind(memory).first())&&!(await env.DB.prepare("SELECT id FROM tasks WHERE title = ?").bind(title).first());
   }
   const pass=!!(memorySaved&&taskSaved&&taskUpdated&&localResult&&cleaned);
   return response({check:step,pass,memorySaved,taskSaved,taskUpdated,localResult,cleaned},pass?200:500);
  }
  return response({error:"Not found"},404);
 }catch{return response({check:step,pass:false,error:"A release check could not complete; inspect staging configuration."},500);}
}
