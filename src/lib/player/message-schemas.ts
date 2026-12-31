import { localeSchema, rateSchema, voiceNameSchema } from "@/lib/speech-fields";
import { z } from "@/lib/zod";

import { Command, ReadingSource } from "./player-vocabulary";

// What crosses the bus in messages.ts, validated where it arrives. The schemas are kept apart from the
// bus so that zod only reaches the extension's own contexts - the bridge content script, which imports
// the same bus, ships into every artifact frame

// Everything beyond the text is optional - the background fills the rest in from the stored settings.
// Empty text is our own default, so a malformed request reads nothing rather than being refused
export const speakRequestSchema = z.object({
  text: z.string().default(""),
  // A voice or a rate the service could not honor is dropped rather than refused, so the reading still
  // happens
  voice: voiceNameSchema.optional().catch(undefined),
  rate: rateSchema.optional().catch(undefined),
  isMatchingLanguage: z.boolean().optional(),
  // The language the text is known to be in, e.g. a narrated card's - a voice that does not speak it is swapped
  locale: localeSchema.optional()
});

export type SpeakRequest = z.infer<typeof speakRequestSchema>;

// What the bridge adds to a page's request: the voice the listener picked in that page, which stands in for the
// popup's there. Kept apart from the voice the page itself asks for, which may not be one of ChatGPT's
export const bridgeSpeakRequestSchema = speakRequestSchema.extend({
  pickedVoice: voiceNameSchema.optional().catch(undefined)
});

export type BridgeSpeakRequest = z.infer<typeof bridgeSpeakRequestSchema>;

// Every command that is not Speak carries no payload of its own
export const controlCommandSchema = z.enum([Command.STOP, Command.PAUSE, Command.RESUME, Command.GET_STATE]);

export type ControlCommand = z.infer<typeof controlCommandSchema>;

// A voice or speed picked while a reading is in progress, which continues it from the word being
// spoken rather than waiting for the next one
export const playerVoiceChangeSchema = z.object({
  voice: voiceNameSchema,
  // The voice list has it, which the player cannot read: an offscreen document has no storage
  serverVoice: voiceNameSchema.optional(),
  // Why the voice cannot read, found out before the player was asked
  voiceError: z.string().optional(),
  rate: rateSchema
});

export type PlayerVoiceChange = z.infer<typeof playerVoiceChangeSchema>;

export const playerSpeakRequestSchema = playerVoiceChangeSchema.extend({
  text: z.string(),
  source: z.enum(ReadingSource)
});

export type PlayerSpeakRequest = z.infer<typeof playerSpeakRequestSchema>;
