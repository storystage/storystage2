/**
 * Who is in the scene at each step of a plan (`docs/spec/04-prompter.md` sections 6.3 and 6.9):
 * the scene's objects with their class and their type in the code, and the models earlier steps
 * add, typed as `add_model` would type them.
 */
import type { TypeRef } from '@storystage/ast';
import { findEvent, type ApiClass, type TypeName } from '@storystage/story-api';
import { isVariableType, variableType, variablesOn, type VariableType } from './names.ts';
import { objectType, ownMove, type OwnMove } from './own-moves.ts';
import { eventGroups, eventNames, oneWay, type PlanStep, type PlanWorld } from './plans.ts';

export interface Stage {
  /** By name. Null for an object added earlier whose class isn't known. */
  readonly objects: Map<string, ApiClass | null>;
  /** Their types in the code, where the code is known. */
  readonly types: Map<string, TypeRef>;
  /** The scene's and the film's variables by name, and those the steps before make (6.13). */
  readonly variables: Map<string, VariableType>;
  /** Names a variable of the scene and one of the film's both have, in small letters. */
  readonly twice: ReadonlySet<string>;
  /** The scene's and the film's names for a list, which a plan can't use yet (27.9). */
  readonly lists: ReadonlySet<string>;
  /** What the event the next step is in gives, by name; none before the first when step. */
  readonly given: Map<string, TypeName>;
  /** The objects each of those could be, by the event's step; none where it could be anything. */
  readonly about: Map<string, readonly string[]>;
  /** That event, or null before the first when step. */
  event: string | null;
}

/** The scene as it is, before any step. */
export function stageNow(world: PlanWorld): Stage {
  const types = new Map<string, TypeRef>();
  if (world.code)
    for (const name of world.objects.keys()) {
      const type = objectType(world.code.scene, name);
      if (type) types.set(name, type);
    }
  const held = world.code
    ? variablesOn({ type: world.code.scene, film: world.code.program.variables })
    : [];
  const variables = new Map(held.map((v) => [v.field.name, variableType(v.field)] as const));
  const named = held.map((v) => v.field.name.toLowerCase());
  return {
    objects: new Map(world.objects),
    types,
    variables,
    // The editors never make two alike, but a film made elsewhere can have them.
    twice: new Set(named.filter((n, i) => named.indexOf(n) !== i)),
    lists: new Set(
      [...(world.code?.scene.fields ?? []), ...(world.code?.program.variables ?? [])]
        .filter((f) => f.type.kind === 'array')
        .map((f) => f.name),
    ),
    given: new Map(),
    about: new Map(),
    event: null,
  };
}

/** Puts an `add` step's model on the stage. */
export function stageAdd(stage: Stage, step: PlanStep, world: PlanWorld): void {
  const made = world.code?.added(step.action) ?? null;
  stage.objects.set(step.actor, made?.cls ?? null);
  if (made) stage.types.set(step.actor, made.type);
}

/**
 * Puts what a step makes on the stage: an `add` step's model, a `variable` step's variable, or what
 * a when step's event gives, in place of what the one before it gave.
 */
export function stageStep(stage: Stage, step: PlanStep, world: PlanWorld): void {
  if (step.kind === 'add' && !stage.objects.has(step.actor) && world.isBackstageItem(step.action))
    stageAdd(stage, step, world);
  if (step.kind === 'when') {
    stage.given.clear();
    stage.about.clear();
    stage.event = step.action;
    const event = findEvent(step.action);
    if (!event) return;
    const all = eventNames(step, (name) => stage.objects.has(name));
    const groups = eventGroups(step, event);
    event.gives.forEach((g, i) => {
      stage.given.set(g.name, g.type);
      // A drop gives what was dropped, then what it's on; two that touch can come either way round.
      stage.about.set(g.name, oneWay(event) ? (groups[i] ?? []) : all);
    });
  }
  if (step.kind !== 'variable' || stage.variables.has(step.action)) return;
  const type = step.details.find((d) => d.name === 'type')?.value ?? '';
  if (isVariableType(type)) stage.variables.set(step.action, type);
}

/** The scene after what `steps` set up. */
export function stageAfter(steps: readonly PlanStep[], world: PlanWorld): Stage {
  const stage = stageNow(world);
  for (const step of steps) stageStep(stage, step, world);
  return stage;
}

/** The learner's procedure a `do` step names, or null. */
export function stepMove(step: PlanStep, stage: Stage, world: PlanWorld): OwnMove | null {
  if (step.kind !== 'do' || !world.code) return null;
  return ownMove(world.code.program, stage.types.get(step.actor) ?? null, step.action);
}

/** For each step, the learner's procedure it names, with the objects the steps before it add. */
export function stepMoves(steps: readonly PlanStep[], world: PlanWorld): (OwnMove | null)[] {
  const stage = stageNow(world);
  return steps.map((step) => {
    const move = stepMove(step, stage, world);
    stageStep(stage, step, world);
    return move;
  });
}
