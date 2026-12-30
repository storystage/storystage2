/**
 * What a scene's object rides on, so the maker of "move … with the arrow keys" can be told that
 * choosing the rider leaves the vehicle behind (spec 22, section 5.2).
 */
import { walk, type Expression, type TypeDecl } from '@storystage/ast';
import type { Production, SceneId } from './types.ts';

/** The name of the scene's object that `e` is, or `null` if it's anything else. */
function objectIn(type: TypeDecl, e: Expression | undefined): string | null {
  if (e?.kind !== 'fieldRef' || e.target.kind !== 'this') return null;
  return type.fields.find((f) => f.id === e.field && f.initial === null)?.name ?? null;
}

/**
 * Who `object` names and what that rides on: from the start, in the scene's set-up, or by the first
 * "ride on" block in its code that names them both. `null` if it's on nothing, or isn't plain.
 */
export function rideOf(
  p: Production,
  scene: SceneId,
  object: Expression | undefined,
): { readonly rider: string; readonly vehicle: string } | null {
  const held = p.scenes.find((s) => s.id === scene);
  const type = p.program.types.find((t) => t.methods.some((m) => m.id === held?.method));
  const rider = type ? objectIn(type, object) : null;
  if (!held || !type || rider === null) return null;
  let vehicle: string | null = held.setup.objects.find((o) => o.id === rider)?.vehicle ?? null;
  for (const code of [...type.methods, ...type.listeners])
    walk(code, (n) => {
      if (vehicle !== null || n.kind !== 'call' || n.callee.kind !== 'story') return;
      if (n.callee.name === 'setVehicle' && objectIn(type, n.target) === rider)
        vehicle = objectIn(type, n.args.vehicle);
    });
  return vehicle === null ? null : { rider, vehicle };
}
