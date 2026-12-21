    const taskActionInstructions = taskActionResult ? "\\n\\nVerified task action result from server/database: " + taskActionResult : "";\n    const taskInstructions = savedTasks.length ? "\n\nCurrent task list from permanent database (source of truth):\n" + savedTasks.map(t => "#" + t.id + " [" + t.status + "] " + t.title + (t.project ? " | Project: " + t.project : "") + (t.description ? " | " + t.description : "")).join("\n") : "\n\nNo tasks currently loaded from permanent task database.";
    const requestBody = JSON.stringify({
     system_instruction: { parts: [{ text: baseInstructions + memoryInstructions + taskInstructions + taskActionInstructions }] },
     contents: clean,
     generationConfig: { temperature: 0.6, maxOutputTokens: 512 }
    });
    const modelsToTry = ["gemini-3.5-flash-lite", MODEL];
    let result, raw = "", data = {};
    for (const model of modelsToTry) {
     for (let attempt = 0; attempt < 1; attempt++) {
      const requestController = new AbortController();
      const requestTimer = setTimeout(() => requestController.abort(), 18000);
      try {
       result = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY },
        body: requestBody,
        signal: requestController.signal
       });
      } catch (fetchError) {
       if (fetchError.name === "AbortError") {
        result = new Response(JSON.stringify({error:{message:"Gemini request timed out after 18 seconds."}}), {status: 504, headers:{"content-type":"application/json"}});
       } else {
        throw fetchError;
       }
      } finally {
       clearTimeout(requestTimer);
      }
      raw = await result.text();
      data = {};
      try { data = JSON.parse(raw); } catch {}
      if (result.ok) break;
      const temporary = result.status === 429 || result.status === 500 || result.status === 502 || result.status === 503 || result.status === 504;
      if (!temporary) break;
      if (attempt === 0 && model === modelsToTry[modelsToTry.length - 1]) await new Promise(resolve => setTimeout(resolve, 300));
     }
     if (result.ok) break;
     const temporary = result.status === 429 || result.status === 500 || result.status === 502 || result.status === 503 || result.status === 504;
     if (!temporary || model === modelsToTry[modelsToTry.length - 1]) break;
    }
    if (!result.ok) {
     const providerMessage = data.error?.message || raw.slice(0, 500) || "Gemini request failed without details.";
     return Response.json({ error: "Gemini models are temporarily unavailable. Please try again shortly. Details: HTTP " + result.status + ": " + providerMessage }, { status: result.status === 429 ? 429 : 502 });
    }
    const reply = data.candidates?.[0]?.content?.parts?.map(p => p.text || "").join("").trim();
    if (!reply) return Response.json({ error: "The AI returned an empty response. Please try again." }, { status: 502 });
    return Response.json({ reply });
   } catch (error) {
    return Response.json({ error: "Unable to process the request. " + (error?.message || "") }, { status: 400 });
   }
  }
  return new Response("Not found", { status: 404 });
 }
};
