import { localeSchema, secondsSchema, textPositionSchema, voiceNameSchema } from "@/lib/speech-fields";
import { z } from "@/lib/zod";

// Compact tuples keep the embedded JSON small: [seconds, start, length] and [name, seconds, start] -
// a cue's text position lets a live voice, which reports words rather than time, drive it too
const wordTimingSchema = z.tuple([secondsSchema, textPositionSchema, textPositionSchema]);

export type WordTiming = z.infer<typeof wordTimingSchema>;

const cueTimingSchema = z.tuple([z.string(), secondsSchema, textPositionSchema]);

export type CueTiming = z.infer<typeof cueTimingSchema>;

const narrationClipSchema = z.object({
  // The whole mp3 as a data URI - data:[<media-type>][;base64],<data> - so a page plays with no network
  // https://developer.mozilla.org/docs/Web/URI/Reference/Schemes/data
  audio: z.string(),
  voice: voiceNameSchema,
  // The voice's locale, so subtitles render in the right language and direction
  locale: localeSchema,
  // What the card asks a live voice for: a pinned voice reads as itself, a declared language (a
  // non-Latin script or a lang attribute) is read by any voice that speaks it, and a card that
  // declares neither is read by the voice picked in the extension's popup, whatever its language
  pinnedVoice: voiceNameSchema.nullable(),
  declaredLanguage: localeSchema.nullable(),
  duration: secondsSchema,
  text: z.string(),
  words: z.array(wordTimingSchema),
  cues: z.array(cueTimingSchema)
});

export type NarrationClip = z.infer<typeof narrationClipSchema>;

// Checked where the narrate CLI writes it, because the runtime that reads it back carries no zod
export const narrationDataSchema = z.object({ clips: z.array(narrationClipSchema) });

export type NarrationData = z.infer<typeof narrationDataSchema>;
