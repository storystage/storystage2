import { nodeId, type ListenerDecl } from '@storystage/ast';
import type { Timeline } from '@storystage/playback';
import { exampleProduction, sceneId, withFilmKind, type SceneStep } from '@storystage/production';
import { micros, type Micros } from '@storystage/story-api';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { RoughCut, reorder, type Place, type RoughCutProps } from './RoughCut.tsx';

const S1 = sceneId('s1');
const S2 = sceneId('s2');
const S3 = sceneId('s3');

const timeline = (over: Partial<Timeline> = {}): Timeline => ({
  scenes: [
    { scene: S1, transition: null, start: 0, length: micros(20), own: micros(20), waits: false },
    {
      scene: S2,
      transition: { kind: 'cut', duration: 0 },
      start: micros(20),
      length: micros(30),
      own: micros(30),
      waits: false,
    },
    {
      scene: S3,
      transition: { kind: 'fadeToBlack', duration: micros(1) },
      start: micros(50),
      length: micros(22),
      own: micros(22),
      waits: false,
    },
  ],
  blocks: [],
  lines: [],
  length: micros(72),
  end: { kind: 'ended' },
  missing: [],
  ...over,
});

function setup(over: Partial<RoughCutProps> = {}) {
  const props: RoughCutProps = {
    production: exampleProduction(),
    timeline: timeline(),
    time: micros(38),
    playing: false,
    onPlayPause: vi.fn(),
    onSeek: vi.fn<(t: Micros) => void>(),
    player: <canvas aria-label="Stage" />,
    captions: [],
    error: null,
    onOpenProductionStage: vi.fn(),
    onStep: vi.fn<(s: SceneStep) => void>(),
    onPlaceChange: vi.fn<(p: Place) => void>(),
    ...over,
  };
  render(<RoughCut {...props} />);
  return props;
}

