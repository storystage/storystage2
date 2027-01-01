/**
 * Kokoro-82M, the speak line engine (decision 0068, spike 14.3): text → Kokoro's phonemes →
 * token ids → 24 kHz audio. The phonemiser is HeadTTS's (vendored, MIT) over the CMU dictionary
 * (BSD), never eSpeak NG; British voices get our British rules and the RP list (`british.ts`).
 *
 * Runs in a worker (`kokoro-worker.ts`). The model runner is behind `KokoroSession`, so this is
 * tested without ONNX Runtime.
 */
import { Language } from './vendor/headtts/language-en-us.mjs';
import { owners, possessive, straightApostrophes } from './apostrophes.ts';
import { rpDictionary, toBritish } from './british.ts';
import { hyphens, nounUse, RE_AGAIN, USE_NOUN } from './words.ts';
import type { Accent } from './presets.ts';

export const KOKORO_SAMPLE_RATE = 24_000;
/** Kokoro reads at most 510 phoneme tokens, between two pads. */
export const KOKORO_MAX_TOKENS = 510;
/** Each voice file holds one 256-number style vector for every possible token count. */
const STYLE_SIZE = 256;

/** What the model needs: token ids, the voice's style for that many tokens, and the speed. */
export interface KokoroSession {
  run(inputIds: BigInt64Array, style: Float32Array, speed: number): Promise<Float32Array>;
}

/** The text files Kokoro needs, as fetched (`scripts/fetch-kokoro-assets.mjs`). */
export interface KokoroText {
  /** `tokenizer.json`: Kokoro's phoneme vocabulary. */
  readonly tokenizer: string;
  /** HeadTTS's `en-us.txt`: the CMU dictionary in Kokoro's phonemes. */
  readonly dictionary: string;
  /** Reece Dunn's `en-GB-x-rp.dict`. */
  readonly rp: string;
  /** British pronunciations the rules can't make (`BRITISH_WORDS`). */
  readonly british?: readonly string[];
}

/**
 * British pronunciations nothing in American spelling or pronunciation predicts: BATH and PALM
 * words, and a few others (spike 14.3). Kokoro's British phonemes; the list grows as words are found.
 */
export const BRITISH_WORDS: readonly string[] = [
  'ASK\tˈɑːsk',
  'AFTER\tˈɑːftə',
  'BATH\tbˈɑːθ',
  "CAN'T\tkˈɑːnt",
  "AREN'T\tˈɑːnt",
  "WEREN'T\twˈɜːnt",
  'CLASS\tklˈɑːs',
  'DANCE\tdˈɑːns',
  'FAST\tfˈɑːst',
  'GLASS\tɡlˈɑːs',
  'GRASS\tɡɹˈɑːs',
  'HALF\thˈɑːf',
  'LAST\tlˈɑːst',
  'LAUGH\tlˈɑːf',
  'PASS\tpˈɑːs',
  'PATH\tpˈɑːθ',
  'PLANT\tplˈɑːnt',
  'FATHER\tfˈɑːðə',
  'CALM\tkˈɑːm',
  'ONE\twˈʌn',
  'TOMATO\ttəmˈɑːtQ',
  'GARAGE\tɡˈaɹɑːʒ',
  'SCHEDULE\tʃˈɛdjuːl',
  'AFTERNOON\tˌɑːftənˈuːn',
  'CASTLE\tkˈɑːsəl',
  'WHAT\twˈɒt',
  'FROM\tfɹˈɒm',
  'PARROT\tpˈaɹət',
  'PARROTS\tpˈaɹəts',
  'FOREST\tfˈɒɹɪst',
  'FORESTS\tfˈɒɹɪsts',
  'BROOCH\tbɹˈQʧ',
  'COMMAND\tkəmˈɑːnd',
  'WOOF\twˈʊf',
];

/**
 * For both accents. "Use" is the verb, as most lines have it: the dictionary's first is the noun,
 * which goes by a word of its own (`words.ts`).
 */
const WORDS = [
  'USE\tjˈuz',
  'USES\tjˈuzɪz',
  `${USE_NOUN}\tjˈus`,
  `${RE_AGAIN}\tɹˌi`,
  'SPLASHDOWN\tsplˈæʃdˌWn',
];

/** A word of the hand list, and its possessive: the dictionary's "father's" is American. */
function withPossessive(line: string): string[] {
  const [word = '', sound = ''] = line.split('\t');
  return word.includes("'") ? [line] : [line, `${word}'S\t${sound}${possessive(sound)}`];
}

function phonemiser(lines: Iterable<string>): Language {
  const language = new Language({ trace: false });
  language.dictionary = {};
  for (const line of lines) language.addToDictionary(line);
  return language;
}

