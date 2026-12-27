import { homedir } from "node:os";
import { join } from "node:path";

/** The version under test never shares its port or its data with the installed one. */
export const devPort = "4338";
export const devFolder = ".consilium-dev";
export const devEnvironment = {
  CONSILIUM_PORT: devPort,
  CONSILIUM_API_URL: `http://127.0.0.1:${devPort}`,
  CONSILIUM_DATA_DIR: join(homedir(), devFolder),
  CONSILIUM_LISTENER_DIR: join(homedir(), devFolder, "listeners"),
};
