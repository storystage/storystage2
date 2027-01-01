/**
 * WP5a end to end, on Chromium with software rendering: the offscreen render is deterministic
 * (WP5's done-when), the picture is the right way round, and live input works. Frame rate on the
 * reference devices is an owner check (`tests/scenes/README.md`).
 */
import { expect, test, type Page } from '@playwright/test';

const URL = 'http://localhost:4181/';

async function open(page: Page) {
  const problems: string[] = [];
  page.on('pageerror', (e) => problems.push(String(e)));
  await page.goto(URL);
  await expect(page).toHaveTitle('Stage harness ready');
  return problems;
}

/** Calls a function on `window.stageHarness`. */
function call<T>(page: Page, name: string, ...args: unknown[]): Promise<T> {
  return page.evaluate(
    ([name, args]) => {
      type Calls = Record<string, (...args: unknown[]) => unknown>;
      const { stageHarness } = window as unknown as { stageHarness: Calls };
      return stageHarness[name as string]!(...(args as unknown[]));
    },
    [name, args] as const,
  ) as Promise<T>;
}

interface Determinism {
  frames: number;
  distinctFrames: number;
  pixelsIdentical: boolean;
  firstDifferentFrame: number;
  statesIdentical: boolean;
  rewindIdentical: boolean;
}

for (const scene of ['grass-cast', 'snow-fog', 'room-camera', 'fade-out', 'shots']) {
  test(`renders ${scene} the same twice, frame for frame`, async ({ page }) => {
    test.setTimeout(120_000);
    const problems = await open(page);
    const r = await call<Determinism>(page, 'determinism', scene);
    console.log(scene, JSON.stringify(r));
    expect(r.pixelsIdentical).toBe(true);
    expect(r.statesIdentical).toBe(true);
    expect(r.rewindIdentical).toBe(true);
    expect(r.frames).toBe(20);
    // The scene really moves: a test of 20 identical frames would prove nothing.
    expect(r.distinctFrames).toBeGreaterThan(10);
    expect(problems).toEqual([]);
  });
}

test('puts +X on the left of the picture, the right way up', async ({ page }) => {
  await open(page);
  const r = await call<{ count: number; meanX: number; meanY: number; width: number }>(
    page,
    'direction',
  );
  expect(r.count).toBeGreaterThan(100);
  expect(r.meanX).toBeLessThan(r.width / 2);
  // A block standing on nothing, with the camera level with its middle.
  expect(r.meanY).toBeGreaterThan(100);
});

test("shows every template's sky", async ({ page }) => {
  test.setTimeout(120_000);
  await open(page);
  const skies = await call<{ id: string; got: number[]; want: number[] }[]>(page, 'skies');
  expect(skies).toHaveLength(19);
  for (const { id, got, want } of skies)
    got.forEach((value, i) => expect(Math.abs(value - want[i]!), id).toBeLessThanOrEqual(2));
});

// Each of these was wrong once while every other test passed: they look at what was drawn.
test('draws a glTF model that faces the camera', async ({ page }) => {
  await open(page);
  // The robot is 16 m from the camera, so 44 pixels to the metre: 2 m left, and 1 m tall here.
  const [r, g, b] = await call<number[]>(page, 'sample', 'grass-cast', 0, 232, 224);
  expect(r).toBeLessThan(110);
  expect(b).toBeGreaterThan(r!);
  expect(b).toBeGreaterThanOrEqual(g!);
});

test("gives a room a floor, not the walls' colour", async ({ page }) => {
  await open(page);
  const [r, g] = await call<number[]>(page, 'sample', 'room-camera', 0, 600, 340);
  expect(g).toBeLessThan(r! * 0.8);
});

test('shows a ground in the colour its table says', async ({ page }) => {
  await open(page);
  const got = await call<number[]>(page, 'sample', 'grass', 0, 320, 340);
  [0x5f, 0x9e, 0x3a].forEach((want, i) => expect(Math.abs(got[i]! - want)).toBeLessThan(8));
});

test('labels a stand-in, so a learner can tell what it stands for', async ({ page }) => {
  await open(page);
  // The label's letters. An export's frame is smoothed by averaging (renderFrame), so fewer of
  // their pixels are fully dark than when it wasn't: 92 here, against none without a label.
  expect(await call<number>(page, 'darkPixels', 'room-camera', 3)).toBeGreaterThan(60);
});

test('labels a stand-in in a picture too (5.7)', async ({ page }) => {
  await open(page);
  // A picture drawn on a stage that hasn't drawn a frame left the label where it was made.
  expect(await call<number>(page, 'darkPixels', 'room-camera', 3, true)).toBeGreaterThan(60);
});

interface Rows {
  mean: number[];
  range: number;
  missing: { kind: string; id?: string }[];
}

test('tiles a ground texture from Backstage, matching the flat colour (spec 17 §2)', async ({
  page,
}) => {
  await open(page);
  const r = await call<Record<'plain' | 'own' | 'check' | 'broken', Rows>>(page, 'groundTextures');
  console.log(JSON.stringify(r));
  // A texture of the ground's own colour looks as the flat ground does.
  r.own.mean.forEach((c, i) => expect(Math.abs(c - r.plain.mean[i]!)).toBeLessThan(6));
  // A check shows, tiled: dark and light near the camera, where the flat ground is even.
  expect(r.plain.range).toBeLessThan(20);
  expect(r.check.range).toBeGreaterThan(120);
  // No item is normal; an item that can't be read falls back to the colour, and is reported.
  expect(r.plain.missing).toEqual([]);
  expect(r.own.missing).toEqual([]);
  r.broken.mean.forEach((c, i) => expect(Math.abs(c - r.plain.mean[i]!)).toBeLessThan(3));
  expect(r.broken.missing).toEqual([{ kind: 'backdrop', id: 'storystage/Ground/grass' }]);
});

test('draws a picture sky around the camera, the right way round, and tints it (spec 17 §2)', async ({
  page,
}) => {
  await open(page);
  const r = await call<{
    middleAbove: number[];
    middleBelow: number[];
    left: number[];
    right: number[];
    tinted: number[];
    missing: unknown[];
    without: { colour: number[]; missing: unknown[] };
  }>(page, 'pictureSky');
  console.log(JSON.stringify(r));
  // The picture's middle faces +Z, where the camera looks: red, bright above and dim below.
  const [red, , blue] = r.middleAbove;
  expect(red).toBeGreaterThan(220);
  expect(blue).toBeLessThan(30);
  expect(r.middleBelow[0]).toBeGreaterThan(70);
  expect(r.middleBelow[0]).toBeLessThan(140);
  // +X is on the picture's left (blue there), -X on its right (green).
  expect(r.left[2]).toBeGreaterThan(200);
  expect(r.right[1]).toBeGreaterThan(200);
  // Half its own atmosphere colour halves it.
  expect(Math.abs(r.tinted[0]! - red! / 2)).toBeLessThan(12);
  expect(r.missing).toEqual([]);
  // With no item, its atmosphere colour, reported.
  expect(Math.abs(r.without.colour[0]! - 0xae)).toBeLessThan(4);
  expect(r.without.missing).toEqual([{ kind: 'backdrop', id: 'storystage/Sky/clearDay' }]);
});

