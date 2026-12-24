// Claude's speech service sends bare Opus packets, which a MediaSource cannot play. WebM is the one
// container Chrome takes Opus in there, so each packet is wrapped as it arrives (research/claude.md)

enum ElementId {
  EBML = 0x1a_45_df_a3,
  EBML_VERSION = 0x42_86,
  EBML_READ_VERSION = 0x42_f7,
  EBML_MAX_ID_LENGTH = 0x42_f2,
  EBML_MAX_SIZE_LENGTH = 0x42_f3,
  DOC_TYPE = 0x42_82,
  DOC_TYPE_VERSION = 0x42_87,
  DOC_TYPE_READ_VERSION = 0x42_85,
  SEGMENT = 0x18_53_80_67,
  INFO = 0x15_49_a9_66,
  TIMECODE_SCALE = 0x2a_d7_b1,
  TRACKS = 0x16_54_ae_6b,
  TRACK_ENTRY = 0xae,
  TRACK_NUMBER = 0xd7,
  TRACK_UID = 0x73_c5,
  TRACK_TYPE = 0x83,
  CODEC_ID = 0x86,
  CODEC_PRIVATE = 0x63_a2,
  CODEC_DELAY = 0x56_aa,
  SEEK_PRE_ROLL = 0x56_bb,
  AUDIO = 0xe1,
  SAMPLING_FREQUENCY = 0xb5,
  CHANNELS = 0x9f,
  CLUSTER = 0x1f_43_b6_75,
  CLUSTER_TIMECODE = 0xe7,
  SIMPLE_BLOCK = 0xa3
}

const OPUS_SAMPLE_RATE = 48_000;
const OPUS_PRE_SKIP = 312;
const OPUS_HEAD_VERSION = 1;
const NANOSECONDS_PER_MILLISECOND = 1_000_000;
const CODEC_DELAY_NANOSECONDS = 6_500_000;
const SEEK_PRE_ROLL_NANOSECONDS = 80_000_000;
const AUDIO_TRACK_TYPE = 2;
const TRACK_NUMBER = 1;
const TRACK_NUMBER_VINT = 0x80 | TRACK_NUMBER;
const KEYFRAME_FLAG = 0x80;
const MAX_ID_LENGTH = 4;
const MAX_SIZE_LENGTH = 8;
const DOC_TYPE = "webm";
const DOC_TYPE_VERSION = 4;
const DOC_TYPE_READ_VERSION = 2;

// A packet's TOC byte says how long it is. Claude's are all one 20 ms frame (0x78), which the check
// below keeps true
export const PACKET_MS = 20;
const TOC_CONFIG_SHIFT = 3;
const TOC_CELT_FULLBAND_20_MS = 15;
const TOC_FRAME_COUNT_MASK = 0b11;
const TOC_STEREO_FLAG = 0b100;

// A block's time is 16 bits from its cluster's start, so a cluster covers at most 32 s. One second keeps
// a seek landing close
const PACKETS_PER_CLUSTER = 50;
const UNKNOWN_SIZE = Uint8Array.of(0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff);
const BYTE_BITS = 8;
const SIZE_BITS_PER_BYTE = 7;
const HEX_RADIX = 16;
const OPUS_HEAD_BYTES = 19;
enum OpusHeadOffset {
  VERSION = 8,
  CHANNELS = 9,
  PRE_SKIP = 10,
  SAMPLE_RATE = 12
}
const BYTE_MASK = 0xff;
const FLOAT64_BYTES = 8;
const INT16_BYTES = 2;

