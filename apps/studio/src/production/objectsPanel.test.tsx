import { addObject, exampleProduction, withObject, type Production } from '@storystage/production';
import {
  STARTING_SIZE,
  classOfShape,
  originHeight,
  shapeOf,
  type BackstageId,
  type LightKind,
  type LightLook,
  type StandIn,
} from '@storystage/story-api';
import { ThemeRoot } from '@storystage/ui';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { useStudio, type Studio } from '../studio.ts';
import { ObjectsPanel } from './ObjectsPanel.tsx';
import { aimedAt, fieldOf, rotationOf } from './setup.ts';
import { stageFolds } from './folds.ts';

// Both cards beside the stage start rolled up; these tests use what's in them.
beforeEach(() => stageFolds.set({ objects: false, check: false }));

// Objects in this scene on its own (07-ux 7.2): its boxes. `sceneEditing.test.tsx` has it with the
// stage.

const ITEMS: Record<LightKind, LightLook> = {
  point: { kind: 'point', colour: '#ffd9a0', brightness: 0.8, reach: 5 },
  spot: { kind: 'spot', colour: '#ffffff', brightness: 1, reach: 8, coneDegrees: 30 },
};

function show(p: Production, chosen: string, takesPaint?: () => boolean, isPerson?: () => boolean) {
  const said: string[] = [];
  let latest: Studio;
  function View() {
    const studio = (latest = useStudio(p));
    return (
      <ThemeRoot>
        <ObjectsPanel
          studio={studio}
          scene={p.scenes[0]!.id}
          chosen={chosen}
          onChoose={() => {}}
          modelName={() => null}
          onAnnounce={(w) => said.push(w)}
          lightOf={(o) => ITEMS[o.model === 'light/spot' ? 'spot' : 'point']}
          {...(takesPaint ? { takesPaint } : {})}
          {...(isPerson ? { isPerson } : {})}
        />
      </ThemeRoot>
    );
  }
  render(<View />);
  return {
    said,
    studio: () => latest,
    object: (id: string) => latest.production.scenes[0]!.setup.objects.find((o) => o.id === id)!,
  };
}

describe('the boxes of what’s chosen', () => {
  it('leave a dragged object where it is when a learner only tabs through them', async () => {
    const p = exampleProduction();
    const o = p.scenes[0]!.setup.objects[0]!;
    const transform = {
      ...o.transform,
      position: { x: 1.234, y: 0, z: 2.345 },
      rotation: rotationOf(0.3),
    };
    const dragged = withObject(p, p.scenes[0]!.id, o.id, { transform });
    if ('code' in dragged) throw new Error(dragged.code);
    const { object } = show(dragged, o.id);
    const user = userEvent.setup();
    await user.click(screen.getByRole('textbox', { name: 'x (m)' }));
    for (let i = 0; i < 5; i++) await user.tab();
    expect(object(o.id).transform).toEqual(transform);
  });
});

/** The example's first object, somewhere no box's step lands. */
function offStep(change: { x?: number; turn?: number; size?: number }) {
  const p = exampleProduction();
  const o = p.scenes[0]!.setup.objects[0]!;
  const { x = 0, turn = 0, size = 1 } = change;
  const transform = {
    position: { x, y: 0, z: 0 },
    rotation: rotationOf(turn),
    scale: { x: size, y: size, z: size },
  };
  const moved = withObject(p, p.scenes[0]!.id, o.id, { transform });
  if ('code' in moved) throw new Error(moved.code);
  return { ...show(moved, o.id), id: o.id, transform };
}

