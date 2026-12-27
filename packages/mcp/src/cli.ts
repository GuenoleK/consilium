#!/usr/bin/env node
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { agentClients } from "./connectClients.js";
import { ServerProcess } from "./serverProcess.js";

const usage = `Usage: consilium [command]

  (none)    start Consilium if needed and open it in the browser
  start     start Consilium without opening it
  stop      stop Consilium
  status    say whether Consilium is running
  connect   add Consilium to Claude Code, Codex and Antigravity
  listen    wait for messages outside the model loop (see the README)`;

const openBrowser = (url: string) => {
  const [command, args] = process.platform === "win32" ? ["rundll32", ["url.dll,FileProtocolHandler", url]]
    : process.platform === "darwin" ? ["open", [url]] : ["xdg-open", [url]];
  const child = spawn(command as string, args as string[], { detached: true, stdio: "ignore" });
  child.once("error", () => console.log(`Open ${url} in your browser.`));
  child.unref();
};

const connect = () => {
  const labels = { added: "added, restart it to use Consilium", already: "already connected", missing: "not installed" };
  for (const { name, connect: connectClient } of agentClients) {
    try {
      console.log(`${name}: ${labels[connectClient()]}`);
    } catch (error) {
      process.exitCode = 1;
      console.error(`${name}: ${(error as Error).message}`);
    }
  }
};

const main = async (command = "open") => {
  const server = new ServerProcess();
  switch (command) {
    case "open":
    case "start": {
      const outcome = await server.ensure();
      console.log(`Consilium is ${outcome === "started" ? "ready" : "already running"}: ${server.url}`);
      if (server.isLocal && !existsSync(fileURLToPath(new URL("../../web/dist/index.html", import.meta.url)))) {
        console.log("The interface is not built yet: run `npm run build` in the Consilium folder.");
      } else if (command === "open") openBrowser(server.url);
      return;
    }
    case "stop": {
      const outcome = await server.stop();
      if (outcome === "not-ours") {
        process.exitCode = 1;
        console.error("Consilium was started another way (for example `npm run dev`): stop it there.");
      } else console.log(outcome === "stopped" ? "Consilium is stopped." : "Consilium is not running.");
      return;
    }
    case "status": {
      const { state } = await server.probe();
      console.log(state === "up" ? `Consilium is running: ${server.url}`
        : state === "foreign" ? `Another program is using ${server.url}.` : "Consilium is not running.");
      return;
    }
    case "connect":
      return connect();
    case "listen":
      process.argv.splice(2, 1);
      await import("./listen.js");
      return;
    case "help":
    case "--help":
    case "-h":
      console.log(usage);
      return;
    default:
      process.exitCode = 1;
      console.error(`Unknown command: ${command}\n\n${usage}`);
  }
};

main(process.argv[2]).catch((error: Error) => {
  process.exitCode = 1;
  console.error(error.message);
});
