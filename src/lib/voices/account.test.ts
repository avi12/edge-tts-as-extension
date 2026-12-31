import { afterEach, describe, expect, it, vi } from "vitest";

import { getInitials, keepAccounts, readAccount, readKeptAccounts } from "./account";
import { VoiceProvider } from "./voice-provider";

const EMAIL = "dana@example.com";
const PICTURE = "https://pictures.example.com/dana.png";
const SESSION_URL = "https://chatgpt.com/api/auth/session";
const PROFILE_URL = "https://chatgpt.com/backend-api/me";
const CLAUDE_ACCOUNT_URL = "https://claude.ai/api/account";
const SESSION = {
  accessToken: "token",
  account: {
    id: "account-1"
  }
};

function answerWith(answers: Record<string, object>) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => (answers[url] ? Response.json(answers[url]) : new Response(null, { status: 500 })))
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("readAccount", () => {
  it("reads ChatGPT's full name and picture", async () => {
    answerWith({
      [SESSION_URL]: {
        ...SESSION,
        user: {
          email: EMAIL,
          name: "Dana"
        }
      },
      [PROFILE_URL]: {
        name: "Dana Levi",
        picture: PICTURE
      }
    });
    expect(await readAccount(VoiceProvider.OPENAI)).toEqual({
      name: "Dana Levi",
      picture: PICTURE
    });
  });

  it.each([{}, { picture: "http://pictures.example.com/dana.png" }])(
    "goes on without a picture it can't have or that isn't https",
    async profile => {
      answerWith({
        [SESSION_URL]: {
          ...SESSION,
          user: {
            email: EMAIL,
            name: null
          }
        },
        [PROFILE_URL]: profile
      });
      expect(await readAccount(VoiceProvider.OPENAI)).toEqual({ name: EMAIL });
    }
  );

  it("reads Claude's name, or else the address", async () => {
    answerWith({
      [CLAUDE_ACCOUNT_URL]: {
        email_address: EMAIL,
        full_name: "Dana Levi"
      }
    });
    expect(await readAccount(VoiceProvider.ANTHROPIC)).toEqual({ name: "Dana Levi" });

    answerWith({
      [CLAUDE_ACCOUNT_URL]: {
        email_address: EMAIL,
        full_name: ""
      }
    });
    expect(await readAccount(VoiceProvider.ANTHROPIC)).toEqual({ name: EMAIL });
  });

  it("tells signed out from nameless and from a company without accounts", async () => {
    answerWith({
      [SESSION_URL]: {},
      [CLAUDE_ACCOUNT_URL]: {}
    });
    expect(await readAccount(VoiceProvider.OPENAI)).toBeNull();
    expect(await readAccount(VoiceProvider.ANTHROPIC)).toBeUndefined();
    expect(await readAccount(VoiceProvider.MICROSOFT)).toBeUndefined();

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(null, { status: 401 }))
    );
    expect(await readAccount(VoiceProvider.OPENAI)).toBeNull();
    expect(await readAccount(VoiceProvider.ANTHROPIC)).toBeNull();
  });

  it("rejects when the site can't tell, so a kept account is not taken for signed out", async () => {
    answerWith({});
    await expect(readAccount(VoiceProvider.OPENAI)).rejects.toThrow();
    await expect(readAccount(VoiceProvider.ANTHROPIC)).rejects.toThrow();
  });
});

describe("readKeptAccounts", () => {
  it("gives back what was kept", async () => {
    const accounts = {
      [VoiceProvider.OPENAI]: {
        name: "Dana",
        picture: PICTURE
      },
      [VoiceProvider.ANTHROPIC]: undefined
    };
    await keepAccounts(accounts);
    expect((await readKeptAccounts())[VoiceProvider.OPENAI]).toEqual(accounts[VoiceProvider.OPENAI]);
  });
});

describe("getInitials", () => {
  it.each([
    ["dana.levi@example.com", "DL"],
    ["dana@example.com", "D"],
    ["דנה לוי", "דל"]
  ])("shortens %s", (label, initials) => {
    expect(getInitials(label)).toBe(initials);
  });
});
