import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { CONSILIUM_VERSION } from "@consilium/core";
import { connectAntigravity } from "../src/connectClients.js";
import { ServerProcess } from "../src/serverProcess.js";

const temporaryFolder = (context: TestContext, release?: () => Promise<unknown>) => {
  const folder = mkdtempSync(join(tmpdir(), "consilium-server-"));
  context.after(async () => {
    await release?.();
    rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });
  return folder;
};

const freePort = async () => {
  const probe = createServer().listen(0, "127.0.0.1");
  await new Promise((resolve) => probe.once("listening", resolve));
  const { port } = probe.address() as AddressInfo;
  await new Promise((resolve) => probe.close(resolve));
  return port;
};

const setup = async (context: TestContext) => {
  let server: ServerProcess | undefined;
  // A running server keeps its folder busy: stop it before removing the folder.
  const dataDir = temporaryFolder(context, async () => server?.stop());
  const serverEntry = join(dataDir, "fake-server.mjs");
  writeFileSync(serverEntry, `import { createServer } from "node:http";
createServer((_, response) => response.setHeader("content-type", "application/json").end(JSON.stringify({ ok: true, pid: process.pid, version: process.env.FAKE_VERSION || "${CONSILIUM_VERSION}" })))
  .listen(Number(process.env.CONSILIUM_PORT), "127.0.0.1");`);
  const options = { baseUrl: `http://127.0.0.1:${await freePort()}`, dataDir, serverEntry };
  server = new ServerProcess(options);
  return { server, options };
};

test("starts the server once, finds it again and stops it", async (context) => {
  const { server, options } = await setup(context);
  assert.equal(await server.ensure(), "started");
  assert.equal(await server.ensure(), "running");
  assert.equal(server.wasStopped, false);
  assert.equal(await new ServerProcess(options).stop(), "stopped");
  assert.equal(server.wasStopped, true);
  assert.equal(await server.stop(), "not-running");
  assert.equal(await server.ensure(), "started");
  assert.equal(server.wasStopped, false);
});

test("two agents starting at the same time share one server that can still be stopped", async (context) => {
  const { server, options } = await setup(context);
  const other = new ServerProcess(options);
  await Promise.all([server.ensure(), other.ensure()]);
  assert.equal(await other.stop(), "stopped");
});

test("never stops a server started another way, nor takes a port used by another program", async (context) => {
  const { options } = await setup(context);
  let body: unknown = { ok: true, pid: process.pid };
  const foreign = createServer((_, response) => { response.end(JSON.stringify(body)); }).listen(0, "127.0.0.1");
  await new Promise((resolve) => foreign.once("listening", resolve));
  context.after(() => { foreign.closeAllConnections(); foreign.close(); });
  const server = new ServerProcess({ ...options, baseUrl: `http://127.0.0.1:${(foreign.address() as AddressInfo).port}` });
  assert.equal(await server.stop(), "not-ours");
  body = { hello: "world" };
  await assert.rejects(server.ensure(), /used by another program/);
});

test("a newer copy replaces the site left by an older one, never the reverse", async (context) => {
  const { options } = await setup(context);
  const copy = async (version: string) => {
    process.env.FAKE_VERSION = version;
    const server = new ServerProcess({ ...options, version });
    const outcome = await server.ensure();
    const probe = await server.probe();
    return [outcome, probe.state === "up" && probe.version];
  };
  context.after(() => { delete process.env.FAKE_VERSION; });
  assert.deepEqual(await copy("0.9.0"), ["started", "0.9.0"]);
  assert.deepEqual(await copy("0.10.0"), ["started", "0.10.0"]);
  assert.deepEqual(await copy("0.9.0"), ["running", "0.10.0"]);
  assert.deepEqual(await copy("0.10.0"), ["running", "0.10.0"]);
  assert.equal(new ServerProcess(options).wasStopped, false);
});

test("explains why the server cannot start", async (context) => {
  const { options } = await setup(context);
  writeFileSync(options.serverEntry, "process.exit(1);");
  await assert.rejects(new ServerProcess({ ...options, startTimeoutMs: 1_500 }).ensure(), /could not start.*server\.log/);
  await assert.rejects(new ServerProcess({ ...options, serverEntry: "missing.js" }).ensure(), /not built yet/);
  await assert.rejects(new ServerProcess({ ...options, baseUrl: "http://consilium.invalid" }).ensure(), /only a local server/);
});

test("connecting Antigravity keeps its other servers and never replaces an existing entry", (context) => {
  const home = temporaryFolder(context);
  assert.equal(connectAntigravity(home), "missing");
  const folder = join(home, ".gemini", "config");
  const path = join(folder, "mcp_config.json");
  mkdirSync(folder, { recursive: true });
  writeFileSync(path, JSON.stringify({ mcpServers: { stitch: { url: "https://example.test" } }, other: 1 }));
  assert.equal(connectAntigravity(home), "added");
  const saved = JSON.parse(readFileSync(path, "utf8"));
  assert.deepEqual(saved.mcpServers.stitch, { url: "https://example.test" });
  assert.equal(saved.other, 1);
  assert.equal(saved.mcpServers.consilium.timeoutSeconds, 1_900);
  assert.equal(connectAntigravity(home), "already");
  writeFileSync(path, "{ broken");
  assert.throws(() => connectAntigravity(home), /left unchanged/);
  assert.equal(readFileSync(path, "utf8"), "{ broken");
});
