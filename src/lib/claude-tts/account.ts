import { accountFieldSchema } from "@/lib/voices/account-field";
import { z } from "@/lib/zod";

import { ACCOUNT_URL } from "./constants";
import { SIGNED_OUT_STATUSES } from "./session";

// It has no picture
const accountSchema = z.object({
  email_address: accountFieldSchema,
  full_name: accountFieldSchema,
  display_name: accountFieldSchema
});

// Null when signed out
export async function readSignedInAccount(signal: AbortSignal) {
  const response = await fetch(ACCOUNT_URL, {
    credentials: "include",
    signal
  });
  if (SIGNED_OUT_STATUSES.has(response.status)) {
    return null;
  }

  if (!response.ok) {
    throw new Error(`Claude refused the request (${response.status})`);
  }

  const account = accountSchema.parse(await response.json());
  return { name: account.full_name ?? account.display_name ?? account.email_address };
}
