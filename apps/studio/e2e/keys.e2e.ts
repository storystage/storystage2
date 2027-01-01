import { AxeBuilder } from '@axe-core/playwright';
import { nodeId, type Expression, type ListenerDecl, type Statement } from '@storystage/ast';
import { demoProduction, saveProduction, withFilmKind } from '@storystage/production';
import { expect, test, type Page } from '@playwright/test';
import { openFilm } from './parity/film.ts';

// Buttons for a scene's keys (spec 22 section 5.1), the whole way: a button's press goes to the
// picture as a key's does, and the film's own events hear it.

let n = 0;
const id = () => nodeId(`btnkey${++n}`);
const self = (): Expression => ({ id: id(), kind: 'this' });
const words = (value: string): Expression => ({ id: id(), kind: 'text', value });
const choice = (type: string, value: string): Expression => ({
  id: id(),
  kind: 'enum',
  type,
  value,
});

/** The demo film, whose first scene only waits for these keys. */
function film(on: (say: (text: string) => Statement, ask: Statement) => ListenerDecl[]) {
  const p = demoProduction();
  const first = p.scenes.find((s) => s.id === 's1')!.method;
  const types = p.program.types.map((t) => {
    if (!t.methods.some((m) => m.id === first)) return t;
    const say = (text: string): Statement => ({
      id: id(),
      kind: 'call',
      target: {
        id: id(),
        kind: 'fieldRef',
        target: self(),
        field: t.fields.find((f) => f.name === 'penguin')!.id,
      },
      callee: { kind: 'story', name: 'say' },
      args: { text: words(text) },
      details: { duration: { id: id(), kind: 'number', value: 3 } },
    });
    const ask: Statement = {
      id: id(),
      kind: 'if',
      condition: {
        id: id(),
        kind: 'functionCall',
        target: self(),
        callee: { kind: 'story', name: 'getBooleanFromUser' },
        args: { message: words('Open the gate?') },
        details: {},
      },
      then: [say('It opens.')],
      else: [],
    };
    return {
      ...t,
      listeners: on(say, ask),
      methods: t.methods.map((m) => (m.id === first ? { ...m, body: [] } : m)),
    };
  });
  return saveProduction(withFilmKind({ ...p, program: { ...p.program, types } }, 'interactive'));
}
const onKeys = (keys: string[], held: string, body: Statement[]): ListenerDecl => ({
  id: id(),
  kind: 'listener',
  event: 'keyPress',
  args: {},
  details: {
    keys: {
      id: id(),
      kind: 'arrayOf',
      of: { kind: 'story', name: 'Key' },
      items: keys.map((k) => choice('Key', k)),
    },
    heldKeyPolicy: choice('HeldKeyPolicy', held),
  },
  params: [],
  body,
});
/** Space says something as it goes down, and E as it's let go; G asks; the right arrow repeats. */
const game = () =>
  film((say, ask) => [
    onKeys(['space'], 'fireOnceOnPress', [say('Hop!')]),
    onKeys(['e'], 'fireOnceOnRelease', [say('Let go!')]),
    onKeys(['g'], 'fireOnceOnPress', [ask]),
    onKeys(['left', 'right'], 'fireMultiple', []),
  ]);

/** What has reached the picture since the last look: "ArrowRight down", "ArrowRight up". */
async function heard(page: Page) {
  return page.evaluate(() => (window as unknown as { heard: string[] }).heard.splice(0));
}
async function listen(page: Page) {
  await page.evaluate(() => {
    const kept: string[] = [];
    (window as unknown as { heard: string[] }).heard = kept;
    for (const type of ['keydown', 'keyup'] as const)
      document
        .querySelector('.sr-canvas canvas')!
        .addEventListener(type, (e) => kept.push(`${(e as KeyboardEvent).key} ${type.slice(3)}`));
  });
}

async function screeningRoom(page: Page) {
  await openFilm(page, game(), 'Blocks');
  await page.getByRole('tab', { name: 'Screening room' }).click();
  const room = page.getByRole('region', { name: 'Rough cut' });
  const button = (name: string) => room.getByRole('button', { name, exact: true });
  await expect(button('Play')).toBeEnabled({ timeout: 60_000 });
  await listen(page);
  return { room, button };
}

