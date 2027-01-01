import { describe, expect, it } from 'vitest';
import { KOKORO_MAX_TOKENS, KokoroCore, type KokoroSession } from './kokoro-core.ts';

/** Every phoneme Kokoro's British and American voices use, numbered from 1 ($ is 0, the pad). */
const SYMBOLS = [...'$;:,.!?—…"() AIOQWYabdefhijklmnopqrstuvwxyzæðŋɑɒɔəɛɜɡɪɹɾʃʊʌʒʤʧˈˌθᵊᵻː'];
const tokenizer = JSON.stringify({
  model: { vocab: Object.fromEntries(SYMBOLS.map((s, i) => [s, i])) },
});

const dictionary = ['THANK\tθˈæŋk', 'YOU\tjˈu', 'FOX\tfˈɑks', 'KEY\tkˈi', 'RIVER\tɹˈɪvɜɹ'].join(
  '\n',
);

function core(rp = 'DEPART  D IH0 - P AA1 T', bad?: number) {
  const runs: { ids: number[]; style: number[]; speed: number }[] = [];
  const session: KokoroSession = {
    async run(ids, style, speed) {
      runs.push({ ids: [...ids].map(Number), style: [...style.slice(0, 2)], speed });
      const out = new Float32Array(ids.length * 100);
      if (bad !== undefined) out[7] = bad;
      return out;
    },
  };
  // A voice file whose style vector for n tokens starts with n.
  const voice = async () => Float32Array.from({ length: 512 * 256 }, (_, i) => Math.floor(i / 256));
  return { core: new KokoroCore({ tokenizer, dictionary, rp }, session, voice), runs };
}

describe('KokoroCore.phonemes', () => {
  it('is American for American voices', () => {
    expect(core().core.phonemes('Thank you, fox.', 'american')).toBe('θˈæŋk jˈu, fˈɑks.');
  });

  it('is British for British voices: the rules, the RP list and the hand list', () => {
    const { core: k } = core();
    expect(k.phonemes('Thank you, fox.', 'british')).toBe('θˈaŋk jˈuː, fˈɒks.');
    expect(k.phonemes('river', 'british')).toBe('ɹˈɪvə');
    expect(k.phonemes('depart', 'british')).toBe('dɪpˈɑːt'); // from the RP list
    expect(k.phonemes('castle', 'british')).toBe('kˈɑːsəl'); // the hand list wins
    expect(k.phonemes('path', 'british')).toBe('pˈɑːθ'); // from the hand list
  });
});

describe('KokoroCore.phonemes: apostrophes', () => {
  // From the CMU dictionary. It has no "penguin's", and it has an "ill".
  const words = {
    "I'LL": 'ˈIl',
    ILL: 'ˈɪl',
    "DON'T": 'dˈOnt',
    "WE'LL": 'wˈil',
    WELL: 'wˈɛl',
    "FATHER'S": 'fˈɑðɜɹz',
    PENGUIN: 'pˈɛŋɡwən',
    WITCH: 'wˈɪʧ',
    GO: 'ɡˈO',
  };
  const k = new KokoroCore(
    {
      tokenizer,
      dictionary: Object.entries(words)
        .map(([word, sound]) => `${word}\t${sound}`)
        .join('\n'),
      rp: '',
    },
    { run: async () => new Float32Array() },
    async () => new Float32Array(),
  );

  it.each(['american', 'british'] as const)('says I’ll, not ill, in an %s voice', (accent) => {
    expect(k.phonemes('I’ll', accent)).toBe('ˈIl');
    for (const word of ["I'll", "don't", "we'll", "penguin's", "witch's", "aren't", "Ziggy's"])
      expect(k.phonemes(word.replaceAll("'", '’'), accent), word).toBe(k.phonemes(word, accent));
  });

  it('finds a word with a single quote on it', () => {
    expect(k.phonemes('‘I’ll go’', 'american')).toBe('ˈIl ɡˈO');
    expect(k.phonemes("'I'll go'", 'american')).toBe('ˈIl ɡˈO');
  });

  it('says a possessive the dictionary hasn’t got as its word, with the right ending', () => {
    expect(k.phonemes('penguin’s', 'american')).toBe('pˈɛŋɡwənz');
    expect(k.phonemes('witch’s', 'american')).toBe('wˈɪʧɪz');
    expect(k.phonemes('Ziggy’s', 'american')).toBe('zɪɡiz'); // by the letter rules
  });

  it('is British for British voices: father’s, aren’t and weren’t', () => {
    expect(k.phonemes('father’s', 'british')).toBe('fˈɑːðəz');
    expect(k.phonemes('aren’t', 'british')).toBe('ˈɑːnt');
    expect(k.phonemes('weren’t', 'british')).toBe('wˈɜːnt');
  });

  it('leaves the line itself alone, for its captions', () => {
    expect(k.parts('I’ll go.', 'british')).toEqual(['I’ll go.']);
  });
});

