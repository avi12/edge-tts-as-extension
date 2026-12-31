export const CHATGPT_HOST = "chatgpt.com";
export const CHATGPT_ORIGIN = `https://${CHATGPT_HOST}`;

// All measured from a signed-in page, but for the voice setting, read from the site's code (research/chatgpt.md)
export enum ChatGptPath {
  SESSION = "/api/auth/session",
  PROFILE = "/backend-api/me",
  VOICES = "/backend-api/settings/voices",
  VOICE_SETTING = "/backend-api/settings/account_user_setting",
  SPEECH = "/backend-api/read-aloud/synthesize?format=mp3"
}

// Where the site's own "Sign in with another account" goes, read from its code. The plain /auth/login sends a signed-in
// browser straight back
export const CHATGPT_SWITCH_ACCOUNT_URL = `${CHATGPT_ORIGIN}/auth/login?${new URLSearchParams({
  next: "/?account_switch=true&account_switch_login=add_account"
})}`;

export const CHATGPT_SESSION_COOKIE = "__Secure-next-auth.session-token";
export const ACCOUNT_HEADER = "ChatGPT-Account-ID";

// The server's own limit on a request's text, in characters. A string's length counts an emoji as two, so it
// never comes out under the server's count
export const CHATGPT_MAX_REQUEST_LENGTH = 4096;

// Covers everything asked before the sound: the session, the account's voice and the first audio, which took
// 0.75 seconds by itself
export const CHATGPT_FIRST_ANSWER_TIMEOUT_MS = 10_000;
