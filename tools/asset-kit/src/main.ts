/**
 * StoryStage's asset kit, for a teacher's or trainer's own computer. It works on files it is given
 * and writes only where it is told. It never goes on the internet.
 */
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { unzipSync } from 'fflate';
import { readDocx, type Para } from './docx.ts';
import {
  countLines,
  difference,
  fountainText,
  spokenAloud,
  readBack,
  refusal,
  speakers,
  toScript,
  wordsMissing,
  type Script,
} from './script.ts';
import { cropped, decodePicture, encodePng, fitted, type Pixels } from './pixels.ts';
import { cutOut, onBlue } from './cutout.ts';
import { flatModel, PART, type FlatShape } from './flat.ts';
import {
  KINDS,
  MODEL_PACK_EXTENSION,
  licenceAnswers,
  pack,
  drawingTrouble,
  portraits,
  posedViews,
  tryModel,
  views,
  type ModelEntry,
  type TriedModel,
} from './models.ts';
import { BUTTON, findBlender, runBlender } from './blender.ts';
import { convertSound, hasFfmpeg, trySound } from './sounds.ts';
import { search, type Shelf } from './backstage.ts';
import { contactHtml, type ContactNeed, type ContactOption } from './contact.ts';
import { sheetHtml, type SheetSound } from './sheet.ts';
import { SOUND_LICENCE_PROBLEMS, SOUND_LIMITS } from '@storystage/production';
import { captureLicence } from '@storystage/backstage';

const HELP = `StoryStage's asset kit

  backstage <words> [--models | --sounds] [--limit 12]   what StoryStage has already
  script <file.docx | .txt | .fountain> [--out folder]   a script for "Import a script"
  picture <picture> --name "Dragon" [--as cutout|wall|floor] [--height 1.2 | --width 6]
          [--cut auto|fill|none] [--crop left,top,right,bottom]  (per cent)
          [--out folder]                                 a picture as a model
  model <files...> --kind ${Object.keys(KINDS).join('|')}
          [--name "Robot"] [--height 1.7] [--turn 180] [--tilt -90] [--out folder]
                                                         tries a model, and draws it from four sides
  blender                                                looks for Blender, which makes skeletons
  rig <model> [--name "Robot"] [--turn 180] [--height 1.7] [--still arms,legs,head]
      [--shoulders 0.7] [--hips 0.45] [--knees 0.25] [--blender path] [--out folder]
                                                         gives a person without one a skeleton
  rigged <folder>                                        checks and draws what Blender made
  sound <file> [--out folder] [--start 0.2] [--end 3] [--even] [--music] [--licence "CC0"]
                                                         checks a sound; converts it if asked
  compare <compare.json> [--out folder]                  a contact sheet to choose from, with ticks and notes
  pick <compare.json> A2 B1 [--out folder]               the chosen ones, as a list for pack
  pack <kit.json> [--out folder]                         everything for one lesson, ready to open`;

class Told extends Error {}
const tell = (message: string): never => {
  throw new Told(message);
};
const say = (...lines: string[]) => console.log(lines.join('\n'));
const list = (title: string, items: readonly string[]) =>
  items.length && say('', title, ...items.map((i) => `  - ${i.replace(/\n/g, ' / ')}`));

/** Git Bash on Windows leaves a path with an apostrophe as /c/Users/\u2026, which Windows can't open. */
const native = (path: string) =>
  process.platform === 'win32'
    ? path.replace(/^\/(?:mnt\/)?([a-z])\//i, (_, d: string) => `${d.toUpperCase()}:/`)
    : path;

function read(path: string): Uint8Array {
  if (!existsSync(path)) tell(`There's no file at ${path}.`);
  if (statSync(path).isDirectory()) tell(`${path} is a folder. Give the file itself.`);
  if (statSync(path).size > 512 * 1024 * 1024)
    tell(`${basename(path)} is over 512 MB, which is too big for StoryStage.`);
  return new Uint8Array(readFileSync(path));
}
/** A file name safe on Windows, Mac and Chromebook. */
const safeName = (s: string) =>
  s
    .normalize('NFC')
    // eslint-disable-next-line no-control-regex
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/, '')
    .slice(0, 80) || 'StoryStage';
function save(folder: string, name: string, bytes: Uint8Array | string): string {
  mkdirSync(folder, { recursive: true });
  const path = join(folder, name);
  writeFileSync(path, bytes);
  return path;
}
const number = (
  v: string | undefined,
  name: string,
  lo: number,
  hi: number,
): number | undefined => {
  if (v === undefined) return undefined;
  const n = Number(v);
  if (!Number.isFinite(n) || n < lo || n > hi)
    tell(`--${name} must be a number from ${lo} to ${hi}.`);
  return n;
};

// ---- Scripts -----------------------------------------------------------------------------------

interface MadeScript {
  text: string;
  script: Script;
  missing: string[];
  notes: string[];
}

export function makeScript(path: string): MadeScript | { text: string; ready: true } {
  const ext = extname(path).toLowerCase();
  const title = basename(path, extname(path));
  if (ext === '.doc')
    tell(
      'This is an old Word file (.doc). Open it in Word, choose File, Save As, and pick Word Document (.docx).',
    );
  if (ext === '.pdf')
    tell(
      "A PDF doesn't keep its paragraphs. Use the Word file it came from. If there isn't one, open the PDF in Word, check the text, and save it as .docx.",
    );
  if (ext === '.odt' || ext === '.rtf' || ext === '.pages')
    tell(`Open this ${ext} file and save a copy as Word (.docx).`);
  const bytes = read(path);
  if (ext === '.fountain') return { text: new TextDecoder('utf-8').decode(bytes), ready: true };
  let paras: Para[];
  let notes: string[] = [];
  if (ext === '.docx' || ext === '.docm') ({ paras, notes } = readDocx(bytes));
  else if (ext === '.txt' || ext === '.md') {
    let text: string;
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
      text = new TextDecoder('windows-1252').decode(bytes);
    }
    paras = text.split(/\r\n?|\n/).map((t) => ({
      text: t
        .replace(/^#+\s*/, '')
        .replace(/\*\*/g, '')
        .trim(),
      style: '',
    }));
  } else
    return tell(
      `${basename(path)} isn't a Word (.docx), text (.txt) or Fountain (.fountain) file.`,
    );
  if (!paras.some((p) => p.text))
    tell(
      "There are no words in this file. If it's a scan or a picture of a script, it has to be typed.",
    );
  const script = toScript(paras, title);
  const text = fountainText(script);
  const no = refusal(text);
  if (no) tell(`StoryStage wouldn't open this script. ${no}`);
  const differs = difference(script, text);
  if (differs) tell(`The script didn't read back as it was written. ${differs}`);
  return { text, script, missing: wordsMissing(paras, script), notes };
}

