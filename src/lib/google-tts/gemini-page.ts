export const GEMINI_HOST = "gemini.google.com";
export const GEMINI_ORIGIN = `https://${GEMINI_HOST}`;
export const GEMINI_APP_URL = `${GEMINI_ORIGIN}/app`;

// Google's names for them, in the settings its page carries (research/gemini.md)
export enum PageValue {
  API_KEY = "VVlN6d",
  // There for a signed-in account only
  REQUEST_TOKEN = "SNlM0e"
}

export async function readPageValue(name: PageValue) {
  const response = await fetch(GEMINI_APP_URL, {
    credentials: "include",
    cache: "no-store"
  });
  if (!response.ok) {
    throw new Error(`Couldn't open Gemini (${response.status})`);
  }

  const [, value] = new RegExp(`"${name}":"([^"]+)"`).exec(await response.text()) ?? [];
  return value ?? null;
}
