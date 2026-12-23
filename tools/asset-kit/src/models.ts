/**
 * Models: StoryStage's own import, run here first, so its answer is known before the teacher opens
 * StoryStage. A model can also be given its real height, turned to face the front and stood on the
 * ground. Several go into one file for **Open models…**, with their names, licences and credits.
 */
import { WebIO, type Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import {
  buildModel,
  checkEmbeddedPictures,
  classModelId,
  readPicked,
  type ImportReport,
  type ImportTools,
} from '@storystage/backstage-import';
import { writeModelPack, MODEL_PACK_EXTENSION } from '@storystage/backstage-import';
import { openModelPack } from '@storystage/backstage-import';
import {
  LICENCE_CHOICES,
  LICENCE_PROBLEMS,
  licenceRecord,
  type LicenceAnswers,
  type LicenceChoice,
} from '@storystage/backstage-import';
import { MODEL_KINDS } from '@storystage/backstage-import/kinds';
import type { BackstageItem } from '@storystage/backstage';
import { countTriangles } from '@storystage/backstage/optimize';
import {
  checkSketch,
  meshFromDocument,
  POSES,
  poseMesh,
  renderSketch,
  type SketchMesh,
  renderThumbnail,
  type Picture,
} from '@storystage/sketches';
import { backstageId } from '@storystage/story-api';
import {
  canDecode,
  cropped,
  decodeModelPicture,
  decodePicture,
  encodePng,
  fitted,
  resized,
  type Pixels,
} from './pixels.ts';

/** What a teacher says about a model, as the kit's list has it. */
export interface ModelEntry {
  files: string[];
  name: string;
  /** Its maker's own title, for the credit, where the teacher calls it something else. */
  title?: string;
  /** What it is, by the import's own words (`KINDS`). */
  kind: string;
  description?: string;
  themes?: string[];
  licence: string;
  version?: '4.0' | '3.0';
  page?: string;
  maker?: string;
  /** Its real height in metres. */
  height?: number;
  /** Degrees to turn it so it faces the front, and to stand it up. */
  turn?: number;
  tilt?: number;
}

export const KINDS: Record<string, string> = {
  person: 'A person or character',
  fourLegs: 'An animal on four legs',
  flyer: 'Something that flies',
  swimmer: 'Something that swims',
  slitherer: 'Something that slithers',
  prop: 'A prop',
  vehicle: 'A vehicle',
  set: 'Part of the set',
};

/** The longest name and description the import takes. */
const NAME_MAX = 40;

export function licenceAnswers(e: {
  licence: string;
  version?: string;
  page?: string;
  maker?: string;
}): LicenceAnswers {
  const said = e.licence.trim();
  const m = /^(CC0|CC BY-SA|CC BY-NC|CC BY)(?:[- ]?(?:1\.0|(3\.0|4\.0)))?$/i.exec(
    said.replace(/^CC-BY/i, 'CC BY').replace(/^CC BY-?(3|4)/, 'CC BY $1'),
  );
  const choice = (m ? m[1]!.toUpperCase() : said) as LicenceChoice;
  if (!LICENCE_CHOICES.includes(choice))
    throw new Error(
      `\u201c${said}\u201d isn't on StoryStage's licence list. Use one of: ${LICENCE_CHOICES.join(', ')}. For any other licence, use not-sure: the film then stays in school.`,
    );
  const version = m?.[2] ?? e.version;
  if (version && !(version === '4.0' || version === '3.0'))
    throw new Error(
      'For CC BY, StoryStage takes version 4.0 or 3.0. For an older version, use not-sure.',
    );
  if (version === '3.0' && choice !== 'CC BY' && choice !== 'CC0')
    throw new Error(
      `StoryStage records ${choice} as version 4.0. For ${choice} 3.0, use not-sure.`,
    );
  return {
    choice,
    ...(choice === 'CC BY' ? { version: (version ?? '4.0') as '4.0' | '3.0' } : {}),
    ...(e.page ? { sourceUrl: e.page } : {}),
    ...(e.maker ? { maker: e.maker } : {}),
  };
}

const fakePng = (w: number, h: number): Uint8Array => {
  const b = new Uint8Array(33);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  new DataView(b.buffer).setUint32(16, w);
  new DataView(b.buffer).setUint32(20, h);
  return b;
};

/** The import's picture tools, with no browser. StoryStage does this step again itself, better. */
const tools: ImportTools = {
  encodeTexture: async (image, mimeType, maxPx, size) => {
    if (Math.max(...size) <= maxPx) return { bytes: image, mimeType: mimeType as 'image/png' };
    const k = maxPx / Math.max(...size);
    if (!canDecode(image))
      return {
        bytes: fakePng(Math.max(1, Math.round(size[0] * k)), Math.max(1, Math.round(size[1] * k))),
        mimeType: 'image/png',
      };
    return { bytes: encodePng(fitted(decodePicture(image), maxPx)), mimeType: 'image/png' };
  },
  decodeImage: async (bytes) => {
    const picture = decodeModelPicture(bytes);
    if (!picture) throw new Error('This picture can\u2019t be drawn here.');
    return picture as Picture;
  },
  encodeThumbnail: async (p) => ({
    bytes: encodePng({ width: p.width, height: p.height, data: new Uint8Array(p.data) }),
    mimeType: 'image/png',
  }),
};

async function io(): Promise<WebIO> {
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
  return new WebIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
}

function wrap(
  doc: Document,
  name: string,
  set: (n: ReturnType<Document['createNode']>) => void,
): void {
  const scene = doc.getRoot().getDefaultScene() ?? doc.getRoot().listScenes()[0];
  if (!scene) return;
  const node = doc.createNode(name);
  set(node);
  for (const child of scene.listChildren()) {
    scene.removeChild(child);
    node.addChild(child);
  }
  scene.addChild(node);
}

function extent(doc: Document) {
  const p = meshFromDocument(doc).positions;
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i++) {
    const k = i % 3;
    if (p[i]! < lo[k]!) lo[k] = p[i]!;
    if (p[i]! > hi[k]!) hi[k] = p[i]!;
  }
  return { lo, hi, size: hi.map((v, k) => v - lo[k]!) };
}

