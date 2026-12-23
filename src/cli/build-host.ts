// Writes what an app needs to host narrated pages: the narration runtime it embeds in each page
// (narration-runtime.js) and the Node module that lists voices and records clips (narration-service.mjs)

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { build } from "esbuild";

import { runCli } from "./run-cli";
import { bundleRuntime } from "./runtime-bundle";

const USAGE = "Usage: bun run build:host <dir>";
const SERVICE_ENTRY = path.join(import.meta.dirname, "..", "narration-host", "service.ts");
// node22 is the floor whose global WebSocket is undici's and takes the headers openEdgeSocket sets
// https://nodejs.org/api/globals.html#websocket
const SERVICE_TARGET = "node22";

enum HostFile {
  RUNTIME = "narration-runtime.js",
  SERVICE = "narration-service.mjs"
}

await runCli(async () => {
  const [directoryArgument] = process.argv.slice(2);
  if (!directoryArgument) {
    throw new Error(USAGE);
  }

  const directory = path.resolve(directoryArgument);
  await mkdir(directory, { recursive: true });
  await writeFile(path.join(directory, HostFile.RUNTIME), await bundleRuntime());
  await build({
    entryPoints: [SERVICE_ENTRY],
    outfile: path.join(directory, HostFile.SERVICE),
    bundle: true,
    platform: "node",
    format: "esm",
    target: SERVICE_TARGET
  });
  console.log(`Wrote ${HostFile.RUNTIME} and ${HostFile.SERVICE} into ${directory}`);
});
