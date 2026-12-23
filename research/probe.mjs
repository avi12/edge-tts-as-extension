// Probes the live Read Aloud service: which credentials the CETO gateway accepts, and one full
// synthesis that writes the audio out
// Usage: node research/probe.mjs
import crypto from "node:crypto";
import fileSystem from "node:fs";

const TOKEN = "6A5AA1D4EAFF4E9FB37E23D68491D6F4";
const WINDOWS_EPOCH_OFFSET_SECONDS = 11_644_473_600;
const TOKEN_WINDOW_SECONDS = 300;
const TICKS_PER_SECOND = 10_000_000n;
const MILLISECONDS_PER_SECOND = 1000;
const ONE_WINDOW_MS = TOKEN_WINDOW_SECONDS * MILLISECONDS_PER_SECOND;
const TIMEOUT_MS = 8000;
const BINARY_HEADER_LENGTH_BYTES = 2;
const WORD_BOUNDARY_TYPE = "WordBoundary";
const GEC_VERSION = "1-155.0.4283.45";
const RESULT_COLUMN_WIDTH = 34;
const DEFAULT_SAMPLE_PATH = "sample.webm";
const CONFIG = {
  context: {
    synthesis: {
      audio: {
        metadataoptions: {
          sentenceBoundaryEnabled: "false",
          wordBoundaryEnabled: "true"
        },
        outputFormat: "webm-24khz-16bit-mono-opus"
      }
    }
  }
};
const SSML =
  "<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='en-US'><voice name='en-US-AriaNeural'>" +
  "<prosody pitch='+0Hz' rate='+0%' volume='+0%'>Hello from the reverse engineered read aloud service.</prosody>" +
  "</voice></speak>";

const Endpoint = Object.freeze({
  CETO: "wss://api.msedgeservices.com/tts/cognitiveservices/websocket/v1",
  // Retired in Edge 155: it answers 403 to every handshake now
  BING: "wss://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1"
});
const Header = Object.freeze({
  SUBSCRIPTION_KEY: "Ocp-Apim-Subscription-Key",
  GEC: "Sec-MS-GEC",
  GEC_VERSION: "Sec-MS-GEC-Version",
  USER_AGENT: "User-Agent",
  ORIGIN: "Origin"
});
const QueryParameter = Object.freeze({
  CONNECTION_ID: "ConnectionId",
  TRUSTED_CLIENT_TOKEN: "TrustedClientToken"
});
const FrameHeader = Object.freeze({
  REQUEST_ID: "X-RequestId",
  TIMESTAMP: "X-Timestamp",
  CONTENT_TYPE: "Content-Type",
  PATH: "Path"
});
const FramePath = Object.freeze({
  SPEECH_CONFIG: "speech.config",
  SSML: "ssml",
  TURN_END: "turn.end"
});
const ContentType = Object.freeze({
  JSON: "application/json; charset=utf-8",
  SSML: "application/ssml+xml"
});
const Origin = Object.freeze({
  EDGE: "chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold",
  OURS: "chrome-extension://abcdefghijklmnopabcdefghijklmnop"
});
const UserAgent = Object.freeze({
  EDGE: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/155.0.0.0 Safari/537.36 Edg/155.0.0.0",
  CHROME:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/148.0.0.0 Safari/537.36"
});

// What each probe changes from A, which runs on the defaults of probe()
const PROBES = {
  A: {
    what: "key and token as headers, Edge User-Agent",
    samplePath: process.env.OUT ?? DEFAULT_SAMPLE_PATH
  },
  B: {
    what: "no Origin, Node's own User-Agent",
    userAgent: null
  },
  C: {
    what: "our own extension's Origin",
    origin: Origin.OURS
  },
  D: {
    what: "Chrome User-Agent",
    userAgent: UserAgent.CHROME,
    origin: Origin.OURS
  },
  E: {
    what: "no token",
    isGecSent: false
  },
  F: {
    what: "no subscription key",
    isKeySent: false
  },
  G: {
    what: "key and token as query parameters, as the old endpoint took them",
    origin: Origin.EDGE,
    isSentInQuery: true
  },
  H: {
    what: "token from two windows ago",
    tokenAgeMs: -2 * ONE_WINDOW_MS
  },
  I: {
    what: "token from one window ago",
    tokenAgeMs: -ONE_WINDOW_MS
  },
  J: {
    what: "the retired speech.platform.bing.com endpoint, the way it used to be called",
    origin: Origin.EDGE,
    isSentInQuery: true,
    url: Endpoint.BING
  }
};

