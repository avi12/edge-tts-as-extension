import { z } from "@/lib/zod";

// A name or an address that may be missing, null or empty. Never a reason to fail what it came with
export const accountFieldSchema = z.string().trim().min(1).optional().catch(undefined);
