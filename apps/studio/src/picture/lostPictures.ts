/**
 * What the studio says as a film opens without a picture it should have (format 1.21.0): one message
 * naming each billboard and side, and each shape. By its name and scene, as two pictures can both be
 * "A picture".
 */
import type { LostPicture, Production } from '@storystage/production';
import { words } from '../strings.ts';

export function lostPicturesMessage(
  production: Production,
  lost: readonly LostPicture[],
  /** A film that can't be saved keeps the file it came from as it is. */
  readOnly: boolean,
): string {
  const boards = production.manifest.runningOrder.flatMap(({ scene }, i) =>
    lost
      .filter((l) => l.scene === scene)
      .map((l) => words.t(`billboard.lost.${l.side ?? 'shape'}`, { name: l.object, n: i + 1 })),
  );
  const names = new Intl.ListFormat('en-GB', { type: 'conjunction' }).format(boards);
  const many = lost.length > 1;
  // Nobody can add a picture to a shape, so only a billboard's can be put back.
  const shapes = lost.filter((l) => l.side === null).length;
  const gone =
    shapes === 0
      ? many
        ? 'billboard.lost.goneMany'
        : 'billboard.lost.goneOne'
      : shapes < lost.length
        ? 'billboard.lost.goneMixed'
        : many
          ? 'billboard.lost.goneShapes'
          : 'billboard.lost.goneShape';
  return [
    words.t(many ? 'billboard.lost.many' : 'billboard.lost.one', { names }),
    ...(readOnly ? [] : [words.t(gone)]),
  ].join(' ');
}
