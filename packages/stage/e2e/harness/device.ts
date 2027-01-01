/**
 * The real stage on a reference device (#6), for what only the device can say:
 * - 5.6: how many of Backstage's heaviest people (MakeHuman's, about 20,000 triangles each) hold
 *   30 frames a second at each quality, which sets the budget per device;
 * - 5.8: what the stage's own work costs a frame, walking, looking and waving, and what working
 *   out the walks and a crossfade cost;
 * - decision 0051: what view and occlusion events would cost a frame;
 * - spec 21, section 9: what each of the stage's effects costs, on its own button;
 * - why a device lost its graphics at 16 people (the reference iPad, 1 Jan 2027): those people by
 *   themselves, and one person on a new stage many times over, each on WebGPU and on WebGL 2; and
 *   every scene on WebGL 2;
 * - whether going between the studio's views wears a device out: 20 visits there and back.
 *
 * The models are from the Backstage commit `backstage.lock.json` pins, so every device draws the
 * same files. The runs are `stageHarness`'s, which the end-to-end test also uses.
 */
import lock from '../../../../backstage.lock.json';
import './harness.ts';

/**
 * The published page has the models beside it, copied from the pinned commit when the site is
 * built (`.github/workflows/spike-pages.yml`), so it loads nothing from elsewhere. `?models=` points
 * a local run somewhere else, such as that commit on GitHub.
 */
const BASE = new URLSearchParams(location.search).get('models') ?? './backstage/';
const PERSON = `${BASE}makehuman/Biped/p01.glb`;
const KNIGHT = `${BASE}kaykit/Biped/knight.glb`;
const SUN = `${BASE}solar-system/Prop/sun.glb`;
const DRAGONFLAME = `${BASE}polypizza/Prop/dragonflame.glb`;
/** About what a full scene of a starter film holds, each with pictures of its own. */
const CAST = [
  ...['p01', 'p02', 'p05', 'p09', 'p14'].map((p) => `makehuman/Biped/${p}`),
  ...['boulder', 'fallen-log', 'flat-stone', 'garden-gnome', 'fern'].map(
    (thing) => `polyhaven/Prop/${thing}`,
  ),
].map((id) => ({
  url: `${BASE}${id}.glb`,
  class: id.includes('/Biped/') ? ('Biped' as const) : ('Prop' as const),
}));
/**
 * The size the studio draws at on the reference Chromebook's 1536 by 960 screen, at its largest:
 * the Screening room (measured in the built studio, 23 Dec 2026). The Production stage's scene
 * view is about 500 by 280 there.
 */
const SIZE = [938, 528] as const;
/** The commit this page was built from (`vite.config.ts`). */
declare const STAGE_COMMIT: string;
/** Seconds each scene is measured frame by frame, then played live. */
const MEASURED = 2;
const LIVE = 4;

interface EffectScene {
  people?: number;
  item?: { url: string; glows: boolean };
  shadows?: boolean;
  lights?: number;
  splashes?: number;
  snow?: number;
  looks?: 'colours' | 'focus';
  set?: { url: string; count: number };
  roofs?: boolean;
}

/** `auto` is the studio's own choice. */
type Renderer = 'auto' | 'webgpu' | 'webgl2';

interface Harness {
  characterCost(
    count: number,
    seconds: number,
    url: string,
    renderer: Renderer,
    quality: 'low' | 'standard',
    live: number,
    size: readonly [number, number],
  ): Promise<unknown>;
  effectCost(
    scene: EffectScene,
    quality: 'low' | 'standard',
    size: readonly [number, number],
    frames: number,
    live: number,
    url: string,
  ): Promise<unknown>;
  eventCost(objects: number): unknown;
  visit(
    cast: typeof CAST,
    play: number,
    renderer: Renderer,
    size: readonly [number, number],
  ): Promise<unknown>;
}
const harness = () => (window as unknown as { stageHarness: Harness }).stageHarness;

interface Run {
  name: string;
  run: () => Promise<unknown> | unknown;
}

const people = (counts: readonly number[], renderer: Renderer): Run[] =>
  counts.flatMap((count) =>
    (['low', 'standard'] as const).map((quality) => ({
      name: `${count} ${count === 1 ? 'person' : 'people'}, ${quality}`,
      run: () => harness().characterCost(count, MEASURED, PERSON, renderer, quality, LIVE, SIZE),
    })),
  );
