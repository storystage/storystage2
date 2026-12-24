/**
 * The private Alice test packs (the owner, 22 Nov 2026): which of the converted variants goes in
 * which pack, under what name and id, and which Alice model and variant each is (`alice`, the
 * owner's choice of 4 Dec 2026, spec 19 section 4.2), so an Alice world opened with the packs finds
 * its models. `test-packs-cli.ts` writes them.
 *
 * **The packs stay private:** they're for testing, and hold models that don't ship (the weapons, and
 * those in `HELD_BACK`), so never put them in a public repository, a release or a shared link. The
 * shipped copies are `shipped.ts`'s (decision 0096). This file holds only the plan, no model.
 */
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import type { AliceRef } from '@storystage/backstage';
import { aliceSection, aliceWords, isAliceWeapon } from '@storystage/backstage/alice-gallery';
import type { FinishedModel } from './finish.ts';

/**
 * The repository `path` is in, or null: the nearest folder at or above it with a `.git`, a folder
 * in a checkout or a file in a worktree. Any repository, not only this one, as a pack written into
 * any checkout is one `git add` from a public repository (S1's review). `path` needn't exist yet.
 */
export function insideRepository(path: string): string | null {
  for (let dir = resolve(path); ; dir = dirname(dir)) {
    if (existsSync(join(dir, '.git'))) return dir;
    if (dirname(dir) === dir) return null;
  }
}

/** Every pack item's description. */
export const TEST_PACK_NOTE =
  "Alice 3 test model. Needs Carnegie Mellon University's permission before it is distributed.";

/** A pack's file name, from its slug. */
export const testPackFile = (slug: string) =>
  `Alice 3 TEST ONLY - needs CMU permission - ${slug}.storystage-models`;

/** A pack of props or set holds at most this many, so each opens in a few minutes. */
const PER_PACK = 120;

const sentence = (s: string) => s[0]!.toUpperCase() + s.slice(1);

/** One converted variant, as a pack item will be made from it. */
export interface TestPackEntry {
  /** The .glb, relative to the converted folder. */
  readonly file: string;
  readonly storyClass: string;
  readonly section: string;
  /** The display name: the model's words, then the variant's where the model has more than one. */
  readonly name: string;
  /** The item's id, as the import makes it from the name. */
  readonly id: string;
  readonly alice: AliceRef;
}

export interface TestPack {
  readonly slug: string;
  readonly title: string;
  readonly entries: readonly TestPackEntry[];
}

/**
 * The packs, from the converter's `alice-models.json`. `idFor` is the import's `classModelId`, so
 * each entry's id is the one the import gives it with every id before it taken. Throws if any
 * converted variant is in no pack, or two entries are the same Alice model and variant.
 */
export function planTestPacks(
  models: readonly FinishedModel[],
  idFor: (storyClass: string, name: string, taken: ReadonlySet<string>) => string,
): TestPack[] {
  const converted = models.filter(
    (m): m is FinishedModel & { variant: string; file: string } =>
      m.problem === null && m.variant !== null && m.file !== null,
  );
  const variants = new Map<string, number>();
  for (const m of converted) variants.set(m.key, (variants.get(m.key) ?? 0) + 1);
  const taken = new Set<string>();
  const seen = new Set<string>();
  const all = [...converted]
    .sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0))
    .map((m): TestPackEntry => {
      const at = `${m.key}/${m.variant}`;
      if (seen.has(at)) throw new Error(`${at} is converted twice.`);
      seen.add(at);
      const model = m.key.split('/')[1]!;
      const variant =
        variants.get(m.key)! > 1 ? aliceWords(m.variant).replace(/^default ?/, '') || 'plain' : '';
      const name = `${sentence(aliceWords(model))}${variant ? `, ${variant}` : ''}`.slice(0, 80);
      const id = idFor(m.storyClass, name, taken);
      taken.add(id);
      const section = m.section === 'props or set' ? aliceSection('Prop', model) : m.section;
      return {
        file: m.file,
        storyClass: m.storyClass,
        section,
        name,
        id,
        alice: { key: m.key, variant: m.variant },
      };
    });

  const folder = (e: TestPackEntry) => e.alice.key.split('/')[0]!;
  /**
   * No weapons in the Backstage (the owner, 21 Nov 2026): packed apart, to leave unopened. The owner
   * allowed an exception on 6 Dec 2026 for the private Alice test packs only: that pack is still
   * written, held back, so older Alice worlds with one keep working.
   */
  const armed = (e: TestPackEntry) => isAliceWeapon(e.alice.key);
  const inFolders = (...f: string[]) => all.filter((e) => f.includes(folder(e)) && !armed(e));
  const packs: TestPack[] = [
    { slug: '01-bipeds', title: 'Two-legged characters', entries: inFolders('Biped') },
    { slug: '02-quadrupeds', title: 'Four-legged characters', entries: inFolders('Quadruped') },
    {
      slug: '03-birds-sea-snails',
      title: 'Birds, sea and slithering',
      entries: inFolders('Flyer', 'Fish', 'MarineMammal', 'Slitherer'),
    },
    {
      slug: '04-vehicles',
      title: 'Vehicles',
      entries: inFolders('Aircraft', 'Train', 'Watercraft'),
    },
  ];
  for (const section of ['props', 'set']) {
    const list = inFolders('Prop').filter((e) => e.section === section);
    for (let i = 0; i < list.length; i += PER_PACK) {
      const part = i / PER_PACK + 1;
      packs.push({
        slug: `${String(packs.length + 1).padStart(2, '0')}-${section}-${part}`,
        title: `${section === 'set' ? 'Set' : 'Props'}, part ${part}`,
        entries: list.slice(i, i + PER_PACK),
      });
    }
  }
  packs.push({
    slug: 'held-back-weapons',
    title: 'Held back: weapons',
    entries: all.filter(armed),
  });

  const packed = packs.reduce((sum, p) => sum + p.entries.length, 0);
  if (packed !== all.length) throw new Error(`${packed} of ${all.length} variants are in a pack.`);
  return packs;
}
