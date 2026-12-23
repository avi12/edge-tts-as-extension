import { PlayerStatus, ReadingSource } from "@/lib/player-status";
import { z } from "@/lib/zod";

const spokenWordSchema = z.object({
  start: z.int().nonnegative(),
  length: z.int().nonnegative()
});

export type SpokenWord = z.infer<typeof spokenWordSchema>;

export const speakingStateSchema = z.object({
  status: z.enum(PlayerStatus),
  text: z.string(),
  word: spokenWordSchema.nullable(),
  error: z.string().nullable(),
  // Which voice reads - with language matching on, not always the one picked - and who the reading
  // belongs to
  voice: z.string().nullable(),
  source: z.enum(ReadingSource).nullable()
});

export type SpeakingState = z.infer<typeof speakingStateSchema>;

// Ours: the state a player starts in and returns to, and the answer every caller gets when there is
// nothing to say - so no reader has to handle a missing state
export const IDLE_STATE: SpeakingState = {
  status: PlayerStatus.IDLE,
  text: "",
  word: null,
  error: null,
  voice: null,
  source: null
};
