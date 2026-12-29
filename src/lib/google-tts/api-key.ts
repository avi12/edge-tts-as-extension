import { GEMINI_APP_URL, PageValue, readPageValue } from "./gemini-page";

// The speech server answers only requests that carry the Gemini web app's key, which every copy of its public
// page holds. The build reads it from there, so the repository keeps no copy and a new build has the current one
export async function fetchApiKey() {
  const apiKey = await readPageValue(PageValue.API_KEY);
  if (!apiKey) {
    throw new Error(`${GEMINI_APP_URL} no longer carries the key of Google's speech service (${PageValue.API_KEY})`);
  }

  return apiKey;
}