describe('a number that isn’t on its box’s step', () => {
  const box = (name: string) => screen.getByRole<HTMLInputElement>('textbox', { name });

  it('is shown as it is', () => {
    offStep({ x: 1.27, turn: 0.23, size: 1.37 });
    expect(box('x (m)').value).toBe('1.27');
    expect(box('Turn (turns)').value).toBe('0.23');
    expect(box('Size').value).toBe('1.37');
  });

  it('is kept as it’s typed, and isn’t called wrong', async () => {
    const { object, id } = offStep({ turn: 0.25 });
    const user = userEvent.setup();
    for (const [name, value] of [
      ['x (m)', '1.27'],
      ['Turn (turns)', '0.3'],
      ['Size', '1.37'],
    ] as const) {
      await user.clear(box(name));
      await user.type(box(name), `${value}{Enter}`);
      expect(box(name).value).toBe(value);
      expect(box(name).getAttribute('aria-invalid')).toBeNull();
    }
    const t = object(id).transform;
    expect([t.position.x, fieldOf(t, 'turn'), t.scale.x]).toEqual([1.27, 0.3, 1.37]);
  });

  it('goes to the next step either way with the arrows, and to its limits with Home and End', async () => {
    const { object, id } = offStep({ turn: 0.23, size: 1.37 });
    const user = userEvent.setup();
    const turn = () => fieldOf(object(id).transform, 'turn');
    await user.click(box('Turn (turns)'));
    await user.keyboard('{ArrowUp}');
    expect(turn()).toBe(0.25);
    await user.keyboard('{ArrowUp}');
    expect(turn()).toBe(0.375);
    await user.clear(box('Turn (turns)'));
    await user.keyboard('0.3{ArrowDown}');
    expect(turn()).toBe(0.25);
    await user.click(box('Size'));
    await user.keyboard('{ArrowDown}');
    expect(object(id).transform.scale.x).toBe(1.3);
    await user.keyboard('{End}');
    expect(object(id).transform.scale.x).toBe(10);
    await user.keyboard('{ArrowUp}');
    expect(object(id).transform.scale.x).toBe(10);
    await user.keyboard('{Home}');
    expect(object(id).transform.scale.x).toBe(0.1);
  });

  it('stays exactly as it is, past what the box shows, when a learner only tabs through', async () => {
    const { object, id, transform } = offStep({ x: 133.37064, turn: 0.234567, size: 1.23456 });
    const user = userEvent.setup();
    await user.click(box('x (m)'));
    for (let i = 0; i < 5; i++) await user.tab();
    expect(object(id).transform).toEqual(transform);
  });

  it('is kept within its limits', async () => {
    const { object, id } = offStep({});
    const user = userEvent.setup();
    await user.clear(box('Size'));
    await user.type(box('Size'), '12.34{Enter}');
    expect(object(id).transform.scale.x).toBe(10);
    expect(box('Size').value).toBe('10');
  });
});

/** The example with lights in its first scene: "lamp", "lamp2", … */
function lit(kinds: readonly LightKind[]): Production {
  return kinds.reduce<Production>((p, kind) => {
    const added = addObject(
      p,
      p.scenes[0]!.id,
      {
        model: `light/${kind}` as BackstageId,
        class: 'Light',
        name: 'lamp',
        transform: {
          position: { x: 0, y: 2, z: 0 },
          rotation: aimedAt(0.25, kind === 'spot' ? 45 : 0),
          scale: { x: 1, y: 1, z: 1 },
        },
      },
      'Add lamp',
    );
    if (!added.ok) throw new Error(added.refusal.code);
    return added.step.production;
  }, exampleProduction());
}

const boxNames = () =>
  screen.getAllByRole('textbox').map((b) => (b as HTMLInputElement).labels![0]!.textContent);
const type = async (name: string, value: string) => {
  const user = userEvent.setup();
  const box = screen.getByRole('textbox', { name });
  await user.clear(box);
  await user.type(box, `${value}{Enter}`);
};