function scriptCommand(path: string, out?: string) {
  const made = makeScript(path);
  if ('ready' in made) {
    const no = refusal(made.text);
    if (no) tell(`StoryStage wouldn't open this script. ${no}`);
    const scenes = readBack(made.text);
    say(`StoryStage reads this script: ${scenes.length} scenes, ${countLines(scenes)}.`);
    scenes.forEach((s, i) =>
      say(`  ${i + 1}. ${s.heading || '(no heading)'}: ${s.lines.length} lines`),
    );
    list(
      'Speakers',
      speakers(scenes).map((s) => `${s.name}: ${s.lines}`),
    );
    list('LOOK AT THESE', spokenAloud(scenes));
    return;
  }
  const { script: s, text } = made;
  const file = save(out ?? dirname(resolve(path)), `${safeName(s.title)}.fountain`, text);
  say(
    `Saved ${file}`,
    `StoryStage's own reader opens it: ${s.scenes.length} scenes, ${countLines(s.scenes)}.`,
  );
  s.scenes.forEach((x, i) => say(`  ${i + 1}. ${x.heading}: ${x.lines.length} lines`));
  say(
    '',
    "To type into the Storyboard (the import doesn't take them from the file):",
    `  Title: ${s.title}`,
    `  Logline: ${s.logline || '(none found)'}`,
    `  Synopsis: ${s.synopsis || '(none found)'}`,
  );
  list(
    'Speakers, and how many lines each has',
    speakers(s.scenes).map((x) => `${x.name}: ${x.lines}`),
  );
  const spoken = new Set(speakers(s.scenes).map((x) => x.name.toLowerCase()));
  list(
    "In the script's list of characters, but with no lines",
    s.cast.filter((c) => !spoken.has(c.toLowerCase())),
  );
  list('LOOK AT THESE', s.look);
  list('What was changed', s.changed);
  list('About the Word file', made.notes);
  if (made.missing.length)
    list("Words in the file that aren't in the script", made.missing.slice(0, 40));
  else say('', 'Every word in the file is in the script or in the front matter above.');
}

// ---- Pictures ----------------------------------------------------------------------------------

/** A picture as a flat model, with what was done to it. */
async function pictureModel(
  path: string,
  o: { as?: string; height?: number; width?: number; cut?: string; crop?: string },
) {
  const shape = (o.as ?? 'cutout') as FlatShape;
  if (!['cutout', 'wall', 'floor'].includes(shape)) tell('--as must be cutout, wall or floor.');
  if (o.cut && !['auto', 'fill', 'none'].includes(o.cut)) tell('--cut must be auto, fill or none.');
  let source = decodePicture(read(path));
  if (o.crop) {
    const c = o.crop.split(',').map(Number);
    if (
      c.length !== 4 ||
      c.some((v) => !(v >= 0 && v < 100)) ||
      c[0]! + c[2]! > 95 ||
      c[1]! + c[3]! > 95
    )
      tell(
        '--crop is four numbers, per cent off the left, top, right and bottom: --crop 10,5,10,0',
      );
    const [l, t, r, b] = [
      (c[0]! * source.width) / 100,
      (c[1]! * source.height) / 100,
      (c[2]! * source.width) / 100,
      (c[3]! * source.height) / 100,
    ].map(Math.round) as [number, number, number, number];
    source = cropped(source, l, t, source.width - l - r, source.height - t - b);
  }
  let picture: Pixels;
  let did = 'The whole picture is used.';
  const warnings: string[] = [];
  let cut = false;
  if (shape === 'cutout' && o.cut !== 'none') {
    const made = cutOut(source, PART, o.cut === 'fill');
    ({ picture, did } = made);
    warnings.push(...made.warnings);
    cut = true;
  } else picture = fitted(source, shape === 'cutout' ? PART : PART * 4);
  if (Math.max(picture.width, picture.height) < 300)
    warnings.push('This picture is small, so it will look blurry up close.');
  const size = o.width ? { width: o.width } : { height: o.height ?? (shape === 'cutout' ? 1 : 3) };
  return {
    shape,
    source,
    picture,
    did,
    warnings,
    cut,
    made: await flatModel(picture, shape, size),
  };
}

async function pictureCommand(
  path: string,
  o: {
    name?: string;
    as?: string;
    height?: number;
    width?: number;
    cut?: string;
    crop?: string;
    out?: string;
  },
) {
  const name = o.name ?? basename(path, extname(path));
  const folder = o.out ?? dirname(resolve(path));
  const { shape, source, picture, did, warnings, cut, made } = await pictureModel(path, o);
  say(`${basename(path)}: ${source.width} by ${source.height} pixels. ${did}`);
  list('LOOK AT THIS', warnings);
  const file = save(folder, `${safeName(name)}.glb`, made.glb);
  const kind = shape === 'wall' ? 'set' : 'prop';
  const tried = await tryModel(new Map([['model.glb', made.glb]]), {
    files: [file],
    name: name.slice(0, 40),
    kind,
    licence: 'own-work',
  });
  if (!tried.ok) tell(tried.problems.join(' '));
  say(
    `Saved ${file}`,
    `It is ${made.width.toFixed(2)} metres wide${shape === 'floor' ? '' : ` and ${made.height.toFixed(2)} metres tall`}. In the pack's list its kind is "${kind}".`,
    'StoryStage would import it.',
  );
  if (cut)
    say(
      `To check the cut, on blue: ${save(folder, `${safeName(name)} (cut out).png`, encodePng(onBlue(picture)))}`,
    );
  say(
    `From four sides: ${save(folder, `${safeName(name)} (views).png`, await views(made.glb))}${shape === 'floor' ? ' (only the second shows a floor)' : ' (the side is blank, because it is flat)'}`,
  );
  if (shape === 'cutout')
    say(
      "It's flat, like card: it can move and turn, but not walk, and from the side it's a thin line.",
    );
}

// ---- Models ------------------------------------------------------------------------------------

const MODEL = /\.(glb|vrm|gltf|obj)$/i;
const PART_OF_ONE = /\.(glb|vrm|gltf|bin|obj|mtl|png|jpe?g|webp)$/i;

/** What a download's own licence file says, from the last model read. */
let licenceNote = '';
const LICENCE_FILE = /(^|[\\/])(licen[cs]e|copyright|readme)[^\\/]*\.(txt|md)$/i;
const noteFrom = (bytes: Uint8Array) => {
  if (!licenceNote)
    licenceNote = new TextDecoder()
      .decode(bytes.subarray(0, 900))
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 600);
};

