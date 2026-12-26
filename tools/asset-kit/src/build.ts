/**
 * Puts the plugin together: `plugin/` as written, the tool bundled from `src/main.ts`, the list of
 * what Backstage has, and the licences of the code inside the tool.
 */
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { zipSync } from 'fflate';
import { rolldown } from 'rolldown';
import type { BackstageManifest } from '@storystage/backstage';
import type { Shelf } from './backstage.ts';

const here = (path: string) => fileURLToPath(new URL(`../${path}`, import.meta.url));
const json = (path: string): unknown => JSON.parse(readFileSync(path, 'utf8'));

/**
 * Models whose makers tagged them "noai" on Sketchfab. StoryStage ships them, but this kit can show
 * Claude its pictures, so it leaves them out altogether. All 103 of Backstage's Sketchfab pages were
 * checked by their tags on 26 Dec 2026: check new ones too.
 */
export const NO_AI: ReadonlySet<string> = new Set([
  'sketchfab/Biped/red-riding-hood',
  'sketchfab/Flyer/penguin',
]);
export const withoutNoAi = (m: BackstageManifest): BackstageManifest => ({
  ...m,
  items: m.items.filter((i) => !NO_AI.has(i.id)),
});

/** What `backstage` searches, cut down from Backstage's own `backstage.json`. */
export function shelfList(b: BackstageManifest, commit: string): Shelf {
  const grounds = b.items.filter((i) => i.section === 'backdrops').length;
  const sounds = b.sounds ?? [];
  return {
    made: `${b.items.length - grounds} models, ${grounds} grounds and ${sounds.length} sounds, from StoryStage's Backstage ${commit.slice(0, 7)}`,
    models: b.items.map((i) => ({
      n: i.displayName,
      s: i.section,
      c: i.class,
      d: i.description ?? '',
      t: i.themes.join(' '),
      m: Array.isArray(i.joints) ? 1 : 0,
      ...(i.section === 'backdrops' ? {} : { h: i.defaultSize.height }),
      r: i.credit,
    })),
    sounds: sounds.map((s) => ({
      n: s.displayName,
      d: s.description ?? '',
      t: s.themes.join(' '),
      k: s.id.split('/')[1] ?? '',
      l: Math.round(s.length * 10) / 10,
    })),
  };
}

/** The folder of the npm package a bundled file came from, or null for StoryStage's own. */
function packageOf(module: string): string | null {
  const path = module.replace(/\0/g, '').replace(/\?.*$/, '').replaceAll('\\', '/');
  return /^.*\/node_modules\/(?:@[^/]+\/)?[^/]+(?=\/)/.exec(path)?.[0] ?? null;
}

const RULE = '='.repeat(80);

/** Every package in the tool with its licence in full, as MIT, BSD and Apache ask. */
function notices(packages: readonly string[]): string {
  const parts = packages.map((folder) => {
    const { name, version, license } = json(join(folder, 'package.json')) as Record<string, string>;
    const file = readdirSync(folder).find((f) => /^licen[cs]e/i.test(f));
    if (!file) throw new Error(`${name} has no licence file, so the kit can't include it.`);
    return `${name} ${version} (${license})\n\n${readFileSync(join(folder, file), 'utf8').replace(/\r\n/g, '\n').trim()}`;
  });
  return (
    [
      "The tool in tools/storystage-assets.mjs contains StoryStage's own import code (Apache-2.0, see\nLICENSE; copyright 2026 the StoryStage contributors) and the software below, each under the\nlicence that follows it.",
      ...parts.sort(),
    ].join(`\n\n${RULE}\n`) + '\n'
  );
}

export interface Built {
  /** The npm packages inside the tool. */
  packages: string[];
  bytes: number;
}

/**
 * Builds the plugin's folder at `out`. `backstage` is the fetched Backstage (`pnpm backstage:fetch`);
 * with none, the plugin has no list to search, which only the tests do.
 */
