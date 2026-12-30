// Synthesizes every data-narrate script in an artifact page with Edge's neural voices (or Claude's, once
// "bun run sign-in claude" has run) and embeds the
// audio, word timings and the narration runtime, so the page narrates itself in any browser.
// --export also writes each clip as mp3 + timings JSON (for timing a Manim video to the voice)

import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";

import { DEFAULT_VOICE } from "@/lib/edge-tts/constants";
import { DEFAULT_RATE, RateRange } from "@/lib/edge-tts/ssml";
import { fetchVoices } from "@/lib/edge-tts/voice-list";
import { parseNarrationScript } from "@/lib/narration/narration";
import { narrationDataSchema } from "@/lib/narration/narration-clip";
import { recordClip, type RecordedClip } from "@/lib/narration/record-clip";
import { rateSchema } from "@/lib/speech-fields";
import { z } from "@/lib/zod";

import { chooseVoice, isClaudeVoice, requireVoice } from "./narrate/choose-voice";
import { embedNarration } from "./narrate/embed-narration";
import { exportClips } from "./narrate/export-clips";
import { type Card, readCards } from "./narrate/read-cards";
import { runCli } from "./run-cli";
import { bundleRuntime } from "./runtime-bundle";
import { loadClaudeSession } from "./sign-in/claude-session-store";

const USAGE = "Usage: bun run narrate <page.html> [--out <file>] [--voice <name>] [--rate <n>] [--export <dir>]";
// A flag arrives as text, and out of range is a mistake worth stopping for
const rateFlagSchema = z.coerce.number().pipe(rateSchema);

function checkCard({ card, label }: { card: Card; label: string }) {
  const { text, cues } = parseNarrationScript(card.script);
  if (!text) {
    throw new Error(`${label} has nothing to say - its data-narrate script is empty`);
  }

  const markerNames = new Set(cues.map(cue => cue.name));
  const cueNames = new Set(card.cueNames);
  for (const name of markerNames.difference(cueNames)) {
    console.warn(`${label}: [[${name}]] has no data-cue="${name}" element`);
  }

  for (const name of cueNames.difference(markerNames)) {
    console.warn(`${label}: data-cue="${name}" has no [[${name}]] marker`);
  }
}

await runCli(async () => {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      out: {
        type: "string"
      },
      voice: {
        type: "string",
        default: DEFAULT_VOICE
      },
      rate: {
        type: "string",
        default: String(DEFAULT_RATE)
      },
      export: {
        type: "string"
      }
    }
  });
  const [inputArgument] = positionals;
  if (!inputArgument) {
    throw new Error(USAGE);
  }

  const parsedRate = rateFlagSchema.safeParse(values.rate);
  if (!parsedRate.success) {
    throw new Error(`--rate takes a speed multiplier from ${RateRange.MIN} to ${RateRange.MAX}, got "${values.rate}"`);
  }

  const input = path.resolve(inputArgument);
  const html = await readFile(input, "utf8");
  const cards = readCards(html);
  if (cards.length === 0) {
    throw new Error(`No data-narrate scripts in ${input}`);
  }

  // Claude's account is only asked when the page or the command names one of its voices
  const isClaudeNamed = [values.voice, ...cards.map(card => card.pinnedVoice ?? "")].some(isClaudeVoice);
  const claudeSession = isClaudeNamed ? await loadClaudeSession() : undefined;
  const voices = [...(claudeSession?.voices ?? []), ...(await fetchVoices())];
  requireVoice({
    voices,
    shortName: values.voice
  });

  for (const [iCard, card] of cards.entries()) {
    checkCard({
      card,
      label: `Card ${iCard + 1}`
    });
  }

  const clips: RecordedClip[] = [];
  let totalSeconds = 0;
  for (const [iCard, card] of cards.entries()) {
    const chosen = chooseVoice({
      card,
      voices,
      defaultVoice: values.voice
    });
    const recorded = await recordClip({
      script: card.script,
      rate: parsedRate.data,
      claudeSession,
      ...chosen
    });
    clips.push(recorded);
    const { duration, voice, cues } = recorded.clip;
    totalSeconds += duration;
    const cueTimes = cues.map(([name, time]) => `${name}@${time}`).join(" ") || "-";
    console.log(`${iCard + 1}/${cards.length}  ${duration.toFixed(1)}s  ${voice}  cues: ${cueTimes}`);
  }

  if (values.export) {
    await exportClips({
      directory: path.resolve(values.export),
      clips
    });
  }

  const output = values.out ? path.resolve(values.out) : input;
  await writeFile(
    output,
    embedNarration({
      html,
      data: narrationDataSchema.parse({ clips: clips.map(({ clip }) => clip) }),
      runtime: await bundleRuntime()
    })
  );
  console.log(`Narrated ${clips.length} parts (${totalSeconds.toFixed(0)}s of audio) into ${output}`);
});
