import { beforeEach, describe, expect, it } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { storage } from "wxt/utils/storage";

import { DEFAULT_SETTINGS, readDraft, readSettings } from "@/lib/settings";

describe("stored settings", () => {
  beforeEach(() => {
    fakeBrowser.reset();
  });

  it("falls back field by field, an empty voice included", async () => {
    await storage.setItem("sync:settings", {
      voice: "",
      rate: 1.5
    });
    expect(await readSettings()).toEqual({
      ...DEFAULT_SETTINGS,
      rate: 1.5
    });
  });

  it("reads a draft that is not text as empty", async () => {
    await storage.setItem("local:draft", 42);
    expect(await readDraft()).toBe("");
  });
});
