// The protobuf wire format, as much of it as the speech service's messages use
// https://protobuf.dev/programming-guides/encoding/

const WireType = Object.freeze({
  VARINT: 0,
  FIXED64: 1,
  BYTES: 2
});
const FixedByteCount = Object.freeze({
  FIXED64: 8,
  FIXED32: 4
});
const WIRE_TYPES = 8;
const VARINT_BASE = 128;

function encodeVarint(value) {
  const bytes = [];
  let rest = value;
  while (rest >= VARINT_BASE) {
    bytes.push((rest % VARINT_BASE) + VARINT_BASE);
    rest = Math.floor(rest / VARINT_BASE);
  }
  return Buffer.from([...bytes, rest]);
}

function encodeField([id, value]) {
  const isBytes = typeof value === "string" || Buffer.isBuffer(value);
  if (!isBytes) {
    return Buffer.concat([encodeVarint(id * WIRE_TYPES + WireType.VARINT), encodeVarint(Number(value))]);
  }

  const bytes = Buffer.from(value);
  return Buffer.concat([encodeVarint(id * WIRE_TYPES + WireType.BYTES), encodeVarint(bytes.length), bytes]);
}

// Takes [field number, value] pairs and leaves out the ones without a value
export function encodeMessage(fields) {
  return Buffer.concat(fields.filter(([, value]) => value !== undefined).map(encodeField));
}

export function decodeMessage(bytes = Buffer.alloc(0)) {
  const fields = new Map();
  let position = 0;

  function readVarint() {
    let value = 0;
    let scale = 1;
    while (bytes[position] >= VARINT_BASE) {
      value += (bytes[position] - VARINT_BASE) * scale;
      scale *= VARINT_BASE;
      position++;
    }
    value += bytes[position] * scale;
    position++;
    return value;
  }

  while (position < bytes.length) {
    const tag = readVarint();
    const id = Math.floor(tag / WIRE_TYPES);
    const wireType = tag % WIRE_TYPES;
    if (wireType === WireType.VARINT) {
      fields.set(id, readVarint());
      continue;
    }

    if (wireType === WireType.BYTES) {
      const size = readVarint();
      fields.set(id, bytes.subarray(position, position + size));
      position += size;
      continue;
    }

    position += wireType === WireType.FIXED64 ? FixedByteCount.FIXED64 : FixedByteCount.FIXED32;
  }
  return fields;
}