test('fades the whole picture to black, the sky included', async ({ page }) => {
  await open(page);
  const sky = (t: number) => call<number[]>(page, 'sample', 'fade-out', t, 320, 20);
  const ground = (t: number) => call<number[]>(page, 'sample', 'fade-out', t, 320, 340);
  expect(Math.max(...(await sky(0)))).toBeGreaterThan(150);
  const half = Math.max(...(await sky(2)));
  expect(half).toBeGreaterThan(20);
  expect(half).toBeLessThan(150);
  expect(Math.max(...(await sky(3)))).toBeLessThanOrEqual(2);
  expect(Math.max(...(await ground(3)))).toBeLessThanOrEqual(2);
});

test('fills more of the picture with its subject, the closer the shot', async ({ page }) => {
  await open(page);
  const share = (t: number) => call<number>(page, 'subjectShare', 'shots', t);
  const [wide, medium, closeUp] = [await share(0.9), await share(1.9), await share(2.9)];
  console.log(JSON.stringify({ wide, medium, closeUp }));
  expect(wide).toBeGreaterThan(0.02);
  expect(medium).toBeGreaterThan(wide * 2);
  expect(closeUp).toBeGreaterThan(medium);
});

interface Rendering {
  renderer: string;
  gpu: boolean;
  width: number;
  height: number;
  lit: number;
}

test('draws with WebGPU where the browser has it, and WebGL2 otherwise', async ({ page }) => {
  const problems = await open(page);
  const r = await call<Rendering>(page, 'rendering', 'auto', 'standard');
  console.log(JSON.stringify(r));
  // Which one this browser gives is its own business; what matters is a picture either way.
  expect(r.renderer).toBe(r.gpu ? r.renderer : 'webgl2');
  expect(['webgpu', 'webgl2']).toContain(r.renderer);
  expect(r.width).toBe(640);
  expect(r.lit).toBeGreaterThan(0.5);
  expect(problems).toEqual([]);
});

test('draws at two thirds of the size at low quality, for the reference devices', async ({
  page,
}) => {
  await open(page);
  const low = await call<Rendering>(page, 'rendering', 'webgl2', 'low');
  // Whole pixels, rounded down.
  expect(low.width).toBe(Math.floor(640 / 1.5));
  expect(low.height).toBe(Math.floor(360 / 1.5));
  expect(low.lit).toBeGreaterThan(0.5);
});

test('takes a picture of another moment without moving the scene (5.7)', async ({ page }) => {
  const problems = await open(page);
  const r = await call<{ time: number; differ: number; top: number[]; bottom: number[] }>(
    page,
    'pictureCheck',
  );
  console.log(JSON.stringify(r));
  expect(r.time).toBe(500_000);
  // The same moment drawn twice: only the smoothing at edges may differ.
  expect(r.differ).toBeLessThan(0.02);
  // The right way up: the grass template's sky above and its ground below.
  expect(r.top[2]).toBeGreaterThan(200);
  expect(r.bottom[1]).toBeGreaterThan(r.bottom[2]!);
  expect(problems).toEqual([]);
});

for (const renderer of ['webgl2', 'auto'] as const)
  test(`draws a character's joints as they are at the picture's moment, ${renderer} (5.7)`, async ({
    page,
  }) => {
    const problems = await open(page);
    const r = await call<{
      renderer: string;
      frames: number;
      fresh: number;
      turned: number;
      still: number;
    }>(page, 'jointPictureCheck', renderer);
    // `auto` is WebGPU where the browser has it, and WebGL2 where it hasn't: the log says which.
    console.log(JSON.stringify(r));
    // The turned body changes enough of the picture to tell the two moments apart.
    expect(r.frames).toBeGreaterThan(0.005);
    // Before any frame, and after a frame of the other moment, the picture matches its own
    // moment's frame: it doesn't keep the pose the last frame drew (S1, 22 Dec 2026).
    for (const differ of [r.fresh, r.turned, r.still]) expect(differ).toBeLessThan(r.frames / 4);
    expect(problems).toEqual([]);
  });

for (const renderer of ['webgl2', 'auto'] as const)
  test(`glows round a marked item only, alike in every picture, ${renderer} (26.2)`, async ({
    page,
  }) => {
    const problems = await open(page);
    interface Spread {
      share: number;
      wide: number;
      tall: number;
    }
    const r = await call<{
      renderer: string;
      frame: Spread;
      picture: number;
      small: Spread;
      long: Spread;
      hidden: number;
      black: number;
    }>(page, 'glowCheck', renderer);
    console.log(JSON.stringify(r));
    // It glows, though its light comes from a picture, and round about, not over everything.
    expect(r.frame.share).toBeGreaterThan(0.01);
    expect(r.frame.tall).toBeLessThan(0.6);
    // A picture shows what the frame does.
    expect(r.picture).toBeLessThan(0.001);
    // The halo is round, and the same share of the height, whatever the picture's size or shape.
    for (const s of [r.frame, r.small, r.long]) {
      expect(Math.abs(s.wide - s.tall)).toBeLessThan(0.05);
      expect(Math.abs(s.tall - r.frame.tall)).toBeLessThan(0.05);
    }
    // It doesn't shine through a wall, or through a fade to black.
    expect(r.hidden).toBe(0);
    expect(r.black).toBe(0);
    expect(problems).toEqual([]);
  });

for (const renderer of ['webgl2', 'auto'] as const)
  test(`everything casts a shadow, alike in every picture, ${renderer} (26.3)`, async ({
    page,
  }) => {
    const problems = await open(page);
    interface Shade {
      dark: number;
      by: number;
      most: number;
    }
    const r = await call<{
      used: string;
      lights: number;
      on: Shade;
      away: number;
      picture: number;
      leaving: number;
      half: Shade;
      hidden: number;
      empty: number;
      low: Shade;
      lowUp: Shade;
      lowHigher: Shade;
    }>(page, 'shadowCheck', renderer);
    console.log(JSON.stringify(r));
    // It's there to see, and a shadow, not the whole picture darkened.
    expect(r.on.dark).toBeGreaterThan(0.005);
    expect(r.on.dark).toBeLessThan(0.2);
    // It takes no light's place: WebGPU has room for eight, and three are for placed lights.
    expect(r.lights).toBe(5);
    // The same frame after going away and back, in a picture, and as a crossfade begins.
    for (const differ of [r.away, r.picture, r.leaving]) expect(differ).toBeLessThanOrEqual(3);
    // A half-faded thing's shadow is about half as dark, and one that can't be seen has none.
    expect(r.half.by / r.on.by).toBeGreaterThan(0.35);
    expect(r.half.by / r.on.by).toBeLessThan(0.65);
    expect(r.hidden).toBe(0);
    expect(r.empty).toBe(0);
    // At low quality, a soft patch, smaller and fainter the higher its object is.
    expect(r.low.dark).toBeGreaterThan(0.002);
    expect(r.lowHigher.dark).toBeGreaterThan(0);
    expect(r.lowHigher.dark).toBeLessThan(r.lowUp.dark);
    expect(r.lowHigher.most).toBeLessThan(r.lowUp.most);
    expect(problems).toEqual([]);
  });

