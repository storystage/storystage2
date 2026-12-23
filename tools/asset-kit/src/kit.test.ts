/** The built plugin, from outside: its tool is run as Claude runs it. */
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { unzipSync } from 'fflate';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import type { BackstageManifest } from '@storystage/backstage';
import { buildKit, filesIn, packKit, pluginProblems, shelfList, type Built } from './build.ts';
import { decodePicture, encodePng } from './pixels.ts';
import { DOCS, TURNED, drawing, halves, jpeg, wall, wav, webp } from './testing.ts';

const at = mkdtempSync(join(tmpdir(), 'asset-kit-'));
const plugin = join(at, 'plugin');
const file = (name: string) => join(at, 'in', name);
const out = (name: string) => join(at, 'out', name);
let built: Built;

/** Just enough of Backstage's list to search. */
const item = (displayName: string, description: string) => ({
  displayName,
  description,
  section: 'set',
  class: 'Prop',
  themes: [],
  joints: null,
});
const BACKSTAGE = {
  items: [item('River bank', 'a grassy bank'), item('Lamp post', 'a street lamp')],
  sounds: [
    {
      id: 'kenney/Effect/whoosh',
      displayName: 'Whoosh',
      description: 'something flies past',
      themes: [],
      length: 1.234,
    },
  ],
} as unknown as BackstageManifest;

beforeAll(async () => {
  mkdirSync(join(at, 'in'));
  mkdirSync(join(at, 'backstage'));
  writeFileSync(join(at, 'backstage/backstage.json'), JSON.stringify(BACKSTAGE));
  built = await buildKit(plugin, { folder: join(at, 'backstage'), commit: 'abcdef0123' });
  for (const [name, bytes] of Object.entries(DOCS)) writeFileSync(file(`${name}.docx`), bytes);
  const crayon = drawing();
  writeFileSync(file('crayon.jpg'), jpeg(crayon));
  writeFileSync(file('outline.jpg'), jpeg(drawing(true)));
  writeFileSync(file('wall.jpg'), jpeg(wall()));
  writeFileSync(file('map.png'), encodePng(halves()));
  writeFileSync(file('map.webp'), webp(1000, 1000));
  writeFileSync(file('hum.wav'), wav(2));
}, 60_000);
afterAll(() => rmSync(at, { recursive: true, force: true }));

function kit(...args: string[]): { code: number | null; said: string } {
  const r = spawnSync(process.execPath, [join(plugin, 'tools/storystage-assets.mjs'), ...args], {
    encoding: 'utf8',
  });
  return { code: r.status, said: r.stdout + r.stderr };
}
function script(name: keyof typeof DOCS) {
  const to = out(name);
  const { said } = kit('script', file(`${name}.docx`), '--out', to);
  return { said, text: readFileSync(join(to, readdirSync(to)[0]!), 'utf8') };
}

describe('the plugin', () => {
  test('has every file its skills name, and packs into one file', () => {
    expect(pluginProblems(plugin)).toEqual([]);
    packKit(plugin, join(at, 'kit.plugin'));
    const packed = unzipSync(new Uint8Array(readFileSync(join(at, 'kit.plugin'))));
    expect(Object.keys(packed).sort()).toEqual(filesIn(plugin));
    expect(Object.keys(packed)).toContain('.claude-plugin/plugin.json');
  });
  test("carries the licence of everyone else's code, and nothing under the LGPL", () => {
    const notices = readFileSync(join(plugin, 'THIRD-PARTY-NOTICES.txt'), 'utf8');
    for (const name of built.packages) expect(notices).toContain(`\n${name} `);
    expect(built.packages).toContain('jpeg-js');
    expect(built.packages.join()).not.toMatch(/sharp|ndarray-pixels/);
  });
  test('says what is wrong with a skill', () => {
    const bad = join(at, 'bad');
    mkdirSync(join(bad, '.claude-plugin'), { recursive: true });
    writeFileSync(join(bad, '.claude-plugin/plugin.json'), '{"name":"Bad Name","version":"1"}');
    for (const [name, text] of [
      [
        'lost',
        '---\nname: lost\ndescription: Reads a file\n---\n${CLAUDE_PLUGIN_ROOT}/references/none.md',
      ],
      ['other', '---\nname: another\ndescription: Reads\n---\n'],
      ['quoted', '---\nname: quoted\ndescription: Use it: now\n---\n'],
    ] as const) {
      mkdirSync(join(bad, 'skills', name), { recursive: true });
      writeFileSync(join(bad, 'skills', name, 'SKILL.md'), text);
    }
    expect(pluginProblems(bad)).toHaveLength(5);
  });
});

