import { readSettings } from "@/lib/settings";
import { findVoice } from "@/lib/voices/language";
import { getVoiceProvider } from "@/lib/voices/voice-provider";
import { loadVoicesAround, refreshVoiceLists } from "@/lib/voices/voices";

async function readPageVoices() {
  const { voice } = await readSettings();
  return loadVoicesAround(getVoiceProvider(voice));
}

// A page shows the listener's voice as soon as it opens, so a slow company is not waited for: the bridge hears of its
// list once it is stored
export async function listPageVoices() {
  refreshVoiceLists().catch((error: unknown) => console.warn("Couldn't refresh the voices", error));
  return readPageVoices();
}

export async function isPageVoice(shortName: string) {
  const voices = await readPageVoices();
  return (
    findVoice({
      voices,
      shortName
    }) !== undefined
  );
}