test('an on-screen key stays down though it takes the focus from the picture', async ({ page }) => {
  test.setTimeout(150_000);
  const { room, button } = await screeningRoom(page);
  await button('Show buttons').click();
  await button('Play').click();
  await expect(button('Pause')).toBeVisible({ timeout: 30_000 });
  const picture = page.locator('.sr-canvas canvas');
  await picture.click();
  await expect(picture).toBeFocused();
  await button('E key').hover();
  await page.mouse.down();
  await expect.poll(() => heard(page)).toContain('e down');
  await expect(picture).not.toBeFocused();
  // Long enough for the film to say so, had it heard the key let go (S3's find). Looked at once, as
  // an `expect` would wait until the words had gone again.
  await page.waitForTimeout(1_000);
  expect(await room.getByText('Let go!').count()).toBe(0);
  await page.mouse.up();
  await expect(room.getByText('Let go!')).toBeVisible();
});

test('a button is its key: pressed, held and let go', async ({ page }) => {
  test.setTimeout(150_000);
  const { room, button } = await screeningRoom(page);
  // With a mouse, they're there once they're asked for, before Play too.
  await expect(button('Space key')).toHaveCount(0);
  await button('Show buttons').click();
  await expect(button('Hide buttons')).toBeFocused();
  // Left and right alone take one row, with no empty one above them for up (S4).
  const arrows = (await room.locator('.ss-keys-arrows').boundingBox())!;
  const right = (await button('Right arrow').boundingBox())!;
  expect(Math.round(arrows.height)).toBe(Math.round(right.height));
  expect(Math.round(right.y)).toBe(Math.round(arrows.y));
  await button('Space key').click({ force: true });
  expect(await heard(page)).toEqual([]);

  await button('Play').click();
  await expect(button('Pause')).toBeVisible({ timeout: 30_000 });
  await expect(button('Space key')).not.toHaveAttribute('aria-disabled');
  expect((await new AxeBuilder({ page }).include('.ss-keys').analyze()).violations).toEqual([]);
  await button('Space key').click();
  await expect(room.getByText('Hop!')).toBeVisible();

  await button('E key').hover();
  await page.mouse.down();
  await expect.poll(() => heard(page)).toContain('e down');
  // Looked at once, as an `expect` would wait until the words had gone again (S2).
  await page.waitForTimeout(1_000);
  expect(await room.getByText('Let go!').count()).toBe(0);
  await page.mouse.up();
  await expect(room.getByText('Let go!')).toBeVisible();

  await heard(page);
  await button('Right arrow').hover();
  await page.mouse.down();
  await page.waitForTimeout(900);
  // Slid off it, the press is over.
  await page.mouse.move(5, 5);
  const held = await heard(page);
  await page.mouse.up();
  expect(held.filter((e) => e === 'ArrowRight down').length).toBeGreaterThan(3);
  expect(held.at(-1)).toBe('ArrowRight up');
  await page.waitForTimeout(200);
  expect(await heard(page)).toEqual([]);

  // A real key works straight after a button, with the focus still on it.
  await button('Left arrow').click();
  await heard(page);
  await page.keyboard.press('ArrowRight');
  expect(await heard(page)).toEqual(['ArrowRight down', 'ArrowRight up']);
});

test('one press keeps a key down until another, a pause, or that key itself', async ({ page }) => {
  test.setTimeout(150_000);
  const { button, room } = await screeningRoom(page);
  await button('Show buttons').click();
  await button('Play').click();
  await expect(button('Pause')).toBeVisible({ timeout: 30_000 });
  await room.getByText('Press again to stop', { exact: true }).click();
  const right = button('Right arrow');
  await right.click();
  await expect(right).toHaveAttribute('aria-pressed', 'true');
  await expect(room.locator('.ss-keys [role="status"]')).toHaveText('Right arrow is on');
  await expect.poll(async () => (await heard(page)).length).toBeGreaterThan(3);
  await right.click();
  await expect(right).toHaveAttribute('aria-pressed', 'false');
  expect((await heard(page)).at(-1)).toBe('ArrowRight up');

  await right.click();
  await page.keyboard.press('ArrowRight');
  await expect(right).toHaveAttribute('aria-pressed', 'false');
  // The button lets go before the key goes down, and the key itself comes up again after.
  expect((await heard(page)).slice(-3)).toEqual([
    'ArrowRight up',
    'ArrowRight down',
    'ArrowRight up',
  ]);

  await right.click();
  await button('Pause').click();
  await expect(right).toHaveAttribute('aria-pressed', 'false');
  await expect(right).toHaveAttribute('aria-disabled', 'true');
  expect((await heard(page)).at(-1)).toBe('ArrowRight up');
});

