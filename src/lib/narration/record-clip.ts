import type { ClaudeSession } from "@/lib/claude-tts/claude-session";
import { synthesizeWithClaude } from "@/lib/claude-tts/client";
import { openClaudeNodeSocket } from "@/lib/claude-tts/node-socket";
import { PACKET_MS, WEBM_OPUS_MIME_TYPE } from "@/lib/claude-tts/webm-opus";
import { synthesize } from "@/lib/edge-tts/client";
import { openEdgeSocket } from "@/lib/edge-tts/connection/node-socket";
import { MP3_BITS_PER_SECOND, OUTPUT_MIME_TYPES, OutputFormat } from "@/lib/edge-tts/constants";
import type { WordBoundary } from "@/lib/edge-tts/protocol";
import { DEFAULT_RATE } from "@/lib/edge-tts/ssml";
import type { Voice } from "@/lib/edge-tts/voice-list";
import { getVoiceProvider, VoiceProvider } from "@/lib/voices/voice-provider";

import { estimateWordBoundaries, parseNarrationScript, timeNarration } from "./narration";
import type { NarrationClip } from "./narration-clip";

// A byte is eight bits - half of the duration estimate in recordMicrosoft, the other half being the
// format's own bit rate
const BITS_PER_BYTE = 8;
const MS_PER_SECOND = 1000;

async function recordMicrosoft({ text, voice, rate }: { text: string; voice: Voice; rate: number }) {
  const chunks: Uint8Array[] = [];
  const boundaries: WordBoundary[] = [];
  await synthesize({
    text,
    voice: voice.ShortName,
    rate,
    outputFormat: OutputFormat.MP3,
    openSocket: openEdgeSocket,
    onAudio: chunk => chunks.push(chunk),
    onWordBoundary: boundary => boundaries.push(boundary)
  });
  const audio = Buffer.concat(chunks);
  return {
    audio,
    boundaries,
    mimeType: OUTPUT_MIME_TYPES[OutputFormat.MP3],
    extension: "mp3",
    // The format asked for above is a constant bit rate mp3 (its name states the rate), so the length
    // of the audio is bytes over that rate - no decoding, and it matches what the browser reports
    // https://learn.microsoft.com/azure/ai-services/speech-service/rest-text-to-speech#audio-outputs
    duration: (audio.byteLength * BITS_PER_BYTE) / MP3_BITS_PER_SECOND
  };
}

// One request however long the text: the service streams it, and a WebM file cannot be joined from
// several. Every packet is 20 ms, so they are the clock, and with no word marks the words are placed by
// estimate
async function recordClaude({ text, voice, session }: { text: string; voice: Voice; session?: ClaudeSession }) {
  if (!session) {
    throw new Error('Claude\'s voices need a session - run "bun run sign-in claude" first');
  }

  const chunks: Uint8Array[] = [];
  await synthesizeWithClaude({
    text,
    voice: voice.ShortName,
    serverVoice: voice.ServerId,
    rate: DEFAULT_RATE,
    organizationId: session.organizationId,
    openSocket: openClaudeNodeSocket(session),
    onAudio: chunk => chunks.push(chunk),
    onWordBoundary: () => undefined
  }).catch((error: Error) => {
    // A session claude.ai no longer takes fails the way a lost connection does
    throw new Error(`${error.message}\nIf it keeps failing, run "bun run sign-in claude" again`, { cause: error });
  });
  const duration = (chunks.length * PACKET_MS) / MS_PER_SECOND;
  return {
    audio: Buffer.concat(chunks),
    boundaries: estimateWordBoundaries({
      text,
      duration
    }),
    mimeType: WEBM_OPUS_MIME_TYPE,
    extension: "webm",
    duration
  };
}

// Node only: the narrate CLI records every card of a page with it, and a page's host records one card
// in the voice its listener picked
export async function recordClip({
  script,
  voice,
  pinnedVoice,
  declaredLanguage,
  rate = DEFAULT_RATE,
  claudeSession
}: Pick<NarrationClip, "pinnedVoice" | "declaredLanguage"> & {
  script: string;
  voice: Voice;
  rate?: number;
  claudeSession?: ClaudeSession;
}) {
  const { text, cues } = parseNarrationScript(script);
  const isClaude = getVoiceProvider(voice.ShortName) === VoiceProvider.ANTHROPIC;
  const { audio, boundaries, mimeType, extension, duration } = isClaude
    ? await recordClaude({
        text,
        voice,
        session: claudeSession
      })
    : await recordMicrosoft({
        text,
        voice,
        rate
      });
  const clip: NarrationClip = {
    // The clip rides inside the page as a base64 data url, the form RFC 2397 defines, so a narrated
    // page needs no second request and survives being copied anywhere
    // https://www.rfc-editor.org/rfc/rfc2397
    audio: `data:${mimeType};base64,${audio.toString("base64")}`,
    voice: voice.ShortName,
    locale: voice.Locale,
    pinnedVoice,
    declaredLanguage,
    duration,
    text,
    ...timeNarration({
      text,
      cues,
      boundaries,
      duration
    })
  };
  return {
    clip,
    audio,
    extension
  };
}

export type RecordedClip = Awaited<ReturnType<typeof recordClip>>;
