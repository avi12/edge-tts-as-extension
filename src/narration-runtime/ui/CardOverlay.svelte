<script lang="ts">
  import Icon from "./Icon.svelte";
  import { interest } from "./interest";
  import { ElementId, IconPath } from "./ui-vocabulary";

  // The play button and the frame a card wears. Status lives on the shadow host, which overlay.css
  // styles by it, so this component holds no state of its own
  const { onplay }: { onplay: () => Promise<void> } = $props();
</script>

<span class="frame"></span>
<!-- Hovering or focusing the button shows its hint, where the browser supports interest invokers -->
<button
  class="play"
  {@attach interest(ElementId.PLAY_HINT)}
  aria-labelledby={ElementId.PLAY_HINT}
  onclick={onplay}
  type="button"
>
  <span class="icon icon-play"><Icon path={IconPath.SPEAKER} /></span>
  <span class="icon icon-pause"><Icon path={IconPath.PAUSE} /></span>
</button>
<!--
  A hint popover renders in the top layer, so the chamfer clip-paths around it never cut it off. The
  hint state is in the HTML standard, and a browser without it treats the popover as manual
  https://html.spec.whatwg.org/multipage/popover.html#the-popover-attribute
-->
<span id={ElementId.PLAY_HINT} class="hint" popover="hint">Narrate this card</span>
