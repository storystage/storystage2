// Spec 22, 2.2: a film made before lists were on the screen still opens and plays (S1's ask, 27.9).
import { idMinter, type Expression, type NodeId, type Statement } from '@storystage/ast';
import { Interpreter, Scheduler, type RuntimeFault } from '@storystage/runtime';
import { STORY_LIBRARY, micros } from '@storystage/story-api';
import { checkProgram } from '@storystage/story-api/program-check';
import { describe, expect, it } from 'vitest';
import { readArchive, writeArchive } from './archive.ts';
import { exampleProduction } from './example.ts';
import { openProduction, saveProduction } from './file.ts';
import { ZIP_LAYOUT } from './types.ts';

describe('an older film with a list', () => {
  it('opens and plays the same where an item’s place is a plain number, not a whole one', () => {
    const base = exampleProduction();
    const id = idMinter(base.program);
    const method = base.scenes[0]!.method;
    const scene = base.program.types.find((t) => t.methods.some((m) => m.id === method))!;
    const penguin = scene.fields.find((f) => f.name === 'penguin')!.id;
    const TEXT = { kind: 'story', name: 'Text' } as const;
    const text = (value: string): Expression => ({ id: id(), kind: 'text', value });
    const list = {
      ...({ id: id(), kind: 'local', name: 'words' } as const),
      type: { kind: 'array', of: TEXT },
      value: { id: id(), kind: 'arrayOf', of: TEXT, items: [text('Boo!'), text('Hi')] },
    } as const;
    const place: NodeId = id();
    const say: Statement = {
      id: id(),
      kind: 'call',
      target: { id: id(), kind: 'fieldRef', target: { id: id(), kind: 'this' }, field: penguin },
      callee: { kind: 'story', name: 'say' },
      args: {
        text: {
          id: place,
          kind: 'arrayItem',
          array: { id: id(), kind: 'variableRef', variable: list.id },
          index: { id: id(), kind: 'number', value: 1 },
        },
      },
      details: {},
    };
    const types = base.program.types.map((t) =>
      t.id === scene.id
        ? {
            ...t,
            methods: t.methods.map((m) => (m.id === method ? { ...m, body: [list, say] } : m)),
          }
        : t,
    );
    const film = { ...base, program: { ...base.program, types } };

    const saved = readArchive(saveProduction(film), { wanted: () => true });
    if (!saved.ok) throw new Error(saved.problem.code);
    const manifest = JSON.parse(new TextDecoder().decode(saved.entries.get(ZIP_LAYOUT.manifest)!));
    const older = new TextEncoder().encode(
      JSON.stringify({ ...manifest, formatVersion: '1.20.0' }),
    );
    const opened = openProduction(
      writeArchive(
        saved.names.map((name) => ({
          name,
          bytes: name === ZIP_LAYOUT.manifest ? older : saved.entries.get(name)!,
        })),
      ),
    );
    if (opened.status === 'broken') throw new Error(opened.problems.join('\n'));
    const { program } = opened.production;
    expect(program.types).toEqual(types);
    // The program's check has always named it, and that doesn't stop the film.
    expect(checkProgram(program).map((p) => p.node)).toEqual([place]);

    const said: string[] = [];
    let fault: RuntimeFault | null = null;
    const scheduler = new Scheduler({ onFault: (f) => (fault = f) });
    const interpreter = new Interpreter(program, {
      scheduler,
      library: STORY_LIBRARY,
      emit: (c) => void (c.kind === 'say' && said.push(c.text)),
      disabled: [],
      seed: 1,
    });
    scheduler.spawn(interpreter.runMethod(method));
    scheduler.runUntil(micros(60));
    expect({ said, fault }).toEqual({ said: ['Hi'], fault: null });
  });
});
