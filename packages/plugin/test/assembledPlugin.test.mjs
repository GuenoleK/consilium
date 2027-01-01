import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { CONSILIUM_VERSION } from "@consilium/core";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const release = join(dirname(fileURLToPath(import.meta.url)), "../dist/release");
const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));
const freePort = () => new Promise((resolve) => {
  const probe = createServer().listen(0, "127.0.0.1", () => {
    const { port } = probe.address();
    probe.close(() => resolve(port));
  });
});

// The three tools copy the plugin folder elsewhere: nothing may depend on the repository.
test("the plugin works from any folder, each tool's declaration included", async (context) => {
  const folder = mkdtempSync(join(tmpdir(), "consilium plugin "));
  const plugin = join(folder, "consilium");
  cpSync(join(release, "plugins/consilium"), plugin, { recursive: true });
  const port = await freePort();
  const env = {
    ...process.env, CONSILIUM_PORT: String(port), CONSILIUM_API_URL: `http://127.0.0.1:${port}`,
    CONSILIUM_DATA_DIR: join(folder, "data"), CONSILIUM_LISTENER_DIR: join(folder, "data/listeners"),
  };
  const cli = (...args) => execFileSync(process.execPath, [join(plugin, "packages/mcp/dist/cli.js"), ...args], { env, encoding: "utf8" });
  let client;
  context.after(async () => {
    await client?.close();
    try { cli("stop"); } finally { rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); }
  });

  const declarations = {
    "Claude Code": [readJson(join(plugin, ".claude-plugin/plugin.json")).mcpServers, "${CLAUDE_PLUGIN_ROOT}"],
    Codex: [readJson(join(plugin, "codex.mcp.json")).mcpServers, "."],
    Antigravity: [readJson(join(plugin, "mcp_config.json")).mcpServers, "${PLUGIN_ROOT}"],
  };
  for (const [tool, [servers, pluginRoot]] of Object.entries(declarations)) {
    assert.ok(existsSync(servers.consilium.args[0].replace(pluginRoot, plugin)), `${tool} points to a missing file`);
  }

  client = new Client({ name: "plugin-test", version: "1" });
  await client.connect(new StdioClientTransport({ command: "node", args: declarations.Codex[0].consilium.args, cwd: plugin, env, stderr: "ignore" }));
  assert.equal(client.getServerVersion().version, CONSILIUM_VERSION);
  const registered = await client.callTool({ name: "register_agent", arguments: { agentId: "tester", agentName: "Tester", model: "none" } });
  const { webUrl, listenCommand } = JSON.parse(registered.content[0].text);
  assert.equal(webUrl, `http://127.0.0.1:${port}`);

  // Some tools share one connection between their conversations: a second one must not become the first.
  const register = async (extra) => JSON.parse((await client.callTool({ name: "register_agent", arguments: { agentId: "tester", agentName: "Tester", model: "none", ...extra } })).content[0].text);
  const second = await register({});
  assert.deepEqual([second.registered, second.suggestedId], [false, "tester-2"]);
  assert.equal((await register({ agentId: second.suggestedId, agentName: second.suggestedName })).registered, true);
  assert.equal((await register({ resume: true })).registered, true);

  const page = await (await fetch(webUrl)).text();
  const script = page.match(/src="([^"]+\.js)"/)[1];
  assert.equal((await fetch(new URL(script, webUrl))).status, 200);
  assert.equal((await (await fetch(`${webUrl}/api/health`)).json()).version, CONSILIUM_VERSION);

  const listened = JSON.parse(execFileSync(listenCommand.replace("--timeout 3600", "--timeout 1"), { shell: true, env, encoding: "utf8" }));
  assert.equal(listened.timedOut, true);
});