/** A model's files. A folder or a .zip, as Sketchfab gives, is looked through for them. */
function modelFiles(paths: readonly string[]): Map<string, Uint8Array> {
  const found = new Map<string, Uint8Array>();
  licenceNote = '';
  let total = 0;
  const add = (path: string, bytes: Uint8Array) => {
    total += bytes.length;
    if (total > 512 * 1024 * 1024)
      tell('Together these files are over 512 MB, which is too big for StoryStage.');
    found.set(path, bytes);
  };
  for (const p of paths) {
    if (existsSync(p) && statSync(p).isDirectory()) {
      const everything = readdirSync(p, { recursive: true, encoding: 'utf8' });
      for (const f of everything.filter((x) => LICENCE_FILE.test(x)).slice(0, 1))
        noteFrom(read(join(p, f)));
      const inside = everything.filter((f) => PART_OF_ONE.test(f));
      if (inside.length > 300) tell(`${p} has too many files in it. Give the folder of one model.`);
      for (const f of inside) add(f, read(join(p, f)));
    } else if (/\.zip$/i.test(p)) {
      let left = 512 * 1024 * 1024;
      try {
        const files = unzipSync(read(p), {
          filter: (f) =>
            (PART_OF_ONE.test(f.name) || LICENCE_FILE.test(f.name)) &&
            !f.name.startsWith('__MACOSX') &&
            (left -= f.originalSize) > 0,
        });
        for (const [f, bytes] of Object.entries(files))
          if (LICENCE_FILE.test(f)) noteFrom(bytes);
          else add(f, bytes);
      } catch (e) {
        if (e instanceof Told) throw e;
        tell(`${basename(p)} isn't a zip file, or it's damaged.`);
      }
    } else add(basename(p), read(p));
  }
  if (![...found.keys()].some((f) => MODEL.test(f))) {
    if (paths.some((p) => /\.(fbx|blend|dae|stl|3ds|usdz?)$/i.test(p)))
      tell(
        "StoryStage can't import this kind of file. Download the .glb or .gltf version, or open it in Blender, which is free, and choose File, Export, glTF 2.0 (.glb).",
      );
    if (paths.some((p) => /\.(png|jpe?g|webp)$/i.test(p)))
      tell('This is a picture. Use the "picture" command to make a model from it.');
    tell(
      `There's no .glb, .vrm, .gltf or .obj model in ${paths.map((p) => basename(p)).join(', ')}.`,
    );
  }
  const models = [...found.keys()].filter((f) => MODEL.test(f));
  if (models.length > 1)
    tell(
      `There's more than one model here: ${models.slice(0, 20).join(', ')}. Unzip it, and give the files of one.`,
    );
  // The import knows files by their names alone, as a browser gives them, and refuses a model that
  // looks in a folder for its pictures, as Sketchfab's do. So the model is pointed at the names.
  const flat = new Map<string, Uint8Array>();
  for (const [f, bytes] of found) {
    const name = basename(f.replace(/\\/g, '/'));
    const was = flat.get(name);
    if (was && Buffer.compare(was, bytes) !== 0)
      tell(`Two different files here are called ${name}. Give the files of one model only.`);
    flat.set(
      name,
      /\.gltf$/i.test(name) ? besideIt(bytes) : /\.mtl$/i.test(name) ? mtlBesideIt(bytes) : bytes,
    );
  }
  return flat;
}

function besideIt(bytes: Uint8Array): Uint8Array {
  try {
    const json = JSON.parse(new TextDecoder().decode(bytes)) as Record<
      string,
      { uri?: string }[] | undefined
    >;
    for (const part of [...(json.buffers ?? []), ...(json.images ?? [])])
      if (
        typeof part.uri === 'string' &&
        /[\\/]/.test(part.uri) &&
        !/^(data|https?|file):/i.test(part.uri)
      )
        part.uri = part.uri.split(/[\\/]/).at(-1)!;
    return new TextEncoder().encode(JSON.stringify(json));
  } catch {
    return bytes; // the import says what's wrong with it
  }
}
const mtlBesideIt = (bytes: Uint8Array) =>
  new TextEncoder().encode(
    new TextDecoder()
      .decode(bytes)
      .replace(/^(\s*(?:map_\w+|bump|norm|refl|disp)\s.*?)(?:\S*[\\/])([^\\/\r\n]+)$/gim, '$1$2'),
  );

async function modelCommand(paths: string[], o: Partial<ModelEntry> & { out?: string }) {
  if (!o.kind)
    tell(
      `Say what it is with --kind: ${Object.entries(KINDS)
        .map(([k, v]) => `${k} (${v})`)
        .join(', ')}.`,
    );
  const name =
    o.name ??
    basename(paths[0]!, extname(paths[0]!))
      .replace(/ by .* - [\w-]{8,}$/, '')
      .replace(/[_-]+/g, ' ')
      .trim()
      .slice(0, 40);
  const tried = await tryModel(modelFiles(paths), {
    ...o,
    files: paths,
    name,
    kind: o.kind!,
    licence: 'own-work',
  });
  if (!tried.ok) {
    say(`StoryStage would refuse ${name}:`, ...[...new Set(tried.problems)].map((p) => `  - ${p}`));
    process.exitCode = 1;
    return;
  }
  const picture = save(
    o.out ?? dirname(resolve(paths[0]!)),
    `${safeName(name)} (views).png`,
    await views(tried.glb!),
  );
  const { width, height, depth } = tried.size!;
  say(
    `StoryStage would import ${name}.`,
    ...tried.report.filter((l) => !l.startsWith('Credit:')).map((l) => `  - ${l}`),
    ...tried.advice.map((a) => `  - LOOK: ${a}`),
  );
  if (licenceNote) say(`  - The download's own licence file says: "${licenceNote}"`);
  say(
    `  - ${width.toFixed(2)} m wide, ${height.toFixed(2)} m tall, ${depth.toFixed(2)} m deep.`,
    `Look at it from the front, three-quarters, the side and the back: ${picture}`,
  );
}

// ---- Skeletons ---------------------------------------------------------------------------------

const PARTS = ['arms', 'legs', 'head'];
interface RigJob {
  name: string;
  height?: number;
  models: { name: string; file: string; turn?: number; landmarks?: object; still?: string[] }[];
}
const RIGGED = 'with skeleton';

