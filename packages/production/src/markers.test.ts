// Format 1.20.0: a scene's markers are fields of its type, so blocks can use them (WP7.21).
import { describe, expect, it } from 'vitest';
import { nodeId, validateProgram, type FieldDecl, type TypeDecl } from '@storystage/ast';
import { IDENTITY } from '@storystage/story-api';
import { readArchive, writeArchive } from './archive.ts';
import { exampleProduction } from './example.ts';
import { openProduction, saveProduction } from './file.ts';
import { MARKER_TYPE, withMarkerFields } from './markers.ts';
import { FORMAT_VERSION, ZIP_LAYOUT, checkReferences, type Production } from './types.ts';

const base = exampleProduction();
const scene = base.scenes[0]!;
const typeOf = (p: Production, at = 0): TypeDecl =>
  p.program.types.find((t) => t.methods.some((m) => m.id === p.scenes[at]!.method))!;
const markersOf = (p: Production, at = 0) => p.scenes[at]!.setup.markers.map((m) => m.id);
const place = (x: number) => ({ ...IDENTITY, position: { x, y: 0, z: 0 } });

/** The example with these markers in its first scene's set-up, and no fields for them. */
const marked = (...ids: string[]): Production => ({
  ...base,
  scenes: base.scenes.map((s) =>
    s === scene
      ? {
          ...s,
          setup: { ...s.setup, markers: ids.map((id, i) => ({ id, transform: place(i) })) },
        }
      : s,
  ),
});
const withFields = (p: Production): Production => ({
  ...p,
  ...withMarkerFields(p.program, p.scenes),
});
/** The first scene's type with one more field. */
const withField = (p: Production, field: FieldDecl): Production => ({
  ...p,
  program: {
    ...p.program,
    types: p.program.types.map((t) =>
      t.id === typeOf(p).id ? { ...t, fields: [...t.fields, field] } : t,
    ),
  },
});
const markerField = (name: string, type = MARKER_TYPE): FieldDecl => ({
  id: nodeId('markfld'),
  kind: 'field',
  name,
  type,
  initial: null,
});
const fields = (p: Production) => typeOf(p).fields.filter((f) => f.type === MARKER_TYPE);

/** A film as version `formatVersion` wrote it. */
function asWritten(p: Production, formatVersion: string): Uint8Array {
  const r = readArchive(saveProduction(p), { wanted: () => true });
  if (!r.ok) throw new Error(r.problem.code);
  const manifest = JSON.parse(new TextDecoder().decode(r.entries.get(ZIP_LAYOUT.manifest)!));
  const older = new TextEncoder().encode(JSON.stringify({ ...manifest, formatVersion }));
  return writeArchive(
    r.names.map((name) => ({
      name,
      bytes: name === ZIP_LAYOUT.manifest ? older : r.entries.get(name)!,
    })),
  );
}

describe('a marker is a field of its scene (format 1.20.0)', () => {
  it('saves and opens a film whose marker has its field, and one a block uses', () => {
    const p = withFields(marked('marker1'));
    const type = typeOf(p);
    const camera = type.fields.find((f) => f.name === 'camera')!;
    const marker = type.fields.find((f) => f.name === 'marker1')!;
    const at = (field: FieldDecl, n: string) => ({
      id: nodeId(`goref${n}`),
      kind: 'fieldRef' as const,
      target: { id: nodeId(`gothis${n}`), kind: 'this' as const },
      field: field.id,
    });
    const goes: Production = {
      ...p,
      program: {
        ...p.program,
        types: p.program.types.map((t) =>
          t.id !== type.id
            ? t
            : {
                ...t,
                methods: t.methods.map((m) =>
                  m.id !== scene.method
                    ? m
                    : {
                        ...m,
                        body: [
                          {
                            id: nodeId('goblock'),
                            kind: 'call' as const,
                            target: at(camera, '1'),
                            callee: { kind: 'story' as const, name: 'moveAndOrientTo' },
                            args: { target: at(marker, '2') },
                            details: {},
                          },
                          ...m.body,
                        ],
                      },
                ),
              },
        ),
      },
    };
    expect(validateProgram(goes.program)).toEqual([]);
    expect(checkReferences(goes)).toEqual([]);
    const opened = openProduction(saveProduction(goes));
    expect(opened.status).toBe('ok');
    if (opened.status !== 'broken') expect(opened.production).toEqual(goes);
  });

  it('refuses a marker field with no marker, and two markers with one name', () => {
    expect(checkReferences(withField(marked('marker1'), markerField('marker2')))).toEqual([
      `Scene ${scene.id} has a marker marker2 in code, but not in its set-up.`,
    ]);
    expect(checkReferences(withField(marked(), markerField('marker1')))).toHaveLength(1);
    expect(checkReferences(marked('marker1', 'marker1'))).toEqual([
      `Scene ${scene.id} has two markers called marker1.`,
    ]);
  });

  it('refuses a field of another type for a marker, and a marker field for an object', () => {
    expect(
      checkReferences(
        withField(marked('marker1'), markerField('marker1', { kind: 'story', name: 'Prop' })),
      ),
    ).toEqual([`Scene ${scene.id} has a field marker1, but no object in its set-up.`]);
    const object = scene.setup.objects[0]!;
    const p = marked(object.id);
    const swapped: Production = {
      ...p,
      program: {
        ...p.program,
        types: p.program.types.map((t) => ({
          ...t,
          fields: t.fields.map((f) =>
            t.id === typeOf(p).id && f.name === object.id ? { ...f, type: MARKER_TYPE } : f,
          ),
        })),
      },
    };
    expect(checkReferences(swapped)).toEqual([
      `Scene ${scene.id}: ${object.id} is a ${object.class} in the set-up and a Marker in code.`,
    ]);
  });

  it('allows a marker with no field: no block can name it', () => {
    expect(checkReferences(marked('marker1'))).toEqual([]);
  });
});

