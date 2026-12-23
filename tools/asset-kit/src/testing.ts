/** Made-up Word files, drawings and sounds for the tests, so none is anyone's own work. */
import { strToU8, zipSync } from 'fflate';
import { encode } from 'jpeg-js';
import type { Pixels } from './pixels.ts';

// ---- Word files --------------------------------------------------------------------------------

const W =
  'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"';
const escape = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const run = (t: string) =>
  t
    .split(/(\n|\t)/)
    .filter(Boolean)
    .map((x) =>
      x === '\n'
        ? '<w:br/>'
        : x === '\t'
          ? '<w:tab/>'
          : `<w:t xml:space="preserve">${escape(x)}</w:t>`,
    )
    .join('');
const p = (t: string, style = '') =>
  `<w:p>${style && `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>`}<w:r>${run(t)}</w:r></w:p>`;
const table = (rows: string[][]) =>
  `<w:tbl>${rows.map((r) => `<w:tr>${r.map((c) => `<w:tc>${p(c)}</w:tc>`).join('')}</w:tr>`).join('')}</w:tbl>`;
const doc = (body: string[], styles: [id: string, name: string][] = []) =>
  zipSync({
    '[Content_Types].xml': strToU8('<Types/>'),
    'word/document.xml': strToU8(
      `<?xml version="1.0"?><w:document ${W}><w:body>${body.join('')}</w:body></w:document>`,
    ),
    'word/styles.xml': strToU8(
      `<w:styles ${W}>${styles.map(([id, name]) => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/></w:style>`).join('')}</w:styles>`,
    ),
  });

const sign = `<w:txbxContent>${p('A sign says KEEP OUT.')}</w:txbxContent>`;

/** One Word file for each way people lay a script out. */
export const DOCS = {
  table: doc([
    p('The Lost Kite'),
    p('Logline: Two friends chase a kite across town.'),
    p('Synopsis: They lose it. They find it.'),
    p('Characters: Sam, Priya (his friend), Old Tom'),
    p('Scene One: The hill'),
    p('Wind. Sam and Priya fly a kite.'),
    table([
      ['Sam', 'Hold on tight!'],
      ['Priya', '(laughing) I am!'],
      ['Stage direction', 'The string snaps.'],
      ['Old Tom', 'That went far.'],
    ]),
    p('Scene Two: The market'),
    table([
      ['SAM & PRIYA', 'Have you seen a kite?'],
      ['Old Tom', "It's on the roof.\nLook up!"],
    ]),
  ]),
  screenplay: doc(
    [
      p('THE LAST BUS', 'Title'),
      p('by Jo Example'),
      p('EXT. BUS STOP - NIGHT', 'S1'),
      p('Rain. ANA waits.', 'A'),
      p('ANA (V.O.)', 'C'),
      p('(quietly)', 'P'),
      p('It always came at nine.', 'D'),
      p('CUT TO:', 'T'),
      p('INT. BUS - LATER', 'S1'),
      p('DRIVER', 'C'),
      p('Last stop.', 'D'),
      p('ANA (CONT\u2019D)', 'C'),
      p('Already?', 'D'),
    ],
    [
      ['Title', 'Title'],
      ['S1', 'Scene Heading'],
      ['A', 'Action'],
      ['C', 'Character'],
      ['P', 'Parenthetical'],
      ['D', 'Dialogue'],
      ['T', 'Transition'],
    ],
  ),
  'names-alone': doc([
    ...[
      'The Cave',
      'SCENE 1 \u2013 THE CAVE MOUTH',
      'It is dark.',
      'MIRA',
      'Hello?',
      '',
      'ECHO',
      'Hello?',
      '',
      'MIRA',
      "Who's there?",
      'BANG!',
      'THE END',
    ].map((t) => p(t)),
  ]),
  breaks: doc([
    p('Moon Trip'),
    p('Scene 1 - The rocket\nLots of buttons.'),
    p('KIT: Ready?\nBO: Ready!\nKIT: Go!'),
    p('KIT\nWe did it.'),
    p('Kit said "We are flying" and pointed.'),
    p('Warning: the moon is close.'),
    p('ACT TWO'),
    p(`Scene 2 - ${'A very long heading that goes on and on, '.repeat(4)}`),
  ]),
  tracked: doc([
    p('Tracked'),
    p('Scene 1 - Yard'),
    '<w:p><w:r><w:t xml:space="preserve">DOG: </w:t></w:r><w:del w:id="1"><w:r><w:delText>Miaow</w:delText></w:r></w:del><w:ins w:id="2"><w:r><w:t>Woof</w:t></w:r></w:ins></w:p>',
    `<w:p><w:r><mc:AlternateContent><mc:Choice>${sign}</mc:Choice><mc:Fallback>${sign}</mc:Fallback></mc:AlternateContent></w:r></w:p>`,
    p(`CAT: ${'I have a great deal to say about this. '.repeat(20)}`),
  ]),
  'no-scenes': doc(
    [
      'Little Red Hen',
      'Hen: Who will help me?',
      'Duck: Not I.',
      'Hen: Then I will do it myself.',
      'Duck: Oh.',
    ].map((t) => p(t)),
  ),
  empty: doc([p('')]),
};

// ---- Pictures ----------------------------------------------------------------------------------

type Point = readonly [x: number, y: number];
type Colour = readonly [r: number, g: number, b: number];

class Canvas implements Pixels {
  readonly data: Uint8Array;
  readonly width: number;
  readonly height: number;
  constructor(width: number, height: number, colour: (x: number, y: number) => Colour) {
    this.width = width;
    this.height = height;
    this.data = new Uint8Array(width * height * 4);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) this.dot(x, y, colour(x, y));
  }
  dot(x: number, y: number, c: Colour) {
    if (x >= 0 && y >= 0 && x < this.width && y < this.height)
      this.data.set([...c, 255], (y * this.width + x) * 4);
  }
  polygon(points: readonly Point[], colour: Colour) {
    for (let y = 0; y < this.height; y++) {
      const across: number[] = [];
      points.forEach(([x0, y0], i) => {
        const [x1, y1] = points[(i + 1) % points.length]!;
        if (y0 > y !== y1 > y) across.push(x0 + ((y - y0) / (y1 - y0)) * (x1 - x0));
      });
      across.sort((a, b) => a - b);
      for (let k = 0; k + 1 < across.length; k += 2)
        for (let x = Math.ceil(across[k]!); x < across[k + 1]!; x++) this.dot(x, y, colour);
    }
  }
  line(points: readonly Point[], colour: Colour, width: number) {
    const r = width / 2;
    for (let i = 0; i + 1 < points.length; i++) {
      const [[x0, y0], [x1, y1]] = [points[i]!, points[i + 1]!];
      const steps = Math.ceil(Math.hypot(x1 - x0, y1 - y0));
      for (let s = 0; s <= steps; s++) {
        const [cx, cy] = [
          Math.round(x0 + ((x1 - x0) * s) / steps),
          Math.round(y0 + ((y1 - y0) * s) / steps),
        ];
        for (let dy = -r; dy <= r; dy++)
          for (let dx = -r; dx <= r; dx++)
            if (dx * dx + dy * dy <= r * r)
              this.dot(Math.round(cx + dx), Math.round(cy + dy), colour);
      }
    }
  }
}

/** The same numbers every time, from 0 to 1. */
function dice(seed: number) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

export const jpeg = (picture: Pixels, exif?: Uint8Array) =>
  new Uint8Array(
    encode(
      {
        width: picture.width,
        height: picture.height,
        data: picture.data,
        ...(exif && { exifBuffer: exif }),
      },
      88,
    ).data,
  );

/**
 * A lizard drawn on paper and photographed: shaded from one side, with a shadow across a corner,
 * yellowed and grainy. `gap` leaves the outline open and uncoloured.
 */
export function drawing(gap = false): Pixels {
  const [ink, green]: Colour[] = [
    [40, 40, 45],
    [60, 160, 70],
  ];
  const body: Point[] = [
    [300, 900],
    [420, 650],
    [700, 520],
    [1000, 560],
    [1250, 420],
    [1400, 300],
    [1560, 330],
    [1580, 430],
    [1420, 520],
    [1300, 700],
    [1050, 820],
    [700, 800],
    [520, 900],
  ];
  const c = new Canvas(1900, 1300, () => [238, 235, 226]);
  if (!gap) c.polygon(body, green!);
  c.line(gap ? body : [...body, body[0]!], ink!, 9);
  for (const x of [650, 1050])
    c.line(
      [
        [x, 790],
        [x - 40, 1050],
        [x + 70, 1060],
      ],
      ink!,
      9,
    );
  c.line(
    [
      [1480, 355],
      [1490, 355],
    ],
    ink!,
    30,
  );
  const next = dice(1);
  const tint = [1, 0.97, 0.9];
  for (let i = 0, y = 0; y < c.height; y++)
    for (let x = 0; x < c.width; x++, i += 4) {
      const shade =
        (1 - 0.42 * (x / c.width) - 0.12 * (y / c.height)) *
        (x + y * 0.5 > c.width * 1.02 ? 0.86 : 1);
      const grain = (next() + next() + next() - 1.5) * 8;
      for (let k = 0; k < 3; k++)
        c.data[i + k] = Math.max(0, Math.min(255, c.data[i + k]! * shade * tint[k]! + grain));
    }
  return c;
}

/** A painted wall: a sky and hills, wide enough to be cut into parts. */
export function wall(): Pixels {
  const c = new Canvas(3200, 1400, (_, y) => [
    80 + (y >> 4),
    140 + Math.floor(y / 20),
    230 - Math.floor(y / 12),
  ]);
  for (let i = 0; i < 12; i++)
    c.polygon(
      [
        [i * 300 - 100, 1400],
        [i * 300 + 100, 700 + ((i * 97) % 300)],
        [i * 300 + 320, 1400],
      ],
      [40 + i * 9, 90 + i * 5, 60],
    );
  return c;
}

/** Red on the left and blue on the right. */
export const halves = () => new Canvas(120, 80, (x) => (x < 60 ? [220, 30, 30] : [30, 30, 220]));

/** What a phone held upright writes: "turn this a quarter to the right to see it" (orientation 6). */
export const TURNED = Uint8Array.from([
  ...[0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0, 1],
  ...[0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0, 0],
]);

/** The first bytes of a WebP, which is all the kit reads before it says no. */
export function webp(width: number, height: number): Uint8Array {
  const b = Buffer.alloc(40);
  b.write('RIFF', 0, 'latin1');
  b.writeUInt32LE(32, 4);
  b.write('WEBPVP8X', 8, 'latin1');
  b.writeUInt32LE(10, 16);
  b.writeUIntLE(width - 1, 24, 3);
  b.writeUIntLE(height - 1, 27, 3);
  return new Uint8Array(b);
}

// ---- Sounds ------------------------------------------------------------------------------------

/** A hum, `seconds` long, as a 16-bit WAV. */
export function wav(seconds: number, rate = 22050): Uint8Array {
  const n = Math.round(seconds * rate);
  const b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0, 'latin1');
  b.writeUInt32LE(36 + n * 2, 4);
  b.write('WAVEfmt ', 8, 'latin1');
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate * 2, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36, 'latin1');
  b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++)
    b.writeInt16LE(Math.round(9000 * Math.sin((i / rate) * 440 * 2 * Math.PI)), 44 + i * 2);
  return new Uint8Array(b);
}
