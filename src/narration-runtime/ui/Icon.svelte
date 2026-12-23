<script lang="ts">
  import type { IconPath } from "./ui-vocabulary";

  const { path }: { path: IconPath } = $props();
</script>

<svg aria-hidden="true" viewBox="0 0 24 24"><path d={path} /></svg>
