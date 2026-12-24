import { addObject, exampleProduction, withObject, type Production } from '@storystage/production';
import type { BackstageId, LightKind, LightLook } from '@storystage/story-api';
import { ThemeRoot } from '@storystage/ui';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { useStudio, type Studio } from '../studio.ts';
import { ObjectsPanel } from './ObjectsPanel.tsx';
import { aimedAt, fieldOf, rotationOf } from './setup.ts';

// Objects in this scene on its own (07-ux 7.2): its boxes. `sceneEditing.test.tsx` has it with the
// stage.

const ITEMS: Record<LightKind, LightLook> = {
  point: { kind: 'point', colour: '#ffd9a0', brightness: 0.8, reach: 5 },
  spot: { kind: 'spot', colour: '#ffffff', brightness: 1, reach: 8, coneDegrees: 30 },
};

function show(p: Production, chosen: string) {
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
