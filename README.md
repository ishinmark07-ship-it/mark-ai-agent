# MARK AI Personal Assistant

A mobile-friendly AI chat assistant powered by Google Gemini and Cloudflare Workers.

## Deploy with Cloudflare Workers

1. In Cloudflare, open **Workers & Pages** and create or open the Worker named `mark-ai-agent`.
2. Connect this GitHub repository: `ishinmark07-ship-it/mark-ai-agent`.
3. Set the build/deploy configuration to use the repository root. The Worker entry point is `src/index.js`; Wrangler config is `wrangler.jsonc`.
4. In Worker **Settings → Variables and Secrets**, add a secret named `GEMINI_API_KEY` and paste your Gemini API key. Never put the key in GitHub or browser code.
5. Deploy the Worker.

The home page is the chat interface. Visit `/health` to check whether the Worker is online.

## Notes

The Worker calls Gemini server-side, so the API key is not exposed to visitors. The model is configured in `src/index.js`.
