/** Test helpers for the Sound view: a sound, the shelf's, and code that plays it. */
import { nodeId, type Statement } from '@storystage/ast';
import { MANIFEST_VERSION, type ShelfSound } from '@storystage/backstage';
import type { Production, SoundClip } from '@storystage/production';

/** Rain: 10 seconds, of which 2 to 5.5 play. */
export const RAIN: SoundClip = {
  id: 'sn1',
  file: 'sn1.wav',
  label: 'Rain',
  length: 10,
  bytes: 1_572_864,
  trim: { start: 2, end: 5.5 },
  licence: 'not-sure' as const,
  credit: 'A sound, source not checked',
};

/** A shelf sound (spec 17 section 2b), played whole. */
export function shelfSound(id: string, displayName: string, length: number): ShelfSound {
  return {
    id,
    displayName,
    themes: [],
    files: { sound: `sounds/${id.split('/').at(-1)}.mp3` },
    length,
    bytes: 3,
    licence: 'CC0-1.0',
    credit: `${displayName} (CC0)`,
    source: { url: 'https://sounds.example.org/' },
    origin: 'shipped',
  };
}

export const SHELF_WAVES = shelfSound('kenney/Music/waves', 'Waves', 30);
export const SHELF_DOOR = shelfSound('kenney/Effect/door-creak', 'Door creak', 1.5);

/**
 * A shipped Backstage with `sounds` on its shelf and no models, served from `folder`: each file's
 * bytes are 1, 2, 3, and `fetched` counts the requests for each path.
 */
export function servingShelf(folder: string, sounds: readonly ShelfSound[]) {
  const fetched = new Map<string, number>();
  const fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    fetched.set(url, (fetched.get(url) ?? 0) + 1);
    if (url === `${folder}/backstage.json`)
      return new Response(JSON.stringify({ manifestVersion: MANIFEST_VERSION, items: [], sounds }));
    if (sounds.some((s) => url === `${folder}/${s.files.sound}`))
      return new Response(new Uint8Array([1, 2, 3]));
    return new Response(null, { status: 404 });
  }) as typeof globalThis.fetch;
  return { fetch, fetched };
}

/** The example production with the fox playing `sound` at the end of scene 2's script. */
export function playedInScene2(p: Production, sound: string): Production {
  const play = {
    id: nodeId('playsd'),
    kind: 'call',
    target: {
      id: nodeId('playr'),
      kind: 'fieldRef',
      target: { id: nodeId('plays'), kind: 'this' },
      field: nodeId('scene2f'),
    },
    callee: { kind: 'story', name: 'playAudio' },
    args: { audioSource: { id: nodeId('playt'), kind: 'text', value: sound } },
    details: {},
  } as Statement;
  return {
    ...p,
    program: {
      ...p.program,
      types: p.program.types.map((t) =>
        t.name === 'Scene2'
          ? {
              ...t,
              methods: t.methods.map((m, i) => (i === 0 ? { ...m, body: [...m.body, play] } : m)),
            }
          : t,
      ),
    },
  };
}
