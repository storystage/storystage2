import { nodeId, type Expression, type FieldDecl, type Statement } from '@storystage/ast';
import { demoProduction, saveProduction, withFilmKind } from '@storystage/production';

// An interactive film with a score, for the tests of somebody's place in it (spec 22, section 3).

const COINS = nodeId('coinsvar');
let n = 0;
const id = () => nodeId(`place${(++n).toString(36).padStart(3, '0')}`);
const whole = (value: number): Expression => ({ id: id(), kind: 'wholeNumber', value });
const coins = (): Expression => ({ id: id(), kind: 'filmRef', field: COINS });

/** Scene 1 finds three coins at once. Scene 2 says how many there are, for a while. */
export function coinsFilm(title?: string): Uint8Array {
  const demo = demoProduction();
  const p = title ? { ...demo, manifest: { ...demo.manifest, title } } : demo;
  const [one, two] = p.manifest.runningOrder.map(
    (r) => p.scenes.find((s) => s.id === r.scene)!.method,
  );
  const types = p.program.types.map((t) => {
    const object = t.fields.find((f) => f.name === 'penguin');
    const found: Statement = {
      id: id(),
      kind: 'assign',
      target: coins(),
      value: whole(3),
    } as never;
    const say = (): Statement => ({
      id: id(),
      kind: 'call',
      target: {
        id: id(),
        kind: 'fieldRef',
        target: { id: id(), kind: 'this' },
        field: object!.id,
      },
      callee: { kind: 'story', name: 'say' },
      args: {
        text: {
          id: id(),
          kind: 'join',
          left: { id: id(), kind: 'text', value: 'Coins so far: ' },
          right: coins(),
        },
      },
      details: { duration: { id: id(), kind: 'number', value: 25 } },
    });
    return {
      ...t,
      methods: t.methods.map((m) =>
        m.id === one ? { ...m, body: [found] } : m.id === two ? { ...m, body: [say()] } : m,
      ),
    };
  });
  const variables = [
    {
      id: COINS,
      kind: 'field',
      name: 'coins',
      type: { kind: 'story', name: 'WholeNumber' },
      initial: whole(0),
    } satisfies FieldDecl,
  ];
  return saveProduction(
    withFilmKind({ ...p, program: { ...p.program, types, variables } }, 'interactive'),
  );
}
