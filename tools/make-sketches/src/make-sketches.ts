/**
 * WP10.5: draws the storyboard sketches for every model in a Backstage folder, records them in
 * `backstage.json`, and writes the touch-up list (`docs/spec/17-backstage.md`, section 7).
 *
 * A Backstage folder holds `backstage.json`, the model files it names, and `sketches/`. Hand-drawn
 * replacements for sketches that don't read well are named in `sketches/touch-up.json`:
 *
 *   {
 *     "overrides": { "sketches/kenney/Prop/sign/side.svg": "touch-up/sign-side.svg" },
 *     "backdrops": { "polyhaven/Ground/meadow": "backdrop/hills" },
 *     "simplified": ["sketches/smithsonian/Prop/triceratops/back.svg"],
 *     "kept": ["sketches/polypizza/Prop/books/side.svg"]
 *   }
 *
 * `simplified` draws a sketch as its outer edge and only its long, deep inner lines, for a scan
 * whose surface tangles into small lines; `kept` names sketches a person looked at and found
 * fine, so the checks stop listing them (owner, 17 Nov 2026).
 *
 * With `memory`, only what changed is drawn (`drawn.ts`).
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {
  validateManifest,
  type BackstageItem,
  type BackstageManifest,
} from '@storystage/backstage';
import { BACKDROP_SKETCHES, makeItemSketches, type SketchFlag } from '@storystage/sketches';
import type { DrawJob } from './draw.ts';
import { Memory, svgHash, type Remembered } from './drawn.ts';
import { drawAll } from './pool.ts';

export { MEMORY_FILE } from './drawn.ts';

export interface TouchUp {
  /** Sketch file → hand-drawn SVG to use instead, both relative to the Backstage folder. */
  readonly overrides?: Readonly<Record<string, string>>;
  /** Backdrop item id → hand-made backdrop sketch id, instead of the one its name suggests. */
  readonly backdrops?: Readonly<Record<string, string>>;
  /** Sketch files drawn simplified (`renderSketch`). */
  readonly simplified?: readonly string[];
  /** Sketch files a person looked at and kept as they are: no longer listed to look at. */
  readonly kept?: readonly string[];
}

export interface MakeReport {
  readonly manifest: BackstageManifest;
  readonly written: number;
  /** How many items were drawn, not remembered. */
  readonly drawn: number;
  readonly overridden: readonly string[];
  readonly flagged: readonly { readonly file: string; readonly flags: readonly SketchFlag[] }[];
  /** Sketches drawn simplified, and sketches looked at and kept, from touch-up.json. */
  readonly simplified: readonly string[];
  readonly kept: readonly string[];
  /** Cast members drawn without poses, because their skeleton doesn't map (WP3.3). */
  readonly unposed: readonly string[];
}