describe('KokoroCore.phonemes: whole words', () => {
  const words = {
    USE: 'jˈus',
    IT: 'ˈɪt',
    NO: 'nˈO',
    LIFTOFF: 'lˈɪftˌɔf',
    PARROT: 'pˈɛɹət',
    WHAT: 'wˈʌt',
    AROUND: 'ɜɹˈWnd',
    COMMANDER: 'kəmˈændɜɹ',
  };
  const k = new KokoroCore(
    {
      tokenizer,
      dictionary: Object.entries(words)
        .map(([word, sound]) => `${word}\t${sound}`)
        .join('\n'),
      rp: 'USE(noun)  Y UW1 S\nUSE(verb)  Y UW1 Z',
    },
    { run: async () => new Float32Array() },
    async () => new Float32Array(),
  );

  it('says the verb “use” with a z, and the noun with an s', () => {
    expect(k.phonemes('Use it', 'american')).toBe('jˈuz ˈɪt');
    expect(k.phonemes('Use it', 'british')).toBe('jˈuːz ˈɪt');
    expect(k.phonemes('No use', 'british')).toBe('nˈQ jˈuːs');
  });

  it('finds a word with a hyphen', () => {
    expect(k.phonemes('Lift-off', 'british')).toBe('lˈɪftˌɒf');
  });

  it('has British vowels in parrot and what, and the r in around', () => {
    expect(k.phonemes('parrot', 'british')).toBe('pˈaɹət');
    expect(k.phonemes('what’s', 'british')).toBe('wˈɒts');
    expect(k.phonemes('around', 'british')).toBe('əɹˈWnd');
  });

  it('leaves a longer word with one of its own words in it', () => {
    expect(k.phonemes('command', 'british')).toBe('kəmˈɑːnd');
    expect(k.phonemes('commander', 'british')).toBe('kəmˈandə');
  });

  it('leaves the American voices’ r and vowels', () => {
    expect(k.phonemes('around', 'american')).toBe('ɜɹˈWnd');
    expect(k.phonemes('parrot', 'american')).toBe('pˈɛɹət');
    expect(k.phonemes('what', 'american')).toBe('wˈʌt');
  });
});

/**
 * The common contractions, as the CMU dictionary has them, then the words some of them are without
 * their apostrophe ("ill", "were"), which is what a curly one used to find.
 */
const CONTRACTIONS = `
  I'LL=ˈIl YOU'LL=jˈul HE'LL=hˈil SHE'LL=ʃˈil IT'LL=ˈɪtəl WE'LL=wˈil THEY'LL=ðˈɛl I'M=ˈIm
  YOU'RE=jˈʊɹ WE'RE=wˈiɹ THEY'RE=ðˈɛɹ HE'S=hˈiz SHE'S=ʃˈiz IT'S=ˈɪts THAT'S=ðˈæts
  WHAT'S=wˈʌts WHO'S=hˈuz WHERE'S=wˈɛɹz THERE'S=ðˈɛɹz HERE'S=hˈɪɹz LET'S=lˈɛts DON'T=dˈOnt
  DOESN'T=dˈʌzənt DIDN'T=dˈɪdənt CAN'T=kˈænt WON'T=wˈOnt WOULDN'T=wˈʊdənt COULDN'T=kˈʊdənt
  SHOULDN'T=ʃˈʊdənt ISN'T=ˈɪzənt AREN'T=ˈɑɹənt WASN'T=wˈɑzənt WEREN'T=wˈɜɹənt
  HAVEN'T=hˈævənt HASN'T=hˈæzənt HADN'T=hˈædənt MUSTN'T=mˈʌsənt NEEDN'T=nˈidənt I'VE=ˈIv
  YOU'VE=jˈuv WE'VE=wˈiv THEY'VE=ðˈAv COULD'VE=kˈʊdəv SHOULD'VE=ʃˈʊdəv WOULD'VE=wˈʊdəv
  I'D=ˈId YOU'D=jˈud HE'D=hˈid SHE'D=ʃˈid WE'D=wˈid THEY'D=ðˈAd ILL=ˈɪl HELL=hˈɛl
  SHELL=ʃˈɛl WELL=wˈɛl IM=ˈɪm WERE=wˈɜɹ ITS=ˈɪts WHATS=wəts LETS=lˈɛts CANT=kˈænt
  WONT=wˈOnt ARENT=ˈɑɹənt ID=ˈɪd SHED=ʃˈɛd WED=wˈɛd
`
  .trim()
  .split(/\s+/)
  .map((entry) => entry.split('=') as [string, string]);

