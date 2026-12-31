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
  {
    readOnly,
    canAdd,
  }: {
    /** A film that can't be saved keeps the file it came from as it is. */
    readonly readOnly: boolean;
    /** Whether a picture can be added here at all (`pictures.add`). */
    readonly canAdd: boolean;
  },
): string {
  const boards = production.manifest.runningOrder.flatMap(({ scene }, i) =>
    lost
      .filter((l) => l.scene === scene)
      .map((l) => words.t(`billboard.lost.${l.side ?? 'shape'}`, { name: l.object, n: i + 1 })),
  );
  const names = new Intl.ListFormat('en-GB', { type: 'conjunction' }).format(boards);
  const many = lost.length > 1;
  const gone = many ? 'billboard.lost.goneMany' : 'billboard.lost.goneOne';
  const again = many ? 'billboard.lost.againMany' : 'billboard.lost.againOne';
  return [
    words.t(many ? 'billboard.lost.many' : 'billboard.lost.one', { names }),
    ...(readOnly ? [] : [words.t(gone)]),
    ...(readOnly || !canAdd ? [] : [words.t(again)]),
  ].join(' ');
}
