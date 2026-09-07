import assert from "node:assert/strict";
import test from "node:test";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";

test("renders the authenticated KIPRO shell", async () => {
  await mkdir(".sites-runtime/tests", { recursive: true });
  const bundledWorker = resolve(".sites-runtime/tests/rendered-worker.mjs");
  await build({
    entryPoints: ["dist/server/index.js"],
    outfile: bundledWorker,
    bundle: true,
    format: "esm",
    platform: "node",
    packages: "external",
    plugins: [{
      name: "cloudflare-runtime",
      setup(builder) {
        builder.onResolve({ filter: /^cloudflare:workers$/ }, () => ({ path: "workers", namespace: "test" }));
        builder.onLoad({ filter: /.*/, namespace: "test" }, () => ({ loader: "js", contents: "export const env = {};" }));
      },
    }],
  });
  const workerUrl = pathToFileURL(bundledWorker);
  workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}`);
  const { default: worker } = await import(workerUrl.href);

  const response = await worker.fetch(
    new Request("http://localhost/", {
      headers: {
        accept: "text/html",
        "oai-authenticated-user-id": "render-test",
        "oai-authenticated-user-email": "render-test@example.invalid",
      },
    }),
    {
      ASSETS: {
        fetch: async () => new Response("Not found", { status: 404 }),
      },
    },
    {
      waitUntil() {},
      passThroughOnException() {},
    },
  );

  assert.equal(response.status, 200);
  assert.match(
    response.headers.get("content-type") ?? "",
    /^text\/html\b/i,
  );
  const html = await response.text();
  assert.match(html, /<title>KIPRO · Queens Wharf Hotel<\/title>/);
  assert.match(html, /Opening your kitchen workspace/);
});
