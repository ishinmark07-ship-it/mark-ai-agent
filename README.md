# MARK AI Personal Assistant

A mobile-friendly AI assistant and project manager powered by Google Gemini and Cloudflare Workers.

## Deploy with Cloudflare Workers

1. Open the Worker named `mark-ai-agent`.
2. Connect this GitHub repository: `ishinmark07-ship-it/mark-ai-agent`.
3. Use the repository root as the build/deploy directory. Entry point: `src/index.js`; Wrangler config: `wrangler.jsonc`.
4. Under **Settings → Variables and Secrets**, configure:
   - Secret `GEMINI_API_KEY`: your Gemini API key.
   - Secret `MARK_MEMORY_TOKEN`: a private access key for task, memory, and code-change approval actions.
   - Secret `GITHUB_TOKEN`: a GitHub fine-grained personal access token limited to the exact repositories MARK AI is allowed to inspect and modify. Grant **Contents: Read and write**. The token is used server-side only; never put it in browser code or this repository.
   - Variable `GITHUB_ALLOWED_REPOS`: comma-separated full repository names, for example `ishinmark07-ship-it/mark-ai-agent,ishinmark07-ship-it/zombie-survival-game`.
5. Save and deploy the Worker.

Never put API keys or tokens in this repository, browser code, or chat messages. Configure secrets in Cloudflare Worker settings only.

## GitHub project access and safe changes

MARK AI supports:
- Listing files and folders in allowlisted repositories.
- Reading text files and inspecting focused line ranges.
- Preparing an exact text-replacement proposal after reading the latest source.
- Applying a proposal only after the user enters its exact `APPROVE CHANGE <id>` command while authenticated with the private MARK AI access key.

Change proposals are stored in the D1 database, expire after 24 hours, and are checked against the original file SHA before applying. An approved change is committed to a separate `mark-ai/proposal-<id>` review branch. The `main` branch is not changed by this approval flow, and the Worker does not automatically deploy the proposed code. Review and test the branch before merging or deploying it.

The GitHub token must have Contents read/write permission because the approval endpoint creates a branch and commits the approved file. Keep the token restricted to only the repositories MARK AI needs. Do not grant broad organization access or unrelated permissions.

## Validation

GitHub Actions checks Worker JavaScript syntax, runs the Node.js smoke tests, and performs a Wrangler dry-run build on pull requests and pushes to the main, mark-ai, and staging branches.

## Health check

- Home page: the chat interface.
- `/health`: checks whether the Worker is online.

The Worker calls Gemini and GitHub server-side, so credentials are not exposed to visitors.