/** A turn about an axis, as glTF writes it. */
const about = (axis: 0 | 1, degrees: number): [number, number, number, number] => {
  const half = (degrees * Math.PI) / 360;
  return [axis === 0 ? Math.sin(half) : 0, axis === 1 ? Math.sin(half) : 0, 0, Math.cos(half)];
};

export interface TriedModel {
  ok: boolean;
  name: string;
  /** Why StoryStage would refuse it. */
  problems: string[];
  /** The import's own report, then anything else worth knowing. */
  report: string[];
  advice: string[];
  /** The model as the pack holds it, and its record. */
  item?: BackstageItem;
  glb?: Uint8Array;
  importReport?: ImportReport;
  /** The Storyboard's line drawings of it, as the import made them (SVG): front, three-quarter, side. */
  drawings?: string[];
  size?: { width: number; height: number; depth: number };
}

export async function tryModel(
  files: ReadonlyMap<string, Uint8Array>,
  e: ModelEntry,
  taken: ReadonlySet<string> = new Set(),
): Promise<TriedModel> {
  const tried: TriedModel = { ok: false, name: e.name, problems: [], report: [], advice: [] };
  const fail = (...p: string[]) => ((tried.problems = p), tried);
  const kind = MODEL_KINDS.find((k) => k.id === e.kind);
  if (!kind)
    return fail(`\u201c${e.kind}\u201d isn't one of the kinds: ${Object.keys(KINDS).join(', ')}.`);
  if ([...e.name].length > NAME_MAX) return fail(`Its name is over ${NAME_MAX} characters.`);
  let licence;
  try {
    licence = licenceRecord(e.title?.trim() || e.name, licenceAnswers(e));
  } catch (error) {
    return fail((error as Error).message);
  }
  if (!licence.ok) return fail(...licence.problems.map((p) => LICENCE_PROBLEMS[p]));

  const read = await readPicked(files);
  if (!read.ok) return fail(...read.problems.map((p) => p.message));
  const { doc } = read;
  const picture = checkEmbeddedPictures(doc);
  if (picture) return fail(picture.message);
  if (countTriangles(doc) === 0) return fail('This file has no shapes in it to import.');

  // Upright, facing the front, its real size, then standing on the ground in the middle.
  let changed = read.vrm !== null || ![...files.keys()].some((n) => /\.glb$/i.test(n));
  if (e.tilt) {
    wrap(doc, 'storystage-stand', (n) => n.setRotation(about(0, e.tilt!)));
    changed = true;
  }
  if (e.turn) {
    wrap(doc, 'storystage-turn', (n) => n.setRotation(about(1, e.turn!)));
    changed = true;
  }
  if (e.height) {
    const now = extent(doc).size[1]!;
    if (!(now > 0)) return fail("It's flat, so it can't be given a height.");
    const k = e.height / now;
    if (Math.abs(k - 1) > 0.01) {
      wrap(doc, 'storystage-size', (n) => n.setScale([k, k, k]));
      changed = true;
    }
  }
  const box = extent(doc);
  let moved = false;
  const off = [-(box.lo[0]! + box.hi[0]!) / 2, -box.lo[1]!, -(box.lo[2]! + box.hi[2]!) / 2] as [
    number,
    number,
    number,
  ];
  const big = Math.max(...box.size);
  // Moved only where it's plainly out of place: a flying animal's own height is left alone.
  if (
    Math.hypot(off[0], off[2]) > big * 0.25 ||
    Math.abs(off[1]) >
      box.size[1]! * (kind.class === 'Flyer' || kind.class === 'Swimmer' ? 1 : 0.05)
  ) {
    wrap(doc, 'storystage-ground', (n) => n.setTranslation(off));
    changed = true;
    moved = true;
  }
  const original = [...files.entries()].find(([n]) => /\.glb$/i.test(n))?.[1];
  const glb = changed || !original ? await (await io()).writeBinary(doc) : original;

  const id = backstageId(classModelId(kind.class, e.name, taken));
  const made = await buildModel(
    new Map([['model.glb', glb]]),
    {
      id,
      section: kind.section,
      class: kind.class,
      name: e.name,
      ...(e.description ? { description: e.description } : {}),
      themes: e.themes ?? [],
      licence: licence.record,
      reduce: 'overBudget',
    },
    tools,
  );
  if (!made.ok)
    return fail(
      ...('problems' in made
        ? made.problems.map((p) => p.message)
        : made.licence.map((p) => LICENCE_PROBLEMS[p])),
    );
  tried.ok = true;
  tried.item = made.item;
  tried.glb = glb;
  tried.importReport = made.report;
  const drawn = new Map(made.files.map((f) => [f.path, f.bytes]));
  tried.drawings = ['front', 'threeQuarter', 'side'].flatMap((facing) => {
    const svg = drawn.get(`sketches/${facing}.svg`);
    return svg ? [new TextDecoder().decode(svg)] : [];
  });
  tried.report = [
    ...made.report.lines,
    ...(moved
      ? [
          "It wasn't centred where it stands, so it was moved to the middle and stood on the ground.",
        ]
      : []),
  ];
  tried.size = { width: box.size[0]!, height: box.size[1]!, depth: box.size[2]! };
  const pictures = doc
    .getRoot()
    .listTextures()
    .flatMap((t) => t.getImage() ?? []);
  if (pictures.some((p) => !canDecode(p) && !decodeModelPicture(p)))
    tried.advice.push(
      'Some of its colours are in a kind of picture this kit can\u2019t draw without ffmpeg, so they look white here. StoryStage will show them.',
    );
  const h = box.size[1]!;
  if (!e.height && (h > 60 || h < 0.02))
    tried.advice.push(`It's ${h.toFixed(2)} metres tall, which looks wrong. Give its real height.`);
  if (kind.id === 'person' && !e.height && (h < 0.5 || h > 3))
    tried.advice.push(
      `A person ${h.toFixed(2)} metres tall looks wrong. Give a real height, such as 1.7.`,
    );
  if (kind.section === 'cast' && box.size[2]! > box.size[1]! * 2.5 && kind.id === 'person')
    tried.advice.push('It seems to be lying down. Tilt it by -90 or 90.');
  return tried;
}

