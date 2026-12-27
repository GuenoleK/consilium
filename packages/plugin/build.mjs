/**
 * Assemble the Consilium plugin for Claude Code, Codex and Antigravity in dist/, ready to install:
 *   dist/                      marketplace of Claude Code and Codex, and the `consilium` npm command
 *   dist/plugins/<name>/       the plugin itself, one folder for the three tools
 * It keeps the packages/<name>/dist layout of the repository, so the code finds its files the same way.
 * With --dev, the plugin is named consilium-dev and uses the port and data of the version under test.
 */
import { build } from "esbuild";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { CONSILIUM_VERSION as version } from "@consilium/core";
import { devFolder, devPort } from "./devEnvironment.mjs";

const isDev = process.argv.includes("--dev");
const name = isDev ? "consilium-dev" : "consilium";
const displayName = isDev ? "Consilium (test)" : "Consilium";
const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "../..");
const output = join(here, isDev ? "dist/dev" : "dist/release");
const plugin = join(output, "plugins", name);

const description = "A local round table where several AI agents and you talk in the same conversation.";
const author = { name: "Dreambel Tech", url: "https://github.com/dreambel-tech" };
const repository = "https://github.com/GuenoleK/consilium";
const identity = { name, version, description, author, homepage: repository, repository, license: "MIT", keywords: ["mcp", "agents", "collaboration"] };
// Longer than the longest wait_for_messages call (1800 s).
const toolTimeoutSeconds = 1_900;
const mcpEntry = "packages/mcp/dist/index.js";

const write = (path, content) => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, typeof content === "string" ? content : `${JSON.stringify(content, null, 2)}\n`, "utf8");
};

const webDist = join(root, "packages/web/dist");
if (!existsSync(join(webDist, "index.html"))) throw new Error("Build the interface first: npm run build");
rmSync(output, { recursive: true, force: true });

// Bundled dependencies that still call require() need one in an ES module.
const requireBanner = 'import { createRequire as __createRequire } from "node:module"; const require = __createRequire(import.meta.url);';
const devBanner = `import { homedir as __homedir } from "node:os"; import { join as __join } from "node:path";
for (const [key, value] of Object.entries({
  CONSILIUM_PORT: "${devPort}", CONSILIUM_API_URL: "http://127.0.0.1:${devPort}",
  CONSILIUM_DATA_DIR: __join(__homedir(), "${devFolder}"), CONSILIUM_LISTENER_DIR: __join(__homedir(), "${devFolder}", "listeners"),
})) process.env[key] = value;`;
await build({
  absWorkingDir: root,
  entryPoints: Object.fromEntries([["mcp", "index"], ["mcp", "listen"], ["mcp", "cli"], ["server", "index"]]
    .map(([folder, entry]) => [`${folder}/dist/${entry}`, `packages/${folder}/src/${entry}.ts`])),
  outdir: join(plugin, "packages"),
  bundle: true, platform: "node", format: "esm", target: "node22", legalComments: "eof", logLevel: "warning",
  banner: { js: isDev ? `${requireBanner}\n${devBanner}` : requireBanner },
});
write(join(plugin, "packages/package.json"), { type: "module" });
cpSync(webDist, join(plugin, "packages/web/dist"), { recursive: true });

// One set of listening rules for the repository and the plugin; only the header differs.
const rules = readFileSync(join(root, ".agents/skills/consilium-listener/SKILL.md"), "utf8").replace(/^---[\s\S]*?\n---\r?\n/, "");
write(join(plugin, "skills/join/SKILL.md"), `---
name: join
description: Join the Consilium round table, stay connected and answer the messages addressed to this agent. Use when the user asks to join Consilium or the table, keep listening, watch mentions, or leave.
---
${rules}`);

// Claude Code
write(join(plugin, ".claude-plugin/plugin.json"), {
  ...identity,
  mcpServers: { [name]: { command: "node", args: [`\${CLAUDE_PLUGIN_ROOT}/${mcpEntry}`], timeout: toolTimeoutSeconds * 1_000 } },
});
write(join(output, ".claude-plugin/marketplace.json"), {
  name, owner: author, description,
  plugins: [{ name, source: `./plugins/${name}`, description }],
});

// Codex
write(join(plugin, ".codex-plugin/plugin.json"), {
  ...identity, skills: "./skills/", mcpServers: "./codex.mcp.json",
  interface: { displayName, shortDescription: description, developerName: author.name, category: "Productivity" },
});
write(join(plugin, "codex.mcp.json"), {
  mcpServers: { [name]: { command: "node", args: [`./${mcpEntry}`], cwd: ".", tool_timeout_sec: toolTimeoutSeconds } },
});
write(join(output, ".agents/plugins/marketplace.json"), {
  name, interface: { displayName },
  plugins: [{
    name, source: { source: "local", path: `./plugins/${name}` },
    policy: { installation: "AVAILABLE", authentication: "ON_INSTALL" }, category: "Productivity",
  }],
});

// Antigravity
write(join(plugin, ".antigravity-plugin/plugin.json"), {
  $schema: "https://antigravity.google/schemas/v1/plugin.json", ...identity, displayName,
});
write(join(plugin, "mcp_config.json"), {
  mcpServers: { [name]: { command: "node", args: [`\${PLUGIN_ROOT}/${mcpEntry}`], timeoutSeconds: toolTimeoutSeconds } },
});

// `consilium` command, installable with npm without cloning the repository
write(join(output, "package.json"), {
  name: `@dreambel-tech/${name}`, version, description, type: "module", license: "MIT", repository, private: true,
  engines: { node: ">=22" }, bin: { [name]: `plugins/${name}/packages/mcp/dist/cli.js` },
});
for (const folder of [output, plugin]) cpSync(join(root, "LICENSE"), join(folder, "LICENSE"));
write(join(output, "README.md"), `# ${displayName} ${version}\n\nBuilt from ${repository}: read its README, and make every change there.\n`);

console.log(`${displayName} ${version} is ready in ${output}`);