function concat(parts: Uint8Array[]) {
  const bytes = new Uint8Array(parts.reduce((length, part) => length + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    bytes.set(part, offset);
    offset += part.length;
  }

  return bytes;
}

// A size is a variable-length integer: the leading zeros of its first byte say how many bytes follow
function encodeSize(size: number) {
  let length = 1;
  while (size >= 2 ** (SIZE_BITS_PER_BYTE * length) - 1) {
    length++;
  }

  const bytes = new Uint8Array(length);
  let rest = size;
  for (let i = length - 1; i >= 0; i--) {
    bytes[i] = rest % (BYTE_MASK + 1);
    rest = Math.floor(rest / (BYTE_MASK + 1));
  }

  const lengthMarker = 1 << (BYTE_BITS - length);
  return Uint8Array.from(bytes, (value, i) => (i === 0 ? value | lengthMarker : value));
}

function element({ id, payload }: { id: ElementId; payload: Uint8Array }) {
  return concat([encodeUint(id), encodeSize(payload.length), payload]);
}

function openElement(id: ElementId) {
  return concat([encodeUint(id), UNKNOWN_SIZE]);
}

function encodeUint(value: number) {
  const bytes: number[] = [];
  for (let rest = value; rest > 0; rest = Math.floor(rest / (BYTE_MASK + 1))) {
    bytes.unshift(rest % (BYTE_MASK + 1));
  }

  return Uint8Array.from(bytes.length > 0 ? bytes : [0]);
}

function uintElement({ id, value }: { id: ElementId; value: number }) {
  return element({
    id,
    payload: encodeUint(value)
  });
}

function textElement({ id, text }: { id: ElementId; text: string }) {
  return element({
    id,
    payload: new TextEncoder().encode(text)
  });
}

function encodeFloat64(value: number) {
  const bytes = new Uint8Array(FLOAT64_BYTES);
  new DataView(bytes.buffer).setFloat64(0, value);
  return bytes;
}

function createOpusHead(channels: number) {
  const bytes = new Uint8Array(OPUS_HEAD_BYTES);
  const view = new DataView(bytes.buffer);
  bytes.set(new TextEncoder().encode("OpusHead"));
  view.setUint8(OpusHeadOffset.VERSION, OPUS_HEAD_VERSION);
  view.setUint8(OpusHeadOffset.CHANNELS, channels);
  view.setUint16(OpusHeadOffset.PRE_SKIP, OPUS_PRE_SKIP, true);
  view.setUint32(OpusHeadOffset.SAMPLE_RATE, OPUS_SAMPLE_RATE, true);
  return bytes;
}

function uintElements(entries: [ElementId, number][]) {
  return concat(
    entries.map(([id, value]) =>
      uintElement({
        id,
        value
      })
    )
  );
}

function createHeader(channels: number) {
  const ebml = element({
    id: ElementId.EBML,
    payload: concat([
      uintElements([
        [ElementId.EBML_VERSION, 1],
        [ElementId.EBML_READ_VERSION, 1],
        [ElementId.EBML_MAX_ID_LENGTH, MAX_ID_LENGTH],
        [ElementId.EBML_MAX_SIZE_LENGTH, MAX_SIZE_LENGTH]
      ]),
      textElement({
        id: ElementId.DOC_TYPE,
        text: DOC_TYPE
      }),
      uintElements([
        [ElementId.DOC_TYPE_VERSION, DOC_TYPE_VERSION],
        [ElementId.DOC_TYPE_READ_VERSION, DOC_TYPE_READ_VERSION]
      ])
    ])
  });
  const info = element({
    id: ElementId.INFO,
    payload: uintElements([[ElementId.TIMECODE_SCALE, NANOSECONDS_PER_MILLISECOND]])
  });
  const audio = element({
    id: ElementId.AUDIO,
    payload: concat([
      element({
        id: ElementId.SAMPLING_FREQUENCY,
        payload: encodeFloat64(OPUS_SAMPLE_RATE)
      }),
      uintElements([[ElementId.CHANNELS, channels]])
    ])
  });
  const trackEntry = element({
    id: ElementId.TRACK_ENTRY,
    payload: concat([
      uintElements([
        [ElementId.TRACK_NUMBER, TRACK_NUMBER],
        [ElementId.TRACK_UID, TRACK_NUMBER],
        [ElementId.TRACK_TYPE, AUDIO_TRACK_TYPE]
      ]),
      textElement({
        id: ElementId.CODEC_ID,
        text: "A_OPUS"
      }),
      element({
        id: ElementId.CODEC_PRIVATE,
        payload: createOpusHead(channels)
      }),
      uintElements([
        [ElementId.CODEC_DELAY, CODEC_DELAY_NANOSECONDS],
        [ElementId.SEEK_PRE_ROLL, SEEK_PRE_ROLL_NANOSECONDS]
      ]),
      audio
    ])
  });
  return concat([
    ebml,
    openElement(ElementId.SEGMENT),
    info,
    element({
      id: ElementId.TRACKS,
      payload: trackEntry
    })
  ]);
}

function createBlock({ packet, offsetMs }: { packet: Uint8Array; offsetMs: number }) {
  const prefix = new Uint8Array(1 + INT16_BYTES + 1);
  const view = new DataView(prefix.buffer);
  view.setUint8(0, TRACK_NUMBER_VINT);
  view.setInt16(1, offsetMs);
  view.setUint8(1 + INT16_BYTES, KEYFRAME_FLAG);
  return element({
    id: ElementId.SIMPLE_BLOCK,
    payload: concat([prefix, packet])
  });
}

function createClusterStart(startMs: number) {
  return concat([
    openElement(ElementId.CLUSTER),
    uintElement({
      id: ElementId.CLUSTER_TIMECODE,
      value: startMs
    })
  ]);
}

// Reads the channel count from the first packet. Anything but one 20 ms frame is refused, because every
// block's time is counted in whole 20 ms steps
function readPacket(packet: Uint8Array) {
  const [toc] = packet;
  if (toc === undefined) {
    throw new Error("Claude's speech service sent an empty audio packet");
  }

  const frameCount = toc & TOC_FRAME_COUNT_MASK;
  const isSingleFrame = frameCount === 0;
  const isTwentyMs = toc >> TOC_CONFIG_SHIFT === TOC_CELT_FULLBAND_20_MS;
  if (!isSingleFrame || !isTwentyMs) {
    throw new Error(`Claude's speech service sent an audio packet we don't know (${toc.toString(HEX_RADIX)})`);
  }

  return { channels: toc & TOC_STEREO_FLAG ? 2 : 1 };
}

export function createWebmOpusMuxer() {
  let iPacket = 0;
  let isHeaderSent = false;

  return function mux(packet: Uint8Array) {
    const { channels } = readPacket(packet);
    const parts: Uint8Array[] = [];
    if (!isHeaderSent) {
      isHeaderSent = true;
      parts.push(createHeader(channels));
    }

    const iInCluster = iPacket % PACKETS_PER_CLUSTER;
    if (iInCluster === 0) {
      parts.push(createClusterStart(iPacket * PACKET_MS));
    }

    parts.push(
      createBlock({
        packet,
        offsetMs: iInCluster * PACKET_MS
      })
    );
    iPacket++;
    return concat(parts);
  };
}

export const WEBM_OPUS_MIME_TYPE = 'audio/webm; codecs="opus"';
