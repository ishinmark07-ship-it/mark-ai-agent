# MARK AI Personal Assistant

A mobile-friendly AI assistant and project manager powered by Google Gemini and Cloudflare Workers.

## Deploy with Cloudflare Workers

1. Open the Worker named `mark-ai-agent`.
2. Connect this GitHub repository: `ishinmark07-ship-it/mark-ai-agent`.
3. Use the repository root as the build/deploy directory. Entry point: `src/index.js`; Wrangler config: `wrangler.jsonc`.
4. Under **Settings → Variables and Secrets**, configure:
   - Secret `GEMINI_API_KEY`: your Gemini API key.
   - Secret `MARK_MEMORY_TOKEN`: a private access key for task and memory management.
   - Secret `GITHUB_TOKEN`: a GitHub fine-grained personal access token limited to the exact repositories MARK AI is allowed to access. For file inspection, Contents: Read is sufficient. The approval-gated code-change workflow also needs Contents: Read and write to create a review branch and commit; do not grant Admin or Delete permissions.
   - Variable `GITHUB_ALLOWED_REPOS`: comma-separated full repository names, for example `ishinmark07-ship-it/mark-ai-agent,ishinmark07-ship-it/zombie-survival-game`.
5. Save and deploy the Worker.

Never put API keys or tokens in this repository, browser code, or chat messages.

## GitHub project access

MARK AI supports read-only project inspection through Gemini function calling:
- List files and folders in an allowlisted repository.
- Read text files and inspect their latest contents.
- Use the inspected source to explain issues and prepare an upgrade plan.

GitHub access is restricted to the exact repositories in `GITHUB_ALLOWED_REPOS`. MARK AI can also prepare an exact-match code-change proposal after reading the latest source. Proposals are stored in D1 and expire after 24 hours. Nothing is written to GitHub until the user enters the exact authenticated command `APPROVE CHANGE <proposal-id>`. Approval rechecks the source SHA, then writes the proposed file to a unique review branch only; it never updates `main` or deploys the Worker. Review and merge the branch through GitHub separately. Keep the token restricted to approved repositories and Contents permissions; never grant Admin or Delete.

## Safe code-change workflow\n\n1. Ask MARK AI to inspect the current file and suggest a focused change.\n2. Review its exact before/after preview and proposal summary.\n3. If you want the change, enter the exact approval command while your private MARK AI memory key is set.\n4. MARK AI rechecks the original source version and creates a separate review branch.\n5. Run GitHub Actions validation, inspect the diff, and merge only when you are satisfied.\n6. Deploy to Cloudflare separately; MARK AI does not deploy automatically.\n\nNever approve a proposal you have not reviewed. Keep all secrets out of chat and source files.\n\n## Health check

- Home page: the chat interface.
- `/health`: checks whether the Worker is online.

The Worker calls Gemini and GitHub server-side, so credentials are not exposed to visitors.

<!-- Cloudflare production build trigger test: 2026-12-21 -->