/** Whether the Storyboard's drawing of a model is hard to read, in words. Null if it's clear. */
export async function drawingTrouble(glb: Uint8Array): Promise<string | null> {
  const mesh = meshFromDocument(await (await io()).readBinary(glb));
  const issues = new Set(checkSketch(renderSketch(mesh, 'threeQuarter')).map((f) => f.issue));
  if (issues.has('busy'))
    return 'Its Storyboard drawing is crowded with small lines, so it may be hard to make out.';
  if (issues.has('thin') || issues.has('empty'))
    return 'Its Storyboard drawing is very faint or thin.';
  return null;
}

/** The model from four sides, to see which way it faces. */
export async function views(glb: Uint8Array): Promise<Uint8Array> {
  const mesh = meshFromDocument(await (await io()).readBinary(glb));
  const facings = ['front', 'threeQuarter', 'side', 'back'] as const;
  return strip(
    await Promise.all(
      facings.map((facing) =>
        renderThumbnail(mesh, {
          facing,
          size: SHOT,
          decodeImage: tools.decodeImage!,
          elevation: facing === 'threeQuarter' ? 20 : 0,
        }),
      ),
    ),
  );
}

/** A character standing, walking, pointing and sitting, to see how its skin bends. */
export async function posedViews(glb: Uint8Array): Promise<Uint8Array> {
  const mesh = meshFromDocument(await (await io()).readBinary(glb));
  return strip(
    await Promise.all(
      (['stand', ...POSES] as const).map((pose) =>
        renderThumbnail(held(poseMesh(mesh, pose)), {
          facing: 'threeQuarter',
          size: SHOT,
          decodeImage: tools.decodeImage!,
          elevation: 10,
        }),
      ),
    ),
  );
}