test('lights a scene with placed lights, alike in every picture and on both renderers (26.5)', async ({
  page,
}) => {
  test.setTimeout(90_000);
  const problems = await open(page);
  interface Lit {
    used: string;
    missing: number;
    lit: number;
    low: number;
    first: number;
    off: number;
    fourth: number;
    picture: number;
    away: number;
    leaving: number;
  }
  const r = await call<{ webgl2: Lit; auto: Lit; apart: number }>(page, 'lampCheck');
  console.log(JSON.stringify(r));
  for (const on of [r.webgl2, r.auto]) {
    // Light where the lights are, and not all over.
    for (const share of [on.lit, on.low]) {
      expect(share).toBeGreaterThan(0.1);
      expect(share).toBeLessThan(0.9);
    }
    // At brightness 0, and past the first three, there's none.
    expect(on.off).toBeLessThanOrEqual(1);
    expect(on.fourth).toBeLessThanOrEqual(1);
    // The same frame in a picture, after going away and back, and as a crossfade begins.
    for (const differ of [on.picture, on.away, on.leaving]) expect(differ).toBeLessThanOrEqual(3);
    expect(on.first).toBeLessThanOrEqual(1);
    expect(on.missing).toBe(0);
  }
  expect(r.apart).toBeLessThanOrEqual(12);
  expect(problems).toEqual([]);
});

test('draws effects and weather, alike in every picture and on both renderers (26.4)', async ({
  page,
}) => {
  test.setTimeout(90_000);
  const problems = await open(page);
  interface Apart {
    many: number;
    mean: number;
    most: number;
  }
  const r = await call<{
    all: {
      used: string;
      smoke: Apart;
      rain: Apart;
      cleared: number;
      away: number;
      picture: number;
      leaving: number;
      low: Apart;
      room: number[];
    }[];
    agree: Apart;
  }>(page, 'particleCheck');
  console.log(JSON.stringify(r));
  for (const on of r.all) {
    // A puff in the middle, and rain all over, neither of them hiding the picture.
    expect(on.smoke.many).toBeGreaterThan(0.03);
    expect(on.smoke.many).toBeLessThan(0.5);
    expect(on.rain.many).toBeGreaterThan(0.01);
    expect(on.rain.many).toBeLessThan(0.3);
    expect(on.low.many).toBeGreaterThan(0.03);
    // Weather that has cleared leaves nothing behind.
    expect(on.cleared).toBe(0);
    expect(on.room).toEqual([0, 0, 0]);
    // The same after going away and back, in a picture, and as a crossfade begins.
    expect(on.away).toBe(0);
    for (const differ of [on.picture, on.leaving]) expect(differ).toBeLessThanOrEqual(4);
  }
  expect(r.agree.mean).toBeLessThan(1);
  expect(problems).toEqual([]);
});

test('stops rain at what is over it, moving or still (#1242)', async ({ page }) => {
  test.setTimeout(90_000);
  const problems = await open(page);
  const r = await call<{
    all: {
      used: string;
      through: number;
      stopped: number;
      gone: number;
      away: number;
      picture: number;
      low: { through: number; stopped: number };
    }[];
    agree: number;
  }>(page, 'roofCheck');
  console.log(JSON.stringify(r));
  for (const on of r.all) {
    // Dry close to, under the roof, with the rain beyond it still there.
    for (const { through, stopped } of [on, on.low]) {
      expect(stopped).toBeGreaterThan(0);
      expect(stopped).toBeLessThan(through * 0.7);
    }
    // Once the roof has slid away, it's as if there never was one.
    expect(on.gone).toBe(0);
    expect(on.away).toBe(0);
    expect(on.picture).toBeLessThanOrEqual(4);
  }
  expect(r.agree).toBeLessThan(640 * 360 * 0.001);
  expect(problems).toEqual([]);
});

test('draws camera looks, each scene with its own, alike in every picture and on both renderers (26.6)', async ({
  page,
}) => {
  test.setTimeout(90_000);
  const problems = await open(page);
  interface Looks {
    used: string;
    colours: { none: number; grey: number };
    corners: { corner: number; middle: number };
    flare: number;
    focus: { near: number; far: number };
    black: number;
    ended: number;
    picture: number;
    away: number;
    leaving: number;
    mixed: number;
    low: { flare: number; grey: number; near: number };
  }
  const r = await call<{ webgl2: Looks; auto: Looks; apart: number }>(page, 'lookCheck');
  console.log(JSON.stringify(r));
  for (const on of [r.webgl2, r.auto]) {
    // Black and white has no colour left, sky and all.
    expect(on.colours.none).toBeGreaterThan(50);
    expect(on.colours.grey).toBeLessThanOrEqual(2);
    // Dark in the corners and not in the middle, and light in the flare's corner.
    expect(on.corners.corner).toBeLessThan(0.6);
    expect(on.corners.middle).toBeGreaterThan(0.98);
    expect(on.flare).toBeGreaterThan(20);
    // The crate in focus is as crisp as it was, and the near one isn't.
    expect(on.focus.far).toBeGreaterThan(0.95);
    expect(on.focus.near).toBeLessThan(0.7);
    // A scene faded to black is black, flare and all.
    expect(on.black).toBe(0);
    // Once every look has ended, the picture is as it was.
    expect(on.ended).toBeLessThanOrEqual(1);
    // The same after going away and back, in a picture, and as a crossfade begins.
    for (const differ of [on.picture, on.away, on.leaving]) expect(differ).toBeLessThanOrEqual(3);
    // In a crossfade each scene keeps its own look.
    expect(on.mixed).toBeLessThanOrEqual(3);
    // At low there's no flare; the colours stay, and so does some blur.
    expect(on.low.flare).toBeLessThanOrEqual(1);
    expect(on.low.grey).toBeLessThanOrEqual(2);
    expect(on.low.near).toBeLessThan(0.8);
  }
  expect(r.apart).toBeLessThanOrEqual(12);
  expect(problems).toEqual([]);
});

test('keeps small bright things steady in the focus blur of a 4K export (26.6)', async ({
  page,
}) => {
  const problems = await open(page);
  for (const renderer of ['webgl2', 'auto']) {
    const r = await call<{ used: string; mean: number; changes: number }>(
      page,
      'tallBlurCheck',
      renderer,
    );
    console.log(JSON.stringify(r));
    expect(r.mean).toBeGreaterThan(0);
    // At most 0.15; with only four reads it was about 2, as the bar came and went.
    expect(r.changes).toBeLessThan(0.3);
  }
  expect(problems).toEqual([]);
});

test('measures what particles cost each frame (26.4)', async ({ page }) => {
  await open(page);
  const r = await call<Record<'none' | 'some' | 'full' | 'again', number>>(
    page,
    'particleCost',
    60,
  );
  // This run is only a check that it works: the numbers that count are the reference devices'.
  console.log(JSON.stringify(r));
  for (const ms of [r.none, r.some, r.full]) expect(ms).toBeGreaterThan(0);
});

