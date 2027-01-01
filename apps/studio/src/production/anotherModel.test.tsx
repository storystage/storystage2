import type { BackstageItem } from '@storystage/backstage';
import { exampleProduction, withObject, type Production } from '@storystage/production';
import { jointName, type StoryClass } from '@storystage/story-api';
import { ThemeRoot } from '@storystage/ui';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useStudio, type Studio } from '../studio.ts';
import { AnotherModelDialog } from './AnotherModelDialog.tsx';
import { stageFolds } from './folds.ts';
import { ObjectsPanel } from './ObjectsPanel.tsx';

// "Choose another model" (07-ux section 7.2): from the object's button to the changed film.

beforeEach(() => stageFolds.set({ objects: false, check: false }));

const model = (displayName: string, cls: StoryClass, more: Partial<BackstageItem> = {}) =>
  ({
    id: `test/${cls}/${displayName.toLowerCase()}`,
    section: 'cast',
    class: cls,
    displayName,
    themes: [],
    joints: [jointName('head')],
    defaultSize: { height: 2 },
    ...more,
  }) as unknown as BackstageItem;

const CATALOGUE = [
  { ...model('Penguin', 'Flyer'), id: 'example/Flyer/penguin' as BackstageItem['id'] },
  model('Owl', 'Flyer'),
  model('Sun', 'Flyer', { glows: true }),
  model('Robot', 'Biped'),
  model('Crate', 'Prop', { section: 'props', joints: 'prop-only' }),
  model('Lamp', 'Light', {
    section: 'props',
    light: { kind: 'point', colour: '#ffffff', brightness: 1, reach: 5 },
  }),
  model('Forest', 'Ground', { section: 'backdrops' }),
];

function show(p: Production = exampleProduction(), name = 'penguin') {
  const scene = p.scenes[0]!.id;
  const said: string[] = [];
  const onReveal = vi.fn();
  let latest: Studio;
  function View() {
    const studio = (latest = useStudio(p));
    const [another, setAnother] = useState<string | null>(null);
    return (
      <ThemeRoot>
        <ObjectsPanel
          studio={studio}
          scene={scene}
          chosen={name}
          onChoose={() => {}}
          modelName={() => null}
          onAnother={setAnother}
        />
        {another && (
          <AnotherModelDialog
            studio={studio}
            scene={scene}
            name={another}
            catalogue={CATALOGUE}
            thumbnail={() => null}
            onAnnounce={(w) => said.push(w)}
            onReveal={onReveal}
            onClose={() => setAnother(null)}
          />
        )}
      </ThemeRoot>
    );
  }
  render(<View />);
  return {
    said,
    onReveal,
    user: userEvent.setup(),
    studio: () => latest,
    object: () => latest.production.scenes[0]!.setup.objects.find((o) => o.id === name)!,
  };
}

const opener = (name = 'penguin') =>
  screen.getByRole('button', { name: `Choose another model for ${name}` });
const choose = (name: string) => screen.getByRole('button', { name: `Choose ${name}` });

describe('Choose another model', () => {
  it('offers what an object can be, at its own section, and nothing changes until it’s agreed', async () => {
    const { user, object, said, studio } = show();
    const before = studio().production;
    await user.click(opener());
    const dialog = screen.getByRole('dialog', { name: 'Another model for penguin' });
    // Not the one it is, a light or a backdrop.
    expect(within(dialog).getAllByRole('row')).toHaveLength(3);
    expect(within(dialog).queryByRole('button', { name: 'Backdrops' })).toBeNull();
    await user.click(within(dialog).getByRole('button', { name: 'Props' }));
    expect(
      within(dialog)
        .getAllByRole('row')
        .map((r) => r.textContent),
    ).toEqual([expect.stringContaining('Crate')]);
    await user.click(within(dialog).getByRole('button', { name: 'Cast' }));
    await user.click(choose('Owl'));
    const what = screen.getByText(
      'penguin will be Owl, in this scene only. It keeps its name, its blocks, its place and its height.',
    );
    await waitFor(() => expect(document.activeElement).toBe(what));
    expect(screen.getByText('Its sketch changes on one frame of the storyboard too.')).toBeTruthy();
    expect(studio().production).toBe(before);

    await user.click(screen.getByRole('button', { name: 'Change the model' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(object().model).toBe('test/Flyer/owl');
    expect(said).toEqual(['penguin has a new model: Owl.']);
    expect(studio().undoLabel).toBe('Change penguin’s model');

    // One step, with the storyboard's sketch in it.
    const after = studio().production;
    act(() => studio().undo());
    expect(studio().production).toEqual(before);
    act(() => studio().redo());
    expect(studio().production).toEqual(after);
  });

  it('says what goes, and another can be chosen instead', async () => {
    const p = exampleProduction();
    const painted = withObject(p, p.scenes[0]!.id, 'penguin', {
      paint: 'red',
      joints: { [jointName('leftWing')]: { x: 0, y: 1, z: 0, w: 0 } },
      jointPlaces: { [jointName('leftWing')]: { x: 0, y: 0.2, z: 0 } },
    });
    if ('code' in painted) throw new Error(painted.code);
    const { user, object } = show(painted);
    await user.click(opener());
    await user.click(choose('Sun'));
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      'The colour you gave it won’t be kept, as this model glows.',
      'Its pose won’t be kept. You can pose it again.',
      'Some of its joints were moved in Alice. They’ll be back in their usual places.',
      'Its sketch changes on one frame of the storyboard too.',
    ]);
    await user.click(screen.getByRole('button', { name: 'Choose a different model' }));
    expect(choose('Owl')).toBeTruthy();
    expect(object().paint).toBe('red');
  });

  it('says nothing of the height for a stand-in without one', async () => {
    const { user } = show(exampleProduction(), 'fox');
    await user.click(opener('fox'));
    await user.click(choose('Robot'));
    // Its words come from its class: a fox that's a Quadruped.
    expect(screen.getByText(/^fox (will be|can’t be) Robot/).textContent).not.toMatch(/height/);
  });

  it('isn’t there for a film that’s only to look at', () => {
    const p = exampleProduction();
    function View() {
      const studio = useStudio(p);
      return (
        <ThemeRoot>
          <ObjectsPanel
            studio={{ ...studio, readOnly: 'Only to look at.' }}
            scene={p.scenes[0]!.id}
            chosen="penguin"
            onChoose={() => {}}
            modelName={() => null}
            onAnother={() => {}}
          />
        </ThemeRoot>
      );
    }
    render(<View />);
    expect(screen.queryByRole('button', { name: /another model/ })).toBeNull();
  });
});
