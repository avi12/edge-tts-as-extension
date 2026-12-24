import { z } from "@/lib/zod";

// What stands in for the browser outside one: the cookies of a signed-in claude.ai, and the User-Agent of
// the browser that signed in, which Cloudflare ties its clearance to
export const claudeSessionSchema = z.object({
  cookie: z.string().min(1),
  userAgent: z.string().min(1)
});

export type ClaudeSession = z.infer<typeof claudeSessionSchema>;

export function toSessionHeaders({ cookie, userAgent }: ClaudeSession) {
  return {
    Cookie: cookie,
    "User-Agent": userAgent
  };
}
