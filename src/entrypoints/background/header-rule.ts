import { CLAUDE_HOST, CLAUDE_ORIGIN } from "@/lib/claude-tts/constants";
import { EDGE_USER_AGENT, SYNTHESIZE_HOST, USER_AGENT_HEADER } from "@/lib/edge-tts/constants";

// Ours: one session rule for each service that wants a header changed. An id is "mandatory and should be
// >= 1", so the first is the smallest legal value
// https://developer.chrome.com/docs/extensions/reference/api/declarativeNetRequest#type-Rule
enum HeaderRuleId {
  EDGE_USER_AGENT = 1,
  CLAUDE_ORIGIN = 2,
  CLAUDE_COOKIE = 3
}

const ORIGIN_HEADER = "Origin";
const COOKIE_HEADER = "Cookie";
const RULE_IDS = Object.values(HeaderRuleId).filter(id => typeof id === "number");

interface HeaderRule {
  id: HeaderRuleId;
  host: string;
  header: string;
  value: string;
}

// The service turns down any User-Agent but Edge's own (research/README.md), and Claude's page opens its
// socket from its own origin, not an extension's (research/claude.md)
const HEADER_RULES: HeaderRule[] = [
  {
    id: HeaderRuleId.EDGE_USER_AGENT,
    host: SYNTHESIZE_HOST,
    header: USER_AGENT_HEADER,
    value: EDGE_USER_AGENT
  },
  {
    id: HeaderRuleId.CLAUDE_ORIGIN,
    host: CLAUDE_HOST,
    header: ORIGIN_HEADER,
    value: CLAUDE_ORIGIN
  }
];

function createRule({ id, host, header, value }: HeaderRule) {
  const { declarativeNetRequest } = browser;
  return {
    id,
    action: {
      type: declarativeNetRequest.RuleActionType.MODIFY_HEADERS,
      requestHeaders: [
        {
          header,
          operation: declarativeNetRequest.HeaderOperation.SET,
          value
        }
      ]
    },
    condition: {
      requestDomains: [host],
      initiatorDomains: [browser.runtime.id],
      resourceTypes: [declarativeNetRequest.ResourceType.WEBSOCKET]
    }
  };
}

// A WebSocket handshake from an extension page leaves the browser's cookies behind, and a rule can add
// them. Claude's socket needs the session, so its cookies ride in a rule that is made again whenever they
// change. They stay in this session rule, which lives in memory, and nowhere else (research/claude.md)
async function createClaudeCookieRules() {
  const cookies = await browser.cookies.getAll({ url: CLAUDE_ORIGIN });
  if (cookies.length === 0) {
    return [];
  }

  return [
    createRule({
      id: HeaderRuleId.CLAUDE_COOKIE,
      host: CLAUDE_HOST,
      header: COOKIE_HEADER,
      value: cookies.map(({ name, value }) => `${name}=${value}`).join("; ")
    })
  ];
}

// Each rule applies only to this extension's own handshake to its service's host. Session rules are
// "cleared when the browser shuts down and when a new version of the extension is installed", which is why
// this reinstalls on startup
// https://developer.chrome.com/docs/extensions/reference/api/declarativeNetRequest#dynamic-and-session-rules
export async function installHeaderRule() {
  await browser.declarativeNetRequest.updateSessionRules({
    removeRuleIds: RULE_IDS,
    addRules: [...HEADER_RULES.map(createRule), ...(await createClaudeCookieRules())]
  });
}

export function watchClaudeCookies() {
  browser.cookies.onChanged.addListener(async ({ cookie }) => {
    if (cookie.domain.endsWith(CLAUDE_HOST)) {
      await installHeaderRule();
    }
  });
}
