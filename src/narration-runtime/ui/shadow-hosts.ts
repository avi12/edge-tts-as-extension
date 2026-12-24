import { mount } from "svelte";

import type { PlayerStatus } from "@/lib/player/player-vocabulary";

import CardOverlay from "./CardOverlay.svelte";
import TourPanel from "./TourPanel.svelte";
import { type PanelAction, UiAttribute } from "./ui-vocabulary";

import overlayCss from "./styles/overlay.css?raw";
import pageCss from "./styles/page.css?raw";
import panelCss from "./styles/panel.css?raw";
import themeCss from "./styles/theme.css?raw";

// An open root stays reachable through Element.shadowRoot, so a page's own script can find the panel;
// either mode keeps the page's CSS out
// https://developer.mozilla.org/docs/Web/API/Element/attachShadow
const SHADOW_MODE = "open";
// The overlay's frame and button are absolutely positioned, and only an ancestor whose position is not
// static forms their containing block - static being position's initial value
// https://developer.mozilla.org/docs/Web/CSS/CSS_display/Containing_block
enum CssPosition {
  STATIC = "static",
  RELATIVE = "relative"
}

enum HostKind {
  OVERLAY = "overlay",
  PANEL = "panel"
}

function createSheet(css: string) {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(css);
  return sheet;
}

// The components carry no styles of their own: Svelte would put them in the document's head, which no
// shadow root reads, so each root adopts the hand-written sheet instead
// https://developer.mozilla.org/docs/Web/API/CSSStyleSheet/replaceSync
function createShadowHost({ css, kind }: { css: string; kind: HostKind }) {
  const elHost = document.createElement("span");
  elHost.setAttribute(UiAttribute.HOST, kind);
  const shadowRoot = elHost.attachShadow({ mode: SHADOW_MODE });
  shadowRoot.adoptedStyleSheets = [createSheet(themeCss + css)];
  return {
    elHost,
    shadowRoot
  };
}

export function createCardOverlay({ elCard, onPlay }: { elCard: HTMLElement; onPlay: () => Promise<void> }) {
  const { elHost, shadowRoot } = createShadowHost({
    css: overlayCss,
    kind: HostKind.OVERLAY
  });
  const isStaticallyPositioned = getComputedStyle(elCard).position === CssPosition.STATIC;
  if (isStaticallyPositioned) {
    elCard.style.position = CssPosition.RELATIVE;
  }

  mount(CardOverlay, {
    target: shadowRoot,
    props: {
      onplay: onPlay
    }
  });
  elCard.prepend(elHost);

  return {
    setStatus(status: PlayerStatus) {
      elHost.setAttribute(UiAttribute.STATUS, status);
    }
  };
}

export function createTourPanel({
  cardCount,
  onAction,
  onSeek,
  onVoice
}: {
  cardCount: number;
  onAction: (action: PanelAction) => Promise<void>;
  onSeek: (start: number) => Promise<void>;
  onVoice: (voice: string) => Promise<void>;
}) {
  const { elHost, shadowRoot } = createShadowHost({
    css: panelCss,
    kind: HostKind.PANEL
  });
  const panel = mount(TourPanel, {
    target: shadowRoot,
    props: {
      cardCount,
      onaction: onAction,
      onvoice: onVoice
    }
  });

  // One listener on the root rather than one per word
  shadowRoot.addEventListener("click", async event => {
    const elWord = event.target instanceof Element ? event.target.closest(`[${UiAttribute.WORD_START}]`) : null;
    if (!elWord) {
      return;
    }

    await onSeek(Number(elWord.getAttribute(UiAttribute.WORD_START)));
  });
  document.body.append(elHost);
  // Appended, never assigned, so a page that adopted sheets of its own keeps them
  // https://developer.mozilla.org/docs/Web/API/Document/adoptedStyleSheets
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, createSheet(pageCss)];

  return { render: panel.render };
}
