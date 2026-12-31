import { browserHost, type HostInterface, type SpeechModels } from '@storystage/host';
import type { PlanStep, StepBlock } from '@storystage/prompter';
import type { Dictation, DictationState } from '@storystage/speech';
import { ThemeRoot } from '@storystage/ui';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TalkToType, talkToTypeSetting } from '../speech/talkToType.tsx';
import { StepEditor, type StepChoices, type StepWorld } from './StepEditor.tsx';

// A step whose actor is a joint, `penguin.head` (spec 04 section 6.11; S7's #802): the Who list
// keeps it and words it as the editors do, "penguin’s head", not as an object not in the scene.

const TURN: StepBlock = { name: 'turn', words: 'turn', own: false, inputs: [], details: [] };

const step = (actor: string): PlanStep => ({
  words: 'penguin’s head turn left',
  kind: 'do',
  actor,
  action: 'turn',
  target: '',
  details: [],
  line: '',
  sketch: '',
  together: false,
  repeat: 1,
  holds: 0,
  why: '',
});

const CHOICES: StepChoices = {
  actors: ['this', 'penguin', 'fox'],
  blocks: () => [TURN],
  questionActors: [],
  questions: () => [],
  names: [],
  hasViewer: true,
};

function open(actor: string, world: StepWorld, change: Partial<PlanStep> = {}) {
  const onSave = vi.fn();
  render(
    <ThemeRoot>
      <StepEditor
        step={{ ...step(actor), ...change }}
        number={1}
        world={world}
        choices={CHOICES}
        onSave={onSave}
        onClose={() => {}}
      />
    </ThemeRoot>,
  );
  const dialog = screen.getByRole('dialog', { name: 'Change step 1' });
  const who = within(dialog).getByRole('combobox', { name: 'Who' }) as HTMLSelectElement;
  return { dialog, who, onSave };
}

describe('StepEditor and a joint', () => {
  it('words a joint actor as the editors do, by its class’s joint map', () => {
    const { who } = open('penguin.jaw', {
      lines: [],
      classOf: (name) => (name === 'penguin' ? 'Flyer' : null),
    });
    expect(who.value).toBe('penguin.jaw');
    expect(who.selectedOptions[0]!.textContent).toBe('penguin’s mouth');
  });

  it('splits a joint’s id into words when the class isn’t known', () => {
    const { who } = open('penguin.leftWingTip', { lines: [] });
    expect(who.selectedOptions[0]!.textContent).toBe('penguin’s left wing tip');
  });

  it('keeps the joint actor on Save', async () => {
    const user = userEvent.setup();
    const { dialog, onSave } = open('penguin.head', { lines: [] });
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ actor: 'penguin.head' }));
  });

  it('still says an object that isn’t there is not in this scene', () => {
    const { who } = open('owl', { lines: [] });
    expect(who.selectedOptions[0]!.textContent).toBe('owl, not in this scene');
  });
});

// Talk to type in a plan step's words (spec 06 section 1: plan steps are among the fields a learner
// can dictate into; the owner's choice of 2 Dec 2026 for 14.1).

const SAY: StepBlock = {
  name: 'say',
  words: 'say',
  own: false,
  inputs: [
    { name: 'text', words: 'words', type: 'Text', objects: null, filledBy: 'line' },
    // A colour code, a clip's or a sound's name is a reference, not words to say.
    { name: 'paint', words: 'paint', type: 'Paint', objects: null, filledBy: null },
  ],
  details: ['duration'],
};

function fakeDictation(words: string) {
  let state: DictationState = { phase: 'idle', level: 0 };
  const listeners = new Set<(s: DictationState) => void>();
  const set = (next: DictationState) => {
    state = next;
    for (const l of [...listeners]) l(state);
  };
  const dictation: Dictation = {
    state: {
      get: () => state,
      subscribe: (l) => {
        listeners.add(l);
        return () => void listeners.delete(l);
      },
    },
    start: vi.fn(async () => set({ phase: 'listening', level: 0.4 })),
    stop: vi.fn(async () => {
      set({ phase: 'idle', level: 0 });
      return { text: words };
    }),
    cancel: vi.fn(() => set({ phase: 'idle', level: 0 })),
  };
  return dictation;
}

