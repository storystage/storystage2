/** The parts of HeadTTS's English language module that speak line uses. */
export class Language {
  constructor(settings?: { trace?: boolean });
  /** Word (upper case) → Kokoro phonemes, one character each. `null` until set. */
  dictionary: Record<string, string[]> | null;
  /** Adds one `WORD\tphonemes` line. */
  addToDictionary(line: string): void;
  /** A word's characters as the dictionary has them: upper case, without most accents. */
  normalizeUpper(text: string): string[];
  /** One word's phonemes, from the dictionary or else the letter rules. The word is upper case. */
  phonemizeWord(word: string): string[];
  generate(text: string): { phonemes: string[] };
}