async function rigCommand(
  path: string,
  o: {
    name?: string;
    turn?: number;
    tilt?: number;
    height?: number;
    still?: string;
    blender?: string;
    out?: string;
    landmarks: Record<string, number>;
  },
) {
  const still = (o.still ?? '').split(/[\s,]+/).filter(Boolean);
  if (still.some((p) => !PARTS.includes(p))) tell(`--still takes ${PARTS.join(', ')}.`);
  const name = (o.name ?? basename(path, extname(path)).replace(/[_-]+/g, ' ')).trim().slice(0, 40);
  const fbx = /\.fbx$/i.test(path);
  let model: Uint8Array;
  if (fbx) model = read(path);
  else {
    // Turned, stood up and sized here, so Blender gets it upright and facing the front.
    const { turn, tilt, height } = o;
    const tried = await tryModel(modelFiles([path]), {
      files: [path],
      name,
      kind: 'person',
      licence: 'own-work',
      ...(turn !== undefined && { turn }),
      ...(tilt !== undefined && { tilt }),
      ...(height !== undefined && { height }),
    });
    if (!tried.ok) return tell(`StoryStage would refuse ${name}: ${tried.problems.join(' ')}`);
    if (tried.item!.joints !== 'prop-only')
      return tell(`${name} has a skeleton StoryStage knows already, so it can walk and gesture.`);
    model = tried.glb!;
  }
  const folder = join(o.out ?? dirname(resolve(path)), `${safeName(name)} (skeleton)`);
  const file = fbx ? 'model.fbx' : 'model.glb';
  const job: RigJob = {
    name,
    ...(o.height !== undefined && { height: o.height }),
    models: [
      {
        name: RIGGED,
        file,
        ...(fbx && o.turn ? { turn: ((o.turn + 540) % 360) - 180 } : {}),
        ...(Object.keys(o.landmarks).length ? { landmarks: o.landmarks } : {}),
        ...(still.length ? { still } : {}),
      },
    ],
  };
  save(folder, file, model);
  save(folder, 'job.json', `${JSON.stringify(job, null, 2)}\n`);
  save(
    folder,
    'rig.py',
    readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'rig.py'), 'utf8'),
  );
  const button = save(folder, 'Add a skeleton.py', BUTTON);
  // An earlier try's answer mustn't be taken for this one's.
  for (const old of [`${RIGGED}.glb`, 'rig-report.json'])
    rmSync(join(folder, 'done', old), { force: true });
  const blender = findBlender(o.blender);
  if ('missing' in blender) {
    say(
      blender.missing,
      `The job is ready in ${folder}.`,
      `Ask the teacher to open "${basename(button)}" in Blender and press Run Script (references/blender.md has the steps), then: rigged "${folder}"`,
    );
    return;
  }
  say(`Using Blender ${blender.version}, at ${blender.path}`);
  const { ok, said } = runBlender(blender.path, folder);
  save(folder, 'what happened.txt', said);
  if (!ok) return tell(`Blender couldn't do it. ${blenderError(folder)}`);
  await riggedCommand(folder);
}

/** Why it failed, from the script's own report, or from what Blender said. */
function blenderError(folder: string): string {
  const report = join(folder, 'done', 'rig-report.json');
  if (existsSync(report)) {
    const [made] = JSON.parse(readFileSync(report, 'utf8')) as { error?: string }[];
    if (made?.error) return made.error;
  }
  return `"what happened.txt" in ${folder} has what it said.`;
}

/** What Blender made: checked as StoryStage would, saved beside the job, and drawn posed. */
async function riggedCommand(folder: string) {
  const at = join(folder, 'job.json');
  if (!existsSync(at)) tell('Give the folder that "rig" made, with job.json in it.');
  const job = JSON.parse(readFileSync(at, 'utf8')) as RigJob;
  const made = join(folder, 'done', `${RIGGED}.glb`);
  if (!existsSync(made)) tell(`There's no skeleton yet. ${blenderError(folder)}`);
  const tried = await tryModel(new Map([['model.glb', read(made)]]), {
    files: [made],
    name: job.name,
    kind: 'person',
    licence: 'own-work',
    ...(job.height !== undefined && { height: job.height }),
  });
  if (!tried.ok) return tell(`StoryStage would refuse it: ${tried.problems.join(' ')}`);
  if (tried.item!.joints === 'prop-only')
    return tell('It came back without a skeleton StoryStage knows, so it still can\u2019t walk.');
  const out = dirname(resolve(folder));
  const model = save(out, `${safeName(job.name)} (with skeleton).glb`, tried.glb!);
  const picture = save(out, `${safeName(job.name)} (posed).png`, await posedViews(tried.glb!));
  const [report] = JSON.parse(readFileSync(join(folder, 'done', 'rig-report.json'), 'utf8')) as {
    how?: Record<string, string>;
    landmarks?: Record<string, number>;
  }[];
  const look = [
    ...(report?.how?.['arms']?.startsWith('not')
      ? [
          'Its arms aren\u2019t held out, so their joints are a guess. If they pull the body about, add --still arms.',
        ]
      : []),
    ...(report?.how?.['hips']?.startsWith('in proportion')
      ? [
          'Its legs are hidden or close together, so their joints are a guess. If a skirt or cloak tears, add --still legs.',
        ]
      : []),
  ];
  say(
    `${job.name} has a skeleton: ${model}`,
    ...tried.report.filter((l) => l.startsWith('Skeleton')).map((l) => `  - ${l}`),
    ...look.map((l) => `  - LOOK: ${l}`),
    `  - Joints found, as shares of its height: ${Object.entries(report?.landmarks ?? {})
      .filter(([k]) => ['shoulders', 'hips', 'knees'].includes(k))
      .map(([k, v]) => `${k} ${v}`)
      .join(', ')}`,
    `Look at it standing, walking, pointing and sitting: ${picture}`,
  );
}

function blenderCommand(given?: string) {
  const found = findBlender(given);
  if ('missing' in found) {
    say(found.missing);
    process.exitCode = 1;
  } else say(`Blender ${found.version} is ready, at ${found.path}`);
}

// ---- Sounds ------------------------------------------------------------------------------------

function soundCommand(
  path: string,
  o: {
    out?: string;
    start?: number;
    end?: number;
    even?: boolean;
    music?: boolean;
    licence?: string;
  },
) {
  const change = o.start !== undefined || o.end !== undefined || o.even;
  const tried = trySound(read(path));
  if (!change && tried.ok) {
    say(
      `StoryStage would import ${basename(path)}: ${tried.type!.toUpperCase()}${tried.length ? `, ${tried.length.toFixed(1)} seconds` : ''}.`,
      ...tried.advice.map((a) => `  - LOOK: ${a}`),
    );
    return;
  }
  if (!change && !o.out) {
    say(
      `StoryStage would refuse ${basename(path)}:`,
      ...[...new Set(tried.problems)].map((p) => `  - ${p}`),
      hasFfmpeg()
        ? 'Give --out to convert it.'
        : 'This computer has no ffmpeg to convert it. Audacity, which is free, can: open it, then File, Export Audio, MP3.',
    );
    process.exitCode = 1;
    return;
  }
  if (change && /BY|ND/i.test(o.licence ?? ''))
    tell(
      "This licence asks for changes to be noted in the credit. Leave the file whole, and trim it in StoryStage as it's imported: StoryStage then adds \u201cchanged for StoryStage\u201d to the credit itself.",
    );
  if (change && !o.licence)
    tell(
      'Say its licence with --licence before cutting or evening it. For CC BY sounds, trim in StoryStage instead, so the credit says it was changed.',
    );
  if (o.start !== undefined && o.end !== undefined && o.end <= o.start)
    tell('--end must be after --start.');
  if (!hasFfmpeg())
    tell(
      "This computer has no ffmpeg, so the sound can't be changed here. Trim it in StoryStage as it's imported, or use Audacity, which is free.",
    );
  const folder = o.out ?? dirname(resolve(path));
  mkdirSync(folder, { recursive: true });
  const to = join(
    folder,
    `${safeName(basename(path, extname(path)))}${resolve(folder) === resolve(dirname(path)) ? ' (ready)' : ''}.mp3`,
  );
  try {
    convertSound(resolve(path), to, o);
  } catch {
    tell("ffmpeg couldn't read this sound. It may be damaged.");
  }
  const after = trySound(read(to));
  if (!after.ok) tell(`It still can't be imported. ${after.problems.join(' ')}`);
  say(`Saved ${to}: ${after.length?.toFixed(1)} seconds. StoryStage would import it.`);
}

