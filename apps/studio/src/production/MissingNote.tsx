/**
 * What the scene names and this device can't find, under the scene view, as soon as its set-up
 * shows (S4): without it a model that isn't here is a grey shape with nothing to say why. It names
 * the scene's objects, as the lists beside it do, where the rough cut names the models. A sound the
 * film hasn't got is its bar's "Missing sound", in the Sound view.
 */
import { childrenOf, type AstNode } from '@storystage/ast';
import type { Missing } from '@storystage/playback';
import type { Production, SceneId } from '@storystage/production';
import { NeutralNote } from '@storystage/ui';
import { useMemo } from 'react';
import { words } from '../strings.ts';
import { classMethods } from './characters.ts';
import { isLight } from './lights.ts';

const list = (items: readonly string[]) =>
  new Intl.ListFormat('en-GB', { type: 'conjunction' }).format(items);

/** The most objects to name, so the note stays short. Past it, three and how many more. */
const MOST_NAMES = 4;

const some = (names: ReadonlySet<string>) => {
  const shown = [...names].slice(0, names.size > MOST_NAMES ? 3 : MOST_NAMES);
  const count = names.size - shown.length;
  return list(count > 0 ? [...shown, words.t('production.missing.more', { count })] : shown);
};

/**
 * Whether a block here plays an animation, and what it plays it on is or may be one of `objects`.
 * An outline hasn't its model's own animations, so the film stops there (S4). A person can play the
 * shared ones too: the words say "if", so a block that plays one of those isn't told apart. A block that's
 * switched off never runs, nor does anything inside it.
 */
function mayPlayOwn(p: Production, scene: SceneId, objects: ReadonlySet<string>): boolean {
  const method = p.scenes.find((s) => s.id === scene)?.method;
  const type = p.program.types.find((t) => t.methods.some((m) => m.id === method));
  if (!type) return false;
  const others = new Set(type.fields.filter((f) => !objects.has(f.name)).map((f) => f.id));
  const plays = (node: AstNode): boolean => {
    if ('enabled' in node && node.enabled === false) return false;
    if (
      node.kind === 'call' &&
      node.callee.kind === 'story' &&
      node.callee.name === 'playAnimation' &&
      (node.target?.kind !== 'fieldRef' || !others.has(node.target.field))
    )
      return true;
    return childrenOf(node).some((child) => plays(child.node));
  };
  return [type, ...classMethods(p, scene).map((c) => c.method)].some(plays);
}

export interface MissingNoteProps {
  readonly production: Production;
  readonly scene: SceneId;
  readonly missing: readonly Missing[];
}

export function MissingNote({ production, scene, missing }: MissingNoteProps) {
  // A light that isn't here is still a light, and a plain one.
  const setup = production.scenes.find((s) => s.id === scene)?.setup;
  const lights = new Set<string>(setup?.objects.filter(isLight).map((o) => o.id));
  const objects = new Set<string>();
  const joints = new Map<string, Set<string>>();
  let backdrop = false;
  for (const m of missing) {
    if (m.kind === 'model') {
      if (!lights.has(m.object)) objects.add(m.object);
    } else if (m.kind === 'joint')
      joints.set(m.object, (joints.get(m.object) ?? new Set<string>()).add(m.joint));
    else if (m.kind === 'backdrop') backdrop = true;
  }
  // The scene view draws again all through a run, so the blocks are looked at only when they change.
  const named = [...objects].join(' ');
  const stops = useMemo(
    () => named !== '' && mayPlayOwn(production, scene, new Set(named.split(' '))),
    [production, scene, named],
  );
  if (objects.size === 0 && joints.size === 0 && !backdrop) return null;
  return (
    <NeutralNote>
      {objects.size > 0 && (
        <span>
          {words.plural(
            stops ? 'production.missing.modelsStop' : 'production.missing.models',
            objects.size,
            { names: some(objects) },
          )}{' '}
        </span>
      )}
      {backdrop && <span>{words.t('production.missing.backdrop')} </span>}
      {[...joints].map(([name, its]) => (
        <span key={name}>
          {words.plural('production.missing.joints', its.size, {
            name,
            joints: list([...its]),
          })}{' '}
        </span>
      ))}
    </NeutralNote>
  );
}
