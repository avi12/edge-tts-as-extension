// Decodes to mono samples at the rate asked for. Needs a page: a service worker has no audio decoder
export async function decodeSound({ chunks, sampleRate }: { chunks: Uint8Array<ArrayBuffer>[]; sampleRate: number }) {
  // Its length is of no use here, but it has to have one
  const decoder = new OfflineAudioContext({
    length: 1,
    sampleRate
  });
  const sound = await decoder.decodeAudioData(await new Blob(chunks).arrayBuffer());
  return sound.getChannelData(0);
}
