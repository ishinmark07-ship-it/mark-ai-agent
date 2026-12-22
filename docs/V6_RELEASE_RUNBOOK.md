# MARK AI V6 release candidate — staging first

## Access and operating costs
MARK AI is a single-user personal assistant, not a multi-tenant public service. Chat and GitHub access require the existing private MARK AI memory key by default. The web UI verifies it using a password-masked dialog; signed-in conversation history is stored only in the current tab. Saved server-side tasks/memories remain in D1. The unauthenticated health endpoint and home page are intentionally available. Keep the key unique/high entropy, never share it, and do not set `MARK_AI_REQUIRE_ACCESS=false` on a deployed Worker. This prevents anonymous consumption of free-tier AI and GitHub quotas. The free-tier budget is unchanged; verify provider/account limits before a public or multi-user release.

## Staging validation
1. Keep both Wrangler configs on `mark-ai-agent-staging`, binding only `mark-ai-memory-staging`.
2. Run `node --test` with Node.js 22.13+ (CI uses Node 22), including real local SQLite migration and persistence tests, then both Wrangler dry runs.
3. Confirm the deployed revision matches the staging branch, and run `node scripts/verify-staging.mjs`.
4. Verify an unauthorized chat, memory, tasks and approval request receives 401, then unlock with the existing private key. Do not paste it into a chat.
5. Verify real Gemini and Groq responses, controlled provider outage and recovery, local task action and persistence, read-only repository access, copy and mobile controls. Real GitHub writes are not necessary for a release check; the automated tests simulate approval and verify the review-branch isolation.
6. Verify on an actual Android device if possible; a desktop browser or CSS assertions do not certify physical-device compatibility.

## Production release — separate explicit approval required
The currently deployed V5 Worker `mark-ai-agent` and its `main` branch are not modified by this staging release. The current production config in main identifies D1 `mark-ai-memory` with id `20465505-5179-44ca-89db-b84abe530a10`. Do not use either staging config to deploy to production.
- Review the release diff against the live production commit. Use an explicitly reviewed production release branch/config; preserve the original production Worker name and D1 id. Do not merge staging Wrangler config directly to main.
- Read Cloudflare production settings and deployment source; record the currently deployed Worker version ID and git SHA. Check production free-tier quotas, encrypted provider, memory, and limited GitHub secrets, and the allowlist. Never copy secret values into source or output.
- Inspect production schema with read-only PRAGMA checks and ensure required tables/columns/indexes exist. Record a recoverable D1 snapshot/bookmark or export before any separately approved schema work. Do not apply migrations/staging to production.
- Perform an explicit release approval checkpoint with the owner. Deploy the reviewed production configuration only, then verify health, authenticated chat, memory/task access, repository read, and provider behavior. Compare key security controls to staging.
- If validation fails, roll back the Worker to its recorded V5 version and verify health. Preserve the production database; do not restore a D1 snapshot unless a separately reviewed data recovery is necessary. Record the final commit/version and results. No production data is to be deleted as part of this rollout.

## Known scope
Physical Android device testing and production-specific configuration/rollback snapshot must be verified before public launch. A production release cannot be inferred from staging CI success.

## Staging verification record — December 22, 2026 (Asia/Manila)
Validation was performed on the deployed staging revision `21e825c2ce5c980683becdf716ff463bdb893fd3` (release candidate `29fd8bbfd524230c7d0c44e3fda2247bc6f346f5` plus a temporary, restricted diagnostic route). The diagnostic used the same Worker handler with only per-request test overrides. No existing key values were changed or displayed.

| Test | Result |
|---|---|
| Live primary provider | PASS — Gemini `gemini-3.5-flash-lite`, HTTP 200 |
| Forced primary authentication failure | PASS — Gemini HTTP 400, real Groq `openai/gpt-oss-20b` response HTTP 200 |
| Forced failures of both providers | PASS — Gemini HTTP 400, Groq HTTP 401, Standalone returned HTTP 200 |
| Next-request provider recovery | PASS — real Gemini response HTTP 200 |
| Live authenticated memory write/read | PASS — unique synthetic fixture saved and read via separate handler requests |
| Live task create/read/update | PASS — local task command succeeded with AI disabled; saved status updated and re-read |
| Synthetic test records | PASS — cleaned by exact unique fixture values; absence confirmed |
| Live authorized repository read | PASS — exact known first comment from `scripts/verify-staging.mjs` returned |
| Wrong key live browser test | PASS — masked access dialog rejected a synthetic invalid key |
| Automated suite | PASS — 33 tests (including SQLite reopen, security and mocked review branch write) |
| Desktop live interface | PASS — chat entry, masked private key dialog, controls rendered; no horizontal overflow at observed desktop viewport |
| Physical Android | Pending — requires real-device confirmation |

The temporary diagnostic secret was deleted from the isolated staging Worker after the tests. This release removes all temporary diagnostic route code. The original five encrypted secrets and D1 staging binding were retained. GitHub change application was tested through a mock; no live branch write or production deployment was performed. Physical Android testing and production-specific backup/rollback checkpoint remain pending.