describe('the common contractions', () => {
  const k = new KokoroCore(
    { tokenizer, dictionary: CONTRACTIONS.map((c) => c.join('\t')).join('\n'), rp: '' },
    { run: async () => new Float32Array() },
    async () => new Float32Array(),
  );
  const words = CONTRACTIONS.filter(([word]) => word.includes("'"));

  it('are more than 50', () => expect(words.length).toBeGreaterThan(50));

  it.each(words)('%s is the same with a curly apostrophe', (word, sound) => {
    const curly = word.toLowerCase().replaceAll("'", '’');
    expect(k.phonemes(curly, 'american')).toBe(sound);
    expect(k.phonemes(curly, 'british')).toBe(k.phonemes(word, 'british'));
  });
});

describe('KokoroCore.tokens', () => {
  it('numbers each phoneme Kokoro knows, skipping any it doesn’t', () => {
    const { core: k } = core();
    expect(k.tokens('kˈi')).toEqual([
      SYMBOLS.indexOf('k'),
      SYMBOLS.indexOf('ˈ'),
      SYMBOLS.indexOf('i'),
    ]);
    expect(k.tokens('k☃i')).toHaveLength(2);
  });
});

describe('KokoroCore.parts', () => {
  const sentence = 'Key key key key key key key key key key.'; // about 50 tokens
  const long = Array.from({ length: 14 }, () => sentence).join(' ');

  it('keeps a line that fits in one part', () => {
    expect(core().core.parts(sentence, 'british')).toEqual([sentence]);
  });

  it('splits a long line at its sentences, joining them back as far as each part fits', () => {
    const { core: k } = core();
    const parts = k.parts(long, 'british');
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.join(' ')).toBe(long); // nothing cut
    for (const p of parts)
      expect(k.tokens(k.phonemes(p, 'british')).length).toBeLessThanOrEqual(KOKORO_MAX_TOKENS);
  });

  it('splits a long sentence at its commas, then its words', () => {
    const { core: k } = core();
    const words = Array.from({ length: 150 }, () => 'key').join(' ');
    const parts = k.parts(words, 'british');
    expect(parts.join(' ')).toBe(words);
    expect(parts.length).toBeGreaterThan(1);
  });
});

describe('KokoroCore.speak', () => {
  it('pads the tokens, picks the style for their number, and gives the model’s samples', async () => {
    const { core: k, runs } = core();
    const samples = await k.speak('Key.', { base: 'bf_emma', accent: 'british' });
    const ids = k.tokens(k.phonemes('Key.', 'british'));
    expect(runs[0]!.ids).toEqual([0, ...ids, 0]);
    expect(runs[0]!.style).toEqual([ids.length, ids.length]);
    expect(runs[0]!.speed).toBe(1);
    expect(samples.length).toBe((ids.length + 2) * 100);
  });

  it('speaks a long line part by part, and joins the sound', async () => {
    const { core: k, runs } = core();
    const long = Array.from({ length: 14 }, () => 'Key key key key key key key key key key.').join(
      ' ',
    );
    const samples = await k.speak(long, { base: 'bf_emma', accent: 'british' });
    expect(runs.length).toBe(k.parts(long, 'british').length);
    expect(samples.length).toBe(runs.reduce((n, r) => n + r.ids.length * 100, 0));
  });

  it.each([NaN, Infinity])('refuses sound with %s in it, rather than hand it on', async (bad) => {
    const { core: k } = core(undefined, bad);
    await expect(k.speak('Key.', { base: 'bf_isabella', accent: 'british' })).rejects.toThrow(
      'Kokoro made no usable sound for this line.',
    );
  });
});