test('measures what the stage’s effects cost each frame (spec 21, section 9)', async ({ page }) => {
  const problems = await open(page);
  interface Cost {
    frame: number;
    cpu: number;
    fps: number;
    particles?: number;
    lights?: number;
  }
  const cost = (scene: object) =>
    call<Cost>(page, 'effectCost', scene, 'standard', [320, 180], 10, 0.5);
  const plain = await cost({ people: 2 });
  const full = await cost({
    people: 2,
    shadows: true,
    lights: 3,
    splashes: 3,
    snow: 1,
    looks: 'focus',
  });
  // This run is only a check that it works: the numbers that count are the reference devices'.
  console.log(JSON.stringify([plain, full]));
  for (const { frame, cpu, fps } of [plain, full]) {
    expect(frame).toBeGreaterThan(0);
    expect(cpu).toBeGreaterThan(0);
    expect(fps).toBeGreaterThan(0);
  }
  expect(plain.particles).toBeUndefined();
  expect(full.lights).toBe(3);
  // The scene's most, or near it.
  expect(full.particles).toBeGreaterThan(1500);
  expect(full.particles).toBeLessThanOrEqual(2000);
  expect(problems).toEqual([]);
});

test('measures what view and occlusion events would cost (decision 0051)', async ({ page }) => {
  await open(page);
  const r = await call<{ objects: number; pairs: number; view: number; occlusion: number }>(
    page,
    'eventCost',
    30,
  );
  // This run is only a check that it works: the numbers that count are the reference devices'.
  console.log(JSON.stringify(r));
  expect(r.pairs).toBe(435);
  expect(r.view).toBeGreaterThan(0);
  expect(r.occlusion).toBeGreaterThan(0);
});

test('takes clicks and keys on the live canvas, and lets Tab move on', async ({ page }) => {
  const problems = await open(page);
  await call(page, 'goLive');
  const live = <T>(name: string) =>
    page.evaluate(
      (name) =>
        (window as unknown as { stageLive: Record<string, () => unknown> }).stageLive[name]!(),
      name,
    ) as Promise<T>;
  await expect.poll(() => live<number>('frames')).toBeGreaterThan(3);
  const canvas = page.locator('#stage');
  await canvas.click({ position: { x: 320, y: 170 } });
  await canvas.click({ position: { x: 10, y: 10 } });
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('a');
  await page.keyboard.press('F1');
  await page.keyboard.press('Tab');
  await expect(page.locator('#after')).toBeFocused();
  // A key held as the focus moves to a button is still let go (S2). One pressed there isn't heard.
  await canvas.focus();
  await page.keyboard.down('b');
  await page.locator('#after').focus();
  await page.keyboard.up('b');
  await page.keyboard.press('c');
  const heard = await live<{ kind: string; object?: string; key?: string }[]>('heard');
  expect(heard.filter((e) => e.kind === 'click').map((e) => e.object)).toEqual(['cat', null]);
  // Tab is in the Story API's list too: a program can hear it, and focus still moves on.
  const keys = ['left', 'a', 'tab', 'b'];
  expect(heard.filter((e) => e.kind === 'key').map((e) => e.key)).toEqual(keys);
  expect(heard.filter((e) => e.kind === 'keyRelease').map((e) => e.key)).toEqual(keys);
  expect(await live<number>('time')).toBeGreaterThan(0);
  await live('stop');
  expect(problems).toEqual([]);
});

test('takes a click where it is, when the picture is drawn smaller than it is shown', async ({
  page,
}) => {
  const problems = await open(page);
  await call(page, 'goLive', 'low');
  const live = <T>(name: string) =>
    page.evaluate(
      (name) =>
        (window as unknown as { stageLive: Record<string, () => unknown> }).stageLive[name]!(),
      name,
    ) as Promise<T>;
  await expect.poll(() => live<number>('frames')).toBeGreaterThan(3);
  const canvas = page.locator('#stage');
  await canvas.click({ position: { x: 320, y: 170 } });
  await canvas.click({ position: { x: 10, y: 10 } });
  const heard = await live<{ object: string | null; x: number }[]>('heard');
  expect(heard.map((e) => e.object)).toEqual(['cat', null]);
  expect(heard[0]!.x).toBeCloseTo(0.5, 2);
  await live('stop');
  expect(problems).toEqual([]);
});

test('moves something small on the view with the mouse or a finger, and never by its handles (S5)', async ({
  page,
}) => {
  const problems = await open(page);
  const still = { rotation: { x: 0, y: 0, z: 0, w: 1 }, scale: { x: 1, y: 1, z: 1 } };
  // A box 10 cm across, 6 m off: smaller than the resize knob.
  await call(page, 'sceneView', {
    backdrop: {},
    objects: [
      {
        id: 'cup',
        model: { standIn: 'cup' },
        class: 'Prop',
        transform: { ...still, position: { x: 0, y: 1, z: 0 }, scale: { x: 0.1, y: 0.1, z: 0.1 } },
      },
    ],
    camera: { transform: { ...still, position: { x: 0, y: 2, z: -6 } } },
    markers: [],
  });
  const view = <T>(name: string, ...args: unknown[]) =>
    page.evaluate(
      ([name, args]) => {
        type Calls = Record<string, (...args: unknown[]) => unknown>;
        const { sceneView } = window as unknown as { sceneView: Calls };
        return sceneView[name as string]!(...(args as unknown[]));
      },
      [name, args] as const,
    ) as Promise<T>;
  await expect.poll(() => view<number>('frames')).toBeGreaterThan(5);
  const box = (await page.locator('#stage').boundingBox())!;
  type Placed = { position: { x: number }; rotation: { y: number }; scale: { x: number } };
  const cup = () => view<Placed>('transform', 'cup');
  const middle = async () => {
    const { x } = (await cup()).position;
    const p = (await view<{ x: number; y: number }>('onView', x, 1.05, 0))!;
    return { x: box.x + p.x, y: box.y + p.y };
  };

  const m = await middle();
  await page.mouse.move(m.x, m.y - 3);
  await page.mouse.down();
  await page.mouse.move(m.x - 40, m.y - 3, { steps: 4 });
  await page.mouse.up();
  const byMouse = await cup();
  expect(byMouse.position.x).toBeGreaterThan(0.2);
  expect(byMouse).toMatchObject({ rotation: { y: 0 }, scale: { x: 0.1 } });

  // A finger 18 pixels off its middle, which would be too far for a mouse.
  const f = await middle();
  const finger = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x: number) =>
    finger.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: type === 'touchEnd' ? [] : [{ x, y: f.y }],
    });
  await touch('touchStart', f.x + 18);
  for (let i = 1; i <= 4; i++) await touch('touchMove', f.x + 18 + i * 10);
  await touch('touchEnd', f.x + 58);
  const byFinger = await cup();
  expect(byFinger.position.x).toBeLessThan(byMouse.position.x - 0.2);
  expect(byFinger).toMatchObject({ rotation: { y: 0 }, scale: { x: 0.1 } });
  await view('stop');
  expect(problems).toEqual([]);
});

