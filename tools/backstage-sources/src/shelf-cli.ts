/**
 * Builds the sound shelf in a Backstage folder (spec 17 section 2b): every list in `shelf/`, each
 * sound fetched pinned, encoded once with ffmpeg and measured, written to `sounds/`, the manifest's
 * `sounds` and `shelf-provenance.json`. ffmpeg is a build tool only: on the PATH, or at `FFMPEG`.
 *
 *   node tools/backstage-sources/src/shelf-cli.ts <backstage folder>
 */
import { httpFetch } from './fetch.ts';
import { buildShelf } from './shelf.ts';

const dir = process.argv[2];
if (!dir || dir.startsWith('--')) {
  console.error('Usage: shelf-cli.ts <backstage folder>');
  process.exit(2);
}
const report = await buildShelf(dir, httpFetch);
console.log(
  `${report.sounds} sounds on the shelf (${report.music} music, ${report.effects} effects), ${(report.bytes / 1e6).toFixed(1)} MB.`,
);
