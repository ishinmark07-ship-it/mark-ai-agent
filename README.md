# MARK AI Personal Assistant

A mobile-friendly AI assistant and project operator powered by Cloudflare Workers.

## Current AI provider setup

The V6 staging branch uses a free-first provider chain:

1. **Gemini** is tried first.
2. **Groq** is tried automatically if Gemini is unavailable or returns an error.
3. **Standalone Mode** returns a built-in local response if neither configured provider can answer.

Claude/Anthropic is intentionally excluded from the active provider order. No Anthropic API key or paid credits are required.

Configure these secrets on the staging Worker only:
- `GEMINI_API_KEY` — Gemini provider key.
- `GROQ_API_KEY` — Groq fallback key.
- Optional `GEMINI_MODEL` — override the Gemini model if needed.
- Optional `MARK_AI_MODEL` — override the Groq model if needed.
- `MARK_MEMORY_TOKEN` — private key for task, memory, and change-approval features.
- `GITHUB_TOKEN` — fine-grained GitHub token limited to approved repositories.
- `GITHUB_ALLOWED_REPOS` — comma-separated repository names MARK AI may inspect.

The default provider order is `gemini,groq`. It can be changed with `MARK_AI_PROVIDER_ORDER`, but only Gemini and Groq are accepted. If no provider key is configured, chat responds in Standalone Mode rather than returning a missing-key error.

Never put API keys or tokens in this repository, browser code, or chat messages. Configure secrets in Cloudflare Worker settings only. Never paste secret values into support chats.

## Isolated staging deployment

- Worker: `mark-ai-agent-staging`
- D1 database: `mark-ai-memory-staging`
- Wrangler config: `wrangler.staging.jsonc`
- Deploy command: `npx wrangler deploy --config wrangler.staging.jsonc`

MARK AI is a private personal assistant. Chat and GitHub access require the existing `MARK_MEMORY_TOKEN` access key by default. Use the Memory key control to unlock chat; private conversation history is tab-scoped, while saved tasks and memories remain in D1. Keep `MARK_AI_REQUIRE_ACCESS=true` on deployed Workers.

Keep staging and production secrets and D1 databases separate. The SQL files under `migrations/staging/` are staging-only; do not apply them to the production database. Staging previews are for testing only.

## Production deployment safety

The existing production Worker is `mark-ai-agent` and its database is `mark-ai-memory`. Production remains on its separately deployed configuration until the staging implementation has passed review and testing.

Do not merge the staging pull request or deploy production as part of routine staging work. Before a future production release:
1. Review the full pull request and all CI results.
2. Verify the production D1 binding still points to `mark-ai-memory`.
3. Inspect pending production migrations before applying any.
4. Configure production provider secrets separately and verify their presence without displaying values.
5. Test health, AI chat, task/memory access, and GitHub access on staging.
6. Prepare a rollback plan and only then perform an explicitly approved production release.

Never point production at `mark-ai-memory-staging`, and never run staging migrations against production.

## GitHub project access and safe changes

MARK AI can:
- List files and folders in repositories explicitly included in `GITHUB_ALLOWED_REPOS`.
- Read text files and inspect focused line ranges.
- Prepare an exact text-replacement proposal after reading the latest source and authenticating with the private MARK AI access key.
- Apply a proposal only after the user enters its exact `APPROVE CHANGE <id>` command while authenticated with the private MARK AI access key.

Change proposals are stored in D1, expire after 24 hours, and are checked against the original file SHA before applying. An approved change is committed to a separate `mark-ai/proposal-<id>` review branch. This approval flow does not change `main` and does not automatically deploy the proposed code. Review and test the branch before merging or deploying it.

Keep the GitHub token restricted to only the repositories MARK AI needs. Do not grant broad organization access or unrelated permissions.

## Validation and health check

GitHub Actions validates Worker JavaScript syntax, runs the Node.js smoke tests, and performs Wrangler dry-run builds for the default and explicit staging configurations on this branch. Both target the isolated staging Worker; the production main branch is separate.

The smoke and release-readiness tests cover:
- Health and homepage responses.
- Missing-provider Standalone Mode.
- Gemini-only operation.
- Groq fallback after Gemini failure.
- Standalone fallback after both providers fail.
- Authentication checks for protected task, memory, and approval routes.

The `/health` endpoint confirms that the Worker is online. It does not by itself verify AI-provider or GitHub connectivity, or prove that a specific pull request was deployed.

After a staging-only deployment, check the deployed revision in Cloudflare and run:

```sh
node scripts/verify-staging.mjs
```

This read-only command compares the live staging homepage byte-for-byte with the checked-out Worker source. A mismatch blocks deployment verification; a match confirms the homepage only, not backend commit identity. No credentials are required. Keep the Cloudflare deployment source on the staging branch, and advance that branch only after reviewing the desired V6 changes. Never merge to or deploy production as part of this process.

See [the V6 release runbook](docs/V6_RELEASE_RUNBOOK.md) for validation, security, and production rollback steps.