test('draws the scene view on the live canvas, and moves things with the mouse (07-ux 7.2)', async ({
  page,
}, info) => {
  const problems = await open(page);
  await call(page, 'sceneView');
  const view = <T>(name: string, ...args: unknown[]) =>
    page.evaluate(
      ([name, args]) => {
        type Calls = Record<string, (...args: unknown[]) => unknown>;
        const { sceneView } = window as unknown as { sceneView: Calls };
        return sceneView[name as string]!(...(args as unknown[]));
      },
      [name, args] as const,
    ) as Promise<T>;
  await expect.poll(() => view<number>('frames')).toBeGreaterThan(5);
  const canvas = page.locator('#stage');
  const box = (await canvas.boundingBox())!;
  const amberOnPage = async (name: string) => {
    const shot = await canvas.screenshot({ path: info.outputPath(name) });
    return page.evaluate(
      async (png) => {
        const bitmap = await createImageBitmap(
          new Blob([new Uint8Array(png)], { type: 'image/png' }),
        );
        const c = new OffscreenCanvas(bitmap.width, bitmap.height);
        const g = c.getContext('2d')!;
        g.drawImage(bitmap, 0, 0);
        const d = g.getImageData(0, 0, c.width, c.height).data;
        let n = 0;
        for (let i = 0; i < d.length; i += 4)
          if (d[i]! > 200 && d[i + 1]! > 150 && d[i + 1]! < 210 && d[i + 2]! < 110) n++;
        return n;
      },
      [...shot],
    );
  };
  // The outline, ring and knob are on the page, and never in a frame read back.
  expect(await amberOnPage('scene-view.png')).toBeGreaterThan(300);
  expect(await view<number>('amberInFrame')).toBe(0);

  // Drag the robot by its body, 100 pixels to the left: it goes to +X along the ground.
  const body = (await view<{ x: number; y: number }>('onView', 1, 0.6, 0))!;
  await page.mouse.move(box.x + body.x, box.y + body.y);
  await page.mouse.down();
  for (let i = 1; i <= 5; i++) await page.mouse.move(box.x + body.x - i * 20, box.y + body.y);
  await page.mouse.up();
  const edits =
    await view<{ final: boolean; transform: { position: { x: number; y: number } } }[]>('edits');
  expect(edits.at(-1)!.final).toBe(true);
  expect(edits.filter((e) => e.final)).toHaveLength(1);
  const moved = await view<{ position: { x: number; y: number } }>('transform', 'robot');
  expect(moved.position.x).toBeGreaterThan(1.5);
  expect(moved.position.y).toBe(0);
  await amberOnPage('scene-view-moved.png');

  // A click on the stand-in is a tap with it, which the studio would choose.
  const stand = (await view<{ x: number; y: number }>('onView', -1.5, 0.25, 1))!;
  await page.mouse.click(box.x + stand.x, box.y + stand.y);
  const taps = await view<{ target: unknown }[]>('taps');
  expect(taps.at(-1)!.target).toEqual({ object: 'box' });

  // Look around: a drag turns the view, and the scene's camera stays where it was.
  await view('lookAround', true);
  const before = await view<unknown>('view');
  await page.mouse.move(box.x + 320, box.y + 40);
  await page.mouse.down();
  await page.mouse.move(box.x + 420, box.y + 60, { steps: 5 });
  await page.mouse.up();
  await page.mouse.wheel(0, -200);
  expect(await view<unknown>('view')).not.toEqual(before);
  await amberOnPage('scene-view-look-around.png');

  // Panning (owner, 24 Nov): a right-drag, a Shift-drag and Shift and an arrow slide the view
  // without turning it, and the right button's menu doesn't open over it.
  type View = { position: { x: number; y: number; z: number }; rotation: unknown };
  await page.evaluate(() => {
    const w = window as unknown as { menus: boolean[] };
    w.menus = [];
    document.addEventListener('contextmenu', (e) => w.menus.push(e.defaultPrevented));
  });
  const turned = await view<View>('view');
  await page.mouse.move(box.x + 320, box.y + 180);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(box.x + 220, box.y + 180, { steps: 5 });
  await page.mouse.up({ button: 'right' });
  const right = await view<View>('view');
  expect(right.rotation).toEqual(turned.rotation);
  expect(right.position).not.toEqual(turned.position);
  expect(
    await page.evaluate(() => (window as unknown as { menus: boolean[] }).menus),
  ).not.toContain(false);
  await page.keyboard.down('Shift');
  await page.mouse.move(box.x + 320, box.y + 180);
  await page.mouse.down();
  await page.mouse.move(box.x + 320, box.y + 260, { steps: 5 });
  await page.mouse.up();
  await page.keyboard.up('Shift');
  const shifted = await view<View>('view');
  expect(shifted.rotation).toEqual(turned.rotation);
  expect(shifted.position.y).toBeGreaterThan(right.position.y);
  await canvas.focus();
  await page.keyboard.press('Shift+ArrowLeft');
  const keyed = await view<View>('view');
  expect(keyed.rotation).toEqual(turned.rotation);
  expect(keyed.position).not.toEqual(shifted.position);

  // A marker made where the view is doesn't cover it, and what's behind it can be clicked.
  await view('lookAround', false);
  await view('markerHere', 'door');
  await view('choose', { marker: 'door' });
  expect(await amberOnPage('scene-view-marker-here.png')).toBeLessThan(50);
  await page.mouse.click(box.x + stand.x, box.y + stand.y);
  expect((await view<{ target: unknown }[]>('taps')).at(-1)!.target).toEqual({ object: 'box' });
  // Once the view moves off, the marker is there to see.
  await view('lookAround', true);
  await canvas.focus();
  for (let i = 0; i < 3; i++) await page.keyboard.press('-');
  expect(await amberOnPage('scene-view-marker-near.png')).toBeGreaterThan(300);
  await view('stop');
  expect(problems).toEqual([]);
});

/** The scene with things to move, live, and the page's own calls to it. */
async function thingsToMove(page: Page) {
  const problems = await open(page);
  await call(page, 'viewerMoves');
  const ask = <T>(name: string, ...args: unknown[]) =>
    page.evaluate(
      ([name, args]) => {
        type Calls = Record<string, (...args: unknown[]) => unknown>;
        const { viewerMoves } = window as unknown as { viewerMoves: Calls };
        return viewerMoves[name as string]!(...(args as unknown[]));
      },
      [name, args] as const,
    ) as Promise<T>;
  await expect.poll(() => ask<number>('frames')).toBeGreaterThan(5);
  /** Waits for two more frames, so what the pointer did has happened. */
  const drawn = async () => {
    const now = await ask<number>('frames');
    await expect.poll(() => ask<number>('frames')).toBeGreaterThan(now + 1);
  };
  const canvas = page.locator('#stage');
  /** Where an object's middle is on the page. */
  const middle = async (id: string) => {
    const box = (await canvas.boundingBox())!;
    const at = (await ask<{ x: number; y: number }>('middle', id))!;
    return { x: box.x + at.x, y: box.y + at.y };
  };
  const cursor = () => canvas.evaluate((c) => getComputedStyle(c).cursor);
  const kinds = async () => (await ask<{ kind: string }[]>('heard')).map((e) => e.kind);
  return { problems, ask, drawn, canvas, middle, cursor, kinds };
}

