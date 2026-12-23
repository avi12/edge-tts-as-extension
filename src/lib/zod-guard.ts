import type { z } from "./zod";

// Narrows a value that is used as it is rather than as a parsed copy, e.g. the browser's own sender object
export function createGuard<Schema extends z.ZodType>(schema: Schema) {
  return <Value>(value: Value): value is Value & z.infer<Schema> => schema.safeParse(value).success;
}
