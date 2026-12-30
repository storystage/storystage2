/**
 * WP4.1: event kinds, the `event` of the AST's `listener` (spec 01). Alice's handlers receive an
 * event object and call accessors on it. Here they receive named values (spec 02, section 6), so
 * the accessors become `gives`.
 */
import type { EventDef, ParamDef, TypeName } from './types.ts';

const arg = (name: string, type: TypeName): ParamDef => ({ name, type });

const POLICY = ['multipleEventPolicy'];
// Which keys (spec 02, section 6a), then how a held key and a second press are handled.
const KEYS = ['keys', 'heldKeyPolicy', 'multipleEventPolicy'];
/** Each key event's own keys: `keyPress` takes any. */
const ARROWS = ['up', 'down', 'left', 'right'];
const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `digit${n}`);

const position = [
  { name: 'x', type: 'Number', alice: ['MouseClickEvent.getScreenDistanceFromLeft'] },
  { name: 'y', type: 'Number', alice: ['MouseClickEvent.getScreenDistanceFromBottom'] },
] as const;

const pair = [
  { name: 'a', type: 'Thing', alice: ['AbstractBinarySThingEvent.getSThingFromSetA'] },
  { name: 'b', type: 'Thing', alice: ['AbstractBinarySThingEvent.getSThingFromSetB'] },
] as const;

const inView = [{ name: 'model', type: 'Model', alice: ['ViewEvent.getModel'] }] as const;

const sets = [arg('setA', 'Thing[]'), arg('setB', 'Thing[]')];
const OVERLAP = 'Actor overlap and hit events';
const VIEW = 'A test against the camera’s view';

export const EVENTS: readonly EventDef[] = [
  {
    name: 'sceneStart',
    args: [],
    gives: [],
    details: [],
    from: 'runtime',
    alice: ['SScene.addSceneActivationListener', 'SScene.handleActiveChanged'],
    unreal: 'Event BeginPlay',
  },
  {
    name: 'clickOnScreen',
    args: [],
    gives: position,
    details: POLICY,
    from: 'click',
    alice: ['SScene.addMouseClickOnScreenListener'],
    unreal: 'Input actions',
  },
  {
    name: 'clickOnObject',
    args: [],
    gives: [
      { name: 'model', type: 'Model', alice: ['MouseClickOnObjectEvent.getModelAtMouseLocation'] },
      ...position,
    ],
    details: ['setOfVisuals', ...POLICY],
    from: 'click',
    alice: ['SScene.addMouseClickOnObjectListener'],
    unreal: 'OnClicked',
  },
  {
    name: 'keyPress',
    args: [],
    gives: [{ name: 'key', type: 'Key', alice: ['AbstractKeyEvent.getKey'] }],
    details: KEYS,
    from: 'key',
    alice: ['SScene.addKeyPressListener'],
    unreal: 'Input actions',
  },
  {
    name: 'arrowKeyPress',
    args: [],
    gives: [
      { name: 'moveDirection', type: 'MoveDirection', alice: ['ArrowKeyEvent.getMoveDirection'] },
      { name: 'turnDirection', type: 'TurnDirection', alice: ['ArrowKeyEvent.getTurnDirection'] },
    ],
    details: KEYS,
    keys: ARROWS,
    from: 'key',
    alice: ['SScene.addArrowKeyPressListener'],
    unreal: 'Input actions',
  },
  {
    name: 'numberKeyPress',
    args: [],
    gives: [{ name: 'number', type: 'WholeNumber', alice: ['NumberKeyEvent.getNumber'] }],
    details: KEYS,
    keys: DIGITS,
    from: 'key',
    alice: ['SScene.addNumberKeyPressListener'],
    unreal: 'Input actions',
  },
  {
    name: 'moveWithArrowKeys',
    args: [arg('object', 'MovableTurnable')],
    gives: [],
    details: [],
    from: 'key',
    alone: true,
    alice: ['SScene.addObjectMoverFor'],
    unreal: 'Input actions with Add Movement Input',
  },
  // The joystick and its two buttons (spec 22, section 5.2). A gamepad, and the arrows where no
  // other event takes them, work them too. A scene has them because an event in it uses one.
  {
    name: 'steerWithJoystick',
    args: [arg('object', 'MovableTurnable')],
    gives: [],
    details: ['speed'],
    from: 'needs:joystick',
    alone: true,
    alice: [],
    unreal: 'Input actions with Add Movement Input',
  },
  {
    name: 'buttonPress',
    args: [arg('button', 'JoystickButton')],
    gives: [],
    details: ['buttonWords', 'heldKeyPolicy', ...POLICY],
    // Holding Jump jumps once, unless the maker says otherwise.
    defaults: { heldKeyPolicy: 'fireOnceOnPress' },
    from: 'needs:joystick',
    alice: [],
    unreal: 'Input actions',
  },
  // The viewer moves things (spec 23). A `Model` is what's drawn, so what's listed is never the
  // camera, a marker or a light: there'd be nothing to take hold of.
  {
    name: 'letViewerMove',
    args: [arg('objects', 'Model[]')],
    gives: [],
    details: [],
    from: 'drag',
    alone: true,
    alice: ['SScene.addDefaultModelManipulation'],
    unreal: 'Input actions with a Physics Handle',
  },
  {
    name: 'droppedOn',
    args: [arg('objects', 'Model[]'), arg('onto', 'Model[]')],
    gives: [
      { name: 'object', type: 'Model', alice: [] },
      { name: 'target', type: 'Model', alice: [] },
    ],
    details: POLICY,
    // Nothing dropped while the last one's blocks run is lost (S1, 28 Dec 2026; spec 23, section 9).
    defaults: { multipleEventPolicy: 'enqueue' },
    from: 'dropped',
    alice: [],
    unreal: OVERLAP,
  },
  {
    name: 'timer',
    args: [arg('seconds', 'Number')],
    gives: [{ name: 'seconds', type: 'Number', alice: ['TimeEvent.getTimeSinceLastFire'] }],
    details: POLICY,
    from: 'runtime',
    alice: ['SScene.addTimeListener'],
    unreal: 'Set Timer by Event',
  },
  {
    name: 'collisionStart',
    args: sets,
    gives: pair,
    details: POLICY,
    from: 'collisionStart',
    alice: ['SScene.addCollisionStartListener'],
    unreal: OVERLAP,
  },
  {
    name: 'collisionEnd',
    args: sets,
    gives: pair,
    details: POLICY,
    from: 'collisionEnd',
    alice: ['SScene.addCollisionEndListener'],
    unreal: OVERLAP,
  },
  {
    name: 'proximityEnter',
    args: [...sets, arg('distance', 'Number')],
    gives: pair,
    details: POLICY,
    from: 'proximityEnter',
    alice: ['SScene.addProximityEnterListener'],
    unreal: OVERLAP,
  },
  {
    name: 'proximityExit',
    args: [...sets, arg('distance', 'Number')],
    gives: pair,
    details: POLICY,
    from: 'proximityExit',
    alice: ['SScene.addProximityExitListener'],
    unreal: OVERLAP,
  },
  {
    name: 'viewEnter',
    args: [arg('set', 'Model[]')],
    gives: inView,
    details: POLICY,
    from: 'viewEnter',
    alice: ['SScene.addViewEnterListener'],
    unreal: VIEW,
  },
  {
    name: 'viewExit',
    args: [arg('set', 'Model[]')],
    gives: inView,
    details: POLICY,
    from: 'viewExit',
    alice: ['SScene.addViewExitListener'],
    unreal: VIEW,
  },
];