test('lets the viewer drag things with a mouse, and a click is still a click (spec 23)', async ({
  page,
}, info) => {
  const { problems, ask, drawn, canvas, middle, cursor, kinds } = await thingsToMove(page);
  await page.mouse.move(5, 5);
  await drawn();
  expect(await cursor()).toBe('auto');
  // Beside the key, which is only a few pixels across: an open hand, and then a closed one.
  const key = await middle('key');
  await page.mouse.move(key.x + 15, key.y + 8);
  await expect.poll(cursor).toBe('grab');
  await page.mouse.down();
  expect(await cursor()).toBe('grabbing');
  const chest = await middle('chest');
  await page.mouse.move(chest.x + 15, chest.y + 8, { steps: 12 });
  await drawn();
  const now = await middle('key');
  expect(Math.hypot(now.x - chest.x, now.y - chest.y)).toBeLessThan(1);
  await canvas.screenshot({ path: info.outputPath('dragging.png') });
  await page.mouse.up();
  await drawn();
  // The browser calls that a click too. The film doesn't hear one.
  expect(await kinds()).toEqual(['drag', 'dropped']);
  expect(await ask('heard')).toMatchObject([
    { object: 'key' },
    { object: 'key', onto: expect.arrayContaining(['chest']) },
  ]);
  expect(await ask('over')).toEqual(['key', 'chest']);

  // A press that hardly moves is a click on what's there, and the canvas has the keys.
  await page.mouse.move(chest.x, chest.y + 25);
  await page.mouse.down();
  await page.mouse.move(chest.x + 3, chest.y + 25);
  await page.mouse.up();
  await page.keyboard.press('a');
  expect(await kinds()).toEqual(['drag', 'dropped', 'click', 'key']);

  // Ctrl turns it, and no menu opens; leaving the window lets go, which isn't a drop.
  const before = await ask<{ rotation: { y: number } }>('place', 'chest');
  await page.keyboard.down('Control');
  await page.mouse.move(chest.x + 30, chest.y + 25);
  await page.mouse.down();
  await page.mouse.move(chest.x + 130, chest.y + 25, { steps: 5 });
  await drawn();
  const turned = await ask<{ rotation: { y: number } }>('place', 'chest');
  expect(Math.abs(turned.rotation.y - before.rotation.y)).toBeGreaterThan(0.3);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  expect(await cursor()).not.toBe('grabbing');
  await page.mouse.up();
  await page.keyboard.up('Control');
  // The film heard Ctrl itself, and no click.
  expect((await kinds()).slice(4)).toEqual(['key', 'drag']);
  await ask('stop');
  expect(problems).toEqual([]);
});

test('lets the viewer drag things with a finger, and the page still scrolls from the rest (spec 23)', async ({
  browser,
}) => {
  const context = await browser.newContext({
    hasTouch: true,
    viewport: { width: 800, height: 600 },
  });
  const page = await context.newPage();
  const { problems, ask, drawn, middle, kinds } = await thingsToMove(page);
  const cdp = await context.newCDPSession(page);
  const swipe = async (from: { x: number; y: number }, x: number, y: number) => {
    const at = (i: number) => [{ x: from.x + (x * i) / 10, y: from.y + (y * i) / 10 }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0) });
    for (let i = 1; i <= 10; i++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(i) });
      await page.waitForTimeout(20);
    }
    await drawn();
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await drawn();
  };
  const scrolled = () => page.evaluate(() => window.scrollY);
  // Up the page from the key, where a swipe would scroll it.
  const key = await middle('key');
  await swipe({ x: key.x + 10, y: key.y }, 0, -100);
  expect(await scrolled()).toBe(0);
  const now = await middle('key');
  expect(Math.abs(now.y - (key.y - 100))).toBeLessThan(2);
  expect((await kinds()).filter((k) => k !== 'dropped')).toEqual(['drag']);
  // A tap is a click, even on something that can be moved.
  const chest = await middle('chest');
  await page.touchscreen.tap(chest.x, chest.y);
  await expect.poll(async () => (await kinds()).at(-1)).toBe('click');
  // The same swipe from the ground scrolls the page, and moves nothing.
  await swipe({ x: chest.x + 200, y: chest.y + 100 }, 0, -100);
  await expect.poll(scrolled).toBeGreaterThan(50);
  expect((await kinds()).filter((k) => k === 'drag')).toHaveLength(1);
  // A hand never shows for a finger.
  expect(await ask('over')).not.toContain('chest');
  await ask('stop');
  expect(problems).toEqual([]);
  await context.close();
});

test('the Room’s floor doesn’t cover what stands on it, from a new scene’s camera', async ({
  page,
}, info) => {
  const problems = await open(page);
  // The camera is exactly on the line of the front wall, where the floor used to end: drawn
  // without a graphics card, the floor came out in front of everything's lower half (S4).
  const at = (x: number, y: number, z: number) => ({
    position: { x, y, z },
    rotation: { x: 0, y: 0, z: 0, w: 1 },
    scale: { x: 1, y: 1, z: 1 },
  });
  await call(page, 'sceneView', {
    backdrop: { ground: 'storystage/Ground/room' },
    objects: [{ id: 'box', model: { standIn: 'box' }, class: 'Prop', transform: at(0, 0, 0) }],
    camera: { transform: at(0, 1.6, -5) },
    markers: [],
  });
  await page.waitForFunction(
    () => (window as unknown as { sceneView: { frames(): number } }).sceneView.frames() > 5,
  );
  const shot = await page.locator('#stage').screenshot({ path: info.outputPath('room-floor.png') });
  // The front of the stand-in, from its top to the bottom of the picture: grey, never brown.
  const brown = await page.evaluate(
    async (png) => {
      const bitmap = await createImageBitmap(new Blob([new Uint8Array(png)]));
      const g = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')!;
      g.drawImage(bitmap, 0, 0);
      const { width: w, height: h } = bitmap;
      const d = g.getImageData(
        Math.round(w / 2),
        Math.round(h * 0.8),
        1,
        Math.round(h * 0.18),
      ).data;
      let n = 0;
      for (let i = 0; i < d.length; i += 4) if (d[i]! > d[i + 2]! + 30) n++;
      return n;
    },
    [...shot],
  );
  expect(brown).toBe(0);
  await page.evaluate(() =>
    (window as unknown as { sceneView: { stop(): void } }).sceneView.stop(),
  );
  expect(problems).toEqual([]);
});

for (const renderer of ['webgl2', 'auto'])
  test(`the Room is seen into from outside only when its film says so (${renderer})`, async ({
    page,
  }) => {
    const problems = await open(page);
    const r = await call<{
      used: string;
      shut: Record<string, number>;
      opened: Record<string, number>;
      again: boolean;
      line: boolean;
    }>(page, 'openRoom', renderer);
    console.log(JSON.stringify(r));
    for (const from of ['front', 'behind', 'right', 'left']) {
      expect(r.shut[from], from).toBe(0);
      expect(r.opened[from], from).toBeGreaterThan(0.01);
    }
    expect(r.opened.above).toBeGreaterThan(0.01);
    // Shut again, it's as it was; and from inside there's nothing to tell them apart.
    expect(r.again).toBe(true);
    expect(r.line).toBe(true);
    expect(problems).toEqual([]);
  });

test('imports Babylon.js by module, and loads the glTF loader only when it needs it', async ({
  page,
}) => {
  await open(page);
  const before = await call<{ name: string; bytes: number }[]>(page, 'scripts');
  console.log(JSON.stringify(before));
  const total = before.reduce((sum, s) => sum + s.bytes, 0);
  // The spike's import from the package root gave 6.8 MB (spike 1.4, rule 6).
  expect(total).toBeLessThan(3_500_000);
  await call(page, 'direction');
});

