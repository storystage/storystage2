/**
 * The asset kit's film tool: a storyboard from a script, and, once a person approves it, the film.
 * It writes only where it is told, never over a film that's there, and goes on the internet for
 * StoryStage's own files alone: its public models and drawings, and its web app to make a video.
 * Nothing of the person's is sent.
 */
import { spawn } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { openProduction, saveProduction, type Production } from '@storystage/production';
import { search } from '../backstage.ts';
import { decodePicture, encodePng, type Pixels } from '../pixels.ts';
import { APP } from './app-words.ts';
import { UNSEEN } from './browser.ts';
import { REVIEW_MARK } from './review-mark.ts';
import { codeOf, gate, readReview } from './approval.ts';
import {
  GROUNDS,
  SKIES,
  finder,
  readCatalogue,
  type Catalogue,
  type CatalogueItem,
} from './catalogue.ts';
import { codeFilm, type Coded, type FilmScript, vanishes } from './code.ts';
import { Drawings, drawingFile } from './drawing.ts';
import { makeFilm, type SceneCode } from './film.ts';
import type { DrawnFrame } from './layout.ts';
import { Offline, fetchFiles, modelsIn, usedBy } from './models.ts';
import { findBrowser, takePhotos } from './photos.ts';
import { playFilm, tryChoice, type Played } from './play.ts';
import {
  objectName,
  planFilm,
  readScript,
  type FilmPlan,
  type PlannedFilm,
  type PlannedScene,
  type ViewerPlan,
} from './plan.ts';
import type { ReviewCast } from './review.ts';
import { aboutMp4, mp4Problems, readMp4 } from './mp4.ts';
import { makeVideo } from './video.ts';
import { esc, reviewHtml, type ReviewFrame, type ReviewPage } from './review.ts';

const HELP = `StoryStage's film tool

  find <words> [--limit 12]            people, animals, things and places in Backstage, to cast a film with
  sounds <words> [--limit 12]          music and sound effects on StoryStage's shelf
  places                               the grounds and skies a scene can have
  lines <script.fountain>              the script's scenes, with each line's number, and the viewer's notes
  storyboard <film.json> [--out folder]
                                       checks the plan, and makes the storyboard: its film and its review page
  approve <film.json> <review.txt>     reads the person's review; "film" needs their approval first
  film <film.json> <film.mjs> [--scene name] [--out folder]
                                       makes the film, plays it, checks it, photographs it, and makes its review page
  film <film.json> <film.mjs> --closely 2.3
                                       only photographs that frame, five times a second: for a catch, a hug, a hand on a cup
  video <film.storystage> [--out folder]
                                       makes a 720p MP4 to check the film by, with its soundtrack, marked
                                       FOR INTERNAL REVIEW ONLY. The person exports the finished film in StoryStage
  check-video <film.mp4>               says whether an MP4's sound will play everywhere
Also: --models folder   where StoryStage's models are kept (beside film.json without it)
      --browser path    Edge or Chrome, if it isn't where it usually is
      --no-pictures     no photographs`;

class Told extends Error {}
const tell = (message: string): never => {
  throw new Told(message);
};
const say = (...lines: string[]) => console.log(lines.join('\n'));
const list = (title: string, items: readonly string[]) =>
  items.length && say('', title, ...items.map((i) => `  - ${i}`));
const native = (path: string) =>
  process.platform === 'win32'
    ? path.replace(/^\/(?:mnt\/)?([a-z])\//i, (_, d: string) => `${d.toUpperCase()}:/`)
    : path;
const beside = (name: string) => join(dirname(fileURLToPath(import.meta.url)), name);
const text = (path: string) =>
  existsSync(path) ? readFileSync(path, 'utf8') : tell(`There's no file at ${path}.`);
const safeName = (s: string) =>
  s
    .normalize('NFC')
    // eslint-disable-next-line no-control-regex
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/, '')
    .slice(0, 80) || 'Film';
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

let shelf: Catalogue | null = null;
const catalogue = (): Catalogue => (shelf ??= readCatalogue(text(beside('film-catalogue.json'))));

// ---- Reading a plan ----------------------------------------------------------------------------

