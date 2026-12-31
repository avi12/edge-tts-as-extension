import { storage } from "wxt/utils/storage";

import { readChatGptAccount } from "@/lib/chatgpt-tts/account";
import { readSignedInAccount as readClaudeAccount } from "@/lib/claude-tts/account";
import { StorageKey } from "@/lib/storage-key";
import { z } from "@/lib/zod";

import { VoiceProvider } from "./voice-provider";

// Ours: a site that hangs leaves the kept account as it is
const ACCOUNT_TIMEOUT_MS = 10_000;
const MAX_INITIALS = 2;

const accountSchema = z.object({
  name: z.string().min(1),
  picture: z.url({ protocol: /^https$/ }).optional()
});
const accountsSchema = z.partialRecord(z.enum(VoiceProvider), accountSchema).catch({});

export type Accounts = z.infer<typeof accountsSchema>;

// Kept only so the popup opens with it: a name and where its picture is, never what signs in
const accountsItem = storage.defineItem<Accounts>(StorageKey.ACCOUNTS, {
  fallback: {}
});

export async function readKeptAccounts() {
  return accountsSchema.parse(await accountsItem.getValue());
}

export async function keepAccounts(accounts: Accounts) {
  await accountsItem.setValue(accounts);
}

const ACCOUNT_READERS = new Map([
  [VoiceProvider.ANTHROPIC, readClaudeAccount],
  [VoiceProvider.OPENAI, readChatGptAccount]
]);

// Who the browser is signed in as. Null when signed out, undefined when nameless, and rejects when that can't be told
export async function readAccount(provider: VoiceProvider) {
  const account = await ACCOUNT_READERS.get(provider)?.(AbortSignal.timeout(ACCOUNT_TIMEOUT_MS));
  return account === null ? null : accountSchema.safeParse(account).data;
}

export function getInitials(name: string) {
  const [ownName = ""] = name.split("@");
  const words = ownName.match(/[\p{L}\p{N}]+/gu) ?? [];
  return words
    .slice(0, MAX_INITIALS)
    .map(([letter = ""]) => letter.toUpperCase())
    .join("");
}
