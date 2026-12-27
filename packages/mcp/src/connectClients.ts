import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export type ConnectOutcome = "added" | "already" | "missing";

const mcpEntry = fileURLToPath(new URL("./index.js", import.meta.url));
// Longer than the longest wait_for_messages call (1800 s).
const toolTimeoutSeconds = 1_900;

const run = (command: string, args: string[]) => {
  // On Windows these tools are .cmd files, which only a shell can start.
  const quoted = args.map((arg) => /[\s&()^]/.test(arg) ? `"${arg}"` : arg);
  return process.platform === "win32"
    ? spawnSync([command, ...quoted].join(" "), { shell: true, encoding: "utf8", windowsHide: true })
    : spawnSync(command, args, { encoding: "utf8" });
};

const connectWithCommand = (command: string, addArgs: string[]): ConnectOutcome => {
  const version = run(command, ["--version"]);
  if (version.error || version.status !== 0) return "missing";
  if (run(command, ["mcp", "get", "consilium"]).status === 0) return "already";
  const added = run(command, ["mcp", "add", ...addArgs, "consilium", "--", process.execPath, mcpEntry]);
  if (added.status !== 0) throw new Error((added.stderr || added.stdout || `${command} mcp add failed`).trim());
  return "added";
};

/** Antigravity (app, IDE and CLI) reads one global file; every other entry in it is preserved. */
export const connectAntigravity = (home = homedir()): ConnectOutcome => {
  const path = join(home, ".gemini", "config", "mcp_config.json");
  const installed = [dirname(path), join(home, ".gemini", "antigravity"), join(home, ".gemini", "antigravity-cli")].some(existsSync);
  if (!installed) return "missing";
  const text = existsSync(path) ? readFileSync(path, "utf8").replace(/^\uFEFF/, "") : "";
  let config: { mcpServers?: Record<string, unknown> };
  try {
    config = text.trim() ? JSON.parse(text) : {};
  } catch {
    throw new Error(`${path} is not valid JSON; it was left unchanged.`);
  }
  if (config.mcpServers?.consilium) return "already";
  config.mcpServers = {
    ...config.mcpServers,
    consilium: { command: process.execPath, args: [mcpEntry], timeoutSeconds: toolTimeoutSeconds },
  };
  mkdirSync(dirname(path), { recursive: true });
  const temporary = `${path}.${process.pid}.tmp`;
  writeFileSync(temporary, `${JSON.stringify(config, null, 2)}\n`, "utf8");
  renameSync(temporary, path);
  return "added";
};

export const agentClients: Array<{ name: string; connect: () => ConnectOutcome }> = [
  { name: "Claude Code", connect: () => connectWithCommand("claude", ["--scope", "user"]) },
  { name: "Codex", connect: () => connectWithCommand("codex", []) },
  { name: "Antigravity", connect: () => connectAntigravity() },
];
