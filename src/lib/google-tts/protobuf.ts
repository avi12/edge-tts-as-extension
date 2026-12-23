// The protobuf wire format, as much of it as the speech service's messages use
// https://protobuf.dev/programming-guides/encoding/

enum WireType {
  VARINT = 0,
  FIXED64 = 1,
  BYTES = 2,
  FIXED32 = 5
}
const WIRE_TYPES = 8;
const VARINT_BASE = 128;

type EncodedField = [id: number, value: string | number | boolean | Uint8Array | undefined];

function encodeVarint(value: number) {
  const bytes: number[] = [];
  let rest = value;
  while (rest >= VARINT_BASE) {
    bytes.push((rest % VARINT_BASE) + VARINT_BASE);
    rest = Math.floor(rest / VARINT_BASE);
  }
  return [...bytes, rest];
}

function encodeField([id, value]: EncodedField) {
  if (value === undefined) {
    return [];
  }

  const isVarint = typeof value === "number" || typeof value === "boolean";
  if (isVarint) {
    return [...encodeVarint(id * WIRE_TYPES + WireType.VARINT), ...encodeVarint(Number(value))];
  }

  const bytes = typeof value === "string" ? new TextEncoder().encode(value) : value;
  return [...encodeVarint(id * WIRE_TYPES + WireType.BYTES), ...encodeVarint(bytes.length), ...bytes];
}

// Leaves out the fields without a value
export function encodeMessage(fields: EncodedField[]) {
  return new Uint8Array(fields.flatMap(encodeField));
}

// A message that is not there reads as one without fields
export function decodeMessage(bytes = new Uint8Array()) {
  const fields = new Map<number, number | Uint8Array<ArrayBuffer>>();
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let position = 0;

  function readVarint() {
    let value = 0;
    let scale = 1;
    while (view.getUint8(position) >= VARINT_BASE) {
      value += (view.getUint8(position) - VARINT_BASE) * scale;
      scale *= VARINT_BASE;
      position++;
    }
    value += view.getUint8(position) * scale;
    position++;
    return value;
  }

  function readValue(wireType: number) {
    if (wireType === WireType.VARINT) {
      return readVarint();
    }

    if (wireType === WireType.BYTES) {
      const size = readVarint();
      position += size;
      return bytes.subarray(position - size, position);
    }

    if (wireType === WireType.FIXED64) {
      position += Float64Array.BYTES_PER_ELEMENT;
      return view.getFloat64(position - Float64Array.BYTES_PER_ELEMENT, true);
    }

    if (wireType === WireType.FIXED32) {
      position += Float32Array.BYTES_PER_ELEMENT;
      return view.getFloat32(position - Float32Array.BYTES_PER_ELEMENT, true);
    }

    throw new Error(`Unknown protobuf wire type ${wireType}`);
  }

  while (position < bytes.length) {
    const tag = readVarint();
    fields.set(Math.floor(tag / WIRE_TYPES), readValue(tag % WIRE_TYPES));
  }

  return {
    getNumber(id: number) {
      const value = fields.get(id);
      return typeof value === "number" ? value : undefined;
    },
    getBytes(id: number) {
      const value = fields.get(id);
      return typeof value === "number" ? undefined : value;
    }
  };
}
