/**
 * What the scene names and this device can't find, under the scene view, as soon as its set-up
 * shows (S4): without it a model that isn't here is a grey shape with nothing to say why. It names
 * the scene's objects, as the lists beside it do, where the rough cut names the models. A sound the
 * film hasn't got is its bar's "Missing sound", in the Sound view.
 */
import type { Missing } from '@storystage/playback';
import { NeutralNote } from '@storystage/ui';
import { words } from '../strings.ts';

const list = (items: readonly string[]) =>
  new Intl.ListFormat('en-GB', { type: 'conjunction' }).format(items);

/** The most objects to name, so the note stays short. Past it, three and how many more. */
const MOST_NAMES = 4;

const some = (names: ReadonlySet<string>) => {
  const shown = [...names].slice(0, names.size > MOST_NAMES ? 3 : MOST_NAMES);
  const count = names.size - shown.length;
  return list(count > 0 ? [...shown, words.t('production.missing.more', { count })] : shown);
};

export function MissingNote({ missing }: { readonly missing: readonly Missing[] }) {
  const objects = new Set<string>();
  const joints = new Map<string, Set<string>>();
  let backdrop = false;
  for (const m of missing) {
    if (m.kind === 'model') objects.add(m.object);
    else if (m.kind === 'joint')
      joints.set(m.object, (joints.get(m.object) ?? new Set<string>()).add(m.joint));
    else if (m.kind === 'backdrop') backdrop = true;
  }
  if (objects.size === 0 && joints.size === 0 && !backdrop) return null;
  return (
    <NeutralNote>
      {objects.size > 0 && (
        <span>
          {words.plural('production.missing.models', objects.size, {
            names: some(objects),
          })}{' '}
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
