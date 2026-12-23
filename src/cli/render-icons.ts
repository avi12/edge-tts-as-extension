// Usage: bun run icons
// Renders the extension icon SVGs into the PNG sizes Edge uses: the manifest icons WXT picks up from
// public/icon and the Partner Center logo

import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import { Resvg } from "@resvg/resvg-js";

const ROOT = path.join(import.meta.dirname, "..", "..");
const ICON_SOURCE = path.join(ROOT, "src", "icon", "icon.svg");
// Under 32 px the full icon turns to mush, so the toolbar size gets its own pixel-snapped drawing
const SMALL_ICON_SOURCE = path.join(ROOT, "src", "icon", "icon-16.svg");
const MANIFEST_ICON_DIRECTORY = path.join(ROOT, "src", "public", "icon");
const STORE_DIRECTORY = path.join(ROOT, "store");

enum IconSize {
  // documented: the four sizes Chrome lists for the icons key, with their uses
  // https://developer.chrome.com/docs/extensions/develop/ui/configure-icons
  TOOLBAR = 16,
  WINDOWS = 32,
  EXTENSIONS_PAGE = 48,
  INSTALL_DIALOG = 128,
  // documented: Partner Center's recommended extension logo, 1:1 and at least 128 px. A store listing
  // requirement, not a manifest one, and not the Chrome Web Store's (which takes the 128 above)
  // https://learn.microsoft.com/microsoft-edge/extensions/publish/publish-extension#step-7-enter-store-listing-details-for-each-language
  STORE_LOGO = 300
}

const MANIFEST_ICON_SIZES = [IconSize.TOOLBAR, IconSize.WINDOWS, IconSize.EXTENSIONS_PAGE, IconSize.INSTALL_DIALOG];

async function renderPng({ size, destination }: { size: IconSize; destination: string }) {
  const isToolbarIcon = size === IconSize.TOOLBAR;
  const svg = await readFile(isToolbarIcon ? SMALL_ICON_SOURCE : ICON_SOURCE, "utf8");
  const icon = new Resvg(svg, {
    fitTo: {
      mode: "width",
      value: size
    }
  });
  await writeFile(destination, icon.render().asPng());
  console.log(`${size}px  ${path.relative(ROOT, destination)}`);
}

await mkdir(MANIFEST_ICON_DIRECTORY, { recursive: true });
await mkdir(STORE_DIRECTORY, { recursive: true });
for (const size of MANIFEST_ICON_SIZES) {
  await renderPng({
    size,
    destination: path.join(MANIFEST_ICON_DIRECTORY, `${size}.png`)
  });
}

await renderPng({
  size: IconSize.STORE_LOGO,
  destination: path.join(STORE_DIRECTORY, `logo-${IconSize.STORE_LOGO}.png`)
});
