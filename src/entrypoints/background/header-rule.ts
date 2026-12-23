import { EDGE_USER_AGENT, SYNTHESIZE_HOST, USER_AGENT_HEADER } from "@/lib/edge-tts/constants";

// Ours, because this extension has exactly one session rule. The id is "mandatory and should be >= 1",
// so it is the smallest legal value
// https://developer.chrome.com/docs/extensions/reference/api/declarativeNetRequest#type-Rule
const HEADER_RULE_ID = 1;

// The service turns down any User-Agent but Edge's own (research/README.md) - rewrite it, but only on this
// extension's own requests to the synthesis host. Session rules are "cleared when the browser shuts
// down and when a new version of the extension is installed", which is why this reinstalls on startup;
// initiatorDomains narrows the rule to this extension's own origin and resourceTypes to the handshake
// https://developer.chrome.com/docs/extensions/reference/api/declarativeNetRequest#dynamic-and-session-rules
export async function installHeaderRule() {
  const { declarativeNetRequest } = browser;
  await declarativeNetRequest.updateSessionRules({
    removeRuleIds: [HEADER_RULE_ID],
    addRules: [
      {
        id: HEADER_RULE_ID,
        action: {
          type: declarativeNetRequest.RuleActionType.MODIFY_HEADERS,
          requestHeaders: [
            {
              header: USER_AGENT_HEADER,
              operation: declarativeNetRequest.HeaderOperation.SET,
              value: EDGE_USER_AGENT
            }
          ]
        },
        condition: {
          requestDomains: [SYNTHESIZE_HOST],
          initiatorDomains: [browser.runtime.id],
          resourceTypes: [declarativeNetRequest.ResourceType.WEBSOCKET]
        }
      }
    ]
  });
}
