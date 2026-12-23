// Frame formats on the Read Aloud WebSocket, recovered from Edge's audioStreamer.js - the exchange is
// listed in research/README.md
// Text frames: "Header:value\r\n...\r\n\r\n<body>"
// Binary frames: u16 big-endian header length, header text, audio bytes

import { z } from "@/lib/zod";

import { DEFAULT_OUTPUT_FORMAT, TICKS_PER_SECOND } from "./constants";
import { unescapeXml } from "./ssml";

// The paths audioStreamer.js sends (speech.config, ssml) and the ones it looks for in what comes back
export enum FramePath {
  SPEECH_CONFIG = "speech.config",
  SSML = "ssml",
  AUDIO_METADATA = "audio.metadata",
  TURN_END = "turn.end",
  AUDIO = "audio"
}

// The header names audioStreamer.js writes into its frames, spelling and case included
// Path, X-RequestId and X-Timestamp are this socket's framing alone - no Microsoft page mentions them.
// Content-Type is the HTTP header of that name, reused inside a text frame
// https://developer.mozilla.org/docs/Web/HTTP/Reference/Headers/Content-Type
enum FrameHeader {
  REQUEST_ID = "X-RequestId",
  TIMESTAMP = "X-Timestamp",
  CONTENT_TYPE = "Content-Type",
  PATH = "Path"
}

// The frame grammar audioStreamer.js writes and reads: CRLF between headers, a blank line before the
// body, and its HEADER_LENGTH_BYTES in front of every binary frame
const LINE_BREAK = "\r\n";
const HEADER_SEPARATOR = ":";
const HEADER_BODY_SEPARATOR = `${LINE_BREAK}${LINE_BREAK}`;
const BINARY_HEADER_LENGTH_BYTES = 2;
const PATH_LINE = new RegExp(`^${FrameHeader.PATH}${HEADER_SEPARATOR}(.*)$`, "m");

// The two content types Edge's frames declare, verbatim. application/ssml+xml is the one the REST
// reference documents for an SSML body, same service, other front door; the JSON one carries
// speech.config, which nothing published describes
// https://learn.microsoft.com/azure/ai-services/speech-service/rest-text-to-speech
enum ContentType {
  JSON = "application/json; charset=utf-8",
  SSML = "application/ssml+xml"
}

// The metadata type Edge's wordBoundary.js keeps - it drops every entry of any other type
// Azure's SDK raises the same thing as a WordBoundary event, so the concept is documented while this
// envelope's spelling of it is not
// https://learn.microsoft.com/azure/ai-services/speech-service/how-to-speech-synthesis#subscribe-to-synthesizer-events
const WORD_BOUNDARY_TYPE = "WordBoundary";

// Offset and text.Text are the fields wordBoundary.js reads; Duration rides along in the same payload,
// unread there and here. The SDK event above documents the same three under longer names - AudioOffset,
// Duration and Text - and says offsets arrive "in ticks", the 100 ns unit TICKS_PER_SECOND divides by
const wordBoundarySchema = z
  .object({
    Type: z.literal(WORD_BOUNDARY_TYPE),
    Data: z.object({
      Offset: z.int().nonnegative(),
      text: z.object({ Text: z.string() })
    })
  })
  .transform(({ Data: { Offset: offset, text } }) => ({
    time: offset / TICKS_PER_SECOND,
    text: unescapeXml(text.Text)
  }));

export type WordBoundary = z.infer<typeof wordBoundarySchema>;

// Known by its Type alone, so a type Microsoft adds later is dropped like the rest
const otherMetadataSchema = z
  .object({ Type: z.string().refine(type => type !== WORD_BOUNDARY_TYPE) })
  .transform(() => null);

// The envelope wordBoundary.js parses: Metadata entries, each a Type and its Data
const metadataSchema = z.object({ Metadata: z.array(z.union([wordBoundarySchema, otherMetadataSchema])) });

// Edge uses 32 random hex characters (a UUID without dashes) for ids - its uuid.js hexes 16 random bytes
export function createId() {
  return crypto.randomUUID().replaceAll("-", "");
}

// Edge sends Date.toString() with a stray "Z" appended - the server accepts it
function createTimestamp() {
  return `${new Date().toString()}Z`;
}

function formatTextFrame({ headers, body }: { headers: Partial<Record<FrameHeader, string>>; body: string }) {
  const head = Object.entries(headers).map(([name, value]) => `${name}${HEADER_SEPARATOR}${value}`);
  return `${head.join(LINE_BREAK)}${HEADER_BODY_SEPARATOR}${body}`;
}

export function configMessage(outputFormat = DEFAULT_OUTPUT_FORMAT) {
  // The speech.config body Edge's config.js sends, down to the lower-case metadataoptions and the
  // booleans it quotes as strings - the service takes them as strings on this socket, and no Microsoft
  // page names any of these fields. Only the outputFormat values are published, and there as the
  // X-Microsoft-OutputFormat request header of the REST front door (OutputFormat in constants.ts)
  // https://learn.microsoft.com/azure/ai-services/speech-service/rest-text-to-speech#audio-outputs
  const config = {
    context: {
      synthesis: {
        audio: {
          metadataoptions: {
            sentenceBoundaryEnabled: "false",
            wordBoundaryEnabled: "true"
          },
          outputFormat
        }
      }
    }
  };
  return formatTextFrame({
    headers: {
      [FrameHeader.TIMESTAMP]: createTimestamp(),
      [FrameHeader.CONTENT_TYPE]: ContentType.JSON,
      [FrameHeader.PATH]: FramePath.SPEECH_CONFIG
    },
    body: JSON.stringify(config)
  });
}

export function ssmlMessage({ requestId, ssml }: { requestId: string; ssml: string }) {
  return formatTextFrame({
    headers: {
      [FrameHeader.REQUEST_ID]: requestId,
      [FrameHeader.CONTENT_TYPE]: ContentType.SSML,
      [FrameHeader.TIMESTAMP]: createTimestamp(),
      [FrameHeader.PATH]: FramePath.SSML
    },
    body: ssml
  });
}

function readPath(head: string) {
  return PATH_LINE.exec(head)?.[1]?.trim() ?? "";
}

export function parseTextFrame(data: string) {
  const [head = "", ...bodyParts] = data.split(HEADER_BODY_SEPARATOR);
  return {
    path: readPath(head),
    body: bodyParts.join(HEADER_BODY_SEPARATOR)
  };
}

export function parseBinaryFrame(buffer: ArrayBuffer) {
  const headerLength = new DataView(buffer).getUint16(0);
  const head = new TextDecoder().decode(new Uint8Array(buffer, BINARY_HEADER_LENGTH_BYTES, headerLength));
  return {
    path: readPath(head),
    audio: new Uint8Array(buffer, BINARY_HEADER_LENGTH_BYTES + headerLength)
  };
}

export function parseWordBoundaries(body: string) {
  return metadataSchema.parse(JSON.parse(body)).Metadata.filter(boundary => boundary !== null);
}
