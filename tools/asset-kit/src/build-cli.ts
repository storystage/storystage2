/** `pnpm --filter @storystage/asset-kit build`: the plugin's folder and its .plugin file, in dist/. */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, rmSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildKit, filesIn, packKit, pluginProblems } from './build.ts';

const root = (path: string) => fileURLToPath(new URL(`../../../${path}`, import.meta.url));
const dist = fileURLToPath(new URL('../dist', import.meta.url));
const lock = JSON.parse(readFileSync(root('backstage.lock.json'), 'utf8')) as {
  repository: string;
  commit: string;
  manifestSha256: string;
};
const manifest = root('.backstage/backstage.json');
const sha256 =
  existsSync(manifest) && createHash('sha256').update(readFileSync(manifest)).digest('hex');
if (sha256 !== lock.manifestSha256) {
  console.error('Run `pnpm backstage:fetch` first: the kit lists what the pinned Backstage has.');
  process.exit(1);
}
rmSync(dist, { recursive: true, force: true });
const folder = `${dist}/storystage-asset-kit`;
const built = await buildKit(folder, {
  folder: root('.backstage'),
  commit: lock.commit,
  repository: lock.repository,
});
const problems = pluginProblems(folder);
if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
packKit(folder, `${folder}.plugin`);
console.log(
  `${folder}.plugin: ${filesIn(folder).length} files, ${Math.round(statSync(`${folder}.plugin`).size / 1024)} KB. ` +
    `The tool is ${Math.round(built.bytes / 1024)} KB, with ${built.packages.join(', ')}.`,
);
