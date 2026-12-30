import { afterEach, describe, expect, it, vi } from "vitest";

import { synthesizeWithClaude } from "./client";
import type { SocketData } from "./messages";
import type { SpeechSocket } from "./speech-socket";

const ORGANIZATION = "5b7f1b8e-6c0e-4f6e-9d57-2d6f6c1c0a11";
const ABNORMAL_CLOSE = 1006;
const EBML_FIRST_BYTE = 0x1a;
// One 20 ms CELT fullband frame, mono: what the service sends
const SPEECH_COMPLETE = JSON.stringify({
  type: "SpeechComplete",
  audio_sent_ms: 40
});
const PACKET = Uint8Array.of(0x78, 1, 2, 3);

class FakeSocket implements SpeechSocket {
  sent: string[] = [];
  isClosed = false;
  private handlers: {
    open: () => void;
    message: (data: SocketData) => void;
    error: () => void;
    close: (code: number) => void;
  } = {
    open: () => undefined,
    message: (_data: SocketData) => undefined,
    error: () => undefined,
    close: (_code: number) => undefined
  };

  onOpen(handler: () => void) {
    this.handlers.open = handler;
  }

  onMessage(handler: (data: SocketData) => void) {
    this.handlers.message = handler;
  }

  onError(handler: () => void) {
    this.handlers.error = handler;
  }

  onClose(handler: (code: number) => void) {
    this.handlers.close = handler;
  }

  send(message: string) {
    this.sent.push(message);
  }

  close() {
    this.isClosed = true;
  }

  open() {
    this.handlers.open();
  }

  receive(data: SocketData) {
    this.handlers.message(data);
  }

  finish(code: number) {
    this.handlers.close(code);
  }
}

function stubSession() {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      Response.json([
        {
          uuid: ORGANIZATION,
          capabilities: ["chat"]
        }
      ])
    )
  );
}

function speak({
  socket,
  signal,
  serverVoice = "glassy"
}: {
  socket: FakeSocket;
  signal?: AbortSignal;
  serverVoice?: string;
}) {
  const urls: string[] = [];
  const audio: Uint8Array[] = [];
  const done = synthesizeWithClaude({
    text: "Hello there",
    voice: "claude-Glassy",
    serverVoice,
    rate: 1,
    signal,
    onAudio: chunk => audio.push(chunk),
    onWordBoundary: () => undefined,
    openSocket(url) {
      urls.push(url);
      return socket;
    }
  });
  return {
    done,
    urls,
    audio
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("synthesizeWithClaude", () => {
  it("sends the text and wraps each audio packet as WebM until the normal close", async () => {
    stubSession();
    const socket = new FakeSocket();
    const { done, urls, audio } = speak({ socket });
    await vi.waitFor(() => expect(urls).toHaveLength(1));

    socket.open();
    socket.receive(PACKET.slice().buffer);
    socket.receive(PACKET.slice().buffer);
    socket.receive(SPEECH_COMPLETE);
    await done;

    const url = new URL(urls[0] ?? "");
    expect(url.pathname).toBe("/api/ws/text_to_speech/text_stream");
    expect(url.searchParams.get("voice")).toBe("glassy");
    expect(url.searchParams.get("organization_uuid")).toBe(ORGANIZATION);
    expect(socket.sent.map(message => JSON.parse(message))).toEqual([
      {
        type: "text_chunk",
        text: "Hello there"
      },
      { type: "close_stream" }
    ]);
    expect(audio).toHaveLength(2);
    expect(audio[0]?.[0]).toBe(EBML_FIRST_BYTE);
    expect(socket.isClosed).toBe(true);
  });

  it("says to sign in when the voice is not in the list", async () => {
    const { done, urls } = speak({
      socket: new FakeSocket(),
      serverVoice: ""
    });

    await expect(done).rejects.toThrow("Sign in at claude.ai");
    expect(urls).toHaveLength(0);
  });

  it("fails with what the service said when it sends text instead of audio", async () => {
    stubSession();
    const socket = new FakeSocket();
    const { done, urls } = speak({ socket });
    await vi.waitFor(() => expect(urls).toHaveLength(1));

    socket.receive("rate limited");

    await expect(done).rejects.toThrow("rate limited");
  });

  it("fails with the reason when the service sends a SpeechError or an error", async () => {
    stubSession();
    const socket = new FakeSocket();
    const { done, urls } = speak({ socket });
    await vi.waitFor(() => expect(urls).toHaveLength(1));

    socket.receive(
      JSON.stringify({
        type: "SpeechError",
        error_code: "too_long",
        limit: 5000
      })
    );

    await expect(done).rejects.toThrow("too_long, limit 5000");
  });

  it("fails when the connection is refused", async () => {
    stubSession();
    const socket = new FakeSocket();
    const { done, urls } = speak({ socket });
    await vi.waitFor(() => expect(urls).toHaveLength(1));

    socket.finish(ABNORMAL_CLOSE);

    await expect(done).rejects.toThrow("1006");
  });

  it("stops when the reading is stopped", async () => {
    stubSession();
    const socket = new FakeSocket();
    const controller = new AbortController();
    const { done, urls } = speak({
      socket,
      signal: controller.signal
    });
    await vi.waitFor(() => expect(urls).toHaveLength(1));

    controller.abort(new Error("stopped"));

    await expect(done).rejects.toThrow("stopped");
    expect(socket.isClosed).toBe(true);
  });
});