function createGec(nowMs) {
  let seconds = Math.floor(nowMs / MILLISECONDS_PER_SECOND) + WINDOWS_EPOCH_OFFSET_SECONDS;
  seconds -= seconds % TOKEN_WINDOW_SECONDS;
  return crypto
    .createHash("sha256")
    .update(`${BigInt(seconds) * TICKS_PER_SECOND}${TOKEN}`)
    .digest("hex")
    .toUpperCase();
}

function createId() {
  return crypto.randomUUID().replaceAll("-", "");
}

function createCredentials({ isKeySent, isGecSent, tokenAgeMs }) {
  const key = { [Header.SUBSCRIPTION_KEY]: TOKEN };
  const gec = {
    [Header.GEC]: createGec(Date.now() + tokenAgeMs),
    [Header.GEC_VERSION]: GEC_VERSION
  };
  return {
    ...(isKeySent && key),
    ...(isGecSent && gec)
  };
}

function openSocket({ url, isSentInQuery, userAgent, origin, credentials }) {
  const query = new URLSearchParams({
    [QueryParameter.CONNECTION_ID]: createId(),
    ...(isSentInQuery && {
      [QueryParameter.TRUSTED_CLIENT_TOKEN]: TOKEN,
      ...credentials
    })
  });
  const headers = {
    ...(origin && {
      [Header.ORIGIN]: origin
    }),
    ...(userAgent && {
      [Header.USER_AGENT]: userAgent
    }),
    ...(!isSentInQuery && credentials)
  };
  const socket = new WebSocket(`${url}?${query}`, { headers });
  socket.binaryType = "arraybuffer";
  return socket;
}

function sendRequests(socket) {
  const timestamp = `${FrameHeader.TIMESTAMP}:${new Date().toString()}Z`;
  const configHeaders = [
    timestamp,
    `${FrameHeader.CONTENT_TYPE}:${ContentType.JSON}`,
    `${FrameHeader.PATH}:${FramePath.SPEECH_CONFIG}`
  ];
  const ssmlHeaders = [
    `${FrameHeader.REQUEST_ID}:${createId()}`,
    `${FrameHeader.CONTENT_TYPE}:${ContentType.SSML}`,
    timestamp,
    `${FrameHeader.PATH}:${FramePath.SSML}`
  ];
  socket.send(`${configHeaders.join("\r\n")}\r\n\r\n${JSON.stringify(CONFIG)}`);
  socket.send(`${ssmlHeaders.join("\r\n")}\r\n\r\n${SSML}`);
}

function probe({
  url = Endpoint.CETO,
  isSentInQuery = false,
  isKeySent = true,
  isGecSent = true,
  userAgent = UserAgent.EDGE,
  origin,
  tokenAgeMs = 0,
  samplePath
}) {
  const socket = openSocket({
    url,
    isSentInQuery,
    userAgent,
    origin,
    credentials: createCredentials({
      isKeySent,
      isGecSent,
      tokenAgeMs
    })
  });

  return new Promise(resolve => {
    let audio = Buffer.alloc(0);
    let wordMessageCount = 0;
    const timeoutId = setTimeout(() => finish(`TIMEOUT bytes=${audio.length}`), TIMEOUT_MS);

    function finish(result) {
      clearTimeout(timeoutId);
      socket.close();
      resolve(result);
    }

    function handleTextMessage(data) {
      if (data.includes(WORD_BOUNDARY_TYPE)) {
        wordMessageCount++;
      }

      if (!data.includes(`${FrameHeader.PATH}:${FramePath.TURN_END}`)) {
        return;
      }

      if (samplePath) {
        fileSystem.writeFileSync(samplePath, audio);
      }

      finish(`OK bytes=${audio.length} wordMsgs=${wordMessageCount}`);
    }

    function handleBinaryMessage(data) {
      const headerLength = new DataView(data).getUint16(0);
      audio = Buffer.concat([audio, Buffer.from(data, BINARY_HEADER_LENGTH_BYTES + headerLength)]);
    }

    socket.onopen = () => sendRequests(socket);
    socket.onmessage = ({ data }) => {
      if (typeof data === "string") {
        handleTextMessage(data);
        return;
      }

      handleBinaryMessage(data);
    };
    socket.onerror = () => finish("REFUSED (403 on the handshake)");
    socket.onclose = ({ code, reason }) => finish(`CLOSED ${code} ${reason} bytes=${audio.length}`);
  });
}

for (const [name, { what, ...options }] of Object.entries(PROBES)) {
  const result = await probe(options);
  console.log(`${name} ${result.padEnd(RESULT_COLUMN_WIDTH)} ${what}`);
}
