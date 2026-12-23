/**
 * Placed lights (WP26.5, spec 21 section 5): what one gives out, and how many a scene draws.
 *
 * A light shines all round, or in a cone the way it faces. It isn't seen in the film: only what
 * it lights is. While the set-up is edited, the stage draws a small lamp where it is.
 */
import {
  StageError,
  type LightChange,
  type LightKind,
  type LightLook,
  type ObjectId,
  type Quat,
  type SceneObjectSetup,
  type Vec3,
} from '@storystage/story-api';
import type { Colour } from './backdrops.ts';
import type { Box } from './hull.ts';
import { v } from './math.ts';
import { paintColour } from './paint.ts';

/**
 * The most a scene draws (the owner's choice, 23 Dec 2026): WebGPU lights a surface with eight at
 * most, and the backdrop has five. Any past the first three in the set-up give no light, and the
 * scene plays on.
 */
export const LAMPS_MOST = 3;

/** The set-up's small lamp, and what a light counts as for size: 20 cm across. */
export const LAMP_BOX: Box = { min: v(-0.1, -0.1, -0.1), max: v(0.1, 0.1, 0.1) };

/** For a light whose Backstage item can't be had, or a stand-in: a warm lamp. */
export const PLAIN_LIGHT: LightLook = {
  kind: 'point',
  colour: '#ffd9a0',
  brightness: 1,
  reach: 5,
};
const CONE = 40;
/** Narrower, a graphics card's numbers can't tell the edge from the middle (S4's review). */
const NARROWEST = 1;
const WIDEST = 160;

/** What a light is giving out now. */
export interface LampState {
  readonly colour: Colour;
  /** 0 to 1. */
  readonly brightness: number;
  /** In metres. */
  readonly reach: number;
}

/** A light's starting values: its item's, and the set-up's over them. */
export interface Lamp extends LampState {
  readonly kind: LightKind;
  readonly coneDegrees: number;
}

/** A light as it's drawn: its place in the scene, and what it gives out less any flashing. */
export interface LampOn extends Lamp {
  readonly object: ObjectId;
  readonly position: Vec3;
  readonly rotation: Quat;
}

const bad = (message: string) => new StageError('bad_argument', message);

/** Throws `bad_argument` for a value a light can't have. */
export function checkLamp(look: {
  readonly brightness?: number;
  readonly colour?: string;
  readonly reach?: number;
}): void {
  const { brightness, colour, reach } = look;
  if (brightness !== undefined && !(brightness >= 0 && brightness <= 1))
    throw bad('Brightness goes from 0 to 1.');
  if (colour !== undefined && !paintColour(colour))
    throw bad(`There is no paint called ${colour}.`);
  if (reach !== undefined && !(Number.isFinite(reach) && reach > 0))
    throw bad("A light's reach is more than 0 metres.");
}

/** A light from its item's values and the set-up's over them. */
export function lampOf(item: LightLook, own: LightChange = {}): Lamp {
  const look = { ...item, ...own };
  checkLamp(look);
  const { kind, brightness, reach, coneDegrees = CONE } = look;
  if (kind !== 'point' && kind !== 'spot') throw bad(`There's no light called ${String(kind)}.`);
  if (!(coneDegrees >= NARROWEST && coneDegrees <= WIDEST))
    throw bad(`A spotlight's cone is from ${NARROWEST} to ${WIDEST} degrees.`);
  return { kind, colour: paintColour(look.colour)!, brightness, reach, coneDegrees };
}

/**
 * Whether something with no model to show, a stand-in or an item that can't be had, is a light:
 * the set-up gives it light, or its class is `Light` (Story API 0.16.0, S6).
 */
export const isLight = ({ light, class: cls }: Pick<SceneObjectSetup, 'light' | 'class'>) =>
  light !== undefined || (cls as string) === 'Light';