test('keeps pictures of the scenes for people to look at', async ({ page }, info) => {
  test.setTimeout(120_000);
  await open(page);
  for (const [scene, seconds] of [
    ['grass-cast', 2],
    ['snow-fog', 1],
    ['room-camera', 3],
  ] as const) {
    const png = await call<string>(page, 'picture', scene, seconds);
    expect(png).toMatch(/^data:image\/png/);
    await info.attach(scene, {
      body: Buffer.from(png.split(',')[1]!, 'base64'),
      contentType: 'image/png',
    });
  }
  const backdrops = await call<Record<string, string>>(page, 'backdropPictures');
  for (const [name, png] of Object.entries(backdrops))
    await info.attach(`textured ${name}`, {
      body: Buffer.from(png.split(',')[1]!, 'base64'),
      contentType: 'image/png',
    });
});

test('crossfades from one scene to the next (8.3)', async ({ page }) => {
  await open(page);
  const [before, start, middle, end, ...ended] = await call<number[][]>(page, 'crossfadeSky');
  // At the start, the old sky; half way, half of each; at the end, the new sky alone.
  for (let i = 0; i < 3; i++) {
    expect(Math.abs(start![i]! - before![i]!)).toBeLessThan(6);
    expect(Math.abs(middle![i]! - (before![i]! + end![i]!) / 2)).toBeLessThan(12);
  }
  expect(end![2]!).toBeLessThan(80);
  expect(before![2]!).toBeGreaterThan(200);
  // Ended early, the new sky alone, at once.
  expect(ended).toEqual([end, end, end]);
});

test('measures what characters and crossfades cost each frame (WP4c, 8.3)', async ({ page }) => {
  test.setTimeout(120_000);
  await open(page);
  type Times = { seek: { mean: number; p95: number }; render: { mean: number }; frame: number };
  const r = await call<{
    count: number;
    loadMs: number;
    planMs: number;
    standing: Times;
    walking: Times;
    crossfade: Times;
  }>(page, 'characterCost', 5, 1);
  // This run is only a check that it works: the numbers that count are the reference devices'.
  console.log(JSON.stringify(r));
  expect(r.count).toBe(5);
  for (const t of [r.standing, r.walking, r.crossfade]) {
    expect(t.seek.mean).toBeGreaterThan(0);
    expect(t.frame).toBeGreaterThan(0);
  }
  // Walking poses more than standing does.
  expect(r.walking.seek.mean).toBeGreaterThan(r.standing.seek.mean * 0.5);
});

test('reads back the same picture from WebGPU as from WebGL2, top row first, red first', async ({
  page,
}) => {
  await open(page);
  const r = await call<{
    renderer: string;
    frame: number;
    picture: number;
    top: { auto: number[]; webgl2: number[] };
    bottom: { auto: number[]; webgl2: number[] };
  }>(page, 'renderersAgree');
  console.log(JSON.stringify(r));
  // The two renderers smooth edges a little differently; a flipped or blue-first picture is far off.
  expect(r.frame).toBeLessThan(6);
  expect(r.picture).toBeLessThan(6);
});

test('a part-faded glTF model is blended with what is behind it', async ({ page }) => {
  const problems = await open(page);
  const got = await call<{ covered: number; alpha: number; off: number }>(page, 'fadedModel');
  expect(got.covered).toBeGreaterThan(500);
  // Unblended, the frame is the solid model with a see-through alpha (#117 to 22 Nov).
  expect(got.alpha).toBe(255);
  expect(got.off).toBeLessThan(6);
  expect(problems).toEqual([]);
});

test('a part-faded model fades as one shape: its farther parts stay hidden', async ({ page }) => {
  const problems = await open(page);
  // A red panel in front of a green one. Faded, only the red is blended with what's behind it:
  // the green showed through it before (S3, 23 Nov).
  const got = await call<{ covered: number; alpha: number; off: number }>(page, 'fadedModel', true);
  expect(got.covered).toBeGreaterThan(500);
  expect(got.off).toBeLessThan(6);
  expect(problems).toEqual([]);
});

test('a ground is as solid as the film has it, and never drawn over what stands on it', async ({
  page,
}) => {
  test.slow();
  const problems = await open(page);
  type Seen = Record<'ground' | 'under' | 'faded', [number, number, number]>;
  for (const renderer of ['webgl2', 'auto']) {
    const seen = (id: string, opacity?: number) =>
      call<Seen>(page, 'clearGround', renderer, id, opacity);
    const near = (a: readonly number[], b: readonly number[]) =>
      expect(Math.max(...a.map((v, i) => Math.abs(v - b[i]!))), `${renderer}: ${a}`).toBeLessThan(
        6,
      );
    // The middle of three is as far between the others as the ground is solid.
    const between = (a: readonly number[], b: readonly number[], share: number) =>
      a.map((v, i) => v * share + b[i]! * (1 - share));

    const [grass, thin, none] = [
      await seen('grass'),
      await seen('grass', 0.3),
      await seen('grass', 0),
    ];
    near(grass.under, grass.ground);
    near(none.under, [255, 255, 0]);
    near(thin.ground, between(grass.ground, none.ground, 0.3));
    near(thin.under, between(grass.ground, none.under, 0.3));
    // Through half a red box, half of what the bare ground shows: not the sky behind it.
    near(thin.faded, between(grass.faded, none.faded, 0.3));

    const [sea, solid] = [await seen('seaSurface'), await seen('seaSurface', 1)];
    expect(sea.under[0] - sea.ground[0], renderer).toBeGreaterThan(15);
    near(solid.under, solid.ground);
    near(sea.faded, between(solid.faded, none.faded, 0.7));
  }
  expect(problems).toEqual([]);
});

test('words inside a see-through button show through it', async ({ page }) => {
  const problems = await open(page);
  for (const renderer of ['webgl2', 'auto']) {
    expect(await call<number>(page, 'wordsInButton', renderer), renderer).toBeGreaterThan(1000);
    // Past the scene's middle, on a see-through ground, and so smaller in the picture.
    const beyond = await call<number>(page, 'wordsInButton', renderer, true);
    expect(beyond, renderer).toBeGreaterThan(1000);
  }
  expect(problems).toEqual([]);
});

test("a part-faded object's see-through surfaces still show what's behind them", async ({
  page,
}) => {
  const problems = await open(page);
  // Faded, a hair card's clear stripes hid the panel behind it, so the backdrop showed through
  // the object (S4's review of #667, MakeHuman's hair).
  const got = await call<{ covered: number; holes: number; under: number }>(page, 'fadedHair');
  expect(got.covered).toBeGreaterThan(500);
  expect(got.holes).toBe(0);
  // And the card stayed over the panel: the panel was drawn over it (p04's braids).
  expect(got.under).toBe(0);
  expect(problems).toEqual([]);
});

test('the back of a two-sided surface is lit as its front would be there', async ({ page }) => {
  const problems = await open(page);
  type Sides = { front: number[]; back: number[] };
  const apart = ({ front, back }: Sides) =>
    Math.max(...front.map((c, i) => Math.abs(c - back[i]!)));
  // A shell or a skirt whose faces turn inwards was lit from the wrong side (S4's crab, #1298).
  expect(apart(await call<Sides>(page, 'twoSidedPanel', false))).toBeLessThan(3);
  // A see-through one, such as Saturn's rings, lets light through: its back is lit as its front is,
  // which is turned from the light here.
  expect(apart(await call<Sides>(page, 'twoSidedPanel', true))).toBeGreaterThan(10);
  expect(problems).toEqual([]);
});

