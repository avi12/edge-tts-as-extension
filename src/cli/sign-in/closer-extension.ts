import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { CHAT_CAPABILITY } from "@/lib/claude-tts/constants";

import { SIGN_IN_FOLDER } from "./sign-in-folder";

const SCRIPT_FILE = "background.js";

// Asks for the account's organizations, one of which must chat for the voices to be there, whenever the site sets a cookie or a page finishes loading
function createScript(checkUrl: string) {
  return `
async function closeOnceSignedIn() {
  const response = await fetch(${JSON.stringify(checkUrl)}, { credentials: "include" }).catch(() => null);
  const organizations = response?.ok ? await response.json() : [];
  if (!organizations.some(({ capabilities }) => capabilities.includes(${JSON.stringify(CHAT_CAPABILITY)}))) {
    return;
  }

  for (const { id } of await chrome.windows.getAll()) {
    await chrome.windows.remove(id);
  }
}

chrome.cookies.onChanged.addListener(({ removed }) => removed || closeOnceSignedIn());
chrome.tabs.onUpdated.addListener((_id, { status }) => status === "complete" && closeOnceSignedIn());
// The page may be there before this script is
closeOnceSignedIn();
`;
}

// An extension of our own, loaded into the sign-in window alone, which does nothing but close it. Its folder is named
// by its content, because a browser keeps running the script it remembers from a folder
export async function writeCloserExtension(checkUrl: string) {
  const script = createScript(checkUrl);
  const { protocol, hostname } = new URL(checkUrl);
  const manifest = JSON.stringify({
    manifest_version: 3,
    name: "Closes the sign-in window",
    version: "1",
    permissions: ["cookies"],
    host_permissions: [`${protocol}//${hostname}/*`],
    background: {
      service_worker: SCRIPT_FILE
    }
  });
  const digest = createHash("sha256").update(manifest).update(script).digest("hex");
  const folder = path.join(SIGN_IN_FOLDER, "closer", digest);
  await mkdir(folder, { recursive: true });
  await Promise.all([
    writeFile(path.join(folder, "manifest.json"), manifest),
    writeFile(path.join(folder, SCRIPT_FILE), script)
  ]);
  return folder;
}