describe('an object’s colour (07-ux 7.2; the owner, 24 Dec 2026)', () => {
  const colour = () => screen.queryByRole('button', { name: /Colour$/ });
  const first = (p: Production) => p.scenes[0]!.setup.objects[0]!.id as string;
  const painted = (p: Production, paint: string) => {
    const next = withObject(p, p.scenes[0]!.id, first(p), { paint });
    if ('code' in next) throw new Error(next.code);
    return next;
  };
  const pick = async (name: string) => {
    await userEvent.click(colour()!);
    await userEvent.click(screen.getByRole('option', { name }));
  };

  it('starts as the model’s own, and is chosen, changed and undone a step at a time', async () => {
    const p = exampleProduction();
    const { object, studio } = show(p, first(p));
    expect(colour()!.textContent).toContain('Original colours');
    await pick('light blue');
    expect(object(first(p)).paint).toBe('lightBlue');
    expect(colour()!.textContent).toContain('light blue');
    expect(studio().undoLabel).toBe(`Change ${first(p)}’s colour`);
    await pick('red');
    expect(object(first(p)).paint).toBe('red');
    act(() => studio().undo());
    expect(object(first(p)).paint).toBe('lightBlue');
    // Back to the model's own: nothing is left in the film.
    await pick('Original colours');
    expect('paint' in object(first(p))).toBe(false);
  });

  it('keeps a colour that isn’t on the list, as an Alice world can have', async () => {
    const p = exampleProduction();
    const { object } = show(painted(p, '#336699'), first(p));
    expect(colour()!.textContent).toContain('mixed dark blue (#336699)');
    await userEvent.click(colour()!);
    const list = screen.getByRole('listbox', { name: /Colour/ });
    const offered = within(list)
      .getAllByRole('option')
      .map((o) => o.textContent);
    expect(offered.slice(0, 2)).toEqual(['Original colours', 'mixed dark blue (#336699)']);
    await userEvent.keyboard('{Escape}');
    expect(object(first(p)).paint).toBe('#336699');
  });

  describe('by its code (the owner, 1 Jan 2027)', () => {
    const box = () =>
      screen.queryByRole<HTMLInputElement>('textbox', { name: 'Colour code (hex)' });
    const WRONG =
      'That isn’t a colour code. Type # and six characters, using only 0 to 9 and A to F.';
    const open = async () => {
      await userEvent.click(colour()!);
      const all = screen.getAllByRole('option');
      expect(all.at(-1)!.textContent).toBe('Type a colour code…');
      await userEvent.click(all.at(-1)!);
    };

    it('is any colour, in one step to undo', async () => {
      const p = exampleProduction();
      const { object, studio } = show(p, first(p));
      await open();
      // Nothing changes until it's used.
      expect('paint' in object(first(p))).toBe(false);
      expect(box()!.value).toBe('');
      const named = () => screen.getByRole('status').textContent;
      await userEvent.type(box()!, '3A7');
      expect(named()).toBe('');
      await userEvent.type(box()!, 'bd5');
      expect(named()).toBe('mixed blue');
      expect('paint' in object(first(p))).toBe(false);
      await userEvent.keyboard('{Enter}');
      expect(object(first(p)).paint).toBe('#3a7bd5');
      expect(box()).toBeNull();
      expect(colour()!.textContent).toContain('mixed blue (#3A7BD5)');
      expect(document.activeElement).toBe(colour());
      expect(studio().undoLabel).toBe(`Change ${first(p)}’s colour`);
      act(() => studio().undo());
      expect('paint' in object(first(p))).toBe(false);
    });

    it('starts with the colour there now, and keeps a name where it has one', async () => {
      const p = exampleProduction();
      const { object } = show(painted(p, 'lightBlue'), first(p));
      await open();
      expect(box()!.value).toBe('#95A6D8');
      await userEvent.clear(box()!);
      await userEvent.type(box()!, '#f00');
      await userEvent.click(screen.getByRole('button', { name: 'Use this colour' }));
      expect(object(first(p)).paint).toBe('red');
    });

    it('says why a wrong code won’t do, and changes nothing', async () => {
      const p = exampleProduction();
      const { object } = show(p, first(p));
      await open();
      // An empty box gets the same words, and nothing's said while somebody's still typing.
      await userEvent.keyboard('{Enter}');
      expect(screen.getByRole('alert').textContent).toBe(WRONG);
      await userEvent.type(box()!, '#12345G');
      expect(screen.getByRole('alert').textContent).toBe('');
      await userEvent.keyboard('{Enter}');
      expect(screen.getByRole('alert').textContent).toBe(WRONG);
      expect(box()!.getAttribute('aria-invalid')).toBe('true');
      const said = box()!.getAttribute('aria-describedby')!.split(' ');
      expect(said.map((id) => document.getElementById(id)?.textContent)).toContain(WRONG);
      expect('paint' in object(first(p))).toBe(false);
      await userEvent.type(box()!, '{Backspace}6');
      expect(screen.getByRole('alert').textContent).toBe('');
      await userEvent.keyboard('{Enter}');
      expect(object(first(p)).paint).toBe('#123456');
    });

    it.each(['Escape', 'Cancel'])('%s leaves the colour alone', async (how) => {
      const p = exampleProduction();
      const { object } = show(painted(p, '#336699'), first(p));
      await open();
      await userEvent.clear(box()!);
      await userEvent.type(box()!, '#ffffff');
      if (how === 'Escape') await userEvent.keyboard('{Escape}');
      else await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
      expect(box()).toBeNull();
      expect(object(first(p)).paint).toBe('#336699');
      expect(document.activeElement).toBe(colour());
    });
  });

  it('isn’t offered for a model that glows, unless it has a paint to take off', () => {
    const p = exampleProduction();
    show(p, first(p), () => false);
    expect(colour()).toBeNull();
    cleanup();
    show(painted(p, 'red'), first(p), () => false);
    expect(colour()).not.toBeNull();
  });

  it('says it colours all of a person, and only a person', () => {
    const p = exampleProduction();
    const all = `This colours all of ${first(p)}: skin, hair and clothes.`;
    show(p, first(p), undefined, () => true);
    // With the list, so a screen reader hears it there too.
    const said = colour()!.getAttribute('aria-describedby')!.split(' ');
    expect(said.map((id) => document.getElementById(id)?.textContent)).toContain(all);
    cleanup();
    show(p, first(p));
    expect(screen.queryByText(/^This colours all of/)).toBeNull();
  });

  it('isn’t added to a light, which has its own', () => {
    show(lit(['point']), 'lamp');
    expect(screen.getAllByRole('button', { name: /Colour$/ })).toHaveLength(1);
  });
});

