/**
 * What the studio says as a film opens without a picture it should have (format 1.21.0): one message
 * naming each billboard. By its name and scene, as two pictures can both be "A picture".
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
    [...new Set(lost.filter((l) => l.scene === scene).map((l) => l.object))].map((name) =>
      words.t('picture.lost.board', { name, n: i + 1 }),
    ),
  );
  const names = new Intl.ListFormat('en-GB', { type: 'conjunction' }).format(boards);
  const many = lost.length > 1;
  return [
    words.t(many ? 'picture.lost.many' : 'picture.lost.one', { names }),
    ...(readOnly ? [] : [words.t(many ? 'picture.lost.goneMany' : 'picture.lost.goneOne')]),
  ].join(' ');
}