/** Without its skeleton, or the drawing would stand it up again, on top of the pose. */
const held = ({ positions, indices, surface }: SketchMesh): SketchMesh => ({
  positions,
  indices,
  ...(surface && { surface }),
});

const SHOT = 320;
/** Pictures side by side on pale blue. */
function strip(shots: readonly Picture[]): Uint8Array {
  const size = SHOT;
  const gap = 8;
  const w = shots.length * (size + gap) + gap;
  const h = size + gap * 2;
  const out = new Uint8Array(w * h * 4).fill(255);
  shots.forEach((shot, n) => {
    for (let y = 0; y < shot.height; y++)
      for (let x = 0; x < shot.width; x++) {
        const s = (y * shot.width + x) * 4;
        const d = ((y + gap) * w + gap + n * (size + gap) + x) * 4;
        const a = shot.data[s + 3]! / 255;
        const back = [226, 236, 244];
        for (let k = 0; k < 3; k++)
          out[d + k] = Math.round(shot.data[s + k]! * a + back[k]! * (1 - a));
      }
  });
  return encodePng({ width: w, height: h, data: out });
}

/** A picture cut to what's in it, or null if nothing is. */
function trimmed(p: Picture): Pixels | null {
  let [x0, y0, x1, y1] = [p.width, p.height, -1, -1];
  for (let y = 0; y < p.height; y++)
    for (let x = 0; x < p.width; x++)
      if (p.data[(y * p.width + x) * 4 + 3]! > 8) {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
      }
  const whole = { width: p.width, height: p.height, data: new Uint8Array(p.data) };
  return x1 < 0 ? null : cropped(whole, x0, y0, x1 - x0 + 1, y1 - y0 + 1);
}

/**
 * For the contact sheet: a large three-quarter view, three small ones, and one cut out to stand
 * beside a child. That one is the side where a model is longer than it's wide, as a boat is.
 */
export async function portraits(glb: Uint8Array, long: boolean) {
  const mesh = meshFromDocument(await (await io()).readBinary(glb));
  const draw = (facing: 'front' | 'threeQuarter' | 'side' | 'back', size: number) =>
    renderThumbnail(mesh, {
      facing,
      size,
      decodeImage: tools.decodeImage!,
      elevation: facing === 'threeQuarter' ? 20 : 0,
    });
  const [main, front, side, back] = await Promise.all([
    draw('threeQuarter', 360),
    draw('front', 320),
    draw('side', 320),
    draw('back', 120),
  ]);
  const small = { width: 360, height: 120, data: new Uint8Array(360 * 120 * 4) };
  const bytes = (p: Picture): Pixels => ({ ...p, data: new Uint8Array(p.data) });
  [resized(bytes(front), 120, 120), resized(bytes(side), 120, 120), bytes(back)].forEach((p, n) => {
    for (let y = 0; y < 120; y++)
      small.data.set(p.data.subarray(y * 480, (y + 1) * 480), (y * 360 + n * 120) * 4);
  });
  const cut = trimmed(long ? side : front);
  return { main: encodePng(bytes(main)), others: encodePng(small), outline: cut && encodePng(cut) };
}

/** The models in one file, checked by opening it the way StoryStage does. */
export async function pack(models: readonly TriedModel[]): Promise<Uint8Array> {
  const bytes = writeModelPack(
    models.map((m) => ({
      // StoryStage draws the sketches and the thumbnail again, so the pack carries none.
      item: { ...m.item!, sketches: [] },
      files: [
        { path: m.item!.files.model, bytes: m.glb! },
        { path: m.item!.files.thumbnail, bytes: fakePng(1, 1) },
      ],
    })),
  );
  const opened = await openModelPack(bytes, tools);
  if (!opened.ok) throw new Error(opened.problem.message);
  if (opened.leftOut.length)
    throw new Error(opened.leftOut.map((l) => `${l.name}: ${l.reason}`).join('\n'));
  if (opened.models.length !== models.length)
    throw new Error('Some models went missing from the file.');
  return bytes;
}
export { MODEL_PACK_EXTENSION };
