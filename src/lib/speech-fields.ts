import { RateRange } from "./edge-tts/ssml";
import { z } from "./zod";

// The fields the voice, clip, message and player state schemas have in common

// A voice goes by the service's ShortName, e.g. "en-US-AriaNeural". Empty is refused: a reading that
// named no voice was left loading, with no error to show for it
export const voiceNameSchema = z.string().min(1);

// A BCP 47 tag, left unchecked because a page's own lang attribute travels in it, whatever it says
export const localeSchema = z.string();

// The one bounded rate: a request's, the stored setting's and the CLI's all read it, so none of them
// can ask for a speed the service would only clamp. The bounds themselves are RateRange in
// lib/edge-tts/ssml.ts - Microsoft's documented prosody range, confirmed against the live service
export const rateSchema = z.number().min(RateRange.MIN).max(RateRange.MAX);

export const secondsSchema = z.number().nonnegative();

// An index into the spoken text, or a length of it
export const textPositionSchema = z.int().nonnegative();
