/**
 * `@storystage/story-api/editing`: the shared editing model both code editors use (spec 14,
 * section 2). A separate entry point, so that only the editors depend on `ast` through it.
 */
export * from './ai-pencil.ts';
export * from './ai-words.ts';
export * from './build.ts';
export * from './cascade.ts';
export * from './character.ts';
export * from './colour-name.ts';
export * from './drop.ts';
export * from './film-variables.ts';
export * from './labels.ts';
export * from './lists.ts';
export * from './never-runs.ts';
export * from './menu.ts';
export * from './methods.ts';
export * from './names.ts';
export * from './operators.ts';
export * from './palette.ts';
export * from './refused.ts';
export * from './scene-lists.ts';
export {
  SCENE_VARIABLE_TYPES,
  addSceneVariable,
  isSceneList,
  isSceneVariable,
  removeSceneVariable,
  renameSceneVariable,
  restartSceneVariable,
  sceneVariableNameProblem,
  sceneVariableUses,
  sceneVariablesOf,
  startingValue,
  type AddedSceneVariable,
  type RemovedSceneVariable,
} from './scene-variables.ts';
export * from './sounds.ts';
export * from './parameters.ts';
export * from './words.ts';
