/**
 * The six simple shapes that Backstage offers (the owner, 30 Dec 2026), and each in line art on a 64
 * by 64 square: its card's picture, and its sketch on a frame.
 */
import { STARTING_SIZE, shapeOf, type StandIn, type StandInShape } from '@storystage/story-api';
import type { ReactNode } from 'react';
import { words } from '../strings.ts';

/** Not `billboard`, which is in Backstage under Set, in linear films too. */
export const SHAPES = ['box', 'ball', 'cylinder', 'cone', 'disc', 'ring'] as const;
export type Shape = (typeof SHAPES)[number];
/** What has line art here: a billboard's is a plain board, never a picture that's on it. */
export type Drawn = Shape | 'billboard';

const PICTURES: Record<Drawn, ReactNode> = {
  billboard: <path d="M9 17h42v33H9zM9 17l4-4h42v33l-4 4M51 17l4-4" />,
  box: <path d="M12 22 32 12l20 10v22L32 54 12 44zM12 22l20 10 20-10M32 32v22" />,
  ball: (
    <>
      <circle cx="32" cy="32" r="21" />
      <path d="M11 32c0 4 9 7 21 7s21-3 21-7" />
    </>
  ),
  cylinder: (
    <>
      <ellipse cx="32" cy="17" rx="17" ry="6" />
      <path d="M15 17v30c0 3 8 6 17 6s17-3 17-6V17" />
    </>
  ),
  cone: <path d="M32 9 13 47c0 4 9 7 19 7s19-3 19-7zM13 47c0-3 9-6 19-6s19 3 19 6" />,
  disc: <ellipse cx="32" cy="34" rx="23" ry="10" />,
  ring: (
    <>
      <ellipse cx="32" cy="32" rx="23" ry="13" />
      <ellipse cx="32" cy="30" rx="12" ry="5" />
    </>
  ),
};

/** The shape a sketch or a cast member is drawn as here, or `null`: a model, an outline, 3D text. */
export function shapeDrawn(item: string | StandIn): Drawn | null {
  const shape: StandInShape | null = typeof item === 'string' ? null : shapeOf(item);
  return shape === 'text' ? null : shape;
}

/** A new shape, for the scene's cast or its stage: called what it is, at its starting size. */
export const newShape = (shape: Drawn): StandIn => ({
  standIn: words.t(`production.backstage.shape.${shape}`),
  shape,
  size: STARTING_SIZE[shape],
});

export function ShapePicture({ shape }: { shape: Drawn }) {
  return (
    <svg
      viewBox="0 0 64 64"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinejoin="round"
    >
      {PICTURES[shape]}
    </svg>
  );
}
