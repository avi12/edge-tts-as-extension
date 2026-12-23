// ASCII and UTF-16 strings in a binary, like `strings`
// Usage: node research/strings.mjs <input> <output>
import fileSystem from "node:fs";

// Six printable ASCII characters or more. A run that only the end of the file closes is left out
const PRINTABLE_RUN = /[ -~]{6,}(?=[^ -~])/g;
const UTF16_PREFIX = "[u16] ";

const [, , inputPath, outputPath] = process.argv;
const bytes = fileSystem.readFileSync(inputPath);
const asciiStrings = bytes.toString("latin1").match(PRINTABLE_RUN) ?? [];
const utf16Strings = bytes.toString("utf16le").match(PRINTABLE_RUN) ?? [];
fileSystem.writeFileSync(
  outputPath,
  [...asciiStrings, ...utf16Strings.map(found => `${UTF16_PREFIX}${found}`)].join("\n")
);
