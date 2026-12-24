/**
 * The world's own sounds, in the film (decision 0095, point 5; spec 19, section 10). The worker
 * can't decode a sound, so it hands each one over as it was in the file, and the page adds them
 * here, through the same checks as a sound the learner picks (`importSound`; decision 0076). Each
 * starts as "not sure" where it came from, which keeps the film in school, until the learner says.
 *
 * Light: the page can load it (`@storystage/a3p-import/sounds`) without the importer.
 */
import { importSound, withSound, type Production, type SoundType } from '@storystage/production';
import type { ImportGap } from './gaps.ts';
import type { ImportReport, ImportResult } from './import.ts';

export interface WithAliceSounds {
  readonly production: Production;
  /** Each sound's file, by its place in the film (`ProductionFiles.sounds`). */
  readonly files: ReadonlyMap<string, Uint8Array>;
  /** The import's report, with any sound that couldn't come in. */
  readonly report: ImportReport;
}

/** An imported world with its sounds. `measure` is `importSound`'s: it decodes one here. */
export async function addAliceSounds(
  { production, sounds, report }: Extract<ImportResult, { ok: true }>,
  measure: (bytes: Uint8Array, type: SoundType) => Promise<number>,
): Promise<WithAliceSounds> {
  let p = production;
  const files = new Map<string, Uint8Array>();
  const gaps: ImportGap[] = [];
  const failed = new Set<string>();
  const told = new Set<string>();
  // A world can play thousands of parts of one file: it's decoded once, whether or not it can be.
  const lengths = new Map<Uint8Array, Promise<number>>();
  const labels = new Set<string>();
  for (const sound of sounds) {
    const made = await importSound(
      p,
      { name: sound.name, size: sound.bytes.length, read: () => Promise.resolve(sound.bytes) },
      (bytes, type) => {
        const length = lengths.get(sound.bytes) ?? measure(bytes, type);
        lengths.set(sound.bytes, length);
        return length;
      },
    );
    if (!made.ok) {
      failed.add(sound.id);
      const once = `${sound.name}|${made.message}`;
      if (told.has(once)) continue;
      told.add(once);
      gaps.push({
        kind: 'value',
        what: `the sound ${sound.name}`,
        where: production.manifest.title,
        why: `${made.message} The block that played it needs another sound.`,
      });
      continue;
    }
    // The blocks already name it by the id it had in the import.
    const type = made.clip.file.slice(made.clip.file.lastIndexOf('.'));
    const { length } = made.clip;
    const start = Math.min(Math.max(0, sound.start), length);
    const end = Math.min(sound.stop ?? length, length);
    const base = made.clip.label;
    let label = base;
    for (let n = 2; labels.has(label); n++) label = `${base.slice(0, 55)} ${n}`;
    labels.add(label);
    const clip = {
      ...made.clip,
      id: sound.id,
      file: `${sound.id}${type}`,
      label,
      credit: `${label}, source not checked`,
      trim: end > start ? { start, end } : { start: 0, end: length },
    };
    p = withSound(p, clip);
    files.set(`sounds/${clip.file}`, made.bytes);
  }
  return {
    production: failed.size > 0 ? { ...p, program: withoutSounds(p.program, failed) } : p,
    files,
    report: {
      ...report,
      gaps: [...report.gaps, ...gaps],
      counts: { ...report.counts, value: report.counts.value + gaps.length },
    },
  };
}

/** The program with no block playing a sound that isn't there: its sound needs choosing. */
function withoutSounds<T>(value: T, failed: ReadonlySet<string>): T {
  if (Array.isArray(value)) return value.map((v: unknown) => withoutSounds(v, failed)) as T;
  if (typeof value !== 'object' || value === null) return value;
  const entries = Object.entries(value).filter(([name, v]) => {
    if (name !== 'audioSource' || typeof v !== 'object' || v === null) return true;
    const { kind, value: id } = v as { kind?: unknown; value?: unknown };
    return !(kind === 'text' && typeof id === 'string' && failed.has(id));
  });
  return Object.fromEntries(entries.map(([k, v]) => [k, withoutSounds(v, failed)])) as T;
}