// ---- Everything for one lesson -----------------------------------------------------------------

type KitModel = ModelEntry & {
  file?: string;
  as?: string;
  width?: number;
  cut?: string;
  crop?: string;
};
interface KitSound {
  file: string;
  name: string;
  licence: string;
  version?: string;
  page?: string;
  maker?: string;
}
interface Kit {
  topic: string;
  /** The film will leave the school, so nothing may be in it that has to stay. */
  shared?: boolean;
  script?: string;
  models?: KitModel[];
  sounds?: KitSound[];
}

/** One of the JSON files that say what to pack or compare. */
function readList<T extends { topic: string }>(path: string): T {
  let made: T;
  try {
    made = JSON.parse(new TextDecoder().decode(read(path))) as T;
  } catch (e) {
    if (e instanceof Told) throw e;
    return tell(`${basename(path)} isn't written properly: ${(e as Error).message}`);
  }
  if (!made.topic?.trim()) tell('The list needs a "topic", such as "The river".');
  return made;
}

const LICENCE_WORDS: Record<string, string> = {
  'own-work': 'Made it myself',
  'not-sure': 'Not sure',
};

/** A model or a picture from a list, tried as StoryStage would. */
async function prepareModel(m: KitModel, here: string, taken: ReadonlySet<string>) {
  const files = m.files ?? (m.file ? [m.file] : []);
  if (!m.name?.trim()) tell('It needs a name.');
  if (!files.length) tell('It needs its files.');
  const entry: ModelEntry = { ...m, files, licence: m.licence ?? '' };
  const look: string[] = [];
  let parts: Map<string, Uint8Array>;
  let cut: Uint8Array | null = null;
  if (files.length === 1 && /\.(png|jpe?g)$/i.test(files[0]!)) {
    // A drawing or a picture: its model is made here.
    const drawn = await pictureModel(resolve(here, files[0]!), m);
    parts = new Map([['model.glb', drawn.made.glb]]);
    entry.kind ??= drawn.shape === 'wall' ? 'set' : 'prop';
    delete entry.height; // it's that size already
    look.push(...drawn.warnings);
    if (drawn.cut) cut = encodePng(onBlue(drawn.picture));
  } else parts = modelFiles(files.map((f) => resolve(here, f)));
  const tried = await tryModel(parts, entry, taken);
  look.push(...tried.advice);
  return { entry, tried, look, cut };
}

/** A sound from a list, whole, and converted only where StoryStage can't read its kind. */
function prepareSound(x: KitSound, here: string) {
  if (!x.name?.trim()) tell('It needs a name.');
  if ([...x.name].length > SOUND_LIMITS.label)
    tell(`Its name is over ${SOUND_LIMITS.label} characters.`);
  const from = resolve(here, x.file);
  let bytes = read(from);
  let tried = trySound(bytes);
  if (!tried.type && OTHER_SOUND.test(from) && hasFfmpeg()) {
    const to = join(mkdtempSync(join(tmpdir(), 'storystage-')), 'sound.mp3');
    convertSound(from, to, {});
    bytes = read(to);
    rmSync(dirname(to), { recursive: true });
    tried = trySound(bytes);
  }
  if (!tried.ok) tell(tried.problems.join(' '));
  const answers = licenceAnswers({ ...x, licence: x.licence ?? '' });
  const licence = captureLicence(x.name, answers, false);
  return {
    problems: licence.ok ? [] : licence.problems.map((p) => SOUND_LICENCE_PROBLEMS[p]),
    bytes,
    type: tried.type!,
    length: tried.length,
    advice: tried.advice,
    stays: answers.choice === 'not-sure' || answers.choice === 'CC BY-NC',
    licenceWords:
      LICENCE_WORDS[answers.choice] ??
      (answers.version ? `${answers.choice}, version ${answers.version}` : answers.choice),
  };
}
const OTHER_SOUND = /\.(ogg|oga|opus|flac|aiff?|wma)$/i;