describe('StepEditor and a step that isn’t a block', () => {
  const together = { name: 'At the same time as the step before' };
  const times = { name: 'How many times' };
  const click = { kind: 'when', action: 'clickOnObject' } as const;

  it('offers neither setting on a “when” step, as only a block can repeat or go with another', () => {
    const { dialog } = open('penguin', { lines: [] }, click);
    expect(within(dialog).queryByRole('checkbox', together)).toBeNull();
    expect(within(dialog).queryByRole('spinbutton', times)).toBeNull();
  });

  it('still shows one an older plan gave it, so it can be put right', async () => {
    const { dialog, onSave } = open(
      'penguin',
      { lines: [] },
      { ...click, together: true, repeat: 3 },
    );
    await userEvent.click(within(dialog).getByRole('checkbox', together));
    const field = within(dialog).getByRole('spinbutton', times);
    await userEvent.clear(field);
    await userEvent.type(field, '1');
    // Neither goes as it's changed, which would take the keyboard's place with it.
    expect(within(dialog).getByRole('checkbox', together)).toBeTruthy();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ together: false, repeat: 1 }));
  });
});

describe('StepEditor and Talk to type', () => {
  const speechHost: HostInterface = { ...browserHost, speech: {} as SpeechModels };
  beforeEach(() => {
    window.localStorage.clear();
    vi.stubGlobal('crossOriginIsolated', true);
  });
  afterEach(() => {
    window.localStorage.clear();
    vi.unstubAllGlobals();
  });

  function sayStep(on: boolean) {
    talkToTypeSetting.set(on);
    const onSave = vi.fn();
    const dictation = fakeDictation('on the ice');
    render(
      <ThemeRoot>
        <TalkToType host={speechHost} seal={() => {}} makeDictation={async () => dictation}>
          <StepEditor
            step={{
              ...step('penguin'),
              words: 'penguin say Hello',
              action: 'say',
              details: [
                { name: 'text', value: 'Hello' },
                { name: 'paint', value: '#ff8800' },
                { name: 'duration', value: '2' },
              ],
            }}
            number={1}
            world={{ lines: [] }}
            choices={{ ...CHOICES, actors: ['this', 'penguin'], blocks: () => [SAY] }}
            onSave={onSave}
            onClose={() => {}}
          />
        </TalkToType>
      </ThemeRoot>,
    );
    return { dialog: screen.getByRole('dialog', { name: 'Change step 1' }), onSave };
  }

  it('puts the words said into a step’s words, and Save keeps them', async () => {
    const user = userEvent.setup();
    const { dialog, onSave } = sayStep(true);
    const field = within(dialog).getByRole('textbox', { name: 'words' }) as HTMLInputElement;
    expect(field.value).toBe('Hello');
    await user.click(await within(dialog).findByRole('button', { name: 'Say it: words' }));
    await user.click(within(dialog).getByRole('button', { name: 'Stop listening: words' }));
    await waitFor(() => expect(field.value).toBe('Hello on the ice'));
    // A number isn't dictated into: its field has no mic.
    expect(within(dialog).queryByRole('button', { name: /Say it: .*seconds/i })).toBeNull();
    // Nor has a reference such as a colour code (S7's review).
    expect(within(dialog).getByRole('textbox', { name: 'paint' })).toBeTruthy();
    expect(within(dialog).queryByRole('button', { name: 'Say it: paint' })).toBeNull();
    expect(within(dialog).getAllByRole('button', { name: /^Say it:/ })).toHaveLength(1);
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        details: expect.arrayContaining([{ name: 'text', value: 'Hello on the ice' }]),
      }),
    );
  });

  it('offers no mic with Talk to type off', () => {
    const { dialog } = sayStep(false);
    expect(within(dialog).getByRole('textbox', { name: 'words' })).toBeTruthy();
    expect(within(dialog).queryByRole('button', { name: /^Say it:/ })).toBeNull();
  });
});
