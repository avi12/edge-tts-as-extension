import { RATE_RANGE } from "@/lib/edge-tts/ssml";
import { z } from "@/lib/zod";

// The one bounded rate: a request's, the stored setting's and the CLI's all read it, so none of them
// can ask for a speed the service would only clamp. The bounds themselves are RATE_RANGE in
// lib/edge-tts/ssml.ts - Microsoft's documented prosody range, confirmed against the live service
export const rateSchema = z.number().min(RATE_RANGE.MIN).max(RATE_RANGE.MAX);

export const prosodySchema = z.object({
  rate: rateSchema,
  volume: z.number().nonnegative(),
  pitchHz: z.number()
});

export type Prosody = z.infer<typeof prosodySchema>;