async function packCommand(path: string, out?: string) {
  const kit = readList<Kit>(path);
  const here = dirname(resolve(path));
  const topic = safeName(kit.topic);
  const folder = out ?? join(here, `${topic} for StoryStage`);
  const problems: string[] = [];
  const stays: string[] = [];

  const models: { entry: ModelEntry; tried: TriedModel; look: string[] }[] = [];
  const taken = new Set<string>();
  const cuts: [string, Uint8Array][] = [];
  const names = new Set<string>();
  for (const m of kit.models ?? []) {
    const label = m.name || m.file || m.files?.[0] || 'A model';
    try {
      if (names.has(m.name?.toLowerCase())) tell('Another model in this list has the same name.');
      const { entry, tried, look, cut } = await prepareModel(m, here, taken);
      names.add(m.name.toLowerCase());
      if (cut) cuts.push([m.name, cut]);
      if (!tried.ok) problems.push(...tried.problems.map((p) => `${label}: ${p}`));
      else {
        taken.add(tried.item!.id);
        models.push({ entry, tried, look });
        if (tried.importReport!.staysInClass) stays.push(m.name);
      }
    } catch (e) {
      problems.push(`${label}: ${(e as Error).message}`);
    }
  }

  const sounds: (SheetSound & { bytes: Uint8Array })[] = [];
  let total = 0;
  const used = new Set<string>();
  for (const x of kit.sounds ?? []) {
    try {
      const made = prepareSound(x, here);
      problems.push(...made.problems.map((p) => `${x.name}: ${p}`));
      if (made.problems.length) continue;
      total += made.bytes.length;
      let file = `${safeName(x.name)}.${made.type}`;
      for (let n = 2; used.has(file.toLowerCase()); n++)
        file = `${safeName(x.name)} ${n}.${made.type}`;
      used.add(file.toLowerCase());
      if (made.stays) stays.push(x.name);
      sounds.push({
        bytes: made.bytes,
        file,
        name: x.name,
        length: made.length,
        licenceWords: made.licenceWords,
        ...(x.page ? { page: x.page } : {}),
        ...(x.maker ? { maker: x.maker } : {}),
      });
    } catch (e) {
      problems.push(`${x.name || x.file}: ${(e as Error).message}`);
    }
  }
  if (kit.shared) problems.push(...stays.map((name) => `${name}: ${NOT_SHARED}`));
  if (total > SOUND_LIMITS.totalBytes)
    problems.push(
      `The sounds come to ${Math.round(total / 1048576)} MB, and one film holds ${SOUND_LIMITS.totalBytes / 1048576} MB of imported sound.`,
    );

  let script: MadeScript | { text: string; ready: true } | null = null;
  if (kit.script)
    try {
      script = makeScript(resolve(here, kit.script));
      const no = refusal(script.text);
      if (no) tell(no);
    } catch (e) {
      problems.push(`The script: ${(e as Error).message}`);
    }

  if (problems.length) {
    say(
      'Nothing was saved, because these need putting right first:',
      ...[...new Set(problems)].map((p) => `  - ${p}`),
    );
    process.exitCode = 1;
    return;
  }
  if (!models.length && !sounds.length && !script)
    tell('The list has no models, sounds or script in it.');

  const packFile = `${topic} models${MODEL_PACK_EXTENSION}`;
  if (models.length) save(folder, packFile, await pack(models.map((m) => m.tried)));
  if (sounds.length) {
    for (const x of sounds) save(join(folder, 'Sounds'), x.file, x.bytes);
  }
  let scriptSheet;
  if (script) {
    const s = 'ready' in script ? null : script.script;
    const scenes = readBack(script.text);
    const front = (k: string) =>
      new RegExp(`^${k}:[ \\t]*(.*)$`, 'im')
        .exec(script!.text.split(/\n\s*\n/)[0] ?? '')?.[1]
        ?.trim() ?? '';
    const title = s?.title ?? (front('Title') || basename(kit.script!, extname(kit.script!)));
    const file = `${safeName(title)}.fountain`;
    save(folder, file, script.text);
    scriptSheet = {
      file,
      title,
      logline: s?.logline ?? front('Logline'),
      synopsis:
        s?.synopsis ??
        /^Synopsis:[ \t]*(.*(?:\n[ \t]+.+)*)/im
          .exec(script.text)?.[1]
          ?.split('\n')
          .map((l) => l.trim())
          .filter(Boolean)
          .join('\n') ??
        '',
      scenes: scenes.length,
      lines: scenes.reduce((n, x) => n + x.lines.length, 0),
      counted: countLines(scenes),
      speakers: speakers(scenes),
      look: s?.look ?? spokenAloud(scenes),
    };
  }
  const four = await Promise.all(models.map((m) => views(m.tried.glb!)));
  const pictures = four.map((v) =>
    dataUrl('image/png', encodePng(cropped(decodePicture(v), 336, 8, 320, 320))),
  );
  const checks = join(here, `${topic} (pictures to check)`, 'Packed');
  // Only this pack's pictures: an earlier one's would be under its old names.
  if (models.length && existsSync(checks))
    for (const f of readdirSync(checks))
      if (/ \((views|cut out)\)\.png$/.test(f)) rmSync(join(checks, f));
  models.forEach((m, i) => save(checks, `${safeName(m.entry.name)} (views).png`, four[i]!));
  for (const [name, png] of cuts) save(checks, `${safeName(name)} (cut out).png`, png);
  const sheet = save(
    folder,
    'What to do in StoryStage.html',
    sheetHtml({
      topic: kit.topic.trim(),
      ...(models.length
        ? {
            pack: {
              file: packFile,
              models: models.map((m, i) => ({
                name: m.entry.name,
                kind: KINDS[m.entry.kind]!,
                size: sizeWords(m.tried),
                credit: m.tried.item!.credit,
                note:
                  m.tried.importReport!.lines.find((l) => /^(Prop only|Skeleton mapped)/.test(l)) ??
                  '',
                picture: pictures[i]!,
              })),
            },
          }
        : {}),
      ...(scriptSheet ? { script: scriptSheet } : {}),
      sounds,
      stays,
    }),
  );
  say(`Saved in ${folder}:`);
  if (scriptSheet)
    say(`  - ${scriptSheet.file}: ${scriptSheet.scenes} scenes, ${scriptSheet.counted}`);
  if (models.length)
    say(
      `  - ${packFile}: ${models.length} model${models.length === 1 ? '' : 's'}, opened and checked as StoryStage does`,
    );
  if (sounds.length) say(`  - Sounds: ${sounds.length}`);
  say(`  - ${basename(sheet)}: the steps to follow, and what to type`);
  if (models.length) say(`Look at every picture in ${checks} before handing the folder over.`);
  for (const m of models)
    list(m.entry.name, [
      `${sizeWords(m.tried)}. Compare it with the others.`,
      ...m.tried.report.filter((l) => !/ metres tall\.$/.test(l)),
      ...m.look.map((a) => `LOOK: ${a}`),
    ]);
  if (scriptSheet) list('LOOK AT THESE in the script', scriptSheet.look);
  list('These keep a film in school (not shared outside it)', stays);
}

const sizeWords = ({ size }: TriedModel) =>
  `${size!.height.toFixed(1)} m tall, ${size!.width.toFixed(1)} m wide${size!.depth > 0.02 ? `, ${size!.depth.toFixed(1)} m from front to back` : ''}`;

// ---- Choosing ----------------------------------------------------------------------------------

/** An option is an entry as `pack` takes it, or something StoryStage has, by its name there. */
type Choice = Partial<KitModel> &
  Partial<KitSound> & {
    backstage?: string;
    section?: string;
    /** Anything the teacher should know about this one before choosing. */
    note?: string;
  };
interface Comparison {
  topic: string;
  shared?: boolean;
  /** `from`: the first option's number, where an earlier sheet has used some. */
  needs: { need: string; why?: string; code?: string; from?: number; options: Choice[] }[];
}
const svgUrl = (svg: string) => dataUrl('image/svg+xml', new TextEncoder().encode(svg));
const dataUrl = (type: string, bytes: Uint8Array) =>
  `data:${type};base64,${Buffer.from(bytes).toString('base64')}`;
