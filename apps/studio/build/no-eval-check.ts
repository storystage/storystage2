/**
 * `node apps/studio/build/no-eval-check.ts <dist>`: stops if a build has code that makes code from
 * text, which the released app's security policy refuses (`no-eval.ts`).
 */
import { filesFromText } from './no-eval.ts';

const dist = process.argv[2];
if (!dist) {
  console.error('Usage: node apps/studio/build/no-eval-check.ts <dist>');
  process.exit(2);
}
const found = filesFromText(dist);
if (found.length > 0) {
  console.error(
    `These built files make code from text, so the app’s security policy will stop them: ${found.join(', ')}.`,
  );
  process.exit(1);
}
console.log(`Nothing in ${dist} makes code from text.`);