/** A line's phonemes, with its words as the dictionary has them (`apostrophes.ts`, `words.ts`). */
function say(language: Language, line: string): string {
  const key = (word: string) => language.normalizeUpper(word).join('');
  const has = (word: string) => Object.hasOwn(language.dictionary ?? {}, key(word));
  const text = nounUse(hyphens(straightApostrophes(line, has), has));
  for (const owner of owners(text)) {
    const owned = `${owner}'s`;
    if (has(owned)) continue;
    // A name the dictionary hasn't got goes by the letter rules, which give the 's an s of its own.
    const sound = has(owner)
      ? language.phonemizeWord(key(owner)).join('')
      : language
          .phonemizeWord(key(owned))
          .join('')
          .replace(/'[^']*$/, '');
    language.addToDictionary(`${key(owned)}\t${sound}${possessive(sound)}`);
  }
  return language.generate(text).phonemes.join('');
}

export class KokoroCore {
  readonly #vocab: Record<string, number>;
  readonly #american: Language;
  readonly #british: Language;
  readonly #session: KokoroSession;
  readonly #voice: (name: string) => Promise<Float32Array>;

  constructor(
    text: KokoroText,
    session: KokoroSession,
    voice: (name: string) => Promise<Float32Array>,
  ) {
    this.#vocab = (
      JSON.parse(text.tokenizer) as { model: { vocab: Record<string, number> } }
    ).model.vocab;
    const dictionary = text.dictionary.split('\n');
    this.#american = phonemiser([...dictionary, ...WORDS]);
    // British: the same dictionary, then the RP list's content words, then the hand list; the
    // rules turn the result British (british.ts).
    this.#british = phonemiser([
      ...dictionary,
      ...rpDictionary(text.rp),
      ...WORDS,
      ...(text.british ?? BRITISH_WORDS).flatMap(withPossessive),
    ]);
    this.#session = session;
    this.#voice = voice;
  }

  /** Kokoro's phonemes for `text` in an accent. */
  phonemes(text: string, accent: Accent): string {
    return accent === 'british' ? toBritish(say(this.#british, text)) : say(this.#american, text);
  }

  /** The token ids: one per phoneme Kokoro knows. */
  tokens(phonemes: string): number[] {
    return [...phonemes].map((c) => this.#vocab[c]).filter((id): id is number => id !== undefined);
  }

  /**
   * The parts of `text` Kokoro speaks one at a time: the whole line if it fits in 510 tokens,
   * otherwise its sentences, then its clauses, then its words, put back together as far as each
   * part fits. Nothing is cut.
   */
  parts(text: string, accent: Accent): string[] {
    const fits = (t: string) => this.tokens(this.phonemes(t, accent)).length <= KOKORO_MAX_TOKENS;
    const split = (t: string, level: number): string[] => {
      if (fits(t)) return [t];
      const pattern = [/(?<=[.!?…])\s+/, /(?<=[,;:—])\s+/, /\s+/][level];
      if (!pattern) throw new KokoroError('A word in this line is too long to speak.');
      const pieces = t.split(pattern).filter(Boolean);
      if (pieces.length < 2) return split(t, level + 1);
      // Join neighbours back while they still fit, so Kokoro hears as much at once as it can.
      const out: string[] = [];
      for (const piece of pieces.flatMap((p) => split(p, level + 1))) {
        const joined = out.length ? `${out[out.length - 1]} ${piece}` : '';
        if (joined && fits(joined)) out[out.length - 1] = joined;
        else out.push(piece);
      }
      return out;
    };
    return split(text.trim(), 0);
  }

  /** Speaks `text` in one of Kokoro's voices, giving 24 kHz samples. */
  async speak(
    text: string,
    voice: { readonly base: string; readonly accent: Accent },
  ): Promise<Float32Array> {
    const styles = await this.#voice(voice.base);
    const sounds: Float32Array[] = [];
    for (const part of this.parts(text, voice.accent)) {
      const ids = this.tokens(this.phonemes(part, voice.accent));
      // The style vector depends on the number of tokens (Kokoro's model card).
      const at = Math.min(ids.length, styles.length / STYLE_SIZE - 1);
      const style = styles.slice(at * STYLE_SIZE, (at + 1) * STYLE_SIZE);
      const padded = BigInt64Array.from([0, ...ids, 0].map(BigInt));
      const sound = await this.#session.run(padded, style, 1);
      // A model can overflow and give NaN or infinity; never hand that on to be played.
      if (!sound.every(Number.isFinite))
        throw new KokoroError('Kokoro made no usable sound for this line.');
      sounds.push(sound);
    }
    if (sounds.length === 1) return sounds[0]!;
    const out = new Float32Array(sounds.reduce((n, s) => n + s.length, 0));
    sounds.reduce((at, s) => (out.set(s, at), at + s.length), 0);
    return out;
  }
}

/** A line Kokoro couldn't speak, in words the studio can show. */
export class KokoroError extends Error {
  override readonly name = 'KokoroError';
}
