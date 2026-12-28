/**
 * Puts the plugin together: `plugin/` as written, the tool bundled from `src/main.ts`, the list of
 * what Backstage has, and the licences of the code inside the tool.
 */
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { zipSync } from 'fflate';
import { rolldown, type OutputAsset, type OutputChunk } from 'rolldown';
import { shownHeight, type BackstageManifest } from '@storystage/backstage';
import { facesOf } from '@storystage/stage/headless';
import type { Shelf } from './backstage.ts';
import { headStart, meshFromModel } from '@storystage/sketches';
import { bendingOf } from './film/bending.ts';
import { catalogueFile, catalogueFrom, withoutNoAi, type CatalogueItem } from './film/catalogue.ts';

const here = (path: string) => fileURLToPath(new URL(`../${path}`, import.meta.url));
const json = (path: string): unknown => JSON.parse(readFileSync(path, 'utf8'));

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
      ...(i.section === 'backdrops' ? {} : { h: shownHeight(i) }),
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

/** A `.glb` file's description of itself. */
const gltfOf = (glb: Buffer): unknown =>
  JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString('utf8'));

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
      "The tools in tools/ contain StoryStage's own code (Apache-2.0, see\nLICENSE; copyright 2026 the StoryStage contributors) and the software below, each under the\nlicence that follows it.",
      ...parts.sort(),
    ].join(`\n\n${RULE}\n`) + '\n'
  );
}

interface StoryApi {
  readonly version: string;
  readonly classes: readonly { readonly name: string; readonly extends: string | null }[];
  readonly values: readonly {
    readonly name: string;
    readonly values: readonly { readonly name: string; readonly words: string }[];
  }[];
  readonly details: readonly {
    readonly name: string;
    readonly type: string;
    readonly default: unknown;
    readonly words: string;
  }[];
  readonly blocks: readonly {
    readonly class: string;
    readonly name: string;
    readonly params: readonly { readonly name: string; readonly type: string }[];
    readonly details: readonly (string | { readonly name: string })[];
    readonly words: string;
  }[];
  readonly events: readonly { readonly name: string; readonly words: string }[];
}

/** Every block of the Story API, a line each, for `references/blocks.md`. */
export function blockList(api: StoryApi): string {
  const classes = [...new Set(api.blocks.map((b) => b.class))];
  return [
    `# StoryStage's blocks`,
    '',
    `Every block of Story API ${api.version}, with its values and, in braces, the details it can take: \`s.do('juno', 'move', ['up', 1], { duration: 2 })\`. A class also has the blocks of the ones it's based on. Most have an easier helper: see \`film-code.md\`.`,
    '',
    `Based on: ${api.classes.flatMap((c) => (c.extends ? [`${c.name} on ${c.extends}`] : [])).join(', ')}.`,
    ...classes.flatMap((c) => [
      '',
      `## ${c}`,
      '',
      ...api.blocks
        .filter((b) => b.class === c)
        .map((b) => {
          const details = b.details.map((d) => (typeof d === 'string' ? d : d.name));
          return `- \`${b.name}(${b.params.map((p) => `${p.name}: ${p.type}`).join(', ')})\`${details.length ? ` {${details.join(', ')}}` : ''}: ${b.words}`;
        }),
    ]),
    '',
    '## Values',
    '',
    'A value in quotation marks must be one of these.',
    '',
    ...api.values.map((v) => `- **${v.name}:** ${v.values.map((x) => x.name).join(', ')}`),
    '',
    '## Details',
    '',
    ...api.details.map(
      (d) =>
        `- \`${d.name}\` (${d.type}): ${d.words}${d.default === null || d.default === undefined ? '' : `. Without it, ${JSON.stringify(d.default)}`}`,
    ),
    '',
    '## What a scene can answer',
    '',
    'The tool makes these from the plan: a click, a key or an arrow. StoryStage itself has more, for a person to add there.',
    '',
    ...api.events.map((e) => `- \`${e.name}\`: ${e.words}`),
    '',
  ].join('\n');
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
  backstage: { folder: string; commit: string; repository: string } | null,
): Promise<Built> {
  cpSync(here('plugin'), out, { recursive: true });
  const tools = join(out, 'tools');
  mkdirSync(tools, { recursive: true });
  writeFileSync(
    join(out, 'references/blocks.md'),
    blockList(json(here('../../docs/story-api/story-api.json')) as StoryApi),
  );
  // The script Backstage's own found characters are rigged with.
  cpSync(here('../backstage-sources/blender/autorig.py'), join(tools, 'rig.py'));
  const folders = new Set<string>();
  const minify = {
    compress: true,
    mangle: false,
    codegen: { removeWhitespace: true },
  } as const;
  const take = (output: readonly (OutputChunk | OutputAsset)[]) => {
    for (const chunk of output)
      if (chunk.type === 'chunk')
        for (const [module, { renderedLength }] of Object.entries(chunk.modules)) {
          const folder = renderedLength > 0 ? packageOf(module) : null;
          if (folder) folders.add(folder);
        }
  };
  const file = join(tools, 'storystage-assets.mjs');
  for (const [input, name] of [
    ['src/main.ts', file],
    ['src/film/main.ts', join(tools, 'storystage-film.mjs')],
  ] as const) {
    const bundle = await rolldown({
      input: here(input),
      platform: 'node',
      // glTF Transform's own reader of pictures needs sharp (LGPL, and native); the kit has its own.
      resolve: { alias: { 'ndarray-pixels': here('src/no-pixels.ts') } },
    });
    take((await bundle.write({ file: name, format: 'esm', codeSplitting: false, minify })).output);
    await bundle.close();
  }
  // The page that photographs a film, in Edge or Chrome. It draws with WebGL alone.
  const page = await rolldown({
    input: here('src/film/page.ts'),
    platform: 'browser',
    resolve: {
      alias: { '@babylonjs/core/Engines/webgpuEngine.js': here('src/film/no-webgpu.ts') },
    },
  });
  take(
    (
      await page.write({
        file: join(tools, 'film-page.js'),
        format: 'esm',
        codeSplitting: false,
        minify,
      })
    ).output,
  );
  await page.close();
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
    const more = new Map<string, Pick<CatalogueItem, 'faces' | 'head' | 'words'>>();
    for (const item of manifest.items) {
      if (!Array.isArray(item.joints)) continue;
      const bytes = readFileSync(join(backstage.folder, item.files.model));
      const gltf = gltfOf(bytes);
      const words = bendingOf(gltf, item.class, item.joints, item.id);
      if (item.class !== 'Biped') {
        more.set(item.id, { words });
        continue;
      }
      const faces = [...facesOf(gltf).keys()].sort();
      const head = headStart(await meshFromModel(new Uint8Array(bytes)));
      more.set(item.id, {
        ...(faces.length ? { faces } : {}),
        ...(head ? { head: +head.toFixed(2) } : {}),
        words,
      });
    }
    writeFileSync(
      join(tools, 'film-catalogue.json'),
      catalogueFile(
        catalogueFrom(
          manifest,
          backstage,
          (f) => readFileSync(join(backstage.folder, f), 'utf8'),
          more,
        ),
      ),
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
