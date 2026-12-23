// Dumps every resource from a Chromium resources.pak (Edge: u32 version, u32 encoding, u32 count,
// u32 alias count, then { u32 id, u32 offset } entries)
// Usage: node research/unpak.mjs <resources.pak> <output dir>
import fileSystem from "node:fs";
import zlib from "node:zlib";

const HeaderLayout = Object.freeze({
  COUNT: 8,
  SIZE: 16
});
const EntryLayout = Object.freeze({
  OFFSET: 4,
  SIZE: 8
});
const Magic = Object.freeze({
  GZIP: 0x1f8b,
  BROTLI: 0x1e9b
});
const BROTLI_HEADER_SIZE = 8;
const LOGGED_ENTRIES = 3;

const [, , inputPath, outputDir] = process.argv;
const pak = fileSystem.readFileSync(inputPath);
const count = pak.readUInt32LE(HeaderLayout.COUNT);

function readEntry(i) {
  const start = HeaderLayout.SIZE + i * EntryLayout.SIZE;
  return {
    id: pak.readUInt32LE(start),
    offset: pak.readUInt32LE(start + EntryLayout.OFFSET)
  };
}

// Data too short to hold a magic number, or that only looks compressed, throws and is kept as it is
function decompressOrKeep(data) {
  try {
    switch (data.readUInt16BE()) {
      case Magic.GZIP:
        return zlib.gunzipSync(data);
      case Magic.BROTLI:
        return zlib.brotliDecompressSync(data.subarray(BROTLI_HEADER_SIZE));
      default:
        return data;
    }
  } catch {
    return data;
  }
}

fileSystem.mkdirSync(outputDir, { recursive: true });
for (let i = 0; i < count; i++) {
  const { id, offset } = readEntry(i);
  const { offset: nextOffset } = readEntry(i + 1);
  fileSystem.writeFileSync(`${outputDir}/${id}`, decompressOrKeep(pak.subarray(offset, nextOffset)));

  const isLogged = i < LOGGED_ENTRIES;
  if (isLogged) {
    console.log(id, offset, nextOffset);
  }
}

console.log("written", count);
