/**
 * The Chromebook export page's sums and words (WP11.5, decision 0094): the test film's tune, and
 * what the page says about each film it made.
 */

/** What one export made, as the page measured it and read the file back. */
export interface Run {
  /** The film's length. */
  readonly seconds: number;
  /** How long the export took. */
  readonly ms: number;
  /** Whether StoryStage's own AAC encoder (the fallback) made the sound. */
  readonly ourEncoder: boolean;
  readonly bytes: number;
  readonly video: { readonly width: number; readonly height: number; readonly frames: number };
  /** The file's sound track, or null when it has none. */
  readonly audio: {
    readonly codec: string;
    readonly channels: number;
    readonly sampleRate: number;
    readonly seconds: number;
    /** The loudest sample in the first half second, or null where the browser can't decode AAC. */
    readonly peak: number | null;
  } | null;
  /** The page's JavaScript memory, or null where the browser doesn't report it (not Chrome). */
  readonly memoryMb: { readonly before: number; readonly highest: number } | null;
}

/**
 * A tune of plain notes, one channel, at a third of full scale: a rising and falling scale of
 * half-second notes, each fading out, so a listener hears at once that the sound is right.
 */
export function tune(seconds: number, rate: number): Float32Array {
  const out = new Float32Array(Math.round(seconds * rate));
  const scale = [261.63, 293.66, 329.63, 349.23, 392, 440, 493.88, 523.25];
  const note = rate / 2;
  for (let i = 0; i < out.length; i++) {
    const n = Math.floor(i / note);
    const step = n % 14;
    const pitch = scale[step < 8 ? step : 14 - step]!;
    const t = (i % note) / rate;
    const envelope = Math.min(1, t * 200) * Math.exp(-3 * t);
    out[i] = 0.33 * envelope * Math.sin(2 * Math.PI * pitch * (i / rate));
  }
  return out;
}

const length = (seconds: number) =>
  seconds % 60 === 0 && seconds >= 60 ? `${seconds / 60}-minute` : `${seconds}-second`;

/** The report, line by line, the verdict first. */
export function report(run: Run): string[] {
  const film = `the ${length(run.seconds)} film`;
  const { audio } = run;
  const verdict = !audio
    ? `Failed: ${film} has no sound track.`
    : Math.abs(audio.seconds - run.seconds) > 0.1
      ? `Failed: ${film}’s sound is ${audio.seconds.toFixed(1)} s long.`
      : audio.peak !== null && audio.peak < 0.05
        ? `Failed: ${film}’s sound is silent.`
        : `Passed: ${film} has sound.`;
  const lines = [verdict];
  lines.push(
    run.ourEncoder
      ? "The sound was made by StoryStage's own encoder, as this browser has none of its own."
      : "The sound was made by this browser's own encoder.",
  );
  const speed = run.seconds / (run.ms / 1000);
  lines.push(`It took ${(run.ms / 1000).toFixed(1)} s (${speed.toFixed(2)}× real time).`);
  const { width, height, frames } = run.video;
  const sound = audio
    ? `sound ${audio.codec.toUpperCase()}, ${audio.seconds.toFixed(1)} s`
    : 'no sound';
  lines.push(
    `The file is ${(run.bytes / 1e6).toFixed(1)} MB: video ${width} × ${height}, ${frames} frames; ${sound}.`,
  );
  if (audio)
    lines.push(
      audio.peak === null
        ? "This browser can't play AAC back to check it: play the film below and listen."
        : `Sound checked: the loudest point in the first half second is ${audio.peak.toFixed(2)} (silence is 0).`,
    );
  lines.push(
    run.memoryMb
      ? `Memory used by the page: ${run.memoryMb.before} MB before, ${run.memoryMb.highest} MB at most.`
      : "Memory: this browser doesn't report it.",
  );
  return lines;
}