const characters = (renderer: Renderer): Run[] => [
  ...people([1, 4, 8, 12, 16], renderer),
  {
    name: '8 knights, standard',
    run: () => harness().characterCost(8, MEASURED, KNIGHT, renderer, 'standard', LIVE, SIZE),
  },
  { name: 'view and occlusion events, 30 objects', run: () => harness().eventCost(30) },
];
/** The studio makes a new stage each time a learner opens one of its views: this many here. */
const STAGES = 30;
const again = (renderer: Renderer): Run[] =>
  Array.from({ length: STAGES }, (_, i) => ({
    name: `new stage ${i + 1}, 1 person, standard`,
    run: () => harness().characterCost(1, 0.2, PERSON, renderer, 'standard', 0.5, SIZE),
  }));

/** A learner going from the Production stage to the Screening room, playing a little, and back. */
const visits = (renderer: Renderer): Run[] =>
  Array.from({ length: 20 }, (_, i) => ({
    name: `visit ${i + 1}`,
    run: () => harness().visit(CAST, 3, renderer, SIZE),
  }));

/** Splashes with about 500 drops in the air, and with enough to fill what heavy snow leaves. */
const SPLASHES = 3;
const MANY_SPLASHES = 8;
const flame = (glows: boolean) => ({ url: DRAGONFLAME, glows });
/** Ten things of 5,744 triangles each, for a heavy set. */
const SET = { url: DRAGONFLAME, count: 10 };
/** Each effect beside the same scene without it. */
const EFFECT_SCENES: [name: string, scene: EffectScene, low?: boolean][] = [
  ['the Sun, no glow', { item: { url: SUN, glows: false } }],
  ['the Sun, glowing', { item: { url: SUN, glows: true } }],
  ['the Dragonflame, no glow', { item: flame(false) }],
  ['the Dragonflame, glowing', { item: flame(true) }],
  ['1 person, no shadows', { people: 1 }, true],
  ['1 person, shadows', { people: 1, shadows: true }],
  ['5 people, no shadows', { people: 5 }],
  ['5 people, shadows', { people: 5, shadows: true }],
  ['10 people, no shadows', { people: 10 }, true],
  ['10 people, shadows', { people: 10, shadows: true }, true],
  ['10 people and the Dragonflame, no glow', { people: 10, item: flame(false) }],
  ['10 people and the Dragonflame, glowing', { people: 10, item: flame(true) }, true],
  ['1 person, about 500 particles', { people: 1, splashes: SPLASHES }],
  [
    '1 person, about 1,700 particles, snow included',
    { people: 1, splashes: MANY_SPLASHES, snow: 1 },
    true,
  ],
  ['5 people, 1 light', { people: 5, lights: 1 }],
  ['5 people, 2 lights', { people: 5, lights: 2 }],
  ['5 people, 3 lights', { people: 5, lights: 3 }],
  ['10 people, shadows, 3 lights', { people: 10, shadows: true, lights: 3 }, true],
  ['5 people, sepia and dark corners', { people: 5, looks: 'colours' }, true],
  ['5 people, sepia, dark corners and focus blur', { people: 5, looks: 'focus' }, true],
  [
    '10 people, the Dragonflame glowing, shadows and about 1,700 particles',
    { people: 10, item: flame(true), shadows: true, splashes: MANY_SPLASHES, snow: 1 },
    true,
  ],
  [
    '10 people, the Dragonflame glowing, shadows, 3 lights and about 1,700 particles',
    { people: 10, item: flame(true), shadows: true, lights: 3, splashes: MANY_SPLASHES, snow: 1 },
    true,
  ],
  [
    'everything: those, sepia, dark corners and focus blur',
    {
      people: 10,
      item: flame(true),
      shadows: true,
      lights: 3,
      splashes: MANY_SPLASHES,
      snow: 1,
      looks: 'focus',
    },
    true,
  ],
  ['a set of 10, snow falling through', { people: 1, set: SET, snow: 1, roofs: false }, true],
  ['a set of 10, snow stopping at roofs', { people: 1, set: SET, snow: 1 }, true],
  [
    'everything, and a set of 10, snow falling through',
    {
      people: 10,
      item: flame(true),
      shadows: true,
      lights: 3,
      splashes: MANY_SPLASHES,
      snow: 1,
      looks: 'focus',
      set: SET,
      roofs: false,
    },
    true,
  ],
  [
    'everything, and a set of 10, snow stopping at roofs',
    {
      people: 10,
      item: flame(true),
      shadows: true,
      lights: 3,
      splashes: MANY_SPLASHES,
      snow: 1,
      looks: 'focus',
      set: SET,
    },
    true,
  ],
];
const EFFECTS: Run[] = (['standard', 'low'] as const).flatMap((quality) =>
  EFFECT_SCENES.filter(([, , low]) => quality === 'standard' || low).map(([name, scene]) => ({
    name: `${name}, ${quality}`,
    run: () => harness().effectCost(scene, quality, SIZE, 45, 2, PERSON),
  })),
);

