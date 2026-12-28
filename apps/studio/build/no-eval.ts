/**
 * Whether a build has code that makes code from text, which the app's security policy refuses
 * (`script-src 'self' 'wasm-unsafe-eval'`; spec 15). Our browser tests run without the policy, so a
 * library that does it works in them and stops in the released app (see `ndarray.ts`).
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

/** `Function(…)`, `new Function(…)` and `eval(…)`, but not `x.eval(…)` or `isFunction(…)`. */
const FROM_TEXT = /(?<![\w$.])(?:Function|eval)\s*\(/;

/** Babylon.js's way to load a script in Babylon Native, which isn't a browser: we never run it. */
const BABYLON_NATIVE = /Function\(\w+\)\.apply\(null\)/g;

/** Whether this built code makes code from text. */
export const makesCodeFromText = (code: string): boolean =>
  FROM_TEXT.test(code.replace(BABYLON_NATIVE, ''));

/** The built files that do, by their paths in `assets/`. */
export function filesFromText(dist: string): string[] {
  const assets = join(dist, 'assets');
  return readdirSync(assets, { recursive: true, encoding: 'utf8' })
    .filter((name) => /\.m?js$/.test(name))
    .filter((name) => makesCodeFromText(readFileSync(join(assets, name), 'utf8')))
    .map((name) => relative(assets, join(assets, name)))
    .sort();
}
