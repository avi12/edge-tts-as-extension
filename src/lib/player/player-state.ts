import { textPositionSchema, voiceNameSchema } from "@/lib/speech-fields";
import { z } from "@/lib/zod";

import { PlayerStatus, ReadingSource } from "./player-vocabulary";

export const speakingStateSchema = z.object({
  status: z.enum(PlayerStatus),
  text: z.string(),
  word: z
    .object({
      start: textPositionSchema,
      length: textPositionSchema
    })
    .nullable(),
  error: z.string().nullable(),
  // Which voice reads - with language matching on, not always the one picked - and who the reading
  // belongs to
  voice: voiceNameSchema.nullable(),
  source: z.enum(ReadingSource).nullable()
});

export type SpeakingState = z.infer<typeof speakingStateSchema>;
