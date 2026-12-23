const PAGE_URL = "https://gemini.google.com/app";
const API_KEY_PATTERN = /"VVlN6d":"([^"]+)"/;

// The speech server answers only requests that carry the Gemini web app's key, which every copy of its public
// page holds. The build reads it from there, so the repository keeps no copy and a new build has the current one
export async function fetchApiKey() {
  const response = await fetch(PAGE_URL);
  const [, apiKey] = API_KEY_PATTERN.exec(await response.text()) ?? [];
  if (!apiKey) {
    throw new Error(`${PAGE_URL} no longer carries the key of Google's speech service (VVlN6d)`);
  }

  return apiKey;
}
