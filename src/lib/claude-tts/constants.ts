// Read from claude.ai's own page while it spoke a reply (research/claude.md)

export const CLAUDE_HOST = "claude.ai";
export const CLAUDE_ORIGIN = `https://${CLAUDE_HOST}`;
// Holds the login of a signed-in browser
export const SESSION_COOKIE = "sessionKey";
export const ORGANIZATIONS_URL = `${CLAUDE_ORIGIN}/api/organizations`;
export const ACCOUNT_URL = `${CLAUDE_ORIGIN}/api/account`;
// The site's own way, read from its code. It holds one account at a time, so it signs out first: its login page sends a
// signed-in browser straight back
export const CLAUDE_SWITCH_ACCOUNT_URL = `${CLAUDE_ORIGIN}/logout?${new URLSearchParams({
  returnTo: "/login?from=logout&selectAccount=true"
})}`;
export const SPEECH_SOCKET_URL = `wss://${CLAUDE_HOST}/api/ws/text_to_speech/text_stream`;

// What the page asks for. Opus at 48 kHz and 32 kbps, in packets of 20 ms
export enum SpeechParameter {
  OUTPUT_FORMAT = "output_format",
  VOICE = "voice",
  SPEED = "tts_speed",
  CLIENT_PLATFORM = "client_platform",
  ORGANIZATION = "organization_uuid",
  BACKEND = "speech_backend"
}

export const SPEECH_PARAMETER_VALUES = {
  [SpeechParameter.OUTPUT_FORMAT]: "opus_48000_32",
  [SpeechParameter.CLIENT_PLATFORM]: "web_claude_ai",
  [SpeechParameter.BACKEND]: "claudeai-speech"
} as const;

// The service takes 0.7 to 1.5 and refuses the rest with close code 1003, so the player's own playback rate
// does the speeding up
export const NORMAL_SPEED = "1.00";

// The page splits text at 800 characters, and the service streams a much longer one without a limit, but
// as a single request it only ends when all of it is spoken
export const MAX_REQUEST_LENGTH = 800;

// The organization of a plan that chats: an account can hold an API one beside it, and only the chat one
// speaks
export const CHAT_CAPABILITY = "chat";

// With no session the handshake is refused, and the browser reports that as a plain failure to connect
export const FIRST_ANSWER_TIMEOUT_MS = 10_000;

export const NORMAL_CLOSE_CODE = 1000;