test('3D text is solid, and reads the right way round from its front and its back', async ({
  page,
}) => {
  const problems = await open(page);
  const right = { before: 0, drawn: true, left: true, low: true };
  type Part = { sides: number; faces: number };
  for (const renderer of ['webgl2', 'auto']) {
    const { edges, angles, ...faces } = await call<{ edges: Part[]; angles: Part[] }>(
      page,
      'wordsBothWays',
      renderer,
    );
    console.log(renderer, JSON.stringify({ edges, angles }));
    expect.soft({ renderer, faces }).toEqual({ renderer, faces: { front: right, back: right } });
    for (const { sides, faces } of edges) {
      expect.soft(sides).toBeGreaterThan(500);
      expect.soft(faces).toBeLessThan(sides / 10);
    }
    for (const { sides, faces } of angles) {
      expect.soft(sides).toBeGreaterThan(500);
      expect.soft(faces).toBeGreaterThan(sides);
    }
  }
  expect(problems).toEqual([]);
});

test("a billboard's picture is whole and the right way round, and cut out where it's see-through", async ({
  page,
}) => {
  const problems = await open(page);
  for (const renderer of ['webgl2', 'auto'])
    for (const side of ['front', 'back']) {
      const seen = (cutOut: boolean) => call<object>(page, 'picturedBoard', renderer, side, cutOut);
      expect.soft({ renderer, side, ...(await seen(false)) }).toEqual({
        renderer,
        side,
        its: ['scenery green red', 'blue green scenery'],
        other: ['scenery green', 'green scenery'],
      });
      // Its other side is cut to the same outline, which is the other way round from there.
      expect.soft({ renderer, side, ...(await seen(true)) }).toEqual({
        renderer,
        side,
        its: ['scenery red', 'scenery'],
        other: ['scenery', 'green scenery'],
      });
    }
  expect(problems).toEqual([]);
});

test("a billboard's picture keeps its file's colours by day and by night, and a film's look changes them", async ({
  page,
}) => {
  // Twenty-four scenes, on GitHub without a graphics card.
  test.setTimeout(120_000);
  const problems = await open(page);
  type Colours = Record<'noon' | 'night' | 'blackAndWhite', [number, number, number]>;
  const file = [200, 120, 40];
  for (const renderer of ['webgl2', 'auto'])
    for (const side of ['front', 'back'])
      for (const cutOut of [false, true]) {
        const seen = await call<Colours>(page, 'picturesColour', renderer, side, cutOut);
        const which = `${renderer}, ${side}, ${cutOut ? 'cut out' : 'whole'}`;
        const off = (colour: readonly number[]) =>
          Math.max(...colour.map((c, i) => Math.abs(c - file[i]!)));
        expect.soft(off(seen.noon), `${which}, noon: ${seen.noon}`).toBeLessThanOrEqual(2);
        expect.soft(off(seen.night), `${which}, night: ${seen.night}`).toBeLessThanOrEqual(2);
        const [r, g, b] = seen.blackAndWhite;
        const said = `${which}, black and white: ${seen.blackAndWhite}`;
        expect.soft(Math.max(r, g, b) - Math.min(r, g, b), said).toBeLessThanOrEqual(2);
        expect.soft(g, said).toBeGreaterThan(80);
        expect.soft(g, said).toBeLessThan(180);
      }
  expect(problems).toEqual([]);
});

test("a shape's picture is as bright as its file, or dim at night if it's asked to be", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const problems = await open(page);
  type Colours = Record<'noon' | 'clearDay' | 'night', [number, number, number]>;
  const file = [200, 120, 40];
  for (const renderer of ['webgl2', 'auto']) {
    const off = (colour: readonly number[]) =>
      Math.max(...colour.map((c, i) => Math.abs(c - file[i]!)));
    const bright = await call<Colours>(page, 'picturesColour', renderer, 'front', false, 'file');
    expect.soft(off(bright.noon), `${renderer}, noon: ${bright.noon}`).toBeLessThanOrEqual(2);
    expect.soft(off(bright.night), `${renderer}, night: ${bright.night}`).toBeLessThanOrEqual(2);
    const lit = await call<Colours>(page, 'picturesColour', renderer, 'front', false, 'scene');
    expect.soft(off(lit.noon), `${renderer}, lit, noon: ${lit.noon}`).toBeLessThan(10);
    // A blue sky's light gives it no tint.
    expect.soft(off(lit.clearDay), `${renderer}, lit, day: ${lit.clearDay}`).toBeLessThan(10);
    expect.soft(lit.night[0], `${renderer}, lit, night: ${lit.night}`).toBeLessThan(100);
  }
  expect(problems).toEqual([]);
});

test("shadows fall on a shape's picture, day and night, and the rest stays as bright as its file", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const problems = await open(page);
  type Seen = { bright: number; dark: number };
  for (const renderer of ['webgl2', 'auto'])
    for (const isNight of [false, true]) {
      const seen = await call<Seen>(page, 'shadowOnPicture', renderer, isNight, true);
      const without = await call<Seen>(page, 'shadowOnPicture', renderer, isNight, false);
      const said = `${renderer}, ${isNight ? 'night' : 'noon'}: ${JSON.stringify({ seen, without })}`;
      expect.soft(seen.bright, said).toBeGreaterThan(1000);
      expect.soft(seen.dark - without.dark, said).toBeGreaterThan(300);
    }
  expect(problems).toEqual([]);
});

test("a learner's picture lies on a shape, whose colour shows only where the picture isn't", async ({
  page,
}) => {
  const problems = await open(page);
  test.setTimeout(120_000);
  type Seen = { picture: number; colour: number };
  for (const renderer of ['webgl2', 'auto'])
    for (const shape of ['ball', 'ring', 'box', 'cylinder']) {
      const seen = await call<Seen>(page, 'picturedShape', renderer, shape);
      const said = `${renderer}, ${shape}: ${JSON.stringify(seen)}`;
      expect.soft(seen.picture, said).toBeGreaterThan(1000);
      // It's all over a ball and a ring: their colour came through in specks (31 Dec 2026).
      if (shape === 'ball' || shape === 'ring') expect.soft(seen.colour, said).toBe(0);
      else expect.soft(seen.colour, said).toBeGreaterThan(500);
    }
  expect(problems).toEqual([]);
});

test('a stage closed while it loads, or asked to load once closed, says nothing', async ({
  page,
}) => {
  // "Cannot read properties of null (reading 'program')", or 'setVector2' with WebGPU, uncaught
  // (found by S2, S4 and S6).
  const problems = await open(page);
  for (const after of [false, true]) {
    const settled = await call<number>(page, 'closedEarly', after);
    expect.soft({ after, settled, problems }).toEqual({ after, settled: 3, problems: [] });
    problems.length = 0;
  }
});

test("a cut-out's first faded draws in the live loop are already blended", async ({ page }) => {
  const problems = await open(page);
  // Pixels apart from the settled draw, in each of the first four (S4's review of #649). Only a
  // GPU shows the fault: SwiftShader, as CI has, compiles before it draws.
  expect(await call<number[]>(page, 'firstCutOutFade')).toEqual([0, 0, 0, 0]);
  expect(problems).toEqual([]);
});
