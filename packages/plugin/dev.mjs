import { spawn } from "node:child_process";
import { devEnvironment } from "./devEnvironment.mjs";

// Values set by the user win over the test ones.
const child = spawn("npm run dev:watch", { shell: true, stdio: "inherit", env: { ...devEnvironment, ...process.env } });
child.once("exit", (code) => { process.exitCode = code ?? 1; });
