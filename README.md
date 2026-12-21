# MARK AI Personal Assistant

A mobile-friendly AI assistant and project operator powered by OpenRouter and Cloudflare Workers.

## Production deployment

1. Open the production Worker named `mark-ai-agent`.
2. Connect this repository: `ishinmark07-ship-it/mark-ai-agent`.
3. Use the repository root as the build directory. For the first V6 release and future deployments, use `npx wrangler d1 migrations apply mark-ai-memory --remote --config wrangler.jsonc --force && npx wrangler deploy --config wrangler.jsonc` as the deploy command. This applies pending production migrations before deploying.
4. Confirm the production D1 binding `DB` points to the existing database `mark-ai-memory`. Do not point production at the staging database.
5. Under **Settings → Variables and Secrets**, configure:
   - Secret `OPENROUTER_API_KEY`: an OpenRouter API key. The Worker currently requests `openrouter/free`; free-model availability and routing can vary.
   - Secret `MARK_MEMORY_TOKEN`: a private access key for task, memory, and code-change approval actions.
   - Secret `GITHUB_TOKEN`: a fine-grained GitHub token limited to the exact repositories MARK AI needs. Grant **Contents: Read and write** because approved proposals create a separate review branch and commit a file.
   - Variable `GITHUB_ALLOWED_REPOS`: comma-separated full repository names, for example `ishinmark07-ship-it/mark-ai-agent,ishinmark07-ship-it/zombie-survival-game`.
6. Save the secrets and variables. Deploy only after the production configuration is ready.

Never put API keys or tokens in this repository, browser code, or chat messages. Configure secrets in Cloudflare Worker settings only. Never paste secret values into support chats.

## Isolated staging deployment

- Worker: `mark-ai-agent-staging`
- D1 database: `mark-ai-memory-staging`
- Wrangler config: `wrangler.staging.jsonc`
- Deploy command: `npx wrangler deploy --config wrangler.staging.jsonc`

Keep staging and production secrets and D1 databases separate. The SQL file under `migrations/staging/` is explicitly staging-only; do not apply it to the production database. Production uses only the separate `migrations/` directory. The production D1 schema was inspected before release: `tasks.priority` and `tasks.depends_on` already exist. The production migration is therefore idempotent for the existing database: it creates the full task table only if absent and does not attempt to add duplicate columns or modify existing task rows. Keep the existing production D1 database attached to the production Worker.

## GitHub project access and safe changes

MARK AI can:
- List files and folders in repositories explicitly included in `GITHUB_ALLOWED_REPOS`.
- Read text files and inspect focused line ranges.
- Prepare an exact text-replacement proposal after reading the latest source.
- Apply a proposal only after the user enters its exact `APPROVE CHANGE <id>` command while authenticated with the private MARK AI access key.

Change proposals are stored in D1, expire after 24 hours, and are checked against the original file SHA before applying. An approved change is committed to a separate `mark-ai/proposal-<id>` review branch. This approval flow does not change `main` and does not automatically deploy the proposed code. Review and test the branch before merging or deploying it.

Keep the GitHub token restricted to only the repositories MARK AI needs. Do not grant broad organization access or unrelated permissions.

## Validation and health check

GitHub Actions checks Worker JavaScript syntax, runs the Node.js smoke tests, and performs Wrangler dry-run builds for the production and isolated staging configurations.

- Home page: the chat interface.
- `/health`: confirms that the Worker is online. It does not by itself verify AI-provider or GitHub connectivity.

The Worker calls OpenRouter and GitHub server-side, so credentials are not exposed to visitors.
