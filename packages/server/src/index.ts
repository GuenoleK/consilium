import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { serve } from "@hono/node-server";
import { createApp } from "./app.js";

const port = Number(process.env.CONSILIUM_PORT || 4337);
const defaultStaticDir = join(dirname(fileURLToPath(import.meta.url)), "../../web/dist");
const configuredStaticDir = process.env.CONSILIUM_STATIC_DIR || defaultStaticDir;
const staticDir = existsSync(join(configuredStaticDir, "index.html")) ? configuredStaticDir : undefined;

serve({ fetch: createApp(undefined, { staticDir }).fetch, hostname: "127.0.0.1", port });
console.log(`Consilium API listening on http://127.0.0.1:${port}${staticDir ? ` (serving UI from ${staticDir})` : ""}`);