test('a question takes their place, and gives it back with the focus', async ({ page }) => {
  test.setTimeout(150_000);
  const { button, room } = await screeningRoom(page);
  await button('Show buttons').click();
  await button('Play').click();
  await expect(button('Pause')).toBeVisible({ timeout: 30_000 });
  // Pause shows a moment before the scene starts, and a key pressed until then does nothing.
  await expect(button('G key')).not.toHaveAttribute('aria-disabled');
  await button('G key').focus();
  await page.keyboard.press('Enter');
  const box = room.getByRole('group', { name: 'Question' });
  await expect(box.getByText('Open the gate?')).toBeFocused();
  await expect(room.getByRole('group', { name: 'Buttons for this scene' })).toBeHidden();
  await box.getByRole('button', { name: 'Yes' }).click();
  await expect(room.getByText('It opens.')).toBeVisible();
  await expect(button('G key')).toBeFocused();
});

test('on a touch screen they’re there from the start, and a finger holds one', async ({
  browser,
}) => {
  test.setTimeout(150_000);
  const context = await browser.newContext({
    baseURL: test.info().project.use.baseURL!,
    viewport: { width: 1180, height: 820 },
    hasTouch: true,
    isMobile: true,
  });
  const page = await context.newPage();
  const { button, room } = await screeningRoom(page);
  await expect(button('Space key')).toBeVisible();
  await button('Play').tap();
  await expect(button('Pause')).toBeVisible({ timeout: 30_000 });
  await button('Space key').tap();
  await expect(room.getByText('Hop!')).toBeVisible();
  expect(await heard(page)).toEqual(['  down', '  up']);

  // A finger's press is kept by what it began on; sliding off still lets go.
  await button('Right arrow').scrollIntoViewIfNeeded();
  const at = (await button('Right arrow').boundingBox())!;
  const x = at.x + at.width / 2;
  const y = at.y + at.height / 2;
  const cdp = await context.newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  await page.waitForTimeout(800);
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchMove',
    touchPoints: [{ x: x + 160, y }],
  });
  await expect.poll(async () => (await heard(page)).at(-1)).toBe('ArrowRight up');
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await context.close();
});

test('Rehearse has them under the scene, and the maker hears of keys with no button', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const many = [...'abcdefghijkl', 'up', 'down', 'left', 'right'];
  await openFilm(
    page,
    film((say) => [onKeys(many, 'fireOnceOnPress', [say('Which one?')])]),
    'Blocks',
  );
  const note = page.getByText(/^This scene uses 16 keys, too many to show as buttons\./);
  await expect(note).toHaveCount(0);
  await page.getByRole('tab', { name: /pressed/ }).click();
  await expect(note).toBeVisible();

  const rehearse = page.getByRole('button', { name: 'Rehearse', exact: true });
  await expect(rehearse).toBeEnabled({ timeout: 60_000 });
  // The page may scroll to the scene, so the code's place is taken from the scene's.
  const between = async () =>
    (await page.locator('.pr-workspace').boundingBox())!.y -
    (await page.locator('.pr-scene-view').boundingBox())!.y;
  const before = await between();
  await rehearse.click();
  const keys = page.getByRole('group', { name: 'Buttons for this scene' });
  await expect(keys).toBeVisible();
  expect(await between()).toBeCloseTo(before, 0);
  await keys.getByRole('button', { name: 'Show buttons' }).click();
  // Ten of the twelve letters, and the arrows.
  await expect(keys.locator('.ss-key')).toHaveCount(14);
  await keys.getByRole('button', { name: 'J key' }).click();
  await expect(page.locator('.pr-caption', { hasText: 'Which one?' })).toBeVisible();
});

