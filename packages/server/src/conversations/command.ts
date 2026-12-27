import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";

/** The site may have been started from a Claude session: its identity and sign-in must not reach another agent. */
const cleanEnvironment = () => Object.fromEntries(Object.entries(process.env).filter(([key]) =>
  !/^(CLAUDECODE$|CLAUDE_CODE_|CLAUDE_AGENT_SDK_|CLAUDE_PID$|CLAUDE_EFFORT$|CLAUDE_PREVIEW_)/.test(key)
  && !(key === "ANTHROPIC_BASE_URL" && process.env.CLAUDECODE)));

export const findCommand = (name: string, otherFolders: string[] = []) => {
  const names = process.platform === "win32" ? [`${name}.exe`, `${name}.cmd`] : [name];
  const folders = [...(process.env.PATH || "").split(delimiter), join(homedir(), ".local", "bin"), ...otherFolders];
  return folders.flatMap((folder) => folder ? names.map((file) => join(folder, file)) : []).find(existsSync);
};

export const startCommand = (command: string, args: string[], cwd?: string) => {
  // Only a shell can start a .cmd file. No argument comes from a message: the text goes through stdin.
  const shell = command.endsWith(".cmd");
  const child = spawn(shell ? `"${command}"` : command, args, { cwd, env: cleanEnvironment(), shell, windowsHide: true });
  child.stdin.on("error", () => undefined);
  const stop = () => {
    if (process.platform === "win32" && child.pid) spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], { windowsHide: true });
    else child.kill();
  };
  return { child, stop };
};

export interface RunOptions { cwd?: string; input?: string; signal?: AbortSignal; timeoutMs: number }
export type Run = (args: string[], options: RunOptions) => Promise<string>;

/** Runs a command to its end and returns what it wrote, even when it stopped on an error it explained there. */
export const runCommand = (command: string, args: string[], { cwd, input = "", signal, timeoutMs }: RunOptions) =>
  new Promise<string>((resolve, reject) => {
    const { child, stop } = startCommand(command, args, cwd);
    const timer = setTimeout(() => { stop(); reject(new Error("No answer in time")); }, timeoutMs);
    let output = "";
    let errors = "";
    child.stdout.setEncoding("utf8").on("data", (chunk) => { output += chunk; });
    child.stderr.setEncoding("utf8").on("data", (chunk) => { errors = (errors + chunk).slice(-4_000); });
    child.stdin.end(input);
    const finish = (settle: () => void) => { clearTimeout(timer); signal?.removeEventListener("abort", stop); settle(); };
    child.on("error", (error) => finish(() => reject(error)));
    child.on("close", (code) => finish(() => code === 0 || output.trim() ? resolve(output) : reject(new Error(errors.trim() || `The command stopped with code ${code}`))));
    if (signal?.aborted) stop();
    else signal?.addEventListener("abort", stop, { once: true });
  });
