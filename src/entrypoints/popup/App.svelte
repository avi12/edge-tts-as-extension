<script lang="ts">
  import { onMount } from "svelte";

  import { isReadingStatus, ReadingSource } from "@/lib/player/player-vocabulary";
  import { findVoice } from "@/lib/voices/language";

  import ErrorMessage from "./components/playback/ErrorMessage.svelte";
  import RateControl from "./components/playback/RateControl.svelte";
  import ReadAlong from "./components/playback/ReadAlong.svelte";
  import StatusBadge from "./components/playback/StatusBadge.svelte";
  import TransportControls from "./components/playback/TransportControls.svelte";
  import TextEditor from "./components/TextEditor.svelte";
  import VoicePicker from "./components/voice/VoicePicker.svelte";
  import {
    control,
    describeVoices,
    forgetAccount,
    openSignIn,
    popup,
    refetchVoices,
    refreshAccount,
    showVoices,
    speak,
    startPopup,
    updateSettings,
    updateText
  } from "./popup-state.svelte";

  // A page's narration drives the same player, so the read-along pane is only for the popup's own
  // reading - otherwise the text you typed would be replaced by whatever the page is saying
  const isReadingHere = $derived(isReadingStatus(popup.player.status) && popup.player.source === ReadingSource.POPUP);
  const voices = $derived(Object.values(popup.voiceLists).flatMap(list => list.voices));
  const readingVoice = $derived(
    findVoice({
      voices,
      shortName: popup.player.voice
    })
  );

  onMount(startPopup);
</script>

<header class="card-head">
  <h1>Read Aloud</h1>
  <StatusBadge status={popup.player.status} />
</header>

<section class="card" aria-label="Text">
  {#if isReadingHere}
    <ReadAlong text={popup.player.text} word={popup.player.word} />
  {:else}
    <TextEditor oninput={updateText} text={popup.text} />
  {/if}
  <ErrorMessage message={popup.player.error ?? popup.error} />
</section>

<section class="card" aria-label="Voice">
  <VoicePicker
    accounts={popup.accounts}
    onaccount={refreshAccount}
    onchange={updateSettings}
    ondescribe={describeVoices}
    onprovider={showVoices}
    onrefetch={refetchVoices}
    onsignin={openSignIn}
    onswitchaccount={forgetAccount}
    {readingVoice}
    settings={popup.settings}
    voiceLists={popup.voiceLists}
    {voices}
  />
  <RateControl onchange={rate => updateSettings({ rate })} rate={popup.settings.rate} />
</section>

<TransportControls oncontrol={control} onspeak={speak} status={popup.player.status} />

<style>
  header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin: 0;
  }

  h1 {
    margin: 0;
    font: var(--t-title-l);
  }
</style>