describe('a script from Word', () => {
  test('a table: speakers, a direction, and two speakers at once', () => {
    const { text, said } = script('table');
    expect(text).toMatch(/@Sam\nHold on tight!/);
    expect(text).toMatch(/\(Priya: laughing\)\n\n@Priya\nI am!/);
    expect(text).toMatch(/@Old Tom\nIt's on the roof\.\nLook up!/);
    expect(text).toMatch(/\n\nThe string snaps\.\n/);
    expect(said).toMatch(/5 spoken, 3 of action/);
    expect(said).toMatch(/SAM & PRIYA is more than one speaker/);
  });
  test("a screenplay's layout, by its styles", () => {
    const { text } = script('screenplay');
    expect(text).toMatch(/\.EXT\. BUS STOP - NIGHT/);
    expect(text).toMatch(/ANA\nAlready\?/);
    expect(text).not.toMatch(/CUT TO|Jo Example/);
  });
  test('names on lines of their own', () => {
    const { text } = script('names-alone');
    expect(text).toMatch(/ECHO\nHello\?/);
    expect(text).toMatch(/!BANG!/);
  });
  test('line breaks inside a paragraph, and a long heading', () => {
    const { text } = script('breaks');
    expect(text).toMatch(/\.The rocket\n\nLots of buttons\./);
    expect(text).toMatch(/BO\nReady!/);
    for (const line of text.split('\n'))
      if (line.startsWith('.')) expect(line.length).toBeLessThanOrEqual(81);
  });
  test('tracked changes: deleted text goes, added text stays, and a text box is read once', () => {
    const { text } = script('tracked');
    expect(text).not.toMatch(/Miaow/);
    expect(text).toMatch(/Woof/);
    expect(text.match(/KEEP OUT/g)).toHaveLength(1);
  });
  test('no scene headings, and names in lower case', () => {
    const { text, said } = script('no-scenes');
    expect(text).toMatch(/@Duck\nNot I\./);
    expect(said).toMatch(/No scene headings/);
  });
  test('an empty file says so', () => {
    const { code, said } = kit('script', file('empty.docx'));
    expect(code).toBe(1);
    expect(said).toMatch(/no words/);
  });
});

describe('a picture', () => {
  test('a drawing on paper is cut out, and imports', () => {
    const { code, said } = kit(
      'picture',
      file('crayon.jpg'),
      '--height',
      '1.2',
      '--out',
      out('p1'),
    );
    expect(code, said).toBe(0);
    expect(said).toMatch(/paper was cut away/);
    expect(said).toMatch(/1\.20 metres tall/);
  });
  test('an outline with a big gap is warned about', () => {
    expect(kit('picture', file('outline.jpg'), '--out', out('p2')).said).toMatch(/close any gaps/);
  });
  test('the paper can be kept inside an open outline, and a photo cropped', () => {
    const { said } = kit(
      'picture',
      file('outline.jpg'),
      '--cut',
      'fill',
      '--crop',
      '5,5,5,5',
      '--out',
      out('p3'),
    );
    expect(said).toMatch(/1710 by 1170/);
    expect(said).not.toMatch(/LOOK/);
  });
  test('a wide wall is cut into parts, and a map lies flat', () => {
    expect(
      kit('picture', file('wall.jpg'), '--as', 'wall', '--width', '12', '--out', out('p4')).said,
    ).toMatch(/12\.00 metres wide and 5\.25/);
    expect(
      kit('picture', file('map.png'), '--as', 'floor', '--width', '2', '--out', out('p5')).said,
    ).toMatch(/would import it/);
  });
  test('WebP is turned away in plain words', () => {
    expect(kit('picture', file('map.webp')).said).toMatch(/save it as a PNG or a JPEG/);
  });
  test("a phone's sideways photo is turned the right way up", () => {
    const p = decodePicture(jpeg(halves(), TURNED));
    expect([p.width, p.height]).toEqual([80, 120]);
    const dot = (x: number, y: number) => [
      ...p.data.subarray((y * 80 + x) * 4, (y * 80 + x) * 4 + 3),
    ];
    expect(dot(40, 10)[0]).toBeGreaterThan(180); // red, once on the left, is at the top
    expect(dot(40, 110)[2]).toBeGreaterThan(180);
  });
  test('a PNG comes back as it was', () => {
    const p = halves();
    expect(decodePicture(encodePng(p))).toEqual({ width: 120, height: 80, data: p.data });
  });
});

test('a pack: nothing until everything is right, then everything', () => {
  const folder = out('pack');
  kit('picture', file('crayon.jpg'), '--name', 'dragon', '--out', folder);
  const made = join(folder, 'A test one two for StoryStage');
  const list = (licence: string) => {
    const models = [
      { file: 'dragon.glb', name: 'Class dragon', kind: 'prop', licence },
      { file: file('outline.jpg'), name: 'Dog', licence: 'own-work', height: 0.8 },
    ];
    writeFileSync(
      join(folder, 'kit.json'),
      JSON.stringify({ topic: 'A test: one/two?', script: file('table.docx'), models }),
    );
    return kit('pack', join(folder, 'kit.json'));
  };
  const bad = list('CC BY');
  expect(bad.code).toBe(1);
  expect(bad.said).toMatch(/name who made/);
  expect(existsSync(made)).toBe(false);
  const good = list('own-work');
  expect(good.code, good.said).toBe(0);
  expect(good.said).toMatch(/more than one speaker/);
  expect(good.said).toMatch(/LOOK: It may be see-through/);
  expect(good.said).toMatch(/0\.8 m tall/);
  expect(readdirSync(made).sort()).toEqual([
    'A test one two models.storystage-models',
    'The Lost Kite.fountain',
    'What to do in StoryStage.html',
  ]);
});

test('what Backstage has, by other words for it too', () => {
  expect(shelfList(BACKSTAGE, 'abcdef0123').made).toBe(
    "2 models, 0 grounds and 1 sounds, from StoryStage's Backstage abcdef0",
  );
  expect(kit('backstage', 'river', 'banks').said).toMatch(/River bank/);
  expect(kit('backstage', 'swoosh', '--sounds').said).toMatch(/Whoosh \(Effect, 1\.2 s\)/);
});

test('a sound is checked, and a CC BY one is never cut', () => {
  expect(kit('sound', file('hum.wav')).said).toMatch(/would import hum\.wav: WAV, 2\.0 seconds/);
  expect(
    kit('sound', file('hum.wav'), '--start', '0', '--end', '1', '--licence', 'CC BY 4.0').said,
  ).toMatch(/Leave the file whole/);
});
