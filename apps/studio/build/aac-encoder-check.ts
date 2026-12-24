/**
 * `node apps/studio/build/aac-encoder-check.ts present|absent <dist>`: whether a build carries the
 * browser version's AAC encoder (WP11.5, decision 0094). The browser version's build must hold it
 * in its worker file and nowhere else (`present`); the apps' builds must not hold it at all
 * (`absent`). It looks for a stretch of the worker's own WebAssembly string in every file.
 */
import { checkBuild } from './aac-encoder.ts';

const [want, dist] = process.argv.slice(2);
if ((want !== 'present' && want !== 'absent') || !dist) {
  console.error('Usage: node apps/studio/build/aac-encoder-check.ts present|absent <dist>');
  process.exit(2);
}
const { ok, found, expected } = checkBuild(dist, want);
if (ok) {
  console.log(
    want === 'present'
      ? `The AAC encoder is in ${dist}, in its worker file only.`
      : `The AAC encoder is nowhere in ${dist}.`,
  );
} else {
  console.error(
    `The AAC encoder's WebAssembly is in ${JSON.stringify(found)} of ${dist}; expected ${JSON.stringify(expected)}.`,
  );
  process.exit(1);
}
