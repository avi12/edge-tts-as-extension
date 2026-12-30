import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { readFile, rm } from "node:fs/promises";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

import { z } from "@/lib/zod";

import { writeCloserExtension } from "./closer-extension";
import { SIGN_IN_FOLDER } from "./sign-in-folder";

const BROWSER_PATHS = [
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe"
];
// Kept between sign-ins, so one the site still takes is read again with nothing to type. It holds those cookies
// as any browser's profile does
const PROFILE = path.join(SIGN_IN_FOLDER, "browser");
const PROFILE_FLAGS = [
  `--user-data-dir=${PROFILE}`,
  "--no-first-run",
  "--no-default-browser-check",
  // Edge signs a new profile in by itself and brings the user's extensions along
  "--disable-sync",
  "--disable-background-mode"
];
// Nothing to see or do in it: it only reads what the sign-in left
const UNSEEN_FLAGS = ["--window-position=-32000,-32000", "--window-size=320,240"];
// A page of any site that runs no script
const PLAIN_PAGE = "/robots.txt";
const DEBUG_PORT_FILE = path.join(PROFILE, "DevToolsActivePort");
const CLOSED_EARLY = "The browser closed too early";
const POLL_MS = 250;
const START_TIMEOUT_MS = 20_000;
const CLOSE_TIMEOUT_MS = 10_000;
const REQUEST_TIMEOUT_MS = 30_000;

// The browser writes where it listens to this file, in its profile, when asked for port 0
// https://chromedevtools.github.io/devtools-protocol/
const debugPortSchema = z
  .string()
  .transform(text => text.split("\n")[0])
  .pipe(z.string().regex(/^\d+$/));

const targetsSchema = z.array(
  z.object({
    type: z.string(),
    url: z.string(),
    webSocketDebuggerUrl: z.url()
  })
);

const commandResultSchema = z.object({
  id: z.number(),
  result: z.object({}).catchall(z.json()).optional(),
  error: z.object({ message: z.string() }).optional()
});

const evaluationSchema = z.object({
  result: z.object({
    value: z.object({
      status: z.int(),
      headers: z.array(z.tuple([z.string(), z.string()])),
      body: z.string()
    })
  })
});

const cookiesSchema = z.object({
  cookies: z.array(
    z.object({
      name: z.string(),
      value: z.string()
    })
  )
});

export class ProfileInUseError extends Error {
  constructor() {
    super("The sign-in window is open already - finish there, or close it and run this again");
  }
}

function findBrowserPath() {
  const found = process.env.BROWSER_PATH ?? BROWSER_PATHS.find(browserPath => existsSync(browserPath));
  if (!found) {
    throw new Error("No Edge or Chrome found - set BROWSER_PATH to one");
  }

  return found;
}

export function hasSignInProfile() {
  return existsSync(PROFILE);
}

// An ordinary window that nothing drives: the person signs in as they would anywhere. It closes by itself once the
// site answers checkUrl, or when they close it. Chrome no longer loads an extension this way, so there they close it
export async function waitForSignInWindow({
  url,
  checkUrl,
  timeoutMs
}: {
  url: string;
  checkUrl: string;
  timeoutMs: number;
}) {
  const closer = await writeCloserExtension(checkUrl);
  const child = spawn(
    findBrowserPath(),
    [...PROFILE_FLAGS, `--disable-extensions-except=${closer}`, `--load-extension=${closer}`, `--app=${url}`],
    { stdio: "ignore" }
  );
  const timeoutId = setTimeout(() => child.kill(), timeoutMs);
  try {
    await once(child, "exit");
  } finally {
    clearTimeout(timeoutId);
  }
}

async function findPage(origin: string) {
  const deadline = Date.now() + START_TIMEOUT_MS;
  while (Date.now() < deadline) {
    await sleep(POLL_MS);
    const port = debugPortSchema.safeParse(await readFile(DEBUG_PORT_FILE, "utf8").catch(() => ""));
    if (!port.success) {
      continue;
    }

    const response = await fetch(`http://127.0.0.1:${port.data}/json/list`).catch(() => null);
    const targets = targetsSchema.safeParse(await response?.json());
    const page = targets.data?.find(({ type, url }) => type === "page" && url.startsWith(origin));
    if (page) {
      return page.webSocketDebuggerUrl;
    }
  }

  throw new Error("The browser that signed in didn't open again");
}

