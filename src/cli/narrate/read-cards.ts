import { parse } from "svelte/compiler";

import { LANGUAGE_ATTRIBUTE, NarrationAttribute } from "@/lib/narration/narration";

// Bun's built-in HTML parser. Declared for this module alone, because bun-types would add Bun's globals
// to the browser code as well
// https://bun.com/docs/runtime/html-rewriter
interface PageElement {
  tagName: string;
  canHaveContent: boolean;
  getAttribute: (name: string) => string | null;
  onEndTag: (handler: (endTag: { name: string }) => void) => void;
}

declare class HTMLRewriter {
  on(selector: string, handlers: { element: (element: PageElement) => void }): this;
  onDocument(handlers: { comments: () => void }): this;
  transform(html: string): string;
}

enum PageTag {
  HTML = "html",
  BODY = "body",
  TEMPLATE = "template"
}

// These two run to the end of the page whether or not it closes them
const PAGE_LONG_TAGS = new Set<string>([PageTag.HTML, PageTag.BODY]);

export interface Card {
  script: string;
  pinnedVoice: string | null;
  cardLanguage: string | null;
  rootLanguage: string | null;
  cueNames: string[];
}

// An element that gives what is inside it a language or a card, or hides it in a template
interface OpenElement {
  tagName: string;
  language: string | null;
  card: Card | null;
}

// HTMLRewriter leaves character references as the page wrote them, and Svelte's parser decodes them the
// way a browser decodes an attribute
function decodeAttribute(value: string) {
  const markup = `<p title="${value.replaceAll('"', "&quot;").replaceAll("{", "&#123;")}"></p>`;
  const [element] = parse(markup, { modern: true }).fragment.nodes;
  const [attribute] = element?.type === "RegularElement" ? element.attributes : [];
  const parts = attribute?.type === "Attribute" ? attribute.value : [];
  const [text] = Array.isArray(parts) ? parts : [];
  return text?.type === "Text" ? text.data : value;
}

// Finds what the runtime's own query finds in the browser, so scripts and clips pair up card by card
export function readCards(html: string) {
  const cards: Card[] = [];
  const openElements: OpenElement[] = [];
  let rootLanguage: string | null | undefined;

  function readElement(element: PageElement) {
    const { tagName } = element;
    const isInTemplate = openElements.at(-1)?.tagName === PageTag.TEMPLATE;
    if (isInTemplate) {
      return;
    }

    function readAttribute(name: string) {
      const value = element.getAttribute(name);
      return value === null ? null : decodeAttribute(value);
    }

    const ownLanguage = readAttribute(LANGUAGE_ATTRIBUTE);
    const isFirstElement = rootLanguage === undefined;
    if (isFirstElement) {
      rootLanguage = ownLanguage;
    }

    const cueName = readAttribute(NarrationAttribute.CUE);
    if (cueName !== null) {
      for (const { card } of openElements) {
        card?.cueNames.push(cueName);
      }
    }

    const language = ownLanguage ?? openElements.at(-1)?.language ?? null;
    const script = readAttribute(NarrationAttribute.SCRIPT);
    let card: Card | null = null;
    if (script !== null) {
      card = {
        script,
        pinnedVoice: readAttribute(NarrationAttribute.VOICE),
        cardLanguage: language,
        rootLanguage: rootLanguage ?? null,
        cueNames: []
      };
      cards.push(card);
    }

    const isScope = ownLanguage !== null || card !== null || tagName === PageTag.TEMPLATE;
    const isOpening = isScope && element.canHaveContent;
    if (!isOpening) {
      return;
    }

    const openElement = {
      tagName,
      language,
      card
    };
    openElements.push(openElement);
    element.onEndTag(({ name }) => {
      // An outer element's end tag is reported here too when this one was left open
      const isOwnEndTag = name === tagName;
      if (isOwnEndTag) {
        openElements.splice(openElements.indexOf(openElement), 1);
      }
    });
  }

  // Measured on Bun 1.4.5: without a handler for more than elements, the parser takes a faster path that
  // skips an element right after a closing foreignObject, title, desc or MathML token
  new HTMLRewriter()
    .on("*", { element: readElement })
    .onDocument({ comments() {} })
    .transform(html);
  const unclosed = openElements.find(({ tagName }) => !PAGE_LONG_TAGS.has(tagName));
  if (unclosed) {
    throw new Error(
      `A <${unclosed.tagName}> is never closed - add </${unclosed.tagName}> where its card or language ends`
    );
  }

  return cards;
}
