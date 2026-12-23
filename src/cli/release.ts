// Usage: bun run release [--notes <file>] [--draft]
// Builds the extension, zips it, signs a .crx with the key in keys/, and creates the GitHub release
// with both attached. The version comes from package.json, the tag is v<version>.

import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { rename } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";

import { name, version } from "@@/package.json";
import { zip } from "wxt";

import { runCli } from "./run-cli";

// The key under [crx] in devserver.toml. The repo never carries it: it is generated once and stays in
// gitignored keys/, and signing with the same one keeps the extension's id stable across releases
const KEY_PATH = "keys/chrome.pem";

// Chrome itself packs the .crx, through the shared dev server. Without a key it would sign with a new
// one, and so change the extension's id for everyone who installed it. CHROME_PATH names a Chrome that is
// not in its usual folder
// https://developer.chrome.com/docs/extensions/how-to/distribute/host-on-linux#create
function packCrx() {
  if (!existsSync(KEY_PATH)) {
    throw new Error(`No signing key at ${KEY_PATH} - generate one with "openssl genrsa -out ${KEY_PATH} 2048"`);
  }

  execFileSync("bun", ["run", "devtool", "crx"], { stdio: "inherit" });
}

await runCli(async () => {
  const { values } = parseArgs({
    options: {
      notes: {
        type: "string"
      },
      draft: {
        type: "boolean"
      }
    }
  });
  const tag = `v${version}`;

  // zip() builds first and returns what it wrote, the extension archive ahead of any sources archive
  const [zipPath] = await zip();
  if (zipPath === undefined) {
    throw new Error("wxt zip wrote no archive");
  }

  packCrx();
  // The dev server names the .crx as WXT names the zip, with the browser in it. Published releases carry
  // the name without it
  const crxPath = path.join(path.dirname(zipPath), `${name}-${version}.crx`);
  await rename(zipPath.replace(/zip$/, "crx"), crxPath);

  const notesArgs = values.notes ? ["--notes-file", values.notes] : ["--generate-notes"];
  const draftArgs = values.draft ? ["--draft"] : [];
  execFileSync("gh", ["release", "create", tag, zipPath, crxPath, "--title", tag, ...notesArgs, ...draftArgs], {
    stdio: "inherit"
  });
  console.log(`Released ${tag} with ${path.basename(zipPath)} and ${path.basename(crxPath)}`);
});
