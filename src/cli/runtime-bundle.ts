import { readFile } from "node:fs/promises";
import path from "node:path";

import { build, type Plugin } from "esbuild";
import { compile } from "svelte/compiler";

const RUNTIME_ENTRY = path.join(import.meta.dirname, "..", "narration-runtime", "runtime.ts");

// The runtime's UI is Svelte, and a page gets it compiled rather than compiling anything itself. The
// components carry no styles, so nothing needs the css output - each shadow root adopts its own sheet
// https://svelte.dev/docs/svelte/svelte-compiler#compile
const svelteComponentPlugin: Plugin = {
  name: "svelte-component",
  setup(pluginBuild) {
    pluginBuild.onLoad({ filter: /\.svelte$/ }, async args => ({
      contents: compile(await readFile(args.path, "utf8"), {
        filename: args.path,
        generate: "client",
        css: "external"
      }).js.code,
      loader: "js"
    }));
  }
};

// iife is esbuild's documented format for a bundle that just runs in a browser, which is all an
// inline script can be; es2022 is ours, a floor every browser that can play the page's audio clears
// https://esbuild.github.io/api/#format
// https://esbuild.github.io/api/#target
export async function bundleRuntime() {
  const result = await build({
    entryPoints: [RUNTIME_ENTRY],
    bundle: true,
    format: "iife",
    minify: true,
    write: false,
    target: "es2022",
    // The runtime imports its sheets as "./panel.css?raw", which is Vite's way to ask for a file's text.
    // esbuild sets the suffix aside, so its text loader gives the same string
    // https://vite.dev/guide/assets#importing-asset-as-string
    // https://esbuild.github.io/content-types/#text
    loader: {
      ".css": "text"
    },
    plugins: [svelteComponentPlugin]
  });
  return result.outputFiles[0]?.text ?? "";
}
