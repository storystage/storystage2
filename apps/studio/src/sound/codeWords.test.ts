import { nodeId, type Statement } from '@storystage/ast';
import { exampleProduction, type Production, type SoundLine } from '@storystage/production';
import type { BackstageItem } from '@storystage/backstage';
import { describe, expect, it } from 'vitest';
import { poseJoints } from '../production/pose.ts';
import { shownSoundWords, soundWords } from './codeWords.ts';
import { addCue, shelfCueSound } from './music.ts';
import { RAIN, SHELF_DOOR, SHELF_WAVES } from './testing.ts';

// The film's sounds as the code editors word them (7.17), and the shelf sounds it uses.

const withRain = (p: Production): Production => ({
  ...p,
  manifest: { ...p.manifest, sounds: [RAIN] },
});

/** The example with Rain imported and, if given, a shelf sound cued in its first scene. */
function film(cued?: typeof SHELF_WAVES, line?: SoundLine): Production {
  const p = withRain(exampleProduction());
  if (!cued) return p;
  const added = addCue(p, p.scenes[0]!.id, shelfCueSound(cued), 0, line);
  if (!added.ok) throw new Error('not cued');
  return added.production;
}

/** `p` with scene 1's script playing `sound` first. */
function playing(p: Production, sound: string): Production {
  const play: Statement = {
    id: nodeId('cwplay'),
    kind: 'call',
    target: {
      id: nodeId('cwpeng'),
      kind: 'fieldRef',
      target: { id: nodeId('cwthis'), kind: 'this' },
      field: nodeId('scene1p'),
    },
    callee: { kind: 'story', name: 'playAudio' },
    args: { audioSource: { id: nodeId('cwtext'), kind: 'text', value: sound } },
    details: {},
  };
  const [first, ...rest] = p.program.types;
  const method = { ...first!.methods[0]!, body: [play, ...first!.methods[0]!.body] };
  return {
    ...p,
    program: {
      ...p.program,
      types: [{ ...first!, methods: [method, ...first!.methods.slice(1)] }, ...rest],
    },
  };
}

describe('soundWords', () => {
  it('offers each sound by its label, written as its id, for a sound only', () => {
    const words = soundWords(() => ({ production: film(), shelf: [] }));
    expect(words.references?.('Audio')).toEqual([{ value: 'sn1', words: 'Rain' }]);
    expect(words.references?.('SceneId')).toEqual([]);
    expect(words.referenceWord?.('Audio', 'sn1')).toBe('Rain');
    expect(words.referenceWord?.('Audio', 'sn9')).toBeUndefined();
    expect(words.referenceWord?.('SceneId', 'sn1')).toBeUndefined();
  });

  it('offers the shelf sounds the film uses after its own, and names any shelf sound', () => {
    const words = soundWords(() => ({
      production: film(SHELF_WAVES),
      shelf: [SHELF_WAVES, SHELF_DOOR],
    }));
    // Waves is a cue; Door creak isn't used, so it's found on the shelf, not in the menu.
    expect(words.references?.('Audio')).toEqual([
      { value: 'sn1', words: 'Rain' },
      { value: SHELF_WAVES.id, words: 'Waves' },
    ]);
    expect(words.referenceWord?.('Audio', SHELF_DOOR.id)).toBe('Door creak');
  });

  it('offers a shelf sound used only as a background sound', () => {
    const words = soundWords(() => ({
      production: film(SHELF_WAVES, 'background'),
      shelf: [SHELF_WAVES],
    }));
    expect(words.references?.('Audio')).toContainEqual({ value: SHELF_WAVES.id, words: 'Waves' });
  });

  it('offers a shelf sound a block plays, as it does one a cue plays', () => {
    const words = soundWords(() => ({
      production: playing(film(), SHELF_DOOR.id),
      shelf: [SHELF_WAVES, SHELF_DOOR],
    }));
    expect(words.references?.('Audio')).toEqual([
      { value: 'sn1', words: 'Rain' },
      { value: SHELF_DOOR.id, words: 'Door creak' },
    ]);
  });

  it('reads the film’s sounds and the shelf each time, so one imported or opened since is offered', () => {
    const shown = shownSoundWords({ production: exampleProduction(), shelf: [] });
    const words = shown.words;
    expect(words.references?.('Audio')).toEqual([]);
    shown.show({ production: film(SHELF_WAVES), shelf: [SHELF_WAVES] });
    expect(words.references?.('Audio')).toEqual([
      { value: 'sn1', words: 'Rain' },
      { value: SHELF_WAVES.id, words: 'Waves' },
    ]);
    expect(words.referenceWord?.('Audio', 'sn1')).toBe('Rain');
  });

  describe('the objects’ joints (spec 02 section 5; S7’s ask)', () => {
    // The example's penguin is a Flyer whose model has a neck, a head and a joint of its own.
    const JOINTS = ['neck', 'head', 'plumageTip'] as const;
    const item = (id: string) =>
      id === 'example/Flyer/penguin' ? ({ joints: JOINTS } as unknown as BackstageItem) : undefined;
    const PENGUIN = nodeId('scene1p');

    it('offers a jointed object’s own joints, as the Pose panel lists them, by their words', () => {
      const words = soundWords(() => ({ production: exampleProduction(), shelf: [], item }));
      const joints = words.jointsOf?.(PENGUIN);
      expect(joints).toEqual(
        poseJoints('Flyer', JOINTS as never).map((j) => ({ id: j.id, words: j.word })),
      );
      expect(joints).toContainEqual({ id: 'head', words: 'head' });
      expect(joints).toContainEqual({ id: 'plumageTip', words: 'plumage tip' });
    });

    it('offers none for a model it can’t find, or a field that’s no object', () => {
      const words = soundWords(() => ({ production: exampleProduction(), shelf: [], item }));
      expect(words.jointsOf?.(nodeId('nofield'))).toEqual([]);
      const none = soundWords(() => ({ production: exampleProduction(), shelf: [] }));
      expect(none.jointsOf?.(PENGUIN)).toEqual([]);
    });

    it('words a joint as the film’s objects do, or by splitting its id', () => {
      const words = soundWords(() => ({ production: exampleProduction(), shelf: [], item }));
      expect(words.jointWord?.('plumageTip')).toBe('plumage tip');
      expect(words.jointWord?.('leftWingTip')).toBe('left wing tip');
    });
  });
});