async function connect(address: string) {
  const socket = new WebSocket(address);
  await Promise.race([once(socket, "open"), once(socket, "close")]);
  let lastId = 0;

  return async function send({
    method,
    params = {}
  }: {
    method: string;
    params?: Record<string, z.core.util.JSONType>;
  }) {
    // A closed socket takes a message without a word, and its answer never comes
    if (socket.readyState !== WebSocket.OPEN) {
      throw new Error(CLOSED_EARLY);
    }

    lastId += 1;
    const id = lastId;
    const reply = Promise.withResolvers<z.infer<typeof commandResultSchema>>();
    socket.addEventListener("close", () => reply.reject(new Error(CLOSED_EARLY)), { once: true });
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
  };
}

const readinessSchema = z.object({ result: z.object({ value: z.literal("complete") }) });

// A request made while the page is still arriving goes down with the blank one before it
async function waitUntilLoaded(send: Awaited<ReturnType<typeof connect>>) {
  const deadline = Date.now() + START_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const reply = await send({
      method: "Runtime.evaluate",
      params: {
        expression: 'location.href === "about:blank" ? "" : document.readyState'
      }
    }).catch(() => null);
    if (readinessSchema.safeParse(reply).success) {
      return;
    }

    await sleep(POLL_MS);
  }

  throw new Error("The site didn't load");
}

interface SignedInPage {
  readCookies: () => Promise<z.infer<typeof cookiesSchema>["cookies"]>;
  // Asked from a page of the site, for what it answers only to a browser
  request: (url: string) => Promise<Response>;
}

// Opens the profile once more, out of sight, to read what the sign-in is for. Nobody signs in while it is driven
export async function readSignedInPage<Result>({
  origin,
  read
}: {
  origin: string;
  read: (page: SignedInPage) => Promise<Result>;
}) {
  // The last run's would send this one to a port nobody listens on
  await rm(DEBUG_PORT_FILE, { force: true });
  const child = spawn(
    findBrowserPath(),
    [...PROFILE_FLAGS, ...UNSEEN_FLAGS, "--disable-extensions", "--remote-debugging-port=0", `${origin}${PLAIN_PAGE}`],
    { stdio: "ignore" }
  );
  const exited = once(child, "exit");
  // A second browser on a profile hands its page to the first one and ends
  const endedEarly = exited.then(() => {
    throw new ProfileInUseError();
  });
  try {
    const send = await connect(await Promise.race([findPage(origin), endedEarly]));
    try {
      await waitUntilLoaded(send);
      return await read({
        async readCookies() {
          const reply = await send({
            method: "Network.getCookies",
            params: {
              urls: [origin]
            }
          });
          return cookiesSchema.parse(reply).cookies;
        },
        async request(url) {
          const expression = `(async () => {
            const response = await fetch(${JSON.stringify(url)}, { signal: AbortSignal.timeout(${REQUEST_TIMEOUT_MS}) });
            return { status: response.status, headers: [...response.headers], body: await response.text() };
          })()`;
          const parsed = evaluationSchema.safeParse(
            await send({
              method: "Runtime.evaluate",
              params: {
                expression,
                awaitPromise: true,
                returnByValue: true
              }
            })
          );
          if (!parsed.success) {
            throw new Error(`Couldn't reach ${new URL(url).hostname}`);
          }

          const { body, status, headers } = parsed.data.result.value;
          return new Response(body, {
            status,
            headers
          });
        }
      });
    } finally {
      // Lets it save its cookies, which a kill would lose
      await send({ method: "Browser.close" }).catch(() => undefined);
      await Promise.race([exited, sleep(CLOSE_TIMEOUT_MS, undefined, { ref: false })]);
    }
  } finally {
    child.kill();
  }
}
