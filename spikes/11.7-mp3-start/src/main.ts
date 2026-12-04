import { mp3Facts } from '@storystage/backstage-sources/src/mp3.ts';
import lock from '../../../backstage.lock.json';
import { gaplessSamples, onsetOf, verdict } from './check.ts';

/** A short click from the shelf (Kenney, CC0), at the commit the studio pins. */
const FILE = 'sounds/kenney/Effect/a-click.mp3';
/**
 * Where the click starts in Chrome and Edge, which trim the encoder's delay exactly: decoded at
 * the file's own rate (44.1 kHz) in Edge 158, 4 Dec 2026. Its LAME tag gives a delay of 576
 * samples, so a browser that keeps it starts the click at about 1144, 13 ms late.
 */
const EXPECTED_ONSET = 568;

const out = document.querySelector<HTMLPreElement>('#out')!;
const run = document.querySelector<HTMLButtonElement>('#run')!;

run.addEventListener('click', () => {
  run.disabled = true;
  out.textContent = 'Checking…';
  check()
    .then((text) => (out.textContent = text))
    .catch((e: unknown) => (out.textContent = `It couldn't check: ${String(e)}`))
    .finally(() => (run.disabled = false));
});

async function check(): Promise<string> {
  const url = `https://raw.githubusercontent.com/${lock.repository}/${lock.commit}/${FILE}`;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`the click didn't download (${response.status})`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  const facts = mp3Facts(bytes);
  // Decoded at the file's own rate, so the samples count as the file's.
  const context = new OfflineAudioContext({
    numberOfChannels: 1,
    length: 1,
    sampleRate: facts.sampleRate,
  });
  const decoded = await context.decodeAudioData(bytes.slice().buffer);
  const v = verdict({
    sampleRate: facts.sampleRate,
    expectedLength: gaplessSamples(facts),
    expectedOnset: EXPECTED_ONSET,
    decodedLength: decoded.length,
    onset: onsetOf(decoded.getChannelData(0)),
  });
  const details = {
    onTime: v.onTime,
    lateSamples: v.lateSamples,
    extraSamples: v.extraSamples,
    decodedLength: decoded.length,
    expectedLength: gaplessSamples(facts),
    delay: facts.delay,
    padding: facts.padding,
    browser: navigator.userAgent,
  };
  return `${v.words}\n\n${JSON.stringify(details)}`;
}
