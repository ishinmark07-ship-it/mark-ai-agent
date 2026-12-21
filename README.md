# MARK AI Personal Assistant

A mobile-friendly AI assistant and project manager powered by Google Gemini and Cloudflare Workers.

## Deploy with Cloudflare Workers

1. Open the Worker named `mark-ai-agent`.
2. Connect this GitHub repository: `ishinmark07-ship-it/mark-ai-agent`.
3. Use the repository root as the build/deploy directory. Entry point: `src/index.js`; Wrangler config: `wrangler.jsonc`.
4. Under **Settings → Variables and Secrets**, configure:
   - Secret `GEMINI_API_KEY`: your Gemini API key.
   - Secret `MARK_MEMORY_TOKEN`: a private access key for task and memory management.
   - Secret `GITHUB_TOKEN`: a GitHub fine-grained personal access token with **Contents: Read-only** permission for the repositories MARK AI is allowed to inspect.
   - Variable `GITHUB_ALLOWED_REPOS`: comma-separated full repository names, for example `ishinmark07-ship-it/mark-ai-agent,ishinmark07-ship-it/zombie-survival-game`.
5. Save and deploy the Worker.

Never put API keys or tokens in this repository, browser code, or chat messages.

## GitHub project access

MARK AI supports read-only project inspection through Gemini function calling:
- List files and folders in an allowlisted repository.
- Read text files and inspect their latest contents.
- Use the inspected source to explain issues and prepare an upgrade plan.

GitHub access is restricted to the exact repositories in `GITHUB_ALLOWED_REPOS`. The current implementation is read-only: it cannot commit, edit, or deploy project files. Write access should be added as a separate approval-gated capability.

## Health check

- Home page: the chat interface.
- `/health`: checks whether the Worker is online.

The Worker calls Gemini and GitHub server-side, so credentials are not exposed to visitors.

<!-- Cloudflare production build trigger test: 2026-12-21 -->
