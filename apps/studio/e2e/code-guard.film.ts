import { nodeId, type Expression, type NodeId, type Statement } from '@storystage/ast';
import { demoProduction, saveProduction, type Production } from '@storystage/production';

// A film that holds a block Blockly refuses (#1385), for `code-guard.e2e.ts`.

/** "penguin's head move forward": a joint can turn, but not move, so Blockly won't take it. */
function headMoves(id: string, penguin: NodeId): Statement {
  return {
    id: nodeId(id),
    kind: 'call',
    target: {
      id: nodeId(`${id}g`),
      kind: 'functionCall',
      target: {
        id: nodeId(`${id}p`),
        kind: 'fieldRef',
        target: { id: nodeId(`${id}t`), kind: 'this' },
        field: penguin,
      },
      callee: { kind: 'story', name: 'getJoint' },
      args: { joint: { id: nodeId(`${id}j`), kind: 'enum', type: 'JointId', value: 'head' } },
      details: {},
    } as Expression,
    callee: { kind: 'story', name: 'move' },
    args: {
      direction: { id: nodeId(`${id}d`), kind: 'enum', type: 'MoveDirection', value: 'forward' },
      amount: { id: nodeId(`${id}a`), kind: 'number', value: 1 },
    } as Record<string, Expression>,
    details: {},
  };
}

/** Scene 1 has a procedure of its own, "nod", that Blocks can't show; scene 2 starts with one. */
export function brokenFilm(
  origin: Production['manifest']['origin'] = 'storystage',
  { sceneTwo = true } = {},
) {
  const p = demoProduction();
  const [one, two] = p.manifest.runningOrder.map((r) => r.scene);
  const script = (scene: typeof one) => p.scenes.find((s) => s.id === scene)!.method;
  const types = p.program.types.map((t) => {
    const main = t.methods.find((m) => m.id === script(one) || m.id === script(two));
    const penguin = t.fields.find((f) => f.name === 'penguin');
    if (!main || !penguin) return t;
    if (main.id === script(two) && !sceneTwo) return t;
    if (main.id === script(two))
      return {
        ...t,
        methods: t.methods.map((m) =>
          m === main ? { ...m, body: [headMoves('badtwo', penguin.id), ...m.body] } : m,
        ),
      };
    const nod = {
      ...main,
      id: nodeId('nodmethod'),
      name: 'nod',
      body: [headMoves('badnod', penguin.id)],
    };
    return { ...t, methods: [...t.methods, nod] };
  });
  return saveProduction({
    ...p,
    manifest: { ...p.manifest, origin },
    program: { ...p.program, types },
  });
}