export async function buildKit(
  out: string,
  backstage: { folder: string; commit: string } | null,
): Promise<Built> {
  cpSync(here('plugin'), out, { recursive: true });
  const tools = join(out, 'tools');
  mkdirSync(tools, { recursive: true });
  // The script Backstage's own found characters are rigged with.
  cpSync(here('../backstage-sources/blender/autorig.py'), join(tools, 'rig.py'));
  const bundle = await rolldown({
    input: here('src/main.ts'),
    platform: 'node',
    // glTF Transform's own reader of pictures needs sharp (LGPL, and native); the kit has its own.
    resolve: { alias: { 'ndarray-pixels': here('src/no-pixels.ts') } },
  });
  const file = join(tools, 'storystage-assets.mjs');
  const { output } = await bundle.write({
    file,
    format: 'esm',
    codeSplitting: false,
    minify: { compress: true, mangle: false, codegen: { removeWhitespace: true } },
  });
  await bundle.close();
  const folders = new Set<string>();
  for (const chunk of output)
    if (chunk.type === 'chunk')
      for (const [module, { renderedLength }] of Object.entries(chunk.modules)) {
        const folder = renderedLength > 0 ? packageOf(module) : null;
        if (folder) folders.add(folder);
      }
  writeFileSync(join(out, 'THIRD-PARTY-NOTICES.txt'), notices([...folders]));
  if (backstage) {
    const manifest = withoutNoAi(
      json(join(backstage.folder, 'backstage.json')) as BackstageManifest,
    );
    const byName = (name: string, of: (item: BackstageManifest['items'][number]) => string) =>
      writeFileSync(
        join(tools, name),
        JSON.stringify(
          Object.fromEntries(
            manifest.items.map((item) => [`${item.section}/${item.displayName}`, of(item)]),
          ),
        ),
      );
    byName('backstage-pictures.json', (item) =>
      readFileSync(join(backstage.folder, item.files.thumbnail)).toString('base64'),
    );
    // The Storyboard's drawing of each, for the contact sheet: a ground has only its front.
    byName('backstage-drawings.json', (item) => {
      const plain = item.sketches.filter((s) => !s.pose);
      const drawing = plain.find((s) => s.facing === 'threeQuarter') ?? plain[0];
      return drawing ? readFileSync(join(backstage.folder, drawing.file), 'utf8') : '';
    });
    writeFileSync(
      join(tools, 'backstage-list.json'),
      JSON.stringify(shelfList(manifest, backstage.commit)),
    );
  }
  return {
    packages: [...folders]
      .map((f) => (json(join(f, 'package.json')) as { name: string }).name)
      .sort(),
    bytes: readFileSync(file).length,
  };
}

/** Every file under `folder`, by its path in it, with forward slashes. */
export function filesIn(folder: string): string[] {
  return readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => relative(folder, join(e.parentPath, e.name)).replaceAll('\\', '/'))
    .sort();
}

/**
 * What's wrong with a plugin's folder: Claude reads a skill's name and description from its first
 * lines, and a skill that names a missing file fails only when someone uses it.
 */
export function pluginProblems(folder: string): string[] {
  const problems: string[] = [];
  const files = filesIn(folder);
  const { name, version } = json(join(folder, '.claude-plugin/plugin.json')) as Record<
    string,
    string
  >;
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name ?? ''))
    problems.push(`plugin.json: the name ${name} isn't in lower case with hyphens.`);
  if (!/^\d+\.\d+\.\d+$/.test(version ?? ''))
    problems.push(`plugin.json: the version ${version} isn't three numbers.`);
  for (const skill of readdirSync(join(folder, 'skills'))) {
    const path = join(folder, 'skills', skill, 'SKILL.md');
    const text = existsSync(path) ? readFileSync(path, 'utf8').replace(/\r\n/g, '\n') : '';
    const head = /^---\nname: (.+)\ndescription: (.+)\n---\n/.exec(text);
    if (!head || head[1] !== skill) {
      problems.push(`${skill}: SKILL.md doesn't start with its own name and a description.`);
      continue;
    }
    const about = head[2]!;
    // An unquoted ": " or "<" would break the first lines for Claude.
    if (about.length > 1024 || about.includes('<') || about.includes(': '))
      problems.push(
        `${skill}: its description is over 1,024 characters, or has a "<" or a ": " in it.`,
      );
    for (const [, named] of text.matchAll(/\$\{CLAUDE_PLUGIN_ROOT\}\/([\w./-]+\w)/g))
      if (!files.includes(named!))
        problems.push(`${skill}: names ${named}, which isn't in the plugin.`);
  }
  return problems;
}

/** The one file a teacher installs: the folder, zipped. */
export function packKit(folder: string, to: string): void {
  mkdirSync(dirname(to), { recursive: true });
  const files = Object.fromEntries(
    filesIn(folder).map((f) => [f, new Uint8Array(readFileSync(join(folder, f)))]),
  );
  writeFileSync(to, zipSync(files, { level: 9 }));
}
