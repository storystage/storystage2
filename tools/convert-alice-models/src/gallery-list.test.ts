import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ALICE_KEY } from '@storystage/backstage';
import { ALICE_GALLERY } from '@storystage/backstage/alice-gallery';

/** The licence audit's appendix A: each model's key, and whether it's Sims 2 art. */
const audit = [
  ...readFileSync(
    new URL('../../../docs/legal/licence-audit.md', import.meta.url),
    'utf8',
  ).matchAll(/^\| \d+ \| `([^`]+)` .*\| ([^|]*) \|\r?$/gm),
].map((m) => ({ key: m[1]!, sims2: m[2]!.startsWith('Never ship: drawn') }));

describe('ALICE_GALLERY (decision 0095)', () => {
  it('is the licence audit’s 340 models, and none of its 95 from The Sims 2', () => {
    expect(audit).toHaveLength(435);
    const own = audit.filter((m) => !m.sims2).map((m) => m.key);
    expect(own).toHaveLength(340);
    expect([...ALICE_GALLERY].sort()).toEqual(own.sort());
    expect([...ALICE_GALLERY].every((k) => ALICE_KEY.test(k))).toBe(true);
  });
});
