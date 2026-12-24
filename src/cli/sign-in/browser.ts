import { type ChildProcess, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

import { z } from "@/lib/zod";

const BROWSER_PATHS = [
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe"
];
const DEBUG_PORT_FILE = "DevToolsActivePort";
const POLL_MS = 250;
const START_TIMEOUT_MS = 15_000;
const DELETE_RETRIES = 10;

// The browser writes where it listens to this file, in its profile, when asked for port 0
// https://chromedevtools.github.io/devtools-protocol/
const debugEndpointSchema = z
  .string()
  .transform(text => text.trim().split("\n"))
  .pipe(z.tuple([z.string().regex(/^\d+$/), z.string().startsWith("/")]));

const commandResultSchema = z.object({
  id: z.number(),
  result: z.object({}).catchall(z.json()).optional(),
  error: z.object({ message: z.string() }).optional()
});

function findBrowserPath() {
  const found = process.env.BROWSER_PATH ?? BROWSER_PATHS.find(browserPath => existsSync(browserPath));
  if (!found) {
    throw new Error("No Edge or Chrome found - set BROWSER_PATH to one");
  }

  return found;
}

async function readDebugEndpoint(profile: string) {
  const deadline = Date.now() + START_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const parsed = debugEndpointSchema.safeParse(
      await readFile(path.join(profile, DEBUG_PORT_FILE), "utf8").catch(() => "")
    );
    if (parsed.success) {
      return parsed.data;
    }

    await sleep(POLL_MS);
  }

  throw new Error("The browser did not say where to be reached");
}

// A window of its own, on a profile made for this and deleted after, so the person signs in without
// touching the browser they use every day. They sign in as they would anywhere: nothing is typed for them
export async function openSignInBrowser(url: string) {
  const profile = await mkdtemp(path.join(tmpdir(), "sign-in-"));
  const child: ChildProcess = spawn(
    findBrowserPath(),
    [`--user-data-dir=${profile}`, "--remote-debugging-port=0", "--no-first-run", "--no-default-browser-check", url],
    { stdio: "ignore" }
  );
  const [port, endpoint] = await readDebugEndpoint(profile);
  const socket = new WebSocket(`ws://127.0.0.1:${port}${endpoint}`);
  await new Promise(resolve => socket.addEventListener("open", resolve, { once: true }));

  let lastId = 0;
  async function send({ method, params = {} }: { method: string; params?: Record<string, string> }) {
    lastId += 1;
    const id = lastId;
    const reply = Promise.withResolvers<z.infer<typeof commandResultSchema>>();
    socket.addEventListener("message", function onMessage(event) {
      const parsed = commandResultSchema.safeParse(JSON.parse(String(event.data)));
      if (!parsed.success || parsed.data.id !== id) {
        return;
      }

      socket.removeEventListener("message", onMessage);
      reply.resolve(parsed.data);
    });
    socket.send(
      JSON.stringify({
        id,
        method,
        params
      })
    );
    const { result, error } = await reply.promise;
    if (error) {
      throw new Error(error.message);
    }

    return result ?? {};
  }

  return {
    send,
    async close() {
      socket.close();
      child.kill();
      await rm(profile, {
        recursive: true,
        force: true,
        maxRetries: DELETE_RETRIES,
        retryDelay: POLL_MS
      });
    }
  };
}
