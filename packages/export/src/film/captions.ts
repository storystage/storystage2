/**
 * WP11.4: captions from the film's lines (spec 08, section 6). The measuring run gives every
 * `say` and speak line with its scene, object, words, start and length; these turn them into
 * captions for the picture and for the WebVTT and SRT files saved beside the film.
 */
import type { SceneId, ScriptLine } from '@storystage/production';
import { micros, type Micros } from '@storystage/story-api';

/** A line in the film, as the measuring run gives it. Times are on the film's clock. */
export interface SpokenLine {
  readonly scene: SceneId;
  /** The object saying it: its id in the scene, such as `owl`. */
  readonly object: string;
  /** A speak line's words are its script line's words. */
  readonly text: string;
  /**
   * A `think` is a thought, captioned as one (`Caption.thoughtFrom`). A speak line comes as the
   * stage's `caption` (spec 06, section 4.7).
   */
  readonly kind: 'say' | 'think' | 'caption';
  /** The script line a speak line speaks (its `LineId`), if it came from one. */
  readonly line?: string;
  readonly start: Micros;
  readonly duration: Micros;
  /** The block's own time, before any cut at the scene's end; `duration` when not given. */
  readonly length?: Micros;
}

/** A caption's words as shown: on the picture, in the rough cut, or in a file. */
export interface CaptionText {
  /** "OWL: Here is the key.", or a thought's "OWL (thinks): Should I give it back?" */
  readonly text: string;
  /**
   * A `think`: where its words start in `text`. They're in italics, on the picture, in the rough
   * cut and in the .vtt and .srt, so it isn't taken for speech; the name and "(thinks):" before
   * them stay upright, as a say's name is (the owner's choice of 4 Dec 2026, D's wording; spec 08
   * section 6).
   */
  readonly thoughtFrom?: number;
}

export interface Caption extends CaptionText {
  readonly start: Micros;
  readonly end: Micros;
}

/** A caption shows for at least this long. */
export const CAPTION_MIN = micros(1);

/** At most this many show on the picture at once. */
export const CAPTIONS_AT_ONCE = 2;

/** One line of words: runs of spaces and line breaks become one space. */
const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();

const END_MARKS = new Set(['.', '!', '?', '…', ',', ';', ':']);

/**
 * Words as a script and a block might each write them: case, spaces and end marks aside. The
 * marks come off in a loop from the end, not with a regular expression, so a learner's long run
 * of "!!!" takes no longer than its length (CodeQL, polynomial regular expression).
 */
function sameWords(text: string): string {
  const words = oneLine(text).toLowerCase();
  let end = words.length;
  while (end > 0 && END_MARKS.has(words[end - 1]!)) end--;
  return words.slice(0, end);
}

export interface CaptionOptions {
  /** Added to every time: the title card's length, as times count from the film's start. */
  readonly offset?: Micros;
  /**
   * The word after a thinker's name, in the interface's language: "OWL (thinks): …". Default
   * `thinks`; Welsh "yn meddwl" (release 1.1, for the translator to confirm).
   */
  readonly thinks?: string;
}

/**
 * The captions, in time order. Who says it is the script's character when a dialogue line in
 * that scene has the same words, or else the object's name; either way in capitals.
 */
export function captionsFor(
  lines: readonly SpokenLine[],
  script: readonly ScriptLine[],
  options: CaptionOptions = {},
): Caption[] {
  const offset = options.offset ?? 0;
  const characters = new Map<string, string>();
  const byId = new Map(script.map((s) => [s.id as string, s]));
  for (const s of script) {
    const key = `${s.scene}\n${sameWords(s.text)}`;
    if (s.kind === 'dialogue' && s.character && !characters.has(key))
      characters.set(key, oneLine(s.character));
  }
  return lines
    .map((line, order) => ({ line, order }))
    .filter(({ line }) => oneLine(line.text) !== '')
    .sort((a, b) => a.line.start - b.line.start || a.order - b.order)
    .map(({ line }) => {
      // A speak line's own script line names its speaker first.
      const spoken = line.line === undefined ? undefined : byId.get(line.line);
      const who =
        (spoken?.kind === 'dialogue' && spoken.character ? oneLine(spoken.character) : null) ??
        characters.get(`${line.scene}\n${sameWords(line.text)}`) ??
        oneLine(line.object);
      const start = line.start + offset;
      const end = start + Math.max(line.duration, CAPTION_MIN);
      const words = oneLine(line.text);
      if (line.kind === 'think') {
        const marked = `${who.toUpperCase()} (${oneLine(options.thinks ?? 'thinks')}): `;
        return { start, end, text: `${marked}${words}`, thoughtFrom: marked.length };
      }
      return { start, end, text: `${who.toUpperCase()}: ${words}` };
    });
}

/**
 * What shows on the picture at `t`: a caption from its start up to its end. When more than two
 * overlap, the two that started last, stacked earliest first.
 */
export function captionsAt(captions: readonly Caption[], t: Micros): Caption[] {
  return captions.filter((c) => c.start <= t && t < c.end).slice(-CAPTIONS_AT_ONCE);
}

/** So a learner's `<`, `>` and `&` stay text. */
const escape = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** `00:01:02.500` in WebVTT, `00:01:02,500` in SRT. */
function clock(t: Micros, mark: '.' | ','): string {
  const ms = Math.round(t / 1000);
  const two = (n: number) => String(n).padStart(2, '0');
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor(ms / 60_000) % 60;
  const s = Math.floor(ms / 1000) % 60;
  return `${two(h)}:${two(m)}:${two(s)}${mark}${String(ms % 1000).padStart(3, '0')}`;
}

/** A cue's words; a thought's own words in italics, which WebVTT and SRT both mark with `<i>`. */
const cueText = (c: Caption) => {
  if (c.thoughtFrom === undefined) return escape(oneLine(c.text));
  // Split where the caption says, before any tidying could move its words (S1's review): a
  // thought's text is already one line.
  const [marker, words] = [c.text.slice(0, c.thoughtFrom), c.text.slice(c.thoughtFrom)];
  return `${escape(marker.replace(/\s/g, ' '))}<i>${escape(oneLine(words))}</i>`;
};

const cues = (captions: readonly Caption[], mark: '.' | ',') =>
  captions.map(
    (c, i) => `${i + 1}\n${clock(c.start, mark)} --> ${clock(c.end, mark)}\n${cueText(c)}\n`,
  );

/** The captions as a WebVTT file (`.vtt`). */
export function webVtt(captions: readonly Caption[]): string {
  return ['WEBVTT\n', ...cues(captions, '.')].join('\n');
}

/** The same captions as an SRT file (`.srt`). */
export function srt(captions: readonly Caption[]): string {
  return cues(captions, ',').join('\n');
}
