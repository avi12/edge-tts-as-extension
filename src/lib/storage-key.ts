// The names are ours; the "sync:" and "local:" prefixes are WXT's, where "all storage keys must be
// prefixed by their storage area"
// https://wxt.dev/storage.html
export enum StorageKey {
  SETTINGS = "sync:settings",
  DRAFT = "local:draft",
  VOICES = "local:voices",
  GOOGLE_VOICES = "local:google-voices",
  CLAUDE_VOICES = "local:claude-voices",
  CHATGPT_VOICES = "local:chatgpt-voices",
  SIGN_IN_TAB = "local:sign-in-tab",
  ACCOUNTS = "local:accounts"
}