const SOUND_TYPES = { mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4' } as const;
const isSound = (c: Choice) =>
  /\.(mp3|wav|m4a)$/i.test(c.file ?? '') || OTHER_SOUND.test(c.file ?? '');
/** The most sound a page carries for one option. Longer music is played from its own file. */
const PAGE_SOUND = 6 * 1024 * 1024;

/** A1, A2, B1: a letter for each need, and a number for each option. */
function coded(path: string) {
  const list = readList<Comparison>(path);
  if (!list.needs?.length) tell('The list has no "needs" in it.');
  if (list.needs.length > 26)
    tell('That is over 26 needs. Make one sheet for each part of the film.');
  const needs = list.needs.map((n, i) => {
    const code = /^[A-Z]$/.test(n.code ?? '') ? n.code! : String.fromCharCode(65 + i);
    const from = Math.max(1, Math.round(n.from ?? 1));
    if (!n.need?.trim() || !n.options?.length) tell(`Need ${code} has no name, or no options.`);
    return { ...n, code, options: n.options.map((o, k) => ({ code: `${code}${from + k}`, o })) };
  });
  if (new Set(needs.map((n) => n.code)).size < needs.length)
    tell('Two needs have the same letter.');
  return { topic: list.topic.trim(), shared: list.shared === true, needs };
}

async function optionCard(
  code: string,
  o: Choice,
  here: string,
  checks: string,
): Promise<ContactOption> {
  const name = o.name ?? o.backstage ?? basename(o.file ?? o.files?.[0] ?? 'Nothing given');
  const base = { code, name, facts: [], licence: '', look: [], problems: [] };
  const from = {
    ...(o.page ? { page: o.page } : {}),
    ...(o.maker ? { credit: `By ${o.maker}` } : {}),
  };
  try {
    if (o.backstage) {
      const same = (x: { n: string }) => x.n.toLowerCase() === o.backstage!.toLowerCase();
      const found = shelfOf().models.filter((m) => same(m) && (!o.section || m.s === o.section));
      const [m] = found;
      const heard = shelfOf().sounds.find(same);
      if (!m && heard)
        return {
          ...base,
          name: heard.n,
          facts: [
            heard.d,
            `${heard.l} seconds`,
            'Play it in StoryStage, in its sound shelf',
          ].filter(Boolean),
          inBackstage: true,
        };
      if (!m) return tell(`Backstage has nothing called exactly \u201c${o.backstage}\u201d.`);
      if (found.length > 1)
        tell(`Backstage has ${m.n} in ${found.map((f) => f.s).join(' and ')}. Give its "section".`);
      const picture = shelfPictures()[`${m.s}/${m.n}`];
      const drawing = shelfDrawings()[`${m.s}/${m.n}`];
      return {
        ...base,
        name: m.n,
        ...(picture ? { picture: `data:image/webp;base64,${picture}` } : {}),
        ...(drawing ? { drawings: [svgUrl(drawing)] } : {}),
        facts: [m.d, m.h ? `${m.h} m tall` : ''].filter(Boolean),
        ...(m.r ? { credit: m.r } : {}),
        inBackstage: true,
        ...(m.h ? { height: m.h } : {}),
      };
    }
    if (isSound(o)) {
      const made = prepareSound({ ...o, name } as KitSound, here);
      const small = made.bytes.length <= PAGE_SOUND;
      return {
        ...base,
        ...from,
        ...(small ? { sound: dataUrl(SOUND_TYPES[made.type], made.bytes) } : {}),
        facts: [
          ...(made.length
            ? [
                made.length < 90
                  ? `${made.length.toFixed(1)} seconds`
                  : `${(made.length / 60).toFixed(1)} minutes`,
              ]
            : []),
          ...(small ? [] : [`Too long to play here: open ${basename(o.file!)} yourself`]),
        ],
        licence: made.licenceWords,
        staysInSchool: made.stays,
        look: made.advice,
        problems: made.problems,
      };
    }
    const { tried, look, cut } = await prepareModel({ ...o, name } as KitModel, here, new Set());
    if (!tried.ok) return { ...base, ...from, licence: o.licence ?? '', problems: tried.problems };
    save(checks, `${code} ${safeName(name)} (views).png`, await views(tried.glb!));
    if (cut) save(checks, `${code} ${safeName(name)} (cut out).png`, cut);
    const { width, height, depth } = tried.size!;
    const long = depth > width * 1.2;
    const drawn = await portraits(tried.glb!, long);
    const trouble = await drawingTrouble(tried.glb!);
    if (trouble) look.push(trouble);
    return {
      ...base,
      ...from,
      picture: dataUrl('image/png', drawn.main),
      others: dataUrl('image/png', drawn.others),
      drawings: tried.drawings!.map(svgUrl),
      ...(drawn.outline && {
        outline: {
          picture: dataUrl('image/png', drawn.outline),
          width: long ? depth : width,
          height,
        },
      }),
      facts: [
        sizeWords(tried),
        ...tried.importReport!.lines.filter((l) => /^(Prop only|Skeleton mapped)/.test(l)),
      ],
      licence: LICENCE_WORDS[o.licence ?? ''] ?? o.licence ?? '',
      credit: tried.item!.credit,
      staysInSchool: tried.importReport!.staysInClass !== null,
      look,
    };
  } catch (e) {
    return { ...base, ...from, licence: o.licence ?? '', problems: [(e as Error).message] };
  }
}

const NOT_SHARED = 'Its licence keeps a film in school, and this film will be shared.';

async function compareCommand(path: string, out?: string) {
  const { topic, needs, shared } = coded(path);
  const here = dirname(resolve(path));
  const checks = join(here, `${safeName(topic)} (pictures to check)`);
  const made: ContactNeed[] = [];
  for (const n of needs) {
    const options: ContactOption[] = [];
    for (const { code, o } of n.options) {
      const card = await optionCard(code, o, here, checks);
      if (o.note) card.note = o.note;
      if (shared && card.staysInSchool) card.problems.push(NOT_SHARED);
      options.push(card);
    }
    made.push({ code: n.code, need: n.need, ...(n.why ? { why: n.why } : {}), options });
  }
  const answers = `Choices for ${safeName(topic)}.txt`;
  const file = save(
    out ?? here,
    `Choose for ${safeName(topic)}.html`,
    contactHtml({ topic, needs: made }, answers),
  );
  say(`Saved ${file}`);
  for (const n of made) {
    say('', `${n.code}. ${n.need}`);
    for (const o of n.options)
      say(
        `  ${o.code} ${o.name}: ${o.problems.length ? `CAN'T BE USED. ${[...new Set(o.problems)].join(' ')}` : [o.inBackstage ? 'already in StoryStage' : o.licence, ...o.facts, ...(o.staysInSchool ? ['keeps a film in school'] : [])].join('; ')}`,
        ...(o.note ? [`     Note: ${o.note}`] : []),
        ...o.look.map((l) => `     LOOK: ${l}`),
      );
  }
  say(
    '',
    `Look at every picture in ${checks} first: is each one the right way round, and the right size?`,
    `Then ask the teacher to open the sheet, tick, write notes, and send back the choices: pasted into the chat, or saved as "${answers}".`,
  );
}

function pickCommand(path: string, codes: string[], out?: string) {
  const { topic, needs, shared } = coded(path);
  const here = dirname(resolve(path));
  const all = new Map(needs.flatMap((n) => n.options.map(({ code, o }) => [code, o] as const)));
  const wanted = [
    ...new Set(codes.flatMap((c) => c.toUpperCase().split(/[\s,]+/)).filter(Boolean)),
  ];
  if (!wanted.length) tell('Say which ones were ticked: pick compare.json A2 B1');
  const unknown = wanted.filter((c) => !all.has(c));
  if (unknown.length) tell(`There's no ${unknown.join(', ')} on this sheet.`);
  const chosen = wanted.map((c) => all.get(c)!);
  // The list may go to another folder, so its files are given in full.
  const full = (o: Choice): Choice => ({
    ...o,
    ...(o.file ? { file: resolve(here, o.file) } : {}),
    ...(o.files ? { files: o.files.map((f) => resolve(here, f)) } : {}),
  });
  const ours = chosen
    .filter((o) => !o.backstage)
    .map(full)
    // Its maker's title stays in the credit if the teacher renames it.
    .map(({ note: _, ...o }) => (isSound(o) ? o : { ...o, title: o.title ?? o.name! }));
  const kit = {
    topic,
    shared,
    models: ours.filter((o) => !isSound(o)),
    sounds: ours.filter(isSound),
  };
  if (ours.length)
    say(
      `Saved ${save(out ?? here, `${safeName(topic)} list.json`, `${JSON.stringify(kit, null, 2)}\n`)}`,
      'Change it to follow the notes (name, height, turn), add the "script" if there is one, then run pack.',
    );
  list(
    'Already in StoryStage, so nothing to import',
    chosen.filter((o) => o.backstage).map((o) => o.backstage!),
  );
  list(
    'Needs with nothing chosen',
    needs
      .filter((n) => !n.options.some((o) => wanted.includes(o.code)))
      .map((n) => `${n.code}. ${n.need}`),
  );
}

// ---- What StoryStage has -----------------------------------------------------------------------

/** What the plugin carries about Backstage, beside the tool. */
const carried = <T>(name: string): T =>
  JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), name), 'utf8')) as T;