describe('a film from before 1.20.0', () => {
  it('gets a field for each marker, the same each time, and hands back its original', () => {
    const old = asWritten(marked('marker1', 'marker2'), '1.19.0');
    const opened = openProduction(old);
    expect(opened.status).toBe('migrated');
    if (opened.status === 'broken') return;
    const p = opened.production;
    expect(opened.original).toBe(old);
    expect(p.manifest.formatVersion).toBe(FORMAT_VERSION);
    expect(typeOf(p).fields.slice(-2)).toEqual(
      ['marker1', 'marker2'].map((name) => ({
        id: expect.any(String),
        kind: 'field',
        name,
        type: MARKER_TYPE,
        initial: null,
      })),
    );
    expect(p.scenes).toEqual(marked('marker1', 'marker2').scenes);
    expect(validateProgram(p.program)).toEqual([]);
    expect(openProduction(old)).toEqual(opened);
    const again = openProduction(saveProduction(p, opened.files));
    expect(again.status).toBe('ok');
    if (again.status !== 'broken') expect(again.production).toEqual(p);
  });

  it('leaves a film with no markers as it was', () => {
    const { program, scenes } = withMarkerFields(base.program, base.scenes);
    expect(program).toBe(base.program);
    expect(scenes).toBe(base.scenes);
  });

  it('gives a marker the next free name when something else in the scene has its name', () => {
    const words: FieldDecl = {
      ...markerField('marker1', { kind: 'story', name: 'Text' }),
      initial: { id: nodeId('markwds'), kind: 'text', value: 'Hello' },
    };
    const object = scene.setup.objects[0]!.id;
    const move = typeOf(base).methods[0]!.name;
    const p = withFields(
      withField(marked('marker1', 'marker2', object, move, 'camera', '_9 spot', '!'), words),
    );
    expect(markersOf(p)).toEqual([
      'marker3',
      'marker2',
      `${object}2`,
      `${move}2`,
      'camera2',
      'spot1',
      'marker4',
    ]);
    expect(fields(p).map((f) => f.name)).toEqual(markersOf(p));
    // Each is where it was.
    expect(p.scenes[0]!.setup.markers.map((m) => m.transform.position.x)).toEqual([
      0, 1, 2, 3, 4, 5, 6,
    ]);
    expect(checkReferences(p)).toEqual([]);
    expect(validateProgram(p.program)).toEqual([]);
  });

  it('renames a second marker of one name, and one too long for the code', () => {
    const long = 'a'.repeat(80);
    const p = withFields(marked('spot', 'spot', long));
    expect(markersOf(p)).toEqual(['spot', 'spot2', `${'a'.repeat(50)}2`]);
    expect(validateProgram(p.program)).toEqual([]);
    expect(saveProduction(p)).toBeInstanceOf(Uint8Array);
  });

  it('adds only what is missing, so doing it twice changes nothing', () => {
    const once = withFields(marked('marker1', 'marker2'));
    const twice = withMarkerFields(once.program, once.scenes);
    expect(twice.program).toBe(once.program);
    expect(twice.scenes).toBe(once.scenes);
    const more = withFields({
      ...once,
      scenes: marked('marker1', 'marker2', 'marker3').scenes,
    });
    expect(fields(more).map((f) => f.name)).toEqual(['marker1', 'marker2', 'marker3']);
    expect(typeOf(more).fields.slice(0, -1)).toEqual(typeOf(once).fields);
  });

  it('keeps two scenes’ markers apart: each may have a marker1', () => {
    const second = base.scenes[1]!;
    const one = marked('marker1');
    const p = withFields({
      ...one,
      scenes: one.scenes.map((s) =>
        s.id === second.id
          ? { ...s, setup: { ...s.setup, markers: [{ id: 'marker1', transform: place(9) }] } }
          : s,
      ),
    });
    expect(checkReferences(p)).toEqual([]);
    expect(validateProgram(p.program)).toEqual([]);
    expect(markersOf(p, 1)).toEqual(['marker1']);
    expect(typeOf(p, 1).fields.at(-1)!.name).toBe('marker1');
    expect(typeOf(p, 1).fields.at(-1)!.id).not.toBe(typeOf(p).fields.at(-1)!.id);
  });
});
