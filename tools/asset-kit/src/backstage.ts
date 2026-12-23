/** What StoryStage has already, from the list this plugin carries, so nobody looks for it twice. */
export interface Shelf {
  /** When and from which Backstage the list was made. */
  made: string;
  models: {
    n: string;
    s: string;
    c: string;
    d: string;
    t: string;
    m: 0 | 1;
    /** Metres tall, and its credit line. */ h?: number;
    r?: string;
  }[];
  sounds: { n: string; d: string; t: string; k: string; l: number }[];
}
const plain = (w: string) =>
  w.length > 3 ? w.replace(/(?:ies)$/, 'y').replace(/([^s])s$/, '$1') : w;
/** Other words for the same thing, for a search that would miss. */
const SAME: Record<string, string> = {
  puppy: 'dog',
  kitten: 'cat',
  bunny: 'rabbit',
  hare: 'rabbit',
  swoosh: 'whoosh',
  woosh: 'whoosh',
  old: 'grey older',
  elderly: 'grey older',
  grandma: 'grey older woman',
  grandad: 'grey older man',
  granny: 'grey older woman',
  kid: 'child boy girl',
  child: 'boy girl',
  shop: 'market stall store',
  market: 'stall shop',
  forest: 'tree wood',
  jungle: 'tree',
  wood: 'tree forest',
  beach: 'sand sea island',
  seaside: 'sea beach sand island gull',
  wave: 'sea ocean water',
  harbour: 'sea boat lighthouse',
  ship: 'boat',
  dinghy: 'boat',
  canoe: 'boat',
  raft: 'boat',
  boat: 'ship',
  car: 'vehicle van',
  lorry: 'truck',
  truck: 'lorry',
  spaceship: 'rocket spacecraft',
  rocket: 'spacecraft',
  bang: 'explosion thud',
  thunder: 'storm',
  rubbish: 'bin',
  torch: 'lamp lantern',
  lantern: 'lamp',
  monster: 'dragon creature',
  dinosaur: 'rex triceratops',
  house: 'cottage home',
  castle: 'tower wall fort',
  road: 'street',
  stone: 'rock',
  rock: 'stone boulder',
  wizard: 'sorcerer witch',
  magician: 'sorcerer wizard',
};
const words = (t: string) => (t.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).map(plain);

export function search<T extends { n: string; d: string; t: string }>(
  items: readonly T[],
  query: string,
  limit: number,
): T[] {
  const wanted = [...new Set(words(query))].filter(
    (w) => !/^(a|an|the|of|in|on|with|and|for|some)$/.test(w),
  );
  return items
    .map((item) => {
      const name = new Set(words(item.n));
      const more = new Set(words(`${item.d} ${item.t}`));
      let score = 0;
      let matched = 0;
      for (const w of wanted) {
        const other = words(SAME[w] ?? '');
        const s = name.has(w)
          ? 6
          : more.has(w)
            ? 3
            : [...name].some((x) => w.length > 3 && x.includes(w))
              ? 3
              : other.some((o) => name.has(o))
                ? 2
                : other.some((o) => more.has(o))
                  ? 1
                  : 0;
        score += s;
        if (s) matched++;
      }
      return { item, score: score * matched };
    })
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score || (a.item.n < b.item.n ? -1 : 1))
    .slice(0, limit)
    .map((r) => r.item);
}
