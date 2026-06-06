import test from "node:test";
import assert from "node:assert/strict";
import { runSmokeChecks } from "../src/smoke.mjs";

test("runSmokeChecks validates status, JSON, text, and headers", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (url.endsWith("/health")) {
      return new Response(JSON.stringify({ configuration: { ready: true } }), {
        status: 200,
        headers: { "content-type": "application/json" }
      });
    }

    if (url.endsWith("/redirect")) {
      return new Response("", {
        status: 302,
        headers: { location: "https://team.cloudflareaccess.com/login" }
      });
    }

    return new Response("hello worker", {
      status: 200,
      headers: { "content-type": "text/plain" }
    });
  };

  try {
    const results = await runSmokeChecks([
      {
        name: "health",
        url: "https://example.com/health",
        expectStatus: 200,
        expectJson: { "configuration.ready": true }
      },
      {
        name: "redirect",
        url: "https://example.com/redirect",
        method: "HEAD",
        redirect: "manual",
        expectStatus: 302,
        expectHeaderIncludes: { location: "cloudflareaccess.com" }
      },
      {
        name: "text",
        url: "https://example.com/text",
        expectTextIncludes: "worker"
      }
    ], { logger: { log() {} } });

    assert.deepEqual(results.map((result) => result.status), [200, 302, 200]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
