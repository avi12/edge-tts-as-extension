import { voicesSchema } from "@/lib/edge-tts/voice-list";
import { z } from "@/lib/zod";

// What stands in for the browser outside one. The organization and the voices are kept with the cookies, because
// Cloudflare lets only a browser ask for them (research/claude.md)
export const claudeSessionSchema = z.object({
  cookie: z.string().min(1),
  organizationId: z.uuid(),
  voices: voicesSchema
});

export type ClaudeSession = z.infer<typeof claudeSessionSchema>;