interface Loaded {
  readonly folder: string;
  readonly plan: FilmPlan;
  readonly script: string;
  readonly film: PlannedFilm;
  readonly notes: readonly { scene: number; words: string }[];
  readonly code: string;
}
function load(path: string): Loaded {
  let plan: FilmPlan;
  try {
    plan = JSON.parse(text(path)) as FilmPlan;
  } catch (e) {
    if (e instanceof Told) throw e;
    return tell(`${basename(path)} isn't proper JSON: ${(e as Error).message}`);
  }
  const folder = dirname(path);
  if (!plan.script)
    tell('The film needs "script": the name of its Fountain file, beside film.json.');
  const words = text(resolve(folder, plan.script));
  const { script, problem, notes } = readScript(words);
  if (!script) return tell(`The script can't be read: ${problem}.`);
  const { film, problems } = planFilm(plan, script, finder(catalogue()));
  if (!film) return tell(`The plan needs changes:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
  return { folder, plan, script: words, film, notes, code: codeOf(plan, words) };
}

/** The next version's number: films already there are never written over. */
function nextVersion(out: string, title: string, stage: string): number {
  const name = new RegExp(
    `^${safeName(title).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\(${stage} (\\d+)\\)[. ]`,
  );
  const had = existsSync(out) ? readdirSync(out).flatMap((f) => name.exec(f)?.[1] ?? []) : [];
  return Math.max(0, ...had.map(Number)) + 1;
}

async function save(p: Production, path: string): Promise<Uint8Array> {
  const bytes = saveProduction(p);
  // What StoryStage would say on opening it, before anyone is given it.
  const back = await openProduction(bytes);
  if (!('production' in back) || !back.production)
    throw new Error(`StoryStage would not open this film: ${JSON.stringify(back).slice(0, 300)}`);
  if (existsSync(path)) tell(`${path} is there already.`);
  writeFileSync(path, bytes);
  return bytes;
}

// ---- The review page ----------------------------------------------------------------------------

const SHOTS: Readonly<Record<string, string>> = {
  wide: 'Wide shot',
  medium: 'Medium shot',
  closeUp: 'Close-up',
  overTheShoulder: 'Over the shoulder',
  follow: 'Follow shot',
  twoShot: 'Two-shot',
};
const howOf = (v: ViewerPlan): string => {
  const e = v.event;
  if ('click' in e) return `Click or tap ${e.click.join(' or ')}`;
  if ('arrow' in e) return `The ${e.arrow} arrow key`;
  return `The ${e.key.replace('digit', '')} key`;
};

async function drawingsFor(
  film: PlannedFilm,
  drawn: ReadonlyMap<string, DrawnFrame>,
  models: string,
) {
  const wanted = [...drawn.values()].flatMap((d) => d.real.flatMap((s) => drawingFile(s) ?? []));
  const cast = [
    ...new Map(
      film.scenes.flatMap((s) =>
        [...s.things.values()].filter((t) => t.role === 'cast').map((t) => [t.name, t] as const),
      ),
    ).values(),
  ];
  const portraits = new Map(
    cast.map((t) => [
      t.name,
      {
        id: t.name,
        item: t.item.id as never,
        facing: 'threeQuarter' as const,
        pose: null,
        x: 0,
        y: 0,
        scale: 1,
        flipped: false,
        layer: 0,
      },
    ]),
  );
  let offline: string | null = null;
  try {
    await fetchFiles(
      [...wanted, ...[...portraits.values()].flatMap((p) => drawingFile(p) ?? [])],
      catalogue(),
      models,
    );
  } catch (e) {
    if (!(e instanceof Offline)) throw e;
    offline = e.message;
  }
  // With no internet, the one drawing of each that the kit carries stands in.
  const spare = offline
    ? (JSON.parse(text(beside('backstage-drawings.json'))) as Record<string, string>)
    : {};
  const byId = new Map(catalogue().items.map((i) => [i.id, i]));
  const drawings = new Drawings((s) => {
    const file = join(models, drawingFile(s)!);
    if (existsSync(file)) return readFileSync(file, 'utf8');
    const item = byId.get(String(s.item));
    return (item && spare[`${item.section}/${item.name}`]) || null;
  });
  return { drawings, portraits, offline };
}

interface Extra {
  readonly pictures?: ReadonlyMap<string, readonly { at: string; url: string }[]>;
  readonly checks?: ReadonlyMap<string, readonly string[]>;
  readonly choices?: ReadonlyMap<string, readonly string[]>;
  readonly seconds?: ReadonlyMap<string, number>;
  readonly rich?: Coded['rich'];
}

async function page(
  l: Loaded,
  drawn: ReadonlyMap<string, DrawnFrame>,
  o: {
    stage: ReviewPage['stage'];
    version: number;
    file: string;
    notes: string[];
    models: string;
    extra?: Extra;
  },
): Promise<{ html: string; drawings: ReadonlyMap<string, string>; shared: string }> {
  const { film, plan } = l;
  const { drawings, portraits, offline } = await drawingsFor(film, drawn, o.models);
  const made = new Map<string, string>();
  const thumbs = JSON.parse(text(beside('backstage-pictures.json'))) as Record<string, string>;
  const find = finder(catalogue());
  const picture = (i: CatalogueItem | string) =>
    typeof i !== 'string' && thumbs[`${i.section}/${i.name}`]
      ? `data:image/webp;base64,${thumbs[`${i.section}/${i.name}`]}`
      : undefined;
  const { extra } = o;
  const headings = new Map(
    film.scenes.map((s, i) => [s.plan.name, `scene ${i + 1} (${s.heading})`]),
  );
  const scenes = film.scenes.map((s, i) => ({
    name: s.plan.name,
    number: i + 1,
    heading: s.heading,
    place: placeOf(s),
    frames: s.frames.map((f): ReviewFrame => {
      const seen = drawn.get(f.plan.name)!;
      const svg = drawings.frame(seen.real, esc(`Frame ${f.plan.name}: ${f.plan.caption}`));
      made.set(f.plan.name, svg);
      const plans: [string, string | undefined][] = [
        ['What happens', f.plan.action],
        ['Camera', f.plan.cameraMove],
        ['Effects', f.plan.effects],
        ['Sound', f.plan.sound],
      ];
      return {
        name: f.plan.name,
        shot: SHOTS[f.plan.shot]!,
        seconds: extra?.seconds?.get(f.plan.name) ?? f.plan.seconds,
        drawing: svg,
        caption: f.plan.caption,
        lines: (f.plan.lines ?? []).map((n) => ({
          who: s.lines[n - 1]!.character,
          text: s.lines[n - 1]!.text,
        })),
        plan: plans.flatMap(([k, v]) => (v ? [[k, v] as const] : [])),
        ...(f.plan.after ? { after: f.plan.after } : {}),
        ...(extra?.pictures?.get(f.plan.name)
          ? { pictures: extra.pictures.get(f.plan.name)! }
          : {}),
        ...(extra?.checks?.get(f.plan.name) ? { checks: extra.checks.get(f.plan.name)! } : {}),
      };
    }),
    viewer: (s.plan.viewer ?? []).map((v) => ({
      name: v.name,
      does: v.does,
      how: howOf(v),
      kind: v.kind,
      from: v.from,
      ...(v.goes ? { goes: headings.get(v.goes)! } : {}),
      ...(extra?.choices?.get(`${s.plan.name}.${v.name}`)?.length
        ? { problems: extra.choices.get(`${s.plan.name}.${v.name}`)! }
        : {}),
    })),
    ...(plan.kind === 'interactive' ? { leads: leadsOf(s, i, film, headings) } : {}),
  }));
  const cast = plan.cast.flatMap((c): ReviewCast[] => {
    const thing = film.scenes.map((s) => s.things.get(objectName(c.name))).find(Boolean);
    if (c.unseen)
      return [
        {
          name: c.name,
          drawing: '',
          ...(c.why ? { why: c.why } : {}),
          ...(c.voice ? { voice: c.voice.preset.replace('-', ' ') } : {}),
          credit: '',
          others: [],
        },
      ];
    if (!thing) return [];
    return [
      {
        name: c.name,
        model: thing.item.name,
        height:
          thing.height < 1
            ? `${Math.round(thing.height * 100)} cm tall`
            : `${thing.height.toFixed(1)} m tall`,
        ...(picture(thing.item) ? { picture: picture(thing.item)! } : {}),
        drawing: drawings.one(portraits.get(thing.name)!),
        ...(c.why ? { why: c.why } : {}),
        ...(c.voice ? { voice: c.voice.preset.replace('-', ' ') } : {}),
        credit: thing.item.credit,
        others: (c.others ?? []).map((other) => {
          const item = find(other);
          return typeof item === 'string'
            ? tell(`${c.name}'s other choice: ${item}`)
            : { name: item.name, ...(picture(item) ? { picture: picture(item)! } : {}) };
        }),
      },
    ];
  });
  const html = reviewHtml({
    stage: o.stage,
    title: plan.title,
    version: o.version,
    code: l.code,
    kind: plan.kind,
    logline: plan.logline,
    synopsis: plan.synopsis,
    seconds: secondsOf(film, extra?.seconds),
    file: o.file,
    cast,
    scenes,
    models: [
      ...film.scenes.flatMap((s) => [...s.things.values()].map((t) => t.item)),
      ...plan.cast.flatMap((c) => (c.others ?? []).map(find)),
    ].filter((item) => typeof item !== 'string'),
    drawings: drawings.shared(),
    notes: [
      ...o.notes,
      ...(offline
        ? [
            'The drawings show everyone from the same side, because StoryStage’s own files on GitHub couldn’t be reached.',
          ]
        : []),
    ],
  });
  return { html, drawings: made, shared: drawings.shared() };
}
const placeOf = (s: PlannedScene): string => {
  const words = (w: string) => w.replace(/([A-Z])/g, (c) => ` ${c.toLowerCase()}`);
  return `${s.plan.ground ? `On ${words(s.plan.ground)}` : 'In space'}, under a ${words(s.plan.sky)} sky${s.plan.fog ? ', with mist' : ''}.`;
};
/** One way through: each scene's own frames, and the first choice's. */
function secondsOf(film: PlannedFilm, real?: ReadonlyMap<string, number>): number {
  const length = (s: PlannedScene) => {
    const choice = s.plan.viewer?.find((v) => v.kind === 'choice')?.name;
    return s.frames
      .filter((f) => !f.plan.after || f.plan.after === choice)
      .reduce((n, f) => n + (real?.get(f.plan.name) ?? f.plan.seconds), 0);
  };
  if (film.plan.kind === 'linear') return film.scenes.reduce((n, s) => n + length(s), 0);
  const seen = new Set<string>();
  let total = 0;
  for (let i = 0; film.scenes[i] && !seen.has(film.scenes[i]!.plan.name);) {
    const s = film.scenes[i]!;
    seen.add(s.plan.name);
    total += length(s);
    if (s.plan.next === 'end') break;
    const to = s.plan.viewer?.find((v) => v.kind === 'choice')?.goes ?? s.plan.next;
    i = to ? film.scenes.findIndex((x) => x.plan.name === to) : i + 1;
  }
  return total;
}
function leadsOf(
  s: PlannedScene,
  i: number,
  film: PlannedFilm,
  headings: ReadonlyMap<string, string>,
): string {
  if (s.plan.next === 'end') return 'This is an ending.';
  if (s.plan.viewer?.some((v) => v.kind === 'choice'))
    return 'The film waits here until the viewer chooses.';
  const next = s.plan.next ?? film.scenes[i + 1]?.plan.name;
  return next ? `Then it goes on to ${headings.get(next)}.` : 'This is an ending.';
}

