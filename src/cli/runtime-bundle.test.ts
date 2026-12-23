import { expect, it } from "vitest";

import { bundleRuntime } from "./runtime-bundle";

// The property every zod schema keeps its internals under, which minifying leaves alone
const ZOD_INTERNALS = "_zod";

// The runtime shares its types with zod schemas, so one import missing its "type" would put all of zod
// into every narrated page
it("keeps zod out of the runtime embedded in pages", async () => {
  expect(await bundleRuntime()).not.toContain(ZOD_INTERNALS);
});