describe('a placed light (spec 21 section 5)', () => {
  it('has its place, turn, brightness and reach, and no size, tilt or cone', () => {
    show(lit(['point']), 'lamp');
    expect(boxNames()).toEqual([
      'x (m)',
      'y (m)',
      'z (m)',
      'Turn (turns)',
      'Brightness (0 to 1)',
      'Reach (m)',
    ]);
  });

  it('has a tilt and a cone too when it’s a spotlight', () => {
    show(lit(['spot']), 'lamp');
    expect(boxNames()).toEqual([
      'x (m)',
      'y (m)',
      'z (m)',
      'Turn (turns)',
      'Tilt (° down)',
      'Brightness (0 to 1)',
      'Reach (m)',
      'Beam width (°)',
    ]);
    expect(screen.getByRole<HTMLInputElement>('textbox', { name: 'Tilt (° down)' }).value).toBe(
      '45',
    );
    expect(screen.getByRole<HTMLInputElement>('textbox', { name: 'Beam width (°)' }).value).toBe(
      '30',
    );
  });

  it('keeps only what differs from its item, each change one step to undo', async () => {
    const { studio, object } = show(lit(['spot']), 'lamp');
    await type('Brightness (0 to 1)', '0.5');
    expect(object('lamp').light).toEqual({ brightness: 0.5 });
    expect(studio().undoLabel).toBe('Change lamp’s brightness');
    await type('Beam width (°)', '60');
    expect(object('lamp').light).toEqual({ brightness: 0.5, coneDegrees: 60 });
    await type('Brightness (0 to 1)', '1');
    await type('Beam width (°)', '30');
    expect('light' in object('lamp')).toBe(false);
  });

  it('keeps a value between its box’s steps', async () => {
    const { object } = show(lit(['spot']), 'lamp');
    await type('Brightness (0 to 1)', '0.52');
    await type('Reach (m)', '5.25');
    await type('Tilt (° down)', '22.5');
    expect(object('lamp').light).toEqual({ brightness: 0.52, reach: 5.25 });
    expect(fieldOf(object('lamp').transform, 'tilt')).toBe(22.5);
  });

  it('takes one of the Story API’s colours, and goes back to its own', async () => {
    const { studio, object } = show(lit(['point']), 'lamp');
    const user = userEvent.setup();
    const button = () => screen.getByRole('button', { name: /Colour/ });
    expect(button().textContent).toContain('Its own colour');
    await user.click(button());
    await user.click(screen.getByRole('option', { name: 'light blue' }));
    expect(object('lamp').light).toEqual({ colour: 'lightBlue' });
    expect(studio().undoLabel).toBe('Change lamp’s colour');
    expect(button().textContent).toContain('light blue');
    await user.click(button());
    await user.click(screen.getByRole('option', { name: 'Its own colour' }));
    expect('light' in object('lamp')).toBe(false);
  });

  it('takes any colour by its code', async () => {
    const { studio, object } = show(lit(['point']), 'lamp');
    await userEvent.click(screen.getByRole('button', { name: /Colour/ }));
    await userEvent.click(screen.getByRole('option', { name: 'Type a colour code…' }));
    const box = screen.getByRole('textbox', { name: 'Colour code (hex)' });
    await userEvent.clear(box);
    await userEvent.type(box, '#3A7BD5{Enter}');
    expect(object('lamp').light).toEqual({ colour: '#3a7bd5' });
    expect(studio().undoLabel).toBe('Change lamp’s colour');
  });

  it('keeps its tilt when the Turn box turns it', async () => {
    const { studio, object } = show(lit(['spot']), 'lamp');
    await type('Turn (turns)', '0.5');
    expect(fieldOf(object('lamp').transform, 'turn')).toBe(0.5);
    expect(fieldOf(object('lamp').transform, 'tilt')).toBe(45);
    await type('Tilt (° down)', '-10');
    expect(fieldOf(object('lamp').transform, 'tilt')).toBe(-10);
    expect(fieldOf(object('lamp').transform, 'turn')).toBe(0.5);
    expect(studio().undoLabel).toBe('Tilt lamp');
  });

  it('is picked up without a word on its size, and plus doesn’t resize it', async () => {
    const { said, object } = show(lit(['spot']), 'lamp');
    const user = userEvent.setup();
    screen.getByRole('option', { name: /^lamp/ }).focus();
    await user.keyboard('{Enter}+{]}{Enter}');
    expect(object('lamp').transform.scale.x).toBe(1);
    expect(fieldOf(object('lamp').transform, 'turn')).toBe(0.375);
    expect(fieldOf(object('lamp').transform, 'tilt')).toBe(45);
    expect(said).toHaveLength(2);
    expect(said.join(' ')).not.toMatch(/size/);
  });

  it('says in its row when it’s past the three that shine', () => {
    show(lit(['point', 'spot', 'point', 'point']), 'lamp');
    const dark = screen
      .getAllByRole('option')
      .filter((o) => within(o).queryByText('Doesn’t shine: only the first three lights do.'));
    expect(dark.map((o) => o.querySelector('.pr-object-name')!.textContent)).toEqual(['lamp4']);
  });
});

