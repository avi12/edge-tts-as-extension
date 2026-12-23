// For avi12-lint's tsrs pass, which reads TypeScript alone. `bun run compile` reads the real components, so
// their props and exports are checked there
declare module "*.svelte" {
  import type { LegacyComponentType } from "svelte/legacy";

  const component: LegacyComponentType;
  export default component;
}
