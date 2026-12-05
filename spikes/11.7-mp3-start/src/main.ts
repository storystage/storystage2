import { mp3Facts } from '@storystage/backstage-sources/src/mp3.ts';
import lock from '../../../backstage.lock.json';
import { DECODER_DELAY, gaplessSamples, onsetOf, verdict } from './check.ts';

/** A short click from the shelf (Kenney, CC0), at the commit the studio pins. */
const FILE = 'sounds/kenney/Effect/a-click.mp3';
/**
 * Where the click starts in Chrome and Edge, which trim the encoder's delay exactly: decoded at
 * the file's own rate (44.1 kHz) in Edge 158, 4 Dec 2026. Its LAME tag gives a delay of 576
 * samples, so a browser that keeps it starts the click at about 1144 to 1673, 13 to 25 ms late:
 * the later if it keeps the decoder's own 529 samples too (S3).
 */
const EXPECTED_ONSET = 568;
/** The rate the iPad's hardware and Rehearse decode at, for information alongside the verdict. */
const DEVICE_RATE = 48_000;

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

/** The click decoded at `sampleRate`: its length and where it starts, in that rate's samples. */
async function decode(bytes: Uint8Array, sampleRate: number) {
  const context = new OfflineAudioContext({ numberOfChannels: 1, length: 1, sampleRate });
  const decoded = await context.decodeAudioData(bytes.slice().buffer);
  return { length: decoded.length, onset: onsetOf(decoded.getChannelData(0)) };
}

async function check(): Promise<string> {
  const url = `https://raw.githubusercontent.com/${lock.repository}/${lock.commit}/${FILE}`;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`the click didn't download (${response.status})`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  const facts = mp3Facts(bytes);
  // The verdict: decoded at the file's own rate, so the samples count as the file's, with no
  // resampler in the way (S3).
  const own = await decode(bytes, facts.sampleRate);
  const v = verdict({
    sampleRate: facts.sampleRate,
    expectedLength: gaplessSamples(facts),
    expectedOnset: EXPECTED_ONSET,
    delay: facts.delay,
    decodedLength: own.length,
    onset: own.onset,
  });
  // For information only: as Rehearse decodes on a 48 kHz device. Edge gives 4364 and 618.
  // A failure here mustn't lose the verdict above: the JSON carries the numbers or the error (S3).
  const device = await decode(bytes, DEVICE_RATE).catch((e: unknown) => ({ error: String(e) }));
  const details = {
    onTime: v.onTime,
    lateSamples: v.lateSamples,
    extraSamples: v.extraSamples,
    decodedLength: own.length,
    expectedLength: gaplessSamples(facts),
    onset: own.onset,
    delay: facts.delay,
    decoderDelay: DECODER_DELAY,
    padding: facts.padding,
    at48k: device,
    browser: navigator.userAgent,
  };
  return `${v.words}\n\n${JSON.stringify(details)}`;
}