let shelf: Shelf | null = null;
const shelfOf = () => (shelf ??= carried<Shelf>('backstage-list.json'));
let shelfDrawn: Record<string, string> | null = null;
/** Each model's picture, by its section and name, as WebP in base64. */
let storyboardDrawings: Record<string, string> | undefined;
const shelfDrawings = () =>
  (storyboardDrawings ??= carried<Record<string, string>>('backstage-drawings.json'));
const shelfPictures = () =>
  (shelfDrawn ??= carried<Record<string, string>>('backstage-pictures.json'));

function backstageCommand(
  query: string,
  o: { models?: boolean; sounds?: boolean; limit?: number },
) {
  const shelf = shelfOf();
  const limit = o.limit ?? 12;
  if (!o.sounds) {
    const found = search(shelf.models, query, limit);
    say(
      found.length ? 'Models in Backstage' : 'No models in Backstage match.',
      ...found.map(
        (m) =>
          `  - ${m.n} (${m.s}, ${m.c}${m.m ? ', has joints' : ''}${m.h ? `, ${m.h} m tall` : ''})${m.d ? `: ${m.d}` : ''}`,
      ),
    );
  }
  if (!o.models) {
    const found = search(shelf.sounds, query, limit);
    say(
      found.length ? "Sounds on Backstage's shelf" : 'No sounds on the shelf match.',
      ...found.map((m) => `  - ${m.n} (${m.k}, ${m.l} s)${m.d ? `: ${m.d}` : ''}`),
    );
  }
  say(`List: ${shelf.made}. A newer StoryStage may have more.`);
}

// ------------------------------------------------------------------------------------------------

async function main() {
  // Node takes the -90 of "--turn -90" for an option of its own, so it's joined on.
  const args = process.argv.slice(2).reduce<string[]>((a, x) => {
    if (/^-\d/.test(x) && /^--(turn|tilt)$/.test(a.at(-1) ?? '')) a.push(`${a.pop()}=${x}`);
    else a.push(x);
    return a;
  }, []);
  const { values: v, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      out: { type: 'string' },
      name: { type: 'string' },
      as: { type: 'string' },
      height: { type: 'string' },
      width: { type: 'string' },
      cut: { type: 'string' },
      kind: { type: 'string' },
      turn: { type: 'string' },
      tilt: { type: 'string' },
      start: { type: 'string' },
      end: { type: 'string' },
      even: { type: 'boolean' },
      music: { type: 'boolean' },
      licence: { type: 'string' },
      models: { type: 'boolean' },
      sounds: { type: 'boolean' },
      limit: { type: 'string' },
      crop: { type: 'string' },
      still: { type: 'string' },
      shoulders: { type: 'string' },
      hips: { type: 'string' },
      knees: { type: 'string' },
      blender: { type: 'string' },
      help: { type: 'boolean' },
    },
  });
  const command = positionals[0];
  const rest = positionals.slice(1).map((p) => (command === 'backstage' ? p : native(p)));
  if (v.out) v.out = native(v.out);
  if (!command || v.help) return say(HELP);
  if (command === 'blender') return blenderCommand(v.blender && native(v.blender));
  if (!rest.length) tell(`${command} needs a file or words to work on.\n\n${HELP}`);
  const height = number(v.height, 'height', 0.01, 1000);
  const width = number(v.width, 'width', 0.01, 1000);
  const turn = number(v.turn, 'turn', -360, 360);
  const tilt = number(v.tilt, 'tilt', -360, 360);
  const start = number(v.start, 'start', 0, 600);
  const end = number(v.end, 'end', 0, 600);
  const limit = number(v.limit, 'limit', 1, 200);
  const set = <T extends object>(o: T) =>
    Object.fromEntries(Object.entries(o).filter(([, x]) => x !== undefined)) as T;
  switch (command) {
    case 'backstage':
      return backstageCommand(
        rest.join(' '),
        set({ models: v.models, sounds: v.sounds, limit }) as object,
      );
    case 'script':
      return scriptCommand(rest[0]!, v.out);
    case 'picture':
      return pictureCommand(
        rest[0]!,
        set({
          name: v.name,
          as: v.as,
          height,
          width,
          cut: v.cut,
          crop: v.crop,
          out: v.out,
        }) as object,
      );
    case 'model':
      return modelCommand(
        rest,
        set({ name: v.name, kind: v.kind, height, turn, tilt, out: v.out }) as object,
      );
    case 'rig': {
      const landmarks = set({
        shoulders: number(v.shoulders, 'shoulders', 0.3, 0.95),
        hips: number(v.hips, 'hips', 0.1, 0.7),
        knees: number(v.knees, 'knees', 0.05, 0.5),
      }) as Record<string, number>;
      return rigCommand(rest[0]!, {
        ...(set({
          name: v.name,
          turn,
          tilt,
          height,
          still: v.still,
          blender: v.blender && native(v.blender),
          out: v.out,
        }) as object),
        landmarks,
      });
    }
    case 'rigged':
      return riggedCommand(rest[0]!);
    case 'sound':
      return soundCommand(
        rest[0]!,
        set({ out: v.out, start, end, even: v.even, music: v.music, licence: v.licence }) as object,
      );
    case 'compare':
      return compareCommand(rest[0]!, v.out);
    case 'pick':
      return pickCommand(rest[0]!, positionals.slice(2), v.out);
    case 'pack':
      return packCommand(rest[0]!, v.out);
    default:
      tell(`There's no "${command}".\n\n${HELP}`);
  }
}

// The model library reports its tidying on the console, which means nothing to a teacher.
console.debug = console.info = console.warn = () => {};

main().catch((e: unknown) => {
  console.error(e instanceof Told || e instanceof Error ? e.message : String(e));
  process.exitCode = 1;
});
