// Read-only verification against the named staging service; never accesses production.
import { createHash } from "node:crypto";
import worker from "../src/index.js";

const STAGING_URL = "https://mark-ai-agent-staging.businessmailaccs777.workers.dev";
const hash = (text) => createHash("sha256").update(text).digest("hex");

async function read(path) {
  const response = await fetch(STAGING_URL + path, {
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(20000)
  });
  if (!response.ok) throw new Error(path + " returned HTTP " + response.status);
  return response.text();
}

try {
  const health = JSON.parse(await read("/health"));
  if (health.status !== "online" || health.agent !== "MARK AI") {
    throw new Error("Unexpected staging health response.");
  }
  console.log("PASS: staging Worker health");
  const live = await read("/");
  const expected = await (await worker.fetch(new Request(STAGING_URL + "/"), {})).text();
  console.log("Expected homepage SHA-256:", hash(expected));
  console.log("Live homepage SHA-256:    ", hash(live));
  if (live !== expected) {
    throw new Error("Live staging homepage does not match this checkout. Verify the Cloudflare deployment branch and commit before runtime testing.");
  }
  console.log("PASS: live staging homepage matches this checkout byte for byte.");
  console.log("This comparison is not proof of the backend commit. Check the Cloudflare deployment commit separately.");
} catch (error) {
  console.error("FAIL:", error.message);
  process.exitCode = 1;
}
