import { describe, expect, it } from "vitest";

import { createWebmOpusMuxer } from "./webm-opus";

const EBML_MAGIC = [0x1a, 0x45, 0xdf, 0xa3];
const CLUSTER_ID = [0x1f, 0x43, 0xb6, 0x75];
const CLUSTER_SECONDS_PACKETS = 50;
// One 20 ms CELT fullband frame, mono: what the service sends
const PACKET = Uint8Array.of(0x78, 1, 2, 3);

function indexOfBytes({ bytes, needle }: { bytes: Uint8Array; needle: number[] }) {
  return bytes.findIndex((_, i) => needle.every((value, j) => bytes[i + j] === value));
}

describe("createWebmOpusMuxer", () => {
  it("starts with the header and the first cluster, once", () => {
    const mux = createWebmOpusMuxer();
    const first = mux(PACKET);
    const second = mux(PACKET);

    expect(Array.from(first.slice(0, 4))).toEqual(EBML_MAGIC);
    expect(
      indexOfBytes({
        bytes: first,
        needle: CLUSTER_ID
      })
    ).toBeGreaterThan(0);
    expect(
      indexOfBytes({
        bytes: second,
        needle: EBML_MAGIC
      })
    ).toBe(-1);
    expect(
      indexOfBytes({
        bytes: second,
        needle: CLUSTER_ID
      })
    ).toBe(-1);
  });

  it("opens a new cluster every second", () => {
    const mux = createWebmOpusMuxer();
    for (let i = 0; i < CLUSTER_SECONDS_PACKETS; i++) {
      mux(PACKET);
    }

    expect(
      indexOfBytes({
        bytes: mux(PACKET),
        needle: CLUSTER_ID
      })
    ).toBe(0);
  });

  it("refuses a packet that is not one 20 ms frame", () => {
    const mux = createWebmOpusMuxer();

    expect(() => mux(Uint8Array.of(0x00, 1))).toThrow("don't know");
    expect(() => mux(new Uint8Array())).toThrow("empty");
  });
});
