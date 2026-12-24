import { z } from "@/lib/zod";

// What the page sends: the text in pieces, then a mark that no more is coming
export enum ClientMessageType {
  TEXT_CHUNK = "text_chunk",
  CLOSE_STREAM = "close_stream"
}

const clientMessageSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal(ClientMessageType.TEXT_CHUNK),
    text: z.string().min(1)
  }),
  z.object({ type: z.literal(ClientMessageType.CLOSE_STREAM) })
]);

type ClientMessage = z.infer<typeof clientMessageSchema>;

export function encodeClientMessage(message: ClientMessage) {
  return JSON.stringify(clientMessageSchema.parse(message));
}

// The text frames the service sends: one after the last packet, or one saying why it stopped. A refused
// request (a speed it does not take) is closed with code 1003 and no frame at all
enum ServerMessageType {
  SPEECH_COMPLETE = "SpeechComplete",
  SPEECH_ERROR = "SpeechError",
  ERROR = "error"
}

const serverMessageSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal(ServerMessageType.SPEECH_COMPLETE),
    audio_sent_ms: z.number().nonnegative()
  }),
  z.object({
    type: z.literal(ServerMessageType.SPEECH_ERROR),
    error_code: z.union([z.string(), z.number()]).optional(),
    limit: z.number().optional()
  }),
  z.object({
    type: z.literal(ServerMessageType.ERROR),
    error: z.object({
      type: z.string(),
      message: z.string()
    })
  })
]);

export type ServerMessage = z.infer<typeof serverMessageSchema>;

function parseJson(text: string) {
  try {
    return z.json().parse(JSON.parse(text));
  } catch {
    return null;
  }
}

export function parseServerMessage(text: string) {
  const parsed = serverMessageSchema.safeParse(parseJson(text));
  return parsed.success ? parsed.data : null;
}

// What a socket delivers: the service's own text, or a packet of audio
export const socketDataSchema = z.union([z.string(), z.instanceof(ArrayBuffer)]);

export type SocketData = z.infer<typeof socketDataSchema>;