describe('RoughCut', () => {
  it('shows the time so far and the length, and a bar that says it', () => {
    setup();
    expect(screen.getByText('0:38 / 1:12')).toBeTruthy();
    const bar = screen.getByRole('slider', { name: 'Where the film is' });
    expect(bar.getAttribute('aria-valuetext')).toBe('0:38 of 1:12');
  });

  it('is Pause as soon as Play is pressed, with how the voices are getting on', () => {
    const { onPlayPause } = setup({ starting: { voices: { made: 3, of: 13 } } });
    expect(screen.queryByRole('button', { name: 'Play' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
    expect(onPlayPause).toHaveBeenCalledOnce();
    expect(screen.getByRole('status').textContent).toBe(
      'Getting your characters’ voices ready. This can take a few minutes. The film will start by itself.',
    );
    const bar = screen.getByRole('progressbar', { name: 'Voices ready' });
    expect(bar.getAttribute('aria-valuetext')).toBe('3 of 13');
    cleanup();
    // With only a line or two left, it doesn't speak of minutes.
    setup({ starting: { voices: { made: 11, of: 13 } } });
    expect(screen.getByRole('status').textContent).toBe(
      'Getting your characters’ voices ready. The film will start by itself.',
    );
    cleanup();
    // Anything shorter needs no words.
    setup({ starting: { voices: null } });
    expect(screen.getByRole('button', { name: 'Pause' })).toBeTruthy();
    expect(screen.queryByRole('progressbar')).toBeNull();
  });

  it('names a segment for each scene, by number and heading', () => {
    setup();
    for (const name of ['1. Ice shelf, morning', '2. Forest, night', '3. Ice shelf, evening'])
      expect(screen.getAllByText(name).length).toBeGreaterThan(0);
  });

  it('labels the player with the scene and frame', () => {
    setup({ time: micros(21) });
    expect(screen.getByText('Scene 2 · Frame 2.1')).toBeTruthy();
  });

  it('moves 5 seconds with the arrow keys, and to the ends with Home and End', async () => {
    const props = setup();
    screen.getByRole('slider').focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(props.onSeek).toHaveBeenLastCalledWith(micros(43));
    await userEvent.keyboard('{Home}');
    expect(props.onSeek).toHaveBeenLastCalledWith(0);
    await userEvent.keyboard('{End}');
    expect(props.onSeek).toHaveBeenLastCalledWith(micros(72));
  });

  it('plays from where the bar is clicked', () => {
    const props = setup();
    const bar = screen.getByRole('slider');
    bar.getBoundingClientRect = () => ({ left: 0, width: 720, top: 0, height: 10 }) as DOMRect;
    fireEvent.click(bar, { clientX: 360 });
    expect(props.onSeek).toHaveBeenCalledWith(micros(36));
  });

  it('has one button for Play and Pause', async () => {
    const props = setup();
    await userEvent.click(screen.getByRole('button', { name: 'Play' }));
    expect(props.onPlayPause).toHaveBeenCalledOnce();
  });

  it('says Pause while playing', () => {
    setup({ playing: true });
    expect(screen.getByRole('button', { name: 'Pause' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Play' })).toBeNull();
  });

  it("plays from a scene's start when its card is chosen", async () => {
    const props = setup();
    const cards = screen.getByRole('grid', { name: 'Running order' });
    expect(cards).toBeTruthy();
    await userEvent.click(screen.getByRole('row', { name: '3. Ice shelf, evening' }));
    expect(props.onSeek).toHaveBeenCalledWith(micros(50));
  });

  it('gives each card a move handle named for its scene', () => {
    setup();
    expect(screen.getByRole('button', { name: 'Move scene 2' })).toBeTruthy();
  });

  it('marks a scene that waits for the viewer, and adds "+" to the length', () => {
    const t = timeline();
    setup({
      timeline: { ...t, scenes: t.scenes.map((s, i) => (i === 1 ? { ...s, waits: true } : s)) },
    });
    expect(screen.getByText('waits for the viewer')).toBeTruthy();
    expect(screen.getByText('0:38 / 1:12+')).toBeTruthy();
    expect(screen.getByText('0:30+')).toBeTruthy();
  });

  it('says the scene is waiting for the viewer, only while it is', () => {
    setup();
    expect(screen.queryByText(/waiting for the viewer/)).toBeNull();
    // Space and Enter press Pause unless the picture has been clicked, so those say to (D).
    const both = 'Click or tap something in the picture';
    const drag = 'Drag something in the picture';
    const all = 'Click, tap or drag something in the picture';
    for (const [events, key, note] of [
      [['clickOnObject'], null, `${both}.`],
      [['numberKeyPress'], null, 'Press a key.'],
      [['steerWithJoystick'], null, 'Use the controls under the picture.'],
      [
        ['steerWithJoystick', 'keyPress'],
        'g',
        'Use the controls under the picture, or press a key.',
      ],
      [['buttonPress', 'clickOnObject'], null, `${both}, or use the controls under it.`],
      [
        ['buttonPress', 'clickOnObject', 'numberKeyPress'],
        null,
        `${both}, use the controls under it, or press a key.`,
      ],
      // Move things and the keys' buttons are controls too, so they aren't named beside a joystick.
      [['steerWithJoystick', 'letViewerMove'], null, `${drag}, or use the controls under it.`],
      [
        ['buttonPress', 'letViewerMove', 'clickOnObject', 'keyPress'],
        'g',
        `${all}, or use the controls under it.`,
      ],
      // Any key at all has no button, so the keyboard is named (D).
      [
        ['steerWithJoystick', 'letViewerMove', 'keyPress'],
        null,
        `${drag}, use the controls under it, or press a key.`,
      ],
      [
        ['steerWithJoystick', 'letViewerMove', 'clickOnScreen', 'keyPress'],
        null,
        `${all}, use the controls under it, or press a key.`,
      ],
      [['keyPress'], 'g', 'Press a key.'],
      [['clickOnScreen', 'keyPress'], null, `${both}, or press a key.`],
      [['keyPress'], 'space', 'Click the picture first, then press a key.'],
      [['clickOnScreen', 'keyPress'], 'enter', `${both}. To use a key, click the picture first.`],
      [['letViewerMove'], null, `${drag}, or use Move things.`],
      [['letViewerMove', 'droppedOn'], null, `${drag}, or use Move things.`],
      [['clickOnObject', 'letViewerMove'], null, `${all}, or use Move things.`],
      [['letViewerMove', 'keyPress'], 'g', `${drag}, use Move things, or press a key.`],
      [
        ['letViewerMove', 'keyPress'],
        'space',
        `${drag}, or use Move things. To use a key, click the picture first.`,
      ],
      [
        ['clickOnScreen', 'letViewerMove', 'keyPress'],
        'enter',
        `${all}, or use Move things. To use a key, click the picture first.`,
      ],
      [
        ['clickOnScreen', 'keyPress', 'letViewerMove'],
        null,
        `${all}, use Move things, or press a key.`,
      ],
    ] as const) {
      cleanup();
      const p = exampleProduction();
      const second = p.scenes.find((s) => s.id === 's2')!.method;
      const listeners = events.map((event, i): ListenerDecl => ({
        id: nodeId(`waiting${i}`),
        kind: 'listener' as const,
        event,
        args: {},
        details:
          key !== null && event === 'keyPress'
            ? {
                keys: {
                  id: nodeId(`waitkeys${i}`),
                  kind: 'arrayOf' as const,
                  of: { kind: 'story' as const, name: 'Key' },
                  items: [
                    { id: nodeId(`waitkey${i}`), kind: 'enum' as const, type: 'Key', value: key },
                  ],
                },
              }
            : {},
        params: [],
        body: [],
      }));
      const types = p.program.types.map((t) =>
        t.methods.some((m) => m.id === second) ? { ...t, listeners } : t,
      );
      const production = withFilmKind({ ...p, program: { ...p.program, types } }, 'interactive');
      setup({ production, waiting: true });
      expect(screen.getByRole('status').textContent).toBe(
        `This scene is waiting for the viewer. ${note}`,
      );
    }
  });

  it('names the scene on the stage when a click has led off the bar', () => {
    const props = setup({ showing: { scene: S3, frame: null } });
    expect(screen.getByText('Scene 3')).toBeTruthy();
    expect(document.querySelector('.sr-segment[data-current]')).toBeNull();
    expect(props.onPlaceChange).toHaveBeenCalledWith({ scene: 's3', frame: null });
  });

  it("shows the captions under the picture, a thought's words in italics", () => {
    setup({ captions: [{ text: 'PIP: Hello.' }, { text: 'FOX (thinks): Hi.', thoughtFrom: 14 }] });
    expect(screen.getByText('PIP: Hello.').className).toBe('sr-caption');
    const words = screen.getByText('Hi.');
    expect(words.tagName).toBe('I');
    expect(words.parentElement!.textContent).toBe('FOX (thinks): Hi.');
  });

  it('shows an error in plain words, and opens its block on the Production stage', async () => {
    const node = nodeId('badblk');
    const props = setup({
      time: micros(21),
      error: { words: 'This block got something it can’t use.', node },
    });
    expect(screen.getByRole('alert').textContent).toBe('This block got something it can’t use.');
    await userEvent.click(screen.getByRole('button', { name: 'Fix on the Production stage' }));
    expect(props.onOpenProductionStage).toHaveBeenCalledWith(node, { scene: S2, frame: 'f2' });
  });

  it('tells the studio the current place, once for each change', () => {
    const props = setup({ time: micros(21) });
    expect(props.onPlaceChange).toHaveBeenCalledOnce();
    expect(props.onPlaceChange).toHaveBeenCalledWith({ scene: S2, frame: 'f2' });
  });

  it('shows the player and says it is getting ready while the film is measured', () => {
    setup({ timeline: null });
    expect(screen.getByRole('region', { name: 'The film' })).toBeTruthy();
    expect(screen.getAllByRole('status').map((s) => s.textContent)).toEqual([
      'Getting the film ready…',
      '',
    ]);
    expect(screen.queryByRole('slider')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Play' })).toBeNull();
  });

  it('says after 20 seconds that it can take a while, in a line of its own', () => {
    vi.useFakeTimers();
    try {
      setup({ timeline: null });
      const said = () => screen.getAllByRole('status').map((s) => s.textContent);
      act(() => void vi.advanceTimersByTime(19_999));
      expect(said()).toEqual(['Getting the film ready…', '']);
      const line = screen.getAllByRole('status')[1];
      act(() => void vi.advanceTimersByTime(1));
      expect(said()).toEqual([
        'Getting the film ready…',
        'Still getting ready. This can take a few minutes if a film is long or has a lot in it.',
      ]);
      // The same place as before, so a screen reader hears it filled.
      expect(screen.getAllByRole('status')[1]).toBe(line);
    } finally {
      vi.useRealTimers();
    }
  });

  it("names the models a scene couldn't find, which show as outlines while the film plays on", () => {
    setup({
      timeline: timeline({
        missing: [
          {
            scene: S2,
            missing: [
              { kind: 'model', object: 'fox' as never, model: 'class/Quadruped/red-fox' as never },
              { kind: 'backdrop', id: 'class/Ground/moss' as never },
            ],
          },
        ],
      }),
    });
    expect(
      screen.getByText(
        'Scene 2 uses red fox, which this device can’t find, so it shows as an outline. Choose it again in Backstage.',
      ),
    ).toBeTruthy();
    expect(screen.getByText(/Scene 2’s backdrop isn’t all here/)).toBeTruthy();
  });

  it("names the joints a model hasn't got, and says nothing empty (S3's #542)", () => {
    setup({
      timeline: timeline({
        missing: [
          {
            scene: S1,
            missing: [
              { kind: 'joint', object: 'owl' as never, joint: 'tailFan' as never },
              { kind: 'joint', object: 'owl' as never, joint: 'crest' as never },
              { kind: 'joint', object: 'pip' as never, joint: 'wing' as never },
            ],
          },
        ],
      }),
    });
    expect(
      screen.getByText(
        'In scene 1, owl has no joints called tailFan and crest, so those parts of its pose aren’t shown.',
      ),
    ).toBeTruthy();
    expect(
      screen.getByText(
        'In scene 1, pip has no joint called wing, so that part of its pose isn’t shown.',
      ),
    ).toBeTruthy();
    expect(screen.queryByText(/which this device can’t find/)).toBeNull();
  });

  it('says how many sounds a scene plays that the film hasn’t got (decision 0076)', () => {
    setup({
      timeline: timeline({
        missing: [
          { scene: S1, missing: [{ kind: 'sound', sound: 'sn9' }] },
          {
            scene: S2,
            missing: [
              { kind: 'sound', sound: 'sn9' },
              { kind: 'sound', sound: 'kenney/impact/door-knock' },
            ],
          },
        ],
      }),
    });
    expect(
      screen.getByText('In scene 1, a sound that’s played isn’t in this film, so it’s silent.'),
    ).toBeTruthy();
    expect(
      screen.getByText(
        'In scene 2, 2 sounds that are played aren’t in this film, so they’re silent.',
      ),
    ).toBeTruthy();
  });

  it('says "they" for more than one missing model', () => {
    setup({
      timeline: timeline({
        missing: [
          {
            scene: S1,
            missing: [
              { kind: 'model', object: 'fox' as never, model: 'class/Quadruped/fox' as never },
              { kind: 'model', object: 'pip' as never, model: 'class/Flyer/penguin' as never },
            ],
          },
        ],
      }),
    });
    expect(
      screen.getByText(
        'Scene 1 uses fox and penguin, which this device can’t find, so they show as outlines. Choose them again in Backstage.',
      ),
    ).toBeTruthy();
  });

  it('says when the film is cut at 15 minutes', () => {
    setup({ timeline: timeline({ end: { kind: 'cap' } }) });
    expect(screen.getByText(/longer than 15 minutes/)).toBeTruthy();
  });

  it('says that a game goes on past the end of the bar, and what isn’t on it (S1, 30 Dec)', () => {
    const { scenes } = timeline();
    const stops = (n: number) => timeline({ scenes: scenes.slice(0, n), end: { kind: 'goesOn' } });
    setup({ timeline: stops(1) });
    expect(
      screen.getByText(/^Scene 1 may go on for as long as somebody plays.*jump to later scenes\.$/),
    ).toBeTruthy();
    cleanup();
    setup({ timeline: stops(3) });
    expect(
      screen.getByText(/^Scene 3 may go on for as long as somebody plays.*The film plays on\.$/),
    ).toBeTruthy();
    expect(screen.queryByText(/longer than 10 minutes/)).toBeNull();
  });
});

describe('reorder', () => {
  it('moves a scene as one step, and refuses a scene that is not there', () => {
    const p = exampleProduction();
    const step = reorder(p, S3, S1, 'before');
    expect(step?.production.manifest.runningOrder.map((r) => r.scene)).toEqual([S3, S1, S2]);
    expect(step?.label).toBe('Move scene 3');
    expect(reorder(p, sceneId('nope'), S1, 'before')).toBeNull();
  });
});