const $ = (id: string) => document.getElementById(id)!;
const status = $('status');
const results = $('results');
const copy = $('copy') as HTMLButtonElement;
const RUNS: [button: string, page: string, list: readonly Run[]][] = [
  ['run', 'characters (5.6, 5.8)', characters('auto')],
  ['effects', 'effects (spec 21, section 9)', EFFECTS],
  ['again', 'a new stage again and again', again('webgpu')],
  ['againWebgl', 'a new stage again and again on WebGL 2', again('webgl2')],
  ['sixteen', '16 people by themselves', people([16], 'webgpu')],
  ['sixteenWebgl', '16 people by themselves on WebGL 2', people([16], 'webgl2')],
  ['webgl', 'characters on WebGL 2', characters('webgl2')],
  ['visits', 'twenty visits on WebGL 2', visits('webgl2')],
];
const buttons = RUNS.map(([id]) => $(id) as HTMLButtonElement);

/** What the browser says as a WebGPU device goes, except one the stage let go of itself. */
const gone: { at: string; reason: string; message: string }[] = [];
interface Device {
  readonly lost: Promise<{ readonly reason: string; readonly message: string }>;
}
const { GPUAdapter: Adapter } = globalThis as unknown as {
  GPUAdapter?: { prototype: { requestDevice(...asked: unknown[]): Promise<Device> } };
};
let doing = '';
if (Adapter) {
  const request = Adapter.prototype.requestDevice;
  Adapter.prototype.requestDevice = async function (...asked) {
    const device = await request.apply(this, asked);
    void device.lost.then(({ reason, message }) => {
      if (reason !== 'destroyed') gone.push({ at: doing, reason, message });
    });
    return device;
  };
}

/**
 * The step a run is on and its results so far, kept in this browser only, in case the page itself is
 * stopped part-way: the next time it opens, they can be copied.
 */
const STEP = 'storystage-device-step';
const SO_FAR = 'storystage-device-so-far';
const stopped = localStorage.getItem(STEP);
if (stopped) {
  status.textContent = `Last time, the page stopped at: ${stopped}. Copy the results into a chat with S3.`;
  results.textContent = `The page stopped at: ${stopped}\n${localStorage.getItem(SO_FAR) ?? ''}`;
  copy.disabled = false;
}

async function measure(page: string, list: readonly Run[]) {
  for (const button of buttons) button.disabled = true;
  copy.disabled = true;
  // Only the step and the picture: a browser does less for a picture it isn't showing.
  document.body.classList.add('running');
  scrollTo(0, 0);
  const runs: Record<string, unknown> = {};
  const failed: string[] = [];
  let lost = false;
  const report = {
    page,
    when: new Date().toISOString(),
    build: STAGE_COMMIT,
    browser: navigator.userAgent,
    pixelRatio: devicePixelRatio,
    screen: `${screen.width}x${screen.height}`,
    drawnAt: `${SIZE[0]}x${SIZE[1]}`,
    cores: navigator.hardwareConcurrency,
    backstage: lock.commit.slice(0, 7),
    failed,
    gone,
    runs,
  };
  for (const [i, { name, run }] of list.entries()) {
    const step = `${i + 1} of ${list.length}: ${name}`;
    status.textContent = `${step}…`;
    localStorage.setItem(STEP, step);
    localStorage.setItem(SO_FAR, JSON.stringify(report, null, 1));
    doing = step;
    try {
      runs[name] = await run();
    } catch (e) {
      runs[name] = { failed: String(e) };
      failed.push(step);
      // What follows would be drawn with whatever the browser has left, so it says nothing.
      lost = e instanceof Error && e.name === 'GraphicsLost';
    }
    results.textContent = JSON.stringify(report, null, 1);
    if (lost) break;
  }
  localStorage.removeItem(STEP);
  localStorage.removeItem(SO_FAR);
  document.body.classList.remove('running');
  const which = failed.length > 0 ? ` These steps failed: ${failed.join('; ')}.` : '';
  const stop = lost
    ? ' It stopped there, as the graphics had gone. Reload before another run.'
    : '';
  status.textContent = `Done.${which}${stop} Copy the results into a chat with S3.`;
  for (const button of buttons) button.disabled = false;
  copy.disabled = false;
}

for (const [id, page, list] of RUNS) $(id).addEventListener('click', () => measure(page, list));

copy.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(results.textContent ?? '');
    status.textContent = 'Copied.';
  } catch {
    // Without the clipboard, select the text so it can be copied by hand.
    getSelection()?.selectAllChildren(results);
    status.textContent = 'Selected: copy it with the menu.';
  }
});
