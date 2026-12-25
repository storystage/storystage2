/**
 * Remembers what was drawn, so a build draws only what changed (the owner, 25 Dec 2026: every
 * build drew all 1,612 models again). A drawing is used again only if its model's bytes, its name,
 * the code that draws and the drawing on disk are all as they were.
 *
 * The memory is one JSON file on this computer, never committed. Without it, everything is drawn.
 */
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { MadeSketch } from '@storystage/sketches';
import { drawingCode, sha, type DrawJob } from './draw.ts';

/** Where the tools keep it: `node_modules/.cache`, which Git ignores. */
export const MEMORY_FILE = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../../node_modules/.cache/make-sketches/drawn.json',
);

/** The most items remembered: a few versions of the whole of Backstage. */
const MOST = 6000;

export type KeptSketch = Omit<MadeSketch, 'svg'> & { readonly svg: string };

/** An item as drawn before: each sketch with its SVG's hash in place of the SVG. */
export interface Remembered {
  readonly posed: boolean;
  readonly sketches: readonly KeptSketch[];
}

/** Git may turn a drawing's line endings into Windows' own when it writes the file. */
export const svgHash = (svg: string) => sha(svg.replaceAll('\r\n', '\n'));

export class Memory {
  private readonly file: string;
  private readonly code: string;
  private readonly old: ReadonlyMap<string, Remembered>;
  private readonly used = new Map<string, Remembered>();

  private constructor(file: string, code: string, old: ReadonlyMap<string, Remembered>) {
    this.file = file;
    this.code = code;
    this.old = old;
  }

  static async open(file: string): Promise<Memory> {
    let old: [string, Remembered][] = [];
    try {
      const read: unknown = JSON.parse(await readFile(file, 'utf8'));
      if (Array.isArray(read)) old = read as [string, Remembered][];
    } catch {
      // None yet, or one that was cut short: everything is drawn again.
    }
    return new Memory(file, await drawingCode(), new Map(old));
  }

  /** Everything a drawing depends on, as one hash. */
  async key(job: DrawJob): Promise<string> {
    const { id, section, displayName, themes } = job.item;
    return sha(
      JSON.stringify([
        this.code,
        sha(await readFile(job.model)),
        [id, section, displayName, themes],
        [...job.simplified].sort(),
      ]),
    );
  }

  find(key: string): Remembered | null {
    return this.old.get(key) ?? null;
  }

  keep(key: string, item: Remembered): void {
    this.used.set(key, item);
  }

  /** Saves this run's drawings first, then the ones before, as many as it keeps. */
  async save(): Promise<void> {
    const all = [...this.used, ...[...this.old].filter(([k]) => !this.used.has(k))];
    await mkdir(dirname(this.file), { recursive: true });
    const part = `${this.file}.${process.pid}`;
    await writeFile(part, JSON.stringify(all.slice(0, MOST)));
    await rename(part, this.file);
  }
}
