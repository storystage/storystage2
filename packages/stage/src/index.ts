/**
 * @storystage/stage: Babylon.js scene, model loading, joints, cameras and markers, picking, transforms, offscreen render.
 *
 * Owner: S3. Workplan: WP5.
 *
 * WP0.8: the stage interface (`contract.ts`). The fake stage and the contract's test suite are
 * in `@storystage/stage/testing`. The Babylon.js stage is in `@storystage/stage/babylon`, so that
 * importing this entry doesn't load Babylon.js.
 */
export type {
  EditEvent,
  EditTarget,
  EditableStage,
  TrackEvent,
  TrackTarget,
  FrameImage,
  Movable,
  ObjectChange,
  PlacedTarget,
  Picked,
  PoseEvent,
  PoseHandle,
  Speech,
  Stage,
  ViewStep,
  ViewerMoves,
  ViewerStep,
  Way as WayFrom,
  Whereabouts,
} from './contract.ts';
/** The Story API's names for keys, and the browser's. */
export { browserKey, keyName } from './keys.ts';
export type { Overlap } from './rods.ts';
/** Each way of going's walk and run clips (Story API 0.14.0), for tools that show them. */
export { WAYS, type Way } from './actions.ts';
/** A track's curve, and changes to a track that keep to its limits (spec 24). */
export {
  TRACK_EDIT_LIMITS,
  TRACK_SHAPES,
  addTrackPoint,
  loopTrack,
  moveTrackPoint,
  newTrack,
  placeAfter,
  removeTrackPoint,
  resizeTrack,
  slideTrack,
  trackCurve,
  trackDirection,
  trackMetres,
  turnTrackPoint,
  type OnTrack,
  type TrackChange,
  type TrackCurve,
  type TrackLine,
  type TrackShape,
  type TrackStop,
} from './track.ts';
/** How far a press moves before it's a drag, in pixels: a mouse's, and a finger's. */
export { DRAG_SLOP, FINGER_SLOP } from './viewer-moves.ts';
/** The most placed lights a scene draws: the first ones in its set-up (WP26.5). */
export { LAMPS_MOST } from './lamps.ts';
export {
  BACKDROP_TEMPLATES,
  GROUND_TYPES,
  PICTURE_SKY_TYPES,
  groundLook,
  inRoom,
  isRoom,
  type BackdropTemplate,
  ROOM,
} from './backdrops.ts';
