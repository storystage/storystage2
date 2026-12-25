import { nodeId, type Statement } from '@storystage/ast';
import { demoProduction, saveProduction, withFilmKind } from '@storystage/production';

/** Scene 1's own script goes straight to scene 3; only a click in it goes to scene 2. */
export function twoWays() {
  const p = withFilmKind(demoProduction(), 'interactive');
  const [one, two, three] = p.manifest.runningOrder.map((r) => r.scene);
  const goTo = (id: string, scene: string): Statement => ({
    id: nodeId(id),
    kind: 'call',
    target: { id: nodeId(`${id}on`), kind: 'this' },
    callee: { kind: 'story', name: 'goToScene' },
    args: { scene: { id: nodeId(`${id}to`), kind: 'text', value: scene } },
    details: {},
  });
  const script = p.scenes.find((x) => x.id === one)!.method;
  const types = p.program.types.map((t) =>
    t.methods.some((m) => m.id === script)
      ? {
          ...t,
          methods: t.methods.map((m) =>
            m.id === script ? { ...m, body: [...m.body, goTo('waysend', three!)] } : m,
          ),
          listeners: [
            {
              id: nodeId('waysclick'),
              kind: 'listener' as const,
              event: 'clickOnScreen',
              args: {},
              details: {},
              params: [],
              body: [goTo('waysjump', two!)],
            },
          ],
        }
      : t,
  );
  return saveProduction({ ...p, program: { ...p.program, types } });
}
