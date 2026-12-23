// Where WXT builds entrypoints/offscreen/index.html to: entrypoints/{name}/index.html -> /{name}.html
// https://wxt.dev/guide/essentials/entrypoints.html
const OFFSCREEN_PATH = "/offscreen.html";

let offscreenCreation: Promise<void> | null = null;

// getContexts is the documented way to ask whether the offscreen document is open, and
// OFFSCREEN_DOCUMENT is its ContextType for one
// https://developer.chrome.com/docs/extensions/reference/api/runtime#method-getContexts
export async function hasOffscreen() {
  const contexts = await browser.runtime.getContexts({
    contextTypes: [browser.runtime.ContextType.OFFSCREEN_DOCUMENT],
    documentUrls: [browser.runtime.getURL(OFFSCREEN_PATH)]
  });
  return contexts.length > 0;
}

export async function ensureOffscreen() {
  if (await hasOffscreen()) {
    return;
  }

  // AUDIO_PLAYBACK alone gets the document closed after 30 s of silence, which would kill a paused
  // reading - "the AUDIO_PLAYBACK reason sets the document to close after 30 seconds without audio
  // playing", and no other reason carries a timeout. BLOBS is also true: the audio is streamed through
  // a MediaSource object URL. The justification is required, and its wording is ours
  // https://developer.chrome.com/docs/extensions/reference/api/offscreen#type-Reason
  // https://developer.chrome.com/docs/extensions/reference/api/offscreen#property-CreateParameters-justification
  offscreenCreation ??= browser.offscreen
    .createDocument({
      url: OFFSCREEN_PATH,
      reasons: [browser.offscreen.Reason.AUDIO_PLAYBACK, browser.offscreen.Reason.BLOBS],
      justification: "Streams synthesized speech into an audio element"
    })
    .finally(() => {
      offscreenCreation = null;
    });
  await offscreenCreation;
}
