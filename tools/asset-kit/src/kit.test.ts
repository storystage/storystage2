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
import {
  NO_AI,
  buildKit,
  filesIn,
  packKit,
  pluginProblems,
  shelfList,
  type Built,
} from './build.ts';
import { decodePicture, encodePng } from './pixels.ts';
import { blenderPlaces, findBlender, newer } from './blender.ts';
import { posedViews } from './models.ts';
import { renderThumbnail } from '@storystage/sketches';
import { figure, glbFromMesh } from '@storystage/sketches/testing';
import { DOCS, TURNED, drawing, halves, jpeg, wall, wav, webp } from './testing.ts';

const at = mkdtempSync(join(tmpdir(), 'asset-kit-'));
const plugin = join(at, 'plugin');
const file = (name: string) => join(at, 'in', name);
const out = (name: string) => join(at, 'out', name);
let built: Built;

/** Just enough of Backstage to search, and to show on a contact sheet. */
const item = (displayName: string, description: string) => ({
  displayName,
  description,
  section: 'set',
  class: 'Prop',
  themes: [],
  joints: null,
  defaultSize: { height: 2 },
  credit: `${displayName} by Example (CC0)`,
  files: { thumbnail: 'picture.webp' },
  sketches: [{ facing: 'front', file: 'front.svg' }],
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
  const noAi = [...NO_AI].map((id) => ({ ...item(`No AI ${id}`, 'a made-up one'), id }));
  writeFileSync(
    join(at, 'backstage/backstage.json'),
    JSON.stringify({ ...BACKSTAGE, items: [...BACKSTAGE.items, ...noAi] }),
  );
  writeFileSync(join(at, 'backstage/picture.webp'), webp(256, 256));
  writeFileSync(join(at, 'backstage/front.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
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

describe('a contact sheet', () => {
  const list = () => join(at, 'in/compare.json');
  const sheet = () => readFileSync(join(at, 'sheet', 'Choose for The seaside.html'), 'utf8');
  let made: ReturnType<typeof kit>;
  beforeAll(() => {
    writeFileSync(file('broken.glb'), 'not a model');
    const page = 'https://example.org/1';
    const needs = [
      {
        need: 'A sea monster',
        why: 'Scene 2',
        options: [
          { file: 'crayon.jpg', name: 'Green one', licence: 'own-work', height: 1.4 },
          {
            file: 'broken.glb',
            name: 'A <script>bad</script> one',
            kind: 'prop',
            licence: 'CC0',
            page,
          },
          { backstage: 'lamp post' },
          { backstage: 'Lamp' },
          { backstage: 'Whoosh', note: 'Loud' },
        ],
      },
      {
        need: 'A hum',
        options: [
          { file: 'hum.wav', name: 'Hum', licence: 'not-sure', page },
          { file: 'hum.wav', name: 'Bad page', licence: 'CC0', page: 'javascript:alert(1)' },
        ],
      },
    ];
    writeFileSync(list(), JSON.stringify({ topic: 'The seaside', shared: true, needs }));
    made = kit('compare', list(), '--out', join(at, 'sheet'));
  });

  test('shows every option with its picture or sound, its size and its licence', () => {
    expect(made.code, made.said).toBe(0);
    expect(made.said).toMatch(/A1 Green one: Made it myself; 1\.4 m tall/);
    expect(made.said).toMatch(/A3 Lamp post: already in StoryStage/);
    const html = sheet();
    expect(html.match(/<li class="card/g)).toHaveLength(7);
    expect(html).toMatch(/<audio [^>]*src="data:audio\/wav;base64,/);
    expect(html).toMatch(/src="data:image\/webp;base64,/);
    expect(html).toMatch(/A1 is 1\.4 m tall, beside a child of 1\.2 m/);
    expect(html).toMatch(/<b>A3<\/b> is 2\.0 m tall/);
    expect(html).toMatch(/must stay in school/);
  });
  test('has a tick box and a notes box for each, but no tick for what can’t be used', () => {
    const html = sheet();
    for (const code of ['A1', 'A2', 'A3', 'A4', 'A5', 'B1', 'B2'])
      expect(html).toContain(`data-note="${code}"`);
    expect([...html.matchAll(/type="checkbox" data-code="(\w+)"/g)].map((m) => m[1])).toEqual([
      'A1',
      'A3',
      'A5',
    ]);
    expect(made.said).toMatch(/A2 .*CAN'T BE USED\. This file is damaged/);
    expect(made.said).toMatch(/A4 .*nothing called exactly/);
    expect(made.said).toMatch(/A5 Whoosh: already in StoryStage[^\n]*\n +Note: Loud/);
    expect(made.said).toMatch(/B1 .*this film will be shared/);
  });
  test('shows the drawings the Storyboard will have', () => {
    const [mine, , theirs] = sheet()
      .split('<li class="card')
      .slice(1)
      .map((c) =>
        [...c.matchAll(/data:image\/svg\+xml;base64,([^"]+)/g)].map((m) =>
          Buffer.from(m[1]!, 'base64').toString(),
        ),
      );
    expect(mine!.map((d) => /data-facing="(\w+)"/.exec(d)?.[1])).toEqual([
      'front',
      'threeQuarter',
      'side',
    ]);
    // A drawing on a plain card would be a box, with four corners.
    expect(mine![0]!.match(/L/g)!.length).toBeGreaterThan(20);
    expect(theirs).toHaveLength(1);
  });
  test('a renamed model keeps its maker\u2019s title in the credit', () => {
    const options = [
      {
        files: ['crayon.jpg'],
        name: 'Striped one',
        licence: 'CC BY 4.0',
        maker: 'Example Maker',
        page: 'https://example.org/1',
      },
    ];
    const more = join(at, 'in/more.json');
    writeFileSync(
      more,
      JSON.stringify({ topic: 'More', needs: [{ need: 'x', code: 'B', from: 6, options }] }),
    );
    expect(kit('pick', more, 'B6', '--out', join(at, 'sheet')).code).toBe(0);
    const path = join(at, 'sheet', 'More list.json');
    writeFileSync(path, readFileSync(path, 'utf8').replace('"Striped one"', '"Gull Rock"'));
    expect(kit('pack', path).code).toBe(0);
    const steps = join(at, 'sheet', 'More for StoryStage', 'What to do in StoryStage.html');
    expect(readFileSync(steps, 'utf8')).toMatch(/Gull Rock[^]*Striped one[^<]* by Example Maker/);
  });
  test('works with no internet, and takes nothing it was given as code', () => {
    const html = sheet();
    expect(html).toMatch(/Content-Security-Policy" content="default-src 'none'/);
    expect(html).not.toMatch(/<script>bad/);
    expect(html).not.toMatch(/href="javascript/i);
    expect(html).not.toMatch(/ src="(?!data:)/);
  });
  test('the ticked ones become the list to pack, and pack', () => {
    const { code, said } = kit('pick', list(), 'a1', 'A3', '--out', join(at, 'sheet'));
    expect(code, said).toBe(0);
    expect(said).toMatch(/nothing to import\n {2}- lamp post/);
    expect(said).toMatch(/nothing chosen\n {2}- B\. A hum/);
    const packed = kit('pack', join(at, 'sheet', 'The seaside list.json'));
    expect(packed.code, packed.said).toBe(0);
    expect(packed.said).toMatch(/1 model, opened and checked/);
    kit('pick', list(), 'B1', '--out', join(at, 'sheet'));
    expect(kit('pack', join(at, 'sheet', 'The seaside list.json')).said).toMatch(
      /Hum: .*will be shared/,
    );
    expect(kit('pick', list(), 'A9').said).toMatch(/There's no A9/);
  });
});

test('what Backstage has, by other words for it too', () => {
  expect(shelfList(BACKSTAGE, 'abcdef0123').made).toBe(
    "2 models, 0 grounds and 1 sounds, from StoryStage's Backstage abcdef0",
  );
  expect(kit('backstage', 'river', 'banks').said).toMatch(/River bank/);
  expect(kit('backstage', 'swoosh', '--sounds').said).toMatch(/Whoosh \(Effect, 1\.2 s\)/);
});

test("the kit leaves out what its maker doesn't want used with AI", () => {
  expect(NO_AI.size).toBe(2);
  for (const name of ['list', 'pictures', 'drawings']) {
    const carried = readFileSync(join(plugin, `tools/backstage-${name}.json`), 'utf8');
    expect(carried).toContain('River bank');
    expect(carried).not.toContain('No AI');
  }
});

test('a sound is checked, and a CC BY one is never cut', () => {
  expect(kit('sound', file('hum.wav')).said).toMatch(/would import hum\.wav: WAV, 2\.0 seconds/);
  expect(
    kit('sound', file('hum.wav'), '--start', '0', '--end', '1', '--licence', 'CC BY 4.0').said,
  ).toMatch(/Leave the file whole/);
});

describe('a skeleton', () => {
  const statue = () => {
    const { positions, indices } = figure();
    return glbFromMesh({ positions, indices });
  };

  test('looks for Blender where its installers and an unpacked .zip leave it', () => {
    const home = join(at, 'home');
    const programs = join(at, 'Program Files');
    const portable = 'blender-5.2.3-windows-x64';
    mkdirSync(join(programs, 'Blender Foundation/Blender 5.2'), { recursive: true });
    mkdirSync(join(home, 'Documents', portable, portable), { recursive: true });
    mkdirSync(join(home, 'Applications/Blender.app'), { recursive: true });
    const windows = blenderPlaces('win32', home, { ProgramFiles: programs });
    expect(windows).toContain(join(programs, 'Blender Foundation/Blender 5.2/blender.exe'));
    expect(windows).toContain(join(home, 'Documents', portable, portable, 'blender.exe'));
    expect(blenderPlaces('darwin', home, {})).toContain(
      join(home, 'Applications/Blender.app/Contents/MacOS/Blender'),
    );
    expect(newer('5.10.0', '5.9')).toBeGreaterThan(0);
    expect(newer('4.2', '4.2.0')).toBe(0);
    // A program that isn't Blender isn't taken for it.
    expect(findBlender(process.execPath)).toEqual({
      missing: `There's no Blender at ${process.execPath}.`,
    });
  });

  test('is drawn posed once, not stood up again by the drawing', async () => {
    const strip = await decodePicture(await posedViews(await glbFromMesh(figure())));
    const alone = await renderThumbnail(figure(), {
      facing: 'threeQuarter',
      size: 320,
      elevation: 10,
    });
    let drawn = 0;
    let differ = 0;
    for (let y = 0; y < 320; y++)
      for (let x = 0; x < 320; x++) {
        const there = alone.data[(y * 320 + x) * 4 + 3]! > 128;
        const at = ((y + 8) * strip.width + 8 + x) * 4;
        const paper = [226, 236, 244].every((c, k) => Math.abs(strip.data[at + k]! - c) < 3);
        drawn += Number(there);
        differ += Number(there === paper);
      }
    expect(drawn).toBeGreaterThan(5000);
    expect(differ / drawn).toBeLessThan(0.03);
  });

  test('leaves the job ready when Blender is out of reach, and takes what it made', async () => {
    const model = file('Old_Tom.glb');
    writeFileSync(model, await statue());
    const to = out('rig');
    const none = ['--blender', join(at, 'nowhere')];
    const asked = kit('rig', model, '--height', '1.7', '--still', 'legs', '--out', to, ...none);
    expect(asked.code).toBe(0);
    expect(asked.said).toContain('Run Script');
    const job = join(to, 'Old Tom (skeleton)');
    expect(readdirSync(job).sort()).toEqual([
      'Add a skeleton.py',
      'job.json',
      'model.glb',
      'rig.py',
    ]);
    expect(JSON.parse(readFileSync(join(job, 'job.json'), 'utf8'))).toEqual({
      name: 'Old Tom',
      height: 1.7,
      models: [{ name: 'with skeleton', file: 'model.glb', still: ['legs'] }],
    });
    // The very script Backstage's own characters are rigged with.
    expect(readFileSync(join(job, 'rig.py'), 'utf8')).toBe(
      readFileSync(join(plugin, 'tools/rig.py'), 'utf8'),
    );
    expect(kit('rigged', job).said).toContain("There's no skeleton yet");

    // As Blender leaves it.
    mkdirSync(join(job, 'done'));
    writeFileSync(join(job, 'done/with skeleton.glb'), await glbFromMesh(figure()));
    writeFileSync(
      join(job, 'done/rig-report.json'),
      JSON.stringify([
        { landmarks: { shoulders: 0.8, hips: 0.5, knees: 0.3 }, how: { arms: 'not held out' } },
      ]),
    );
    const { code, said } = kit('rigged', job);
    expect(said).toContain('it can walk and gesture');
    expect(said).toContain('--still arms');
    expect(said).toContain('shoulders 0.8, hips 0.5, knees 0.3');
    expect(code).toBe(0);
    expect(readdirSync(to)).toContain('Old Tom (with skeleton).glb');
    // Standing isn't walking: the four pictures aren't all the same.
    const posed = await decodePicture(
      new Uint8Array(readFileSync(join(to, 'Old Tom (posed).png'))),
    );
    const shot = (n: number) => {
      const rows: number[] = [];
      for (let y = 8; y < 328; y += 4)
        for (let x = 0; x < 320; x += 4)
          rows.push(posed.data[(y * posed.width + 8 + n * 328 + x) * 4]!);
      return rows.join();
    };
    expect(new Set([0, 1, 2, 3].map(shot)).size).toBe(4);
    expect(kit('model', model, '--kind', 'person', '--turn', '-90').said).toContain('would import');
    // One that walks already isn't done again.
    const again = kit('rig', join(to, 'Old Tom (with skeleton).glb'), ...none);
    expect(again.code).toBe(1);
    expect(again.said).toContain('already');
  }, 60_000);
});
