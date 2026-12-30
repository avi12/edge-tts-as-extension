import { afterEach, describe, expect, it, vi } from "vitest";

import { getOrganizationId, SignedOutError } from "./session";

const CHAT_ORGANIZATION = "5b7f1b8e-6c0e-4f6e-9d57-2d6f6c1c0a11";
const API_ORGANIZATION = "9c1d2a3b-4e5f-4a6b-8c7d-0e1f2a3b4c5d";

function stubOrganizations({ status, body }: { status: number; body: object }) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json(body, { status }))
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("getOrganizationId", () => {
  it("takes the organization that chats, not the API one before it", async () => {
    stubOrganizations({
      status: 200,
      body: [
        {
          uuid: API_ORGANIZATION,
          capabilities: ["api"]
        },
        {
          uuid: CHAT_ORGANIZATION,
          capabilities: ["chat", "claude_max"],
          name: "Personal"
        }
      ]
    });

    expect(await getOrganizationId()).toBe(CHAT_ORGANIZATION);
  });

  it("says to sign in when there is no session", async () => {
    stubOrganizations({
      status: 403,
      body: {}
    });

    await expect(getOrganizationId()).rejects.toThrow(SignedOutError);
  });

  it("says to sign in when no organization chats", async () => {
    stubOrganizations({
      status: 200,
      body: [
        {
          uuid: API_ORGANIZATION,
          capabilities: ["api"]
        }
      ]
    });
    await expect(getOrganizationId()).rejects.toThrow(SignedOutError);

    stubOrganizations({
      status: 200,
      body: {
        organizations: []
      }
    });
    await expect(getOrganizationId()).rejects.toThrow("Claude's account couldn't be read");
  });

  it("does not take a failure for being signed out", async () => {
    stubOrganizations({
      status: 500,
      body: {}
    });
    await expect(getOrganizationId()).rejects.toThrow("Claude refused the request (500)");
  });
});