describe('a simple shape and 3D text', () => {
  // The example is a linear film: what's in one already can still be changed.
  const withMade = (model: StandIn, more: { text?: string; scale?: number } = {}) => {
    const p = exampleProduction();
    const cls = classOfShape(shapeOf(model)!);
    const s = more.scale ?? 1;
    const added = addObject(
      p,
      p.scenes[0]!.id,
      {
        model,
        class: cls,
        name: 'thing',
        transform: {
          position: { x: 0, y: originHeight(model) * s, z: 0 },
          rotation: rotationOf(0),
          scale: { x: s, y: s, z: s },
        },
        ...(more.text === undefined ? {} : { text: more.text }),
      },
      'Add',
    );
    if (!added.ok) throw new Error(added.refusal.code);
    return show(added.step.production, 'thing');
  };
  const box = (name: string) => screen.queryByRole('textbox', { name }) as HTMLInputElement | null;
  const made = (shape: keyof typeof STARTING_SIZE): StandIn => ({
    standIn: shape,
    shape,
    size: STARTING_SIZE[shape],
  });
  const SIDES = ['Width (m)', 'Height (m)', 'Depth (m)', 'Across (m)', 'Thickness (m)'];

  it.each([
    ['box', ['Width (m)', 'Height (m)', 'Depth (m)']],
    ['ball', ['Across (m)']],
    ['cylinder', ['Height (m)', 'Across (m)']],
    ['cone', ['Height (m)', 'Across (m)']],
    ['disc', ['Across (m)']],
    ['ring', ['Across (m)', 'Thickness (m)']],
    ['text', []],
  ] as const)('has a %s’s own sides', (shape, sides) => {
    withMade(made(shape));
    expect(SIDES.filter((s) => box(s))).toEqual(sides);
    // One way to change how big it is: 3D text has no sides, so it keeps Size.
    expect(box('Size') !== null).toBe(shape === 'text');
  });

  it('makes a wall of a box, each side its own undo step', async () => {
    const { object, studio } = withMade(made('box'));
    const user = userEvent.setup();
    for (const [side, value] of [
      ['Width (m)', '4'],
      ['Depth (m)', '0.2'],
    ] as const) {
      await user.clear(box(side)!);
      await user.type(box(side)!, `${value}{Tab}`);
    }
    expect(object('thing').model).toMatchObject({ size: { x: 4, y: 1, z: 0.2 } });
    expect(studio().undoLabel).toBe('Change the size of thing');
    act(() => studio().undo());
    expect(object('thing').model).toMatchObject({ size: { x: 4, y: 1, z: 1 } });
  });

  it('says how big it really is, and keeps a ball on the ground as it grows', async () => {
    const { object } = withMade(made('ball'), { scale: 2 });
    const user = userEvent.setup();
    expect(box('Across (m)')!.value).toBe('2');
    await user.clear(box('Across (m)')!);
    await user.type(box('Across (m)')!, '3{Tab}');
    expect(object('thing').model).toMatchObject({ size: { x: 1.5, y: 1.5, z: 1.5 } });
    expect(object('thing').transform.position.y).toBeCloseTo(1.5);
  });

  it('changes 3D text’s words as one undo step, and says them', async () => {
    const { object, studio, said } = withMade(made('text'), { text: 'Go' });
    const user = userEvent.setup();
    const words = () => box('What it says when the scene starts')!;
    expect(words().value).toBe('Go');
    await user.clear(words());
    expect(object('thing').text).toBe('');
    expect(
      screen.getByText('With no words, nothing shows until a block changes them.'),
    ).toBeTruthy();
    await user.type(words(), 'Find{Enter}the key');
    expect(object('thing').text).toBe('Find\nthe key');
    expect(said).toEqual([]);
    await user.tab();
    expect(said).toEqual(['thing now says: Find\nthe key']);
    expect(studio().undoLabel).toBe('Change the words of thing');
    act(() => studio().undo());
    expect(object('thing').text).toBe('Go');
  });
});