/** A picture of the drawings, for Claude to look at, where there's a browser to draw one. */
async function drawingSheets(
  browser: string,
  drawings: ReadonlyMap<string, string>,
  shared: string,
  folder: string,
  name: string,
): Promise<string[]> {
  const all = [...drawings];
  const made: string[] = [];
  const temp = mkdtempSync(join(tmpdir(), 'storystage-sheet-'));
  try {
    for (let at = 0; at < all.length; at += 12) {
      const some = all.slice(at, at + 12);
      const html = join(temp, 'sheet.html');
      const png = join(folder, `${name} ${made.length + 1}.png`);
      writeFileSync(
        html,
        `<!doctype html><meta charset="utf-8"><style>body{margin:0;background:#ccd3dd;font:700 20px system-ui}main{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;padding:10px}svg.drawing{width:100%;aspect-ratio:16/9;background:#fff;display:block;overflow:hidden}</style>${shared}<main>${some.map(([n, svg]) => `<div>${n}${svg}</div>`).join('')}</main>`,
      );
      const rows = Math.ceil(some.length / 3);
      await new Promise<void>((done) => {
        const child = spawn(
          browser,
          [
            ...UNSEEN,
            `--user-data-dir=${join(temp, 'profile')}`,
            '--hide-scrollbars',
            `--window-size=1530,${rows * 324 + 100}`,
            `--screenshot=${png}`,
            pathToFileURL(html).href,
          ],
          { stdio: 'ignore', windowsHide: true },
        );
        const stop = setTimeout(() => child.kill(), 60_000);
        child.on('exit', () => (clearTimeout(stop), done()));
        child.on('error', () => (clearTimeout(stop), done()));
      });
      if (existsSync(png)) made.push(png);
    }
  } finally {
    rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
  return made;
}

// ---- The commands --------------------------------------------------------------------------------

interface Options {
  readonly out?: string;
  readonly models?: string;
  readonly browser?: string;
  readonly scene?: string;
  /** Only photograph this frame, five times a second. */
  readonly closely?: string;
  readonly pictures: boolean;
}
const modelsOf = (l: Loaded, o: Options) => o.models ?? join(l.folder, 'StoryStage models');

async function storyboardCommand(path: string, o: Options) {
  const l = load(path);
  const { plan, film, notes } = l;
  const out = o.out ?? l.folder;
  mkdirSync(out, { recursive: true });
  const { production, drawn } = makeFilm(film);
  const look = [...drawn].flatMap(([n, d]) => d.look.map((w) => `${n}: ${w}`));
  const version = nextVersion(out, plan.title, 'storyboard');
  const name = `${safeName(plan.title)} (storyboard ${version})`;
  await save(production, join(out, `${name}.storystage`));
  const made = await page(l, drawn, {
    stage: 'storyboard',
    version,
    file: `${name}.storystage`,
    notes: [],
    models: modelsOf(l, o),
  });
  writeFileSync(join(out, `${name}.html`), made.html);
  say(
    `Storyboard ${version} of "${plan.title}": ${plural(film.scenes.length, 'scene')}, ${plural(drawn.size, 'frame')}, about ${Math.round(secondsOf(film))} seconds.`,
    `  The review page:     ${join(out, `${name}.html`)}`,
    `  The StoryStage file: ${join(out, `${name}.storystage`)}`,
  );
  const browser = findBrowser(o.browser);
  if (browser && o.pictures) {
    const sheets = await drawingSheets(
      browser,
      made.drawings,
      made.shared,
      out,
      `${name} drawings`,
    );
    if (sheets.length)
      list('Look at these before you give anyone the page (they are yours to delete):', sheets);
  }
  list('Look at these frames:', look);
  const planned = film.scenes.flatMap((s) =>
    (s.plan.viewer ?? []).filter((v) => v.from === 'script'),
  );
  if (notes.length)
    list(
      `The script's own notes for the viewer (${notes.length}; the plan has ${planned.length} from the script):`,
      notes.map((n) => `scene ${n.scene + 1}: ${n.words}`),
    );
  say(
    '',
    'Now stop. Give the person the page and the file, and wait for their review.',
    `Ask them to open the file in StoryStage as well (${APP}, then the film’s name at the top, then Open a copy…): the Storyboard has every drawing, and prints. There’s nothing to play in it yet.`,
    'The Production stage starts only when they approve this storyboard.',
  );
}

const approvalFile = (l: Loaded) => join(l.folder, 'approved storyboard.json');

function approveCommand(path: string, review: string) {
  const l = load(path);
  const r = readReview(text(review));
  if (!r)
    return tell(
      "This isn't what the review page's Copy button gives: it should have a Code and a DECISION. Ask the person to press the button, and use exactly what they paste.",
    );
  list(
    'Their comments:',
    r.comments.map((c) => `${c.on}: ${c.words}`),
  );
  if (r.stage === 'film') {
    say(
      '',
      r.approved
        ? 'They are happy with the film. It is finished.'
        : 'They want these changes to the film.',
    );
    return;
  }
  const now = gate(r, l.code);
  if (now.withdraw) rmSync(approvalFile(l), { force: true });
  if (!now.open) return r.approved ? tell(now.why) : say('', now.why);
  writeFileSync(
    approvalFile(l),
    JSON.stringify(
      { code: r.code, approved: new Date().toISOString(), comments: r.comments },
      null,
      2,
    ),
  );
  say('', 'Approved. The Production stage can start. Their comments above are notes for it.');
}

function needApproval(l: Loaded) {
  const file = approvalFile(l);
  const ok =
    existsSync(file) &&
    (JSON.parse(readFileSync(file, 'utf8')) as { code?: string }).code === l.code;
  if (!ok)
    tell(
      existsSync(file)
        ? 'The storyboard has changed since it was approved. Make it again, and ask the person to approve it.'
        : 'Nobody has approved this storyboard yet. Make it, give the person its page, and run "approve" with what they send back.',
    );
}

/** A film of one scene that plays one choice's frames straight after the scene's own. */
function pathFilm(
  film: PlannedFilm,
  coded: Coded,
  scene: string,
  choice: string,
  seconds?: ReadonlyMap<string, number>,
) {
  const own = film.scenes.find((s) => s.plan.name === scene)!;
  const only: PlannedFilm = {
    plan: { ...film.plan, kind: 'linear', scenes: [own.plan] },
    scenes: [
      { ...own, frames: own.frames.filter((f) => !f.plan.after || f.plan.after === choice) },
    ],
  };
  const code = coded.scenes.get(scene)!;
  const path: SceneCode = { ...code, start: code.paths.get(choice)!, listeners: [] };
  return makeFilm(only, { scenes: new Map([[scene, path]]) }, seconds).production;
}

async function filmCommand(path: string, codePath: string, o: Options) {
  const l = load(path);
  needApproval(l);
  const { plan, film } = l;
  const out = o.out ?? l.folder;
  mkdirSync(out, { recursive: true });
  if (o.closely) {
    const scene = film.scenes.find((s) => s.frames.some((f) => f.plan.name === o.closely));
    if (!scene) tell(`There's no frame ${o.closely}.`);
    o = { ...o, scene: scene!.plan.name };
  }
  if (o.scene && !film.scenes.some((s) => s.plan.name === o.scene))
    tell(`There's no scene ${o.scene}.`);
  text(codePath);
  // A fresh address each time, so a changed file is read again.
  const module = (await import(
    `${pathToFileURL(resolve(codePath)).href}?${statSync(codePath).mtimeMs}`
  )) as { default?: FilmScript };
  if (!module.default?.scenes)
    return tell(`${basename(codePath)} needs "export default { scenes: { … } }".`);
  const lengths = new Map(catalogue().sounds.map((s) => [s.id, s.length]));
  const coded = codeFilm(film, module.default, finder(catalogue()), lengths, o.scene);
  if (coded.problems.length)
    return tell(`The code needs changes:\n${coded.problems.map((p) => `  - ${p}`).join('\n')}`);

  let made = makeFilm(film, coded);
  const models = modelsOf(l, o);
  const items = usedBy(made.production, catalogue());
  const fetched = await fetchFiles(
    items.map((i) => i.file),
    catalogue(),
    models,
  ).catch((e: unknown) => {
    if (e instanceof Offline)
      return tell(
        `${e.message}\nThe film can't be played or checked without its models. On a computer that can reach GitHub, run this again.`,
      );
    throw e;
  });
  if (fetched)
    say(
      `Fetched ${plural(fetched, 'of StoryStage’s files', 'of StoryStage’s files')} into ${models}.`,
    );
  const source = modelsIn(models, catalogue());

  const shown = film.scenes.filter((s) => !o.scene || s.plan.name === o.scene);
  const names = shown.flatMap((s) => s.frames.map((f) => f.plan.name));
  const main = await playFilm(made.production, names, source, catalogue());
  if (main.stopped) tell(`The film stopped: ${main.stopped}`);
  // The film as the viewer would see it along each choice's own frames.
  const paths = shown.flatMap((s) =>
    (s.plan.viewer ?? [])
      .filter((v) => s.frames.some((f) => f.plan.after === v.name))
      .map((v) => ({ scene: s, v, made: pathFilm(film, coded, s.plan.name, v.name) })),
  );
  const played: { production: Production; played: Played; names: string[] }[] = [];
  for (const p of paths) {
    const own = p.scene.frames.filter((f) => f.plan.after === p.v.name).map((f) => f.plan.name);
    const run = await playFilm(
      p.made,
      p.scene.frames.map((f) => f.plan.name),
      source,
      catalogue(),
    );
    if (run.stopped) tell(`After "${p.v.does}" the film stopped: ${run.stopped}`);
    played.push({ production: p.made, played: run, names: own });
  }
  const mainNames = shown.flatMap((s) =>
    s.frames.filter((f) => !f.plan.after).map((f) => f.plan.name),
  );
  if (o.closely) {
    const own = [{ production: made.production, played: main, names: mainNames }, ...played];
    return closely(
      o.closely,
      own.find((j) => j.names.includes(o.closely!))!,
      join(
        out,
        `${safeName(plan.title)} (${o.closely} closely ${nextVersion(out, plan.title, `${o.closely} closely`)})`,
      ),
      { items, models, browser: findBrowser(o.browser) },
    );
  }
  const seconds = new Map<string, number>();
  const checks = new Map<string, { fix: boolean; words: string }[]>();
  for (const { played: run, names: own } of [{ played: main, names: mainNames }, ...played])
    for (const n of own) {
      const at = run.frames.get(n);
      if (at) seconds.set(n, at.seconds);
      // A frame's length is set to what it really takes, so only a big difference matters.
      checks.set(
        n,
        (run.checks.get(n) ?? []).filter(
          (c) =>
            !/seconds? long|lasts|planned/i.test(c.words) &&
            !(c.left && vanishes(c.words, coded.rich.get(n)?.gone)),
        ),
      );
      const want = film.scenes.flatMap((s) => s.frames).find((f) => f.plan.name === n)!.plan
        .seconds;
      if (at && (at.seconds > want * 1.6 + 1 || at.seconds < want * 0.6 - 1))
        checks.get(n)!.push({
          fix: false,
          words: `It lasts ${at.seconds.toFixed(1)} seconds, and the storyboard planned ${want}.`,
        });
      if (!at) checks.get(n)!.push({ fix: true, words: 'It is never shown.' });
    }
  const whole = new Map(
    [...seconds].map(([n, s]) => [n, Math.min(30, Math.max(1, Math.round(s)))]),
  );
  made = makeFilm(film, coded, whole);

  const choices = new Map<string, string[]>();
  for (const s of shown) {
    const scene = made.scenes.get(s.plan.name)!;
    const own = s.frames
      .filter((f) => !f.plan.after)
      .reduce((n, f) => n + (seconds.get(f.plan.name) ?? 0), 0);
    for (const v of s.plan.viewer ?? []) {
      const wrong = await tryChoice(
        made.production,
        scene,
        v,
        v.kind === 'choice' ? own + 1 : 1,
        source,
        catalogue(),
      );
      choices.set(
        `${s.plan.name}.${v.name}`,
        wrong.map((w) => `When this was tried, ${w}`),
      );
    }
  }

  // Pictures: each frame's start, middle and end.
  const pictures = new Map<string, { at: string; url: string }[]>();
  const shots: { name: string; jpeg: Buffer }[] = [];
  const browser = o.pictures ? findBrowser(o.browser) : null;
  const notes: string[] = [];
  if (o.pictures && !browser)
    notes.push(
      'There are no pictures from the film, because Edge or Chrome wasn’t found on this computer. Watch the film in StoryStage instead.',
    );
  if (browser) {
    const jobs = [{ production: made.production, played: main, names: mainNames }, ...played];
    for (const job of jobs) {
      const at = job.names
        .flatMap((n) => {
          const f = job.played.frames.get(n);
          return f
            ? (
                [
                  ['the start', Math.min(0.4, f.seconds / 4)],
                  ['the middle', f.seconds / 2],
                  ['the end', (f.fades ?? f.seconds) - 0.1],
                ] as const
              ).map(([w, t]) => ({ name: n, w, t: f.start + Math.max(0.05, t) }))
            : [];
        })
        .sort((a, b) => a.t - b.t);
      const photos = await takePhotos({
        browser,
        script: beside('film-page.js'),
        film: saveProduction(job.production),
        items,
        models,
        catalogue: catalogue(),
        at: at.map((a) => a.t),
      });
      if (photos.problem) notes.push(`Some of the film’s pictures are missing: ${photos.problem}`);
      at.forEach((a, i) => {
        const jpeg = photos.pictures.get(i);
        if (!jpeg) return;
        shots.push({ name: a.name, jpeg });
        pictures.set(a.name, [
          ...(pictures.get(a.name) ?? []),
          { at: a.w, url: `data:image/jpeg;base64,${jpeg.toString('base64')}` },
        ]);
      });
    }
  }

  const stage = o.scene ? `trial of ${o.scene}` : 'film';
  const version = nextVersion(out, plan.title, stage);
  const name = `${safeName(plan.title)} (${stage} ${version})`;
  await save(made.production, join(out, `${name}.storystage`));
  const made2 = await page(l, made.drawn, {
    stage: 'film',
    version,
    file: `${name}.storystage`,
    notes,
    models,
    extra: {
      pictures,
      seconds,
      rich: coded.rich,
      choices,
      checks: new Map([...checks].map(([n, c]) => [n, c.map((x) => x.words)])),
    },
  });
  writeFileSync(join(out, `${name}.html`), made2.html);
  say(
    `${o.scene ? `A trial of the scene ${o.scene}` : `Film ${version}`} of "${plan.title}": ${Math.round([...mainNames].reduce((n, f) => n + (seconds.get(f) ?? 0), 0))} seconds${paths.length ? ', without what follows the viewer’s choices' : ''}.`,
    `  The review page:     ${join(out, `${name}.html`)}`,
    `  The StoryStage file: ${join(out, `${name}.storystage`)}`,
  );
  if (shots.length)
    list(
      'Look at every one of these. Each row is a frame: its start, middle and end.',
      pictureSheets(shots, out, `${name} pictures`),
    );
  list(
    'How long each frame lasts, and what moves in it:',
    names.map((n) => {
      const r = coded.rich.get(n);
      const f = seconds.get(n);
      const parts = r
        ? [
            r.camera.length ? `camera: ${r.camera.join(', ')}` : 'camera still',
            r.moving.size ? `moving: ${[...r.moving].join(', ')}` : '',
            r.acting.size ? `acting: ${[...r.acting].join(', ')}` : 'nobody acts',
            r.effects.length ? `effects: ${[...new Set(r.effects)].join(', ')}` : 'no effects',
            r.sounds.length ? `sounds: ${r.sounds.join(', ')}` : 'no sounds',
          ].filter(Boolean)
        : [];
      return `${n}: ${f?.toFixed(1) ?? '?'} s. ${parts.join('; ')}`;
    }),
  );
  for (const n of notes) say(`\n${n}`);
  list('To fix:', [
    ...names.flatMap((n) =>
      (checks.get(n) ?? []).filter((c) => c.fix).map((c) => `${n}: ${c.words}`),
    ),
    ...[...choices].flatMap(([n, w]) => w.map((x) => `${n}: ${x}`)),
  ]);
  list(
    'Worth a look:',
    names.flatMap((n) =>
      (checks.get(n) ?? []).filter((c) => !c.fix).map((c) => `${n}: ${c.words}`),
    ),
  );
  if (!o.scene)
    say(
      '',
      'When it’s right, give the person the review page and the StoryStage file, and ask them to open the file in StoryStage:',
      `  1. ${APP}, then the film’s name at the top (“Untitled film” the first time), then Open a copy…, and the file.`,
      `  2. Screening room: Download the voices if it’s there, wait for it to finish, then Play, and watch it all${film.plan.kind === 'interactive' ? ', clicking everything' : ''}.`,
      '  3. When they’re happy, Export film, there too. That is their finished video: they make it, not you.',
      'If they can’t open it now, "video" makes a 720p copy to check, marked for internal review.',
    );
}

/** One frame, five pictures to every second, to see that things touch and nobody goes through anybody. */
async function closely(
  frame: string,
  job: { production: Production; played: Played },
  name: string,
  o: { items: readonly CatalogueItem[]; models: string; browser: string | null },
) {
  const f = job.played.frames.get(frame);
  if (!f) return tell(`Frame ${frame} is never shown.`);
  if (!o.browser) return tell('Pictures need Edge or Chrome, and neither was found here.');
  const at = Array.from({ length: Math.max(1, Math.floor(f.seconds * 5)) }, (_, i) => i / 5);
  const photos = await takePhotos({
    browser: o.browser,
    script: beside('film-page.js'),
    film: saveProduction(job.production),
    items: o.items,
    models: o.models,
    catalogue: catalogue(),
    at: at.map((t) => f.start + t + 0.02),
  });
  if (photos.problem) say(`Some pictures are missing: ${photos.problem}`);
  const shots = at.flatMap((_, i) => {
    const jpeg = photos.pictures.get(i);
    return jpeg ? [{ name: `${(at[i - (i % 3)] ?? 0).toFixed(1)} s`, jpeg }] : [];
  });
  if (shots.length)
    list(
      `Frame ${frame}, ${f.seconds.toFixed(1)} seconds, five pictures a second, left to right and then down:`,
      pictureSheets(shots, dirname(name), basename(name)),
    );
}

/** Three pictures to a row, six rows to a sheet. */
function pictureSheets(
  shots: readonly { name: string; jpeg: Buffer }[],
  folder: string,
  name: string,
): string[] {
  const rows = [...new Set(shots.map((s) => s.name))].map((n) => ({
    n,
    pictures: shots.filter((s) => s.name === n).map((s) => decodePicture(s.jpeg)),
  }));
  const made: string[] = [];
  for (let at = 0; at < rows.length; at += 6) {
    const some = rows.slice(at, at + 6);
    const { width: w, height: h } = some[0]!.pictures[0]!;
    const gap = 6;
    const sheet: Pixels = {
      width: 3 * w + 2 * gap,
      height: some.length * (h + gap) - gap,
      data: new Uint8Array(4 * (3 * w + 2 * gap) * (some.length * (h + gap) - gap)).fill(255),
    };
    some.forEach((r, y) =>
      r.pictures.forEach((p, x) => {
        for (let line = 0; line < p.height; line++)
          sheet.data.set(
            p.data.subarray(line * p.width * 4, (line + 1) * p.width * 4),
            4 * ((y * (h + gap) + line) * sheet.width + x * (w + gap)),
          );
      }),
    );
    const file = join(folder, `${name} ${made.length + 1}.png`);
    writeFileSync(file, encodePng(sheet));
    made.push(`${file} (from the top: ${some.map((r) => r.n).join(', ')})`);
  }
  return made;
}

function findCommand(words: string, limit: number) {
  const items = catalogue().items.filter((i) => i.section !== 'backdrops');
  const found = search(
    items.map((i) => ({
      n: i.name,
      d: i.about,
      t: `${i.themes.join(' ')} ${i.section} ${i.class}`,
      i,
    })),
    words,
    limit,
  );
  if (!found.length) return say(`Backstage has nothing for "${words}". Try other words.`);
  for (const { i } of found) {
    const more = [
      `${+i.size.height.toFixed(2)} m tall, ${+i.size.width.toFixed(2)} m wide`,
      i.class === 'Light'
        ? 'a light'
        : i.class === 'Biped'
          ? Array.isArray(i.joints)
            ? 'walks, sits, gestures'
            : 'cannot walk'
          : i.class === 'Prop'
            ? ''
            : i.class === 'Transport'
              ? 'a vehicle or boat: s.glide moves it'
              : `an animal: a ${i.class}`,
      i.faces
        ? `face: ${i.faces.join(', ')}`
        : i.section === 'cast'
          ? 'its face does not move'
          : '',
      i.class !== 'Biped' && Array.isArray(i.joints)
        ? `joints: ${i.joints.slice(0, 14).join(', ')}`
        : '',
      i.poses.length ? `drawings: ${i.poses.join(', ')}` : '',
      i.glows ? 'glows' : '',
    ].filter(Boolean);
    say(
      `${i.id}\n    ${i.name}${/^(alice)?$/.test(i.about) ? '' : `: ${i.about}`}. ${more.join('; ')}.`,
    );
  }
}

function linesCommand(path: string) {
  const { script, problem, notes } = readScript(text(path));
  if (!script) return tell(`The script can't be read: ${problem}.`);
  script.scenes.forEach((s, i) => {
    say('', `Scene ${i + 1}: ${s.heading}`);
    script.lines
      .filter((l) => l.scene === s.id)
      .forEach((l, n) =>
        say(
          `  ${n + 1}. ${l.character ? `${l.character}: ` : '(action) '}${l.text.replace(/\n/g, ' / ')}`,
        ),
      );
    for (const note of notes.filter((x) => x.scene === i)) say(`  [the viewer: ${note.words}]`);
  });
  say(
    '',
    `Object names in the film: ${[...new Set(script.lines.flatMap((l) => (l.character ? [`${l.character} is ${objectName(l.character)}`] : [])))].join('; ')}.`,
  );
}

/** Words that stand less than this far above the sound behind them are hard to make out. */
const CLEAR = 2.5;

async function videoCommand(path: string, o: Options) {
  const film = existsSync(path) ? readFileSync(path) : tell(`There's no file at ${path}.`);
  const opened = await openProduction(new Uint8Array(film));
  if (!('production' in opened) || !opened.production)
    return tell(`${basename(path)} isn't a film StoryStage can open.`);
  const p = opened.production;
  if (!p.program.types.some((t) => t.methods.some((m) => m.body.some((b) => b.kind !== 'comment'))))
    return tell(
      'This is a draft, with nothing to play yet: a video of it would only have a title and credits. Open it in StoryStage to see its Storyboard, or make the film first.',
    );
  const browser =
    findBrowser(o.browser) ??
    tell(
      'Making a review copy needs Microsoft Edge or Google Chrome. Without one, open the film in StoryStage and watch it in the Screening room.',
    );
  const speaks = p.script.some((l) => l.kind === 'dialogue');
  say(
    `Making a review copy at 720p, marked “${REVIEW_MARK}”, with StoryStage’s own Export film. The film stays on this computer.`,
  );
  const video = await makeVideo({
    browser,
    film: new Uint8Array(film),
    title: p.manifest.title,
    speaks: JSON.stringify(p.program).includes('"speakLine"'),
    say,
  });
  const inside = readMp4(video.mp4);
  // Thirty pictures a second. If StoryStage ever makes them another way, no unmarked film gets out.
  const picture = inside?.tracks.find((t) => t.kind === 'picture');
  if (!picture || video.marked < Math.floor(picture.seconds * 30) - 1)
    return tell(
      'The review copy wasn’t saved, because its pictures couldn’t all be marked. Open the film in StoryStage and watch it in the Screening room.',
    );
  const out = o.out ?? dirname(path);
  mkdirSync(out, { recursive: true });
  const name = `${basename(path).replace(/\.storystage$/i, '')}, for internal review`;
  const taken = (n: string) => existsSync(join(out, `${n}.mp4`));
  let to = name;
  for (let n = 2; taken(to); n++) to = `${name} ${n}`;
  writeFileSync(join(out, `${to}.mp4`), video.mp4);
  for (const [end, bytes] of video.captions) writeFileSync(join(out, `${to}${end}`), bytes);
  say(
    '',
    `Saved ${join(out, `${to}.mp4`)}, with its captions beside it.`,
    ...(inside ? [`  Inside: ${aboutMp4(inside)}.`] : []),
    `  StoryStage's check: ${video.check}`,
  );
  const wrong = mp4Problems(inside);
  if (inside?.tracks.some((t) => t.kind === 'sound') && video.peak < 0.01)
    wrong.push('Its soundtrack is there, and silent.');
  const unheard = (n: string) => /silent|need their voices|can’t put sound/i.test(n);
  wrong.push(...video.notes.filter(unheard));
  list(
    'What StoryStage said:',
    video.notes.filter((n) => !unheard(n)),
  );
  list('To fix:', wrong);
  if (wrong.length) process.exitCode = 1;
  const buried = video.spoken.filter((s) => s.loud < 0.01 || s.above < CLEAR);
  if (speaks)
    say(
      '',
      `${video.spoken.length - buried.length} of ${plural(video.spoken.length, 'caption')} are clearly heard.`,
    );
  list(
    'Listen to these. The sound behind them may cover them, or they may have no voice:',
    buried.map(
      (s) =>
        `${Math.floor(s.at / 60)}:${String(Math.floor(s.at % 60)).padStart(2, '0')} ${s.words}`,
    ),
  );
}

async function main() {
  const { values: v, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      out: { type: 'string' },
      models: { type: 'string' },
      browser: { type: 'string' },
      scene: { type: 'string' },
      closely: { type: 'string' },
      limit: { type: 'string' },
      size: { type: 'string' },
      'no-pictures': { type: 'boolean' },
      help: { type: 'boolean' },
    },
  });
  const [command, ...rest] = positionals;
  const need = (n: number, what: string) =>
    rest.length >= n || tell(`"${command}" needs ${what}.\n\n${HELP}`);
  const o: Options = {
    pictures: !v['no-pictures'],
    ...(v.out ? { out: resolve(native(v.out)) } : {}),
    ...(v.models ? { models: resolve(native(v.models)) } : {}),
    ...(v.browser ? { browser: native(v.browser) } : {}),
    ...(v.scene ? { scene: v.scene } : {}),
    ...(v.closely ? { closely: v.closely } : {}),
  };
  const file = (n: number) => resolve(native(rest[n]!));
  const limit = Math.min(60, Math.max(1, Number(v.limit) || 12));
  if (!command || v.help) return say(HELP);
  switch (command) {
    case 'find':
      need(1, 'words to look for');
      return findCommand(rest.join(' '), limit);
    case 'sounds': {
      need(1, 'words to look for');
      const found = search(
        catalogue().sounds.map((s) => ({
          n: s.name,
          d: s.about,
          t: `${s.themes.join(' ')} ${s.id.split('/')[1]}`,
          s,
        })),
        rest.join(' '),
        limit,
      );
      return found.length
        ? say(
            ...found.map(
              ({ s }) =>
                `${s.id}\n    ${s.name}, ${s.length.toFixed(1)} s: ${s.about || s.themes.join(', ')}`,
            ),
          )
        : say(`The shelf has nothing for "${rest.join(' ')}". Try other words.`);
    }
    case 'places':
      return say(
        `Grounds: ${GROUNDS.join(', ')}.`,
        `Skies, each also a light: ${SKIES.join(', ')}.`,
        'clearDay, cloudy, sunset and night are skies with a picture. "room" as the ground makes a room, with walls.',
      );
    case 'lines':
      need(1, 'a Fountain file');
      return linesCommand(file(0));
    case 'storyboard':
      need(1, 'film.json');
      return storyboardCommand(file(0), o);
    case 'approve':
      need(2, 'film.json, and the review the person sent back, saved as a text file');
      return approveCommand(file(0), file(1));
    case 'film':
      need(2, 'film.json and the film’s code');
      return filmCommand(file(0), file(1), o);
    case 'video':
      need(1, 'a StoryStage film');
      if (v.size && v.size !== '720p' && v.size !== '1080p')
        return tell(
          '--size is 720p or 1080p. 4K films are made in the StoryStage app for Windows.',
        );
      if (v.size && v.size !== '720p')
        tell(
          `The kit’s video is a 720p review copy. For ${v.size}, the person opens the film in StoryStage and uses Export film in the Screening room.`,
        );
      return videoCommand(file(0), o);
    case 'check-video': {
      need(1, 'an MP4');
      const film = readMp4(
        existsSync(file(0)) ? readFileSync(file(0)) : tell(`There's no file at ${file(0)}.`),
      );
      if (film) say(`${basename(file(0))}: ${aboutMp4(film)}.`);
      const wrong = mp4Problems(film);
      if (!wrong.length) return say('Its picture and sound will play everywhere.');
      list('To fix:', wrong);
      process.exitCode = 1;
      return;
    }
    default:
      return tell(`There's no "${command}".\n\n${HELP}`);
  }
}

main().then(
  () => process.exit(process.exitCode ?? 0),
  (e: unknown) => {
    console.error(
      e instanceof Told
        ? e.message
        : e instanceof Error
          ? process.env.DEBUG
            ? e.stack
            : e.message
          : String(e),
    );
    process.exit(1);
  },
);
