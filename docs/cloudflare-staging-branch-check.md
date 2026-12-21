# Cloudflare staging branch

This file confirms the staging deployment source branch is `staging/v6-upgrade`.

The staging Worker must deploy with `npx wrangler deploy --config wrangler.staging.jsonc` from the repository root. Do not deploy the production `main` configuration to the staging Worker.