export async function makeSketches(
  dir: string,
  options: {
    readonly write?: boolean;
    /** A file that remembers what was drawn (`MEMORY_FILE`). Without it, everything is drawn. */
    readonly memory?: string;
    /** How many threads draw at once. */
    readonly threads?: number;
  } = {},
): Promise<MakeReport> {
  const write = options.write ?? true;
  const checked = validateManifest(JSON.parse(await readFile(join(dir, 'backstage.json'), 'utf8')));
  if (!checked.ok) throw new Error(`backstage.json is not valid:\n${checked.errors.join('\n')}`);
  const touchUpFile = join(dir, 'sketches', 'touch-up.json');
  const touchUp: TouchUp = existsSync(touchUpFile)
    ? JSON.parse(await readFile(touchUpFile, 'utf8'))
    : {};
  let written = 0;
  const overridden: string[] = [];
  const flagged: { file: string; flags: readonly SketchFlag[] }[] = [];
  const toSimplify = new Set(touchUp.simplified ?? []);
  const keptFiles = new Set(touchUp.kept ?? []);
  const simplified: string[] = [];
  const kept: string[] = [];
  const unposed: string[] = [];
  const items: BackstageItem[] = [];

  const memory = options.memory ? await Memory.open(options.memory) : null;
  const save = async (file: string, svg: string) => {
    if (!write) return;
    const out = join(dir, file);
    await mkdir(dirname(out), { recursive: true });
    await writeFile(out, svg);
  };
  // What's as it was needs no drawing: the same model, name and code, and its drawings on disk.
  const done = new Map<string, Remembered>();
  const jobs: DrawJob[] = [];
  const keys = new Map<string, string>();
  for (const item of checked.manifest.items) {
    if (item.section === 'backdrops') continue;
    const job: DrawJob = {
      item: {
        id: item.id,
        section: item.section,
        displayName: item.displayName,
        themes: item.themes,
      },
      model: join(dir, item.files.model),
      simplified: [...toSimplify].filter((f) => f.startsWith(`sketches/${item.id}/`)),
    };
    const key = await memory?.key(job);
    const before = key ? memory!.find(key) : null;
    if (key) keys.set(item.id, key);
    if (before && (await asDrawn(dir, before, touchUp.overrides))) done.set(item.id, before);
    else jobs.push(job);
  }
  await drawAll(jobs, options.threads ?? 1, async ({ item }, { posed, sketches }) => {
    for (const s of sketches) if (!touchUp.overrides?.[s.file]) await save(s.file, s.svg);
    done.set(item.id, {
      posed,
      sketches: sketches.map((s) => ({ ...s, svg: svgHash(s.svg) })),
    });
  });

  for (const item of checked.manifest.items) {
    const before = done.get(item.id);
    const key = keys.get(item.id);
    if (before && key) memory!.keep(key, before);
    if (before && !before.posed) unposed.push(item.id);
    // A backdrop's sketch is made by hand, and only named after it.
    const made = before?.sketches ?? makeItemSketches(item, null);
    for (const sketch of made) {
      const override = touchUp.overrides?.[sketch.file];
      const backdrop = touchUp.backdrops?.[item.id];
      if (override) {
        await save(sketch.file, await readFile(join(dir, override), 'utf8'));
        overridden.push(sketch.file);
      } else if (backdrop && item.section === 'backdrops') {
        const hand = BACKDROP_SKETCHES.find((s) => s.id === backdrop);
        if (!hand) throw new Error(`touch-up.json: no backdrop sketch called "${backdrop}".`);
        await save(sketch.file, hand.svg.replace('<svg ', `<svg data-backstage-id="${item.id}" `));
        overridden.push(sketch.file);
      } else {
        if (!before) await save(sketch.file, sketch.svg);
        if (toSimplify.has(sketch.file)) simplified.push(sketch.file);
        if (keptFiles.has(sketch.file)) kept.push(sketch.file);
        else if (sketch.flags.length) flagged.push({ file: sketch.file, flags: sketch.flags });
      }
      written++;
    }
    items.push({
      ...item,
      sketches: made.map((s) => ({
        facing: s.facing,
        ...(s.pose ? { pose: s.pose } : {}),
        file: s.file,
      })),
    });
  }

  const manifest: BackstageManifest = { ...checked.manifest, items };
  // A name in touch-up.json that matches no sketch is a mistake, not something to ignore.
  const all = new Set(items.flatMap((i) => i.sketches.map((s) => s.file)));
  const unknown = [...toSimplify, ...keptFiles].filter((f) => !all.has(f));
  if (unknown.length) throw new Error(`touch-up.json names no such sketch: ${unknown.join(', ')}`);
  const drawn = jobs.length;
  const report = { manifest, written, drawn, overridden, flagged, unposed, simplified, kept };
  if (write) {
    await writeFile(join(dir, 'backstage.json'), `${JSON.stringify(manifest, null, 2)}\n`);
    await mkdir(join(dir, 'sketches'), { recursive: true });
    await writeFile(join(dir, 'sketches', 'touch-up.md'), touchUpList(report));
    await memory?.save();
  }
  return report;
}

/** Whether every drawing of an item is on disk as it was drawn. One replaced by hand is written anyway. */
async function asDrawn(
  dir: string,
  item: Remembered,
  overrides: TouchUp['overrides'],
): Promise<boolean> {
  for (const { file, svg } of item.sketches) {
    if (overrides?.[file]) continue;
    const now = await readFile(join(dir, file), 'utf8').catch(() => null);
    if (now === null || svgHash(now) !== svg) return false;
  }
  return true;
}

/** The touch-up list: what a person should look at, and how to replace a sketch. */
export function touchUpList(report: Omit<MakeReport, 'manifest' | 'drawn'>): string {
  const lines = [
    '# Sketches to touch up',
    '',
    `Written by \`tools/make-sketches\`: ${report.written} sketches, ${report.overridden.length} replaced by hand, ${report.flagged.length} to look at.`,
    '',
    'To replace a sketch, draw it in the same style (black lines 3 units wide on a white shape, the model facing left in side and three-quarter views), save it beside this file, and name it in `touch-up.json` under `overrides`. To draw one simplified (its outer edge and only its long, deep inner lines), name it under `simplified`; to keep one as it is, under `kept`.',
    '',
    '## To look at',
    '',
  ];
  if (report.flagged.length === 0) lines.push('Nothing: every sketch passed the checks.');
  else {
    lines.push('| Sketch | Why |', '|---|---|');
    for (const f of report.flagged)
      lines.push(`| \`${f.file}\` | ${f.flags.map((x) => x.reason).join(' ')} |`);
  }
  lines.push('', '## Cast drawn without poses', '');
  if (report.unposed.length === 0) lines.push('None.');
  else
    lines.push(
      "Their skeletons don't map onto the joint map (spec 17, section 2a), so they have the four facings only:",
      '',
      ...report.unposed.map((id) => `- \`${id}\``),
    );
  lines.push('', '## Replaced by hand', '');
  lines.push(
    ...(report.overridden.length ? report.overridden.map((f) => `- \`${f}\``) : ['None.']),
  );
  lines.push('', '## Drawn simplified', '');
  lines.push(
    ...(report.simplified.length ? report.simplified.map((f) => `- \`${f}\``) : ['None.']),
  );
  lines.push('', '## Looked at and kept', '');
  lines.push(...(report.kept.length ? report.kept.map((f) => `- \`${f}\``) : ['None.']));
  return `${lines.join('\n')}\n`;
}
