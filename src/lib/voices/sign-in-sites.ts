import { CHATGPT_ORIGIN, CHATGPT_SWITCH_ACCOUNT_URL } from "@/lib/chatgpt-tts/constants";
import { CLAUDE_ORIGIN, CLAUDE_SWITCH_ACCOUNT_URL } from "@/lib/claude-tts/constants";
import { GEMINI_APP_URL } from "@/lib/google-tts/gemini-page";

import { VoiceProvider } from "./voice-provider";

interface SignInSite {
  name: string;
  url: string;
  switchAccountUrl?: string;
}

// Where each company's session comes from. Microsoft's voices need none
const SIGN_IN_SITES = new Map<VoiceProvider, SignInSite>([
  [
    VoiceProvider.GOOGLE,
    {
      name: "Gemini",
      url: GEMINI_APP_URL
    }
  ],
  [
    VoiceProvider.ANTHROPIC,
    {
      name: "Claude",
      url: CLAUDE_ORIGIN,
      switchAccountUrl: CLAUDE_SWITCH_ACCOUNT_URL
    }
  ],
  [
    VoiceProvider.OPENAI,
    {
      name: "ChatGPT",
      url: CHATGPT_ORIGIN,
      switchAccountUrl: CHATGPT_SWITCH_ACCOUNT_URL
    }
  ]
]);

export function getSignInSite(provider: VoiceProvider) {
  return SIGN_IN_SITES.get(provider);
}