test('an event for any key names none, so there’s no button, and the maker hears of it', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await openFilm(
    page,
    film((say) => [{ ...onKeys([], 'fireOnceOnPress', [say('Any!')]), details: {} }]),
    'Blocks',
  );
  await page.getByRole('tab', { name: /pressed/ }).click();
  await expect(page.getByText('Viewers need a keyboard.', { exact: true })).toBeVisible();
  const rehearse = page.getByRole('button', { name: 'Rehearse', exact: true });
  await expect(rehearse).toBeEnabled({ timeout: 60_000 });
  await rehearse.click();
  await expect(page.getByRole('button', { name: 'Stop', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Show buttons' })).toHaveCount(0);
});

test('the maker who moves a rider with the arrow keys hears that its vehicle stays', async ({
  page,
}) => {
  const p = demoProduction();
  const type = p.program.types.find((t) => t.methods.some((m) => m.id === p.scenes[0]!.method))!;
  const penguin = type.fields.find((f) => f.name === 'penguin')!.id;
  const other = p.scenes[0]!.setup.objects.find((o) => (o.id as string) !== 'penguin')!.id;
  const listeners: ListenerDecl[] = [
    {
      id: id(),
      kind: 'listener',
      event: 'moveWithArrowKeys',
      args: { object: { id: id(), kind: 'fieldRef', target: self(), field: penguin } },
      details: {},
      params: [],
      body: [],
    },
  ];
  const riding = {
    ...p,
    program: {
      ...p.program,
      types: p.program.types.map((t) => (t.id === type.id ? { ...t, listeners } : t)),
    },
    scenes: p.scenes.map((s, i) =>
      i > 0
        ? s
        : {
            ...s,
            setup: {
              ...s.setup,
              objects: s.setup.objects.map((o) =>
                (o.id as string) === 'penguin' ? { ...o, vehicle: other } : o,
              ),
            },
          },
    ),
  };
  await openFilm(page, saveProduction(withFilmKind(riding, 'interactive')), 'Blocks');
  const note = page.getByText(
    `penguin rides on ${other}. If you move penguin, ${other} stays where it is. To move both, move ${other}.`,
  );
  await expect(note).toHaveCount(0);
  await page.getByRole('tab', { name: /arrow keys/ }).click();
  await expect(note).toBeVisible();
});

/** A scene with a joystick and both its buttons, one of them named, and an event for E. */
const joystickGame = () =>
  film((say) => [
    {
      id: id(),
      kind: 'listener',
      event: 'steerWithJoystick',
      args: { object: (say('') as Extract<Statement, { kind: 'call' }>).target },
      details: {},
      params: [],
      body: [],
    },
    ...['button1', 'button2'].map((button): ListenerDecl => ({
      id: id(),
      kind: 'listener',
      event: 'buttonPress',
      args: { button: choice('JoystickButton', button) },
      details: button === 'button1' ? { buttonWords: words('Pick up') } : {},
      params: [],
      body: [say('Got it!')],
    })),
    onKeys(['e'], 'fireOnceOnPress', [say('Hop!')]),
  ]);

interface Tried {
  told: string[];
  pad: { axes: number[]; buttons: { pressed: boolean }[] };
  plug(on: boolean): void;
}

/** What the film's worker is told of the controls since the last look, and a gamepad to press. */
async function watchControls(page: Page) {
  await page.addInitScript(() => {
    const told: string[] = [];
    const pad = {
      index: 0,
      id: 'Pretend gamepad',
      connected: true,
      mapping: 'standard',
      axes: [0, 0],
      buttons: Array.from({ length: 17 }, () => ({ pressed: false })),
    };
    let there = false;
    Object.assign(window, {
      told,
      pad,
      plug: (on: boolean) => {
        there = on;
        const type = on ? 'gamepadconnected' : 'gamepaddisconnected';
        window.dispatchEvent(Object.assign(new Event(type), { gamepad: pad }));
      },
    });
    navigator.getGamepads = () => (there ? [pad] : []) as unknown as Gamepad[];
    const post = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (this: Worker, ...args: Parameters<typeof post>) {
      const e = (args[0] as { event?: Record<string, unknown> } | null)?.event;
      if (e?.kind === 'steer') told.push(`steer ${e.across} ${e.forwards}`);
      if (e?.kind === 'button' || e?.kind === 'buttonRelease') told.push(`${e.kind} ${e.button}`);
      return post.apply(this, args);
    } as typeof post;
  });
  return () => page.evaluate(() => (window as unknown as Tried).told.splice(0));
}

test('a joystick, its buttons, a keyboard and a gamepad all reach the film (spec 22, 5.2)', async ({
  page,
}) => {
  const told = await watchControls(page);

  await openFilm(page, joystickGame(), 'Blocks');
  // The maker is told what the words on a button are for, beside its event.
  const hint = page.getByText(/^Words on the button: say what it does in one or two short words/);
  await expect(hint).toHaveCount(0);
  await page.getByRole('tab', { name: /button 1/i }).click();
  await expect(hint).toBeVisible();
  await page.getByRole('tab', { name: 'Screening room' }).click();
  const room = page.getByRole('region', { name: 'Rough cut' });
  const button = (name: string) => room.getByRole('button', { name, exact: true });
  await expect(button('Play')).toBeEnabled({ timeout: 60_000 });
  await button('Play').click();
  await expect(button('Pause')).toBeVisible();

  // Pause is there while the film gets ready too, when a key does nothing: wait for its clock.
  const bar = room.getByRole('slider', { name: /film/i });
  await expect.poll(async () => Number(await bar.getAttribute('aria-valuenow'))).toBeGreaterThan(0);

  // With the row hidden, the letters steer, and 1 is button 1.
  await page.keyboard.down('w');
  await page.keyboard.up('w');
  await page.keyboard.press('1');
  await expect.poll(told).toEqual(['steer 0 1', 'steer 0 0', 'button 1', 'buttonRelease 1']);

  await button('Show buttons').click();
  await expect(button('Pick up')).toBeVisible();
  await expect(button('Button 2')).toBeVisible();
  await expect(button('E key')).toBeVisible();
  expect((await new AxeBuilder({ page }).include('.ss-keys').analyze()).violations).toEqual([]);

  // Dragged all the way right, then let go away from it.
  const stick = (await page.locator('.ss-joystick').boundingBox())!;
  const [x, y] = [stick.x + stick.width / 2, stick.y + stick.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 200, y);
  await expect.poll(async () => (await told()).at(-1)).toBe('steer 1 0');
  await page.mouse.up();
  await expect.poll(told).toEqual(['steer 0 0']);
  await button('Pick up').click();
  expect(await told()).toEqual(['button 1', 'buttonRelease 1']);

  // Kept on, a corner takes no holding, and a pause lets go of it all.
  await button('Use arrow buttons instead').click();
  await room.getByText('Press again to stop', { exact: true }).click();
  await button('Up arrow').click();
  await button('Left arrow').click();
  await expect.poll(async () => (await told()).at(-1)).toBe('steer -1 1');
  await button('Pause').click();
  await expect.poll(told).toEqual(['steer 0 0']);
  await button('Play').click();
  await expect(button('Pause')).toBeVisible();

  await page.evaluate(() => (window as unknown as Tried).plug(true));
  await expect(page.getByText('Gamepad ready.')).toBeVisible();
  await page.evaluate(() => {
    const { pad } = window as unknown as Tried;
    pad.axes[1] = -1;
    pad.buttons[1]!.pressed = true;
  });
  await expect.poll(told).toEqual(['steer 0 1', 'button 2']);
  await page.evaluate(() => (window as unknown as Tried).plug(false));
  await expect(
    page.getByText('The gamepad has disconnected, so the film is paused.'),
  ).toBeVisible();
  await expect(button('Play')).toBeVisible();
  expect((await told()).filter((t) => !t.startsWith('button 2'))).toEqual([
    'steer 0 0',
    'buttonRelease 2',
  ]);
});

/** The demo film, whose first two scenes only wait for button 1, and each goes on by it. */
function twoDoors() {
  const p = demoProduction();
  const types = p.program.types.map((t) => {
    const at = p.scenes.findIndex((s) => t.methods.some((m) => m.id === s.method));
    if (at !== 0 && at !== 1) return t;
    const next: Statement = {
      id: id(),
      kind: 'call',
      target: self(),
      callee: { kind: 'story', name: 'goToScene' },
      args: { scene: words(p.scenes[at + 1]!.id) },
      details: {},
    };
    const press: ListenerDecl = {
      id: id(),
      kind: 'listener',
      event: 'buttonPress',
      args: { button: choice('JoystickButton', 'button1') },
      details: {},
      params: [],
      body: [next],
    };
    return {
      ...t,
      listeners: [press],
      methods: t.methods.map((m) => (m.id === p.scenes[at]!.method ? { ...m, body: [] } : m)),
    };
  });
  return saveProduction(withFilmKind({ ...p, program: { ...p.program, types } }, 'interactive'));
}

test('a button held as the scene changes isn’t a new press in the next (spec 22, 5.2)', async ({
  page,
}) => {
  test.setTimeout(150_000);
  await openFilm(page, twoDoors(), 'Blocks');
  await page.getByRole('tab', { name: 'Screening room' }).click();
  const room = page.getByRole('region', { name: 'Rough cut' });
  const button = (name: string) => room.getByRole('button', { name, exact: true });
  const label = room.locator('.sr-player-label');
  await button('Play').click({ timeout: 60_000 });
  await button('Show buttons').click();
  await expect(room.getByText(/^This scene is waiting/)).toBeVisible({ timeout: 30_000 });
  await button('Button 1').hover();
  await page.mouse.down();
  await expect(label).toHaveText(/^Scene 2/);
  await page.waitForTimeout(1_000);
  await expect(label).toHaveText(/^Scene 2/);
  await page.mouse.up();
  await page.waitForTimeout(500);
  await expect(label).toHaveText(/^Scene 2/);
  // Pressed again, it goes on.
  await button('Button 1').click();
  await expect(label).toHaveText(/^Scene 3/);
});

test('the space bar on the on-screen Space is one press, let go once', async ({ page }) => {
  test.setTimeout(150_000);
  const release = film((say) => [onKeys(['space'], 'fireOnceOnRelease', [say('Let go!')])]);
  await openFilm(page, release, 'Blocks');
  await page.getByRole('tab', { name: 'Screening room' }).click();
  const room = page.getByRole('region', { name: 'Rough cut' });
  const button = (name: string) => room.getByRole('button', { name, exact: true });
  await expect(button('Play')).toBeEnabled({ timeout: 60_000 });
  await listen(page);
  await button('Show buttons').click();
  await button('Play').click();
  await expect(button('Pause')).toBeVisible({ timeout: 30_000 });
  // Pause shows a moment before the scene starts, and a key pressed until then does nothing.
  await expect(button('Space key')).not.toHaveAttribute('aria-disabled');
  await button('Space key').focus();
  await heard(page);
  await page.keyboard.down(' ');
  await page.waitForTimeout(300);
  await page.keyboard.up(' ');
  await expect(room.getByText('Let go!')).toBeVisible();
  expect(await heard(page)).toEqual(['  down', '  up']);
});

test('a keyboard alone can steer where the scene’s own events have its keys (spec 22, 5.2)', async ({
  page,
}) => {
  test.setTimeout(150_000);
  const told = await watchControls(page);
  const steers = (key: string) =>
    film((say) => [
      {
        id: id(),
        kind: 'listener',
        event: 'steerWithJoystick',
        args: { object: (say('') as Extract<Statement, { kind: 'call' }>).target },
        details: {},
        params: [],
        body: [],
      },
      onKeys(['up', key], 'fireOnceOnPress', [say('Hop!')]),
    ]);
  await openFilm(page, steers('w'), 'Blocks');
  const note = page.getByText(/^The arrow keys and W, A, S and D can’t steer in this scene/);
  await expect(note).toHaveCount(0);
  await page.getByRole('tab', { name: /joystick/ }).click();
  await expect(note).toBeVisible();

  await page.getByRole('tab', { name: 'Screening room' }).click();
  const room = page.getByRole('region', { name: 'Rough cut' });
  const button = (name: string) => room.getByRole('button', { name, exact: true });
  await expect(button('Play')).toBeEnabled({ timeout: 60_000 });
  const reach = async (what: ReturnType<typeof button>) => {
    for (let i = 0; i < 25; i++) {
      if (await what.evaluate((e) => e === document.activeElement)) return;
      await page.keyboard.press('Shift+Tab');
    }
    throw new Error('It can’t be reached with Tab.');
  };
  await button('Play').focus();
  await page.keyboard.press('Enter');
  await expect(button('Pause')).toBeVisible();
  // No key steers until the scene starts either, so this waits for its clock.
  const bar = room.getByRole('slider', { name: /film/i });
  await expect.poll(async () => Number(await bar.getAttribute('aria-valuenow'))).toBeGreaterThan(0);
  // Up and W are the event's now, so nothing steers.
  await page.keyboard.press('d');
  expect(await told()).toEqual([]);

  await reach(button('Show buttons'));
  await page.keyboard.press('Enter');
  await reach(button('Use arrow buttons instead'));
  await page.keyboard.press('Enter');
  // The scene has buttons for its own keys too, so there are two for Up: the joystick's is first.
  await reach(button('Right arrow'));
  await page.keyboard.down('Enter');
  await expect.poll(told).toEqual(['steer 1 0']);
  await page.keyboard.up('Enter');
  await expect.poll(told).toEqual(['steer 0 0']);
});

/** Each move the film's code has asked the stage for since the last look, in metres. */
async function watchMoves(page: Page) {
  await page.addInitScript(() => {
    const moves: number[] = [];
    Object.assign(window, { moves });
    const Real = window.Worker;
    window.Worker = class extends Real {
      constructor(...args: ConstructorParameters<typeof Worker>) {
        super(...args);
        this.addEventListener('message', ({ data }) => {
          for (const c of data?.type === 'commands' ? data.commands : [])
            if (c.kind === 'translate') moves.push(Math.hypot(c.by.x, c.by.y, c.by.z));
        });
      }
    };
  });
  return () =>
    page.evaluate(() => (window as unknown as { moves: number[] }).moves.splice(0)) as Promise<
      number[]
    >;
}

test('a held arrow moves things steadily until it’s let go, and a tap is one step (spec 22, 5.2)', async ({
  page,
}) => {
  test.setTimeout(150_000);
  const moved = await watchMoves(page);
  const arrows = film((say) => {
    const { target } = say('') as Extract<Statement, { kind: 'call' }>;
    const args = { object: target! };
    const event = 'moveWithArrowKeys';
    return [{ id: id(), kind: 'listener', event, args, details: {}, params: [], body: [] }];
  });
  await openFilm(page, arrows, 'Blocks');
  await page.getByRole('tab', { name: 'Screening room' }).click();
  const room = page.getByRole('region', { name: 'Rough cut' });
  const button = (name: string) => room.getByRole('button', { name, exact: true });
  await expect(button('Play')).toBeEnabled({ timeout: 60_000 });
  await button('Show buttons').click();
  await button('Play').click();
  await expect(button('Pause')).toBeVisible({ timeout: 30_000 });
  await page.locator('.sr-canvas canvas').focus();
  // Pause shows a moment before the scene starts, and a key pressed until then moves nothing.
  const tapped = async () => {
    await page.keyboard.press('ArrowUp');
    await page.waitForTimeout(200);
    return (await moved()).length;
  };
  await expect.poll(tapped).toBeGreaterThan(0);
  await page.waitForTimeout(300);
  await moved();

  const ways = {
    keyboard: [() => page.keyboard.down('ArrowUp'), () => page.keyboard.up('ArrowUp')],
    'on the screen': [
      async () => {
        await button('Up arrow').hover();
        await page.mouse.down();
      },
      () => page.mouse.up(),
    ],
  } as const;
  for (const [way, [down, up]] of Object.entries(ways)) {
    await down();
    await up();
    await expect.poll(moved, way).toEqual([0.25]);
    await down();
    await page.waitForTimeout(1_500);
    await up();
    // What was on its way as it was let go.
    await page.waitForTimeout(300);
    const [step, ...on] = await moved();
    expect(step, way).toBe(0.25);
    expect(new Set(on), way).toEqual(new Set([0.125]));
    const metres = on.length * 0.125;
    // 2.5 metres a second for 1.25 seconds, and longer where the computer is busy: never 19 in 3.
    expect(metres, way).toBeGreaterThan(2);
    expect(metres, way).toBeLessThan(6);
    await page.waitForTimeout(500);
    expect(await moved(), way).toEqual([]);
  }

  // Held as the focus moves to a button, it goes on, and is still let go (S3's #1714).
  await page.locator('.sr-canvas canvas').focus();
  await page.keyboard.down('ArrowUp');
  await button('Pause').focus();
  await page.waitForTimeout(700);
  expect((await moved()).length).toBeGreaterThan(3);
  await page.keyboard.up('ArrowUp');
  await page.waitForTimeout(300);
  await moved();
  await page.waitForTimeout(500);
  expect(await moved()).toEqual([]);

  // Paused with a key still down, and let go before it plays on.
  await page.locator('.sr-canvas canvas').focus();
  await page.keyboard.down('ArrowUp');
  await page.waitForTimeout(500);
  await button('Pause').click();
  await page.keyboard.up('ArrowUp');
  await button('Play').click();
  await page.waitForTimeout(300);
  await moved();
  await page.waitForTimeout(500);
  expect(await moved()).toEqual([]);
});

for (const editor of ['Blocks', 'Tiles'] as const)
  test(`a joystick game made from the menus in ${editor} steers in both players (27.4)`, async ({
    page,
  }) => {
    test.setTimeout(150_000);
    const told = await watchControls(page);
    // Its first scene does nothing yet.
    await openFilm(
      page,
      film(() => []),
      editor,
    );
    const add = async (event: string, open: string, choose: string) => {
      await page.getByRole('button', { name: 'New in scene 1' }).click();
      await page.getByRole('menuitem', { name: event, exact: true }).click();
      await page.locator('.pr-code').getByRole('button', { name: open }).click();
      await page.getByRole('menuitem', { name: choose, exact: true }).click();
      await expect(
        page.getByRole('tab', { name: event.replace('???', choose), exact: true }),
      ).toBeVisible();
    };
    await add('steer ??? with the joystick', 'what moves', 'penguin');
    await add('when ??? is pressed', 'which button', 'button 1');

    /** Pushes the joystick forwards for a moment, then presses the button. */
    const steer = async () => {
      const picture = page.locator('canvas').filter({ visible: true }).first();
      const stick = page.locator('.ss-joystick').filter({ visible: true });
      const button = page.getByRole('button', { name: 'Button 1', exact: true });
      // It takes no push until the film plays.
      await expect(button).toBeEnabled({ timeout: 30_000 });
      const before = await picture.screenshot();
      const { x, y, width, height } = (await stick.boundingBox())!;
      await page.mouse.move(x + width / 2, y + height / 2);
      await page.mouse.down();
      await page.mouse.move(x + width / 2, y - height);
      await expect.poll(async () => (await told()).at(-1)).toBe('steer 0 1');
      await page.waitForTimeout(1_000);
      await page.mouse.up();
      await expect.poll(told).toEqual(['steer 0 0']);
      expect((await picture.screenshot()).equals(before), 'the penguin has moved').toBe(false);
      await button.click();
      await expect.poll(told).toEqual(['button 1', 'buttonRelease 1']);
    };

    const rehearse = page.getByRole('button', { name: 'Rehearse', exact: true });
    await expect(rehearse).toBeEnabled({ timeout: 60_000 });
    await rehearse.click();
    await page.getByRole('button', { name: 'Show buttons' }).click();
    await steer();

    await page.getByRole('tab', { name: 'Screening room' }).click();
    const room = page.getByRole('region', { name: 'Rough cut' });
    const play = room.getByRole('button', { name: 'Play', exact: true });
    await expect(play).toBeEnabled({ timeout: 60_000 });
    await play.click();
    const show = room.getByRole('button', { name: 'Show buttons' });
    if ((await show.count()) > 0) await show.click();
    await steer();
  });

test('two keys held at once both go on, and each stops as it’s let go (spec 18)', async ({
  page,
}) => {
  test.setTimeout(150_000);
  // What the film's own code is told of each key.
  await page.addInitScript(() => {
    const told: string[] = [];
    Object.assign(window, { told });
    const post = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (message: unknown, ...more: never[]) {
      const { type, event } = message as { type?: string; event?: { kind: string; key: string } };
      if (type === 'event' && event?.kind.startsWith('key'))
        told.push(`${event.kind} ${event.key}`);
      post.call(this, message, ...more);
    };
  });
  const told = () => page.evaluate(() => (window as unknown as { told: string[] }).told.splice(0));
  const count = (all: string[], what: string) => all.filter((t) => t === what).length;

  // A computer repeats the last key that went down, and no other.
  let last: string | null = null;
  const down = async (key: string) => {
    last = key;
    await page.keyboard.down(key);
  };
  const up = async (key: string) => {
    if (last === key) last = null;
    await page.keyboard.up(key);
  };
  const hold = async (ms: number) => {
    for (const until = Date.now() + ms; Date.now() < until;) {
      if (last) await page.keyboard.down(last);
      await page.waitForTimeout(40);
    }
    return told();
  };

  const { room, button } = await screeningRoom(page);
  // From the button, before the picture has the focus: the keys are passed on.
  await button('Play').click();
  await expect(button('Pause')).toBeVisible({ timeout: 30_000 });
  await expect
    .poll(async () => {
      await page.keyboard.press('ArrowLeft');
      return count(await told(), 'key left');
    })
    .toBeGreaterThan(0);

  for (const from of ['the button', 'the picture']) {
    if (from === 'the picture') await page.locator('.sr-canvas canvas').focus();
    await down('ArrowUp');
    await hold(600);
    await down('ArrowLeft');
    const both = await hold(1_500);
    expect(count(both, 'key up'), from).toBeGreaterThan(8);
    expect(count(both, 'key left'), from).toBeGreaterThan(8);
    await up('ArrowLeft');
    await told();
    const one = await hold(800);
    expect(count(one, 'key up'), from).toBeGreaterThan(4);
    expect(count(one, 'key left'), from).toBe(0);
    await up('ArrowUp');
    expect(count(await told(), 'keyRelease up'), from).toBe(1);
    expect(await hold(400), from).toEqual([]);
  }

  // Shift as it's held, so it's let go as a capital.
  await down('w');
  await hold(300);
  await down('Shift');
  await hold(300);
  await page.keyboard.up('W');
  expect(count(await told(), 'keyRelease w')).toBe(1);
  await up('Shift');
  await told();
  expect(await hold(400)).toEqual([]);

  // A question opens and takes the keyboard; both are let go before it's answered.
  await down('ArrowUp');
  await hold(300);
  await down('g');
  const box = room.getByRole('group', { name: 'Question' });
  await expect(box.getByText('Open the gate?')).toBeFocused();
  await told();
  expect((await hold(400)).filter((t) => t.startsWith('key '))).toEqual([]);
  await up('g');
  await up('ArrowUp');
  await box.getByRole('button', { name: 'Yes' }).click();
  await expect(room.getByText('It opens.')).toBeVisible();
  await told();
  expect(await hold(400)).toEqual([]);

  // Paused with both down, and let go before it plays on.
  await page.locator('.sr-canvas canvas').focus();
  await down('ArrowUp');
  await hold(300);
  await down('ArrowLeft');
  await hold(300);
  await button('Pause').click();
  await told();
  expect((await hold(300)).filter((t) => t.startsWith('key '))).toEqual([]);
  await up('ArrowLeft');
  await up('ArrowUp');
  await button('Play').click();
  await told();
  expect(await hold(400)).toEqual([]);
});
