import { expect, test } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { crc32 } from 'node:zlib';
import { DEV_STUDIO } from './devStudio.ts';

/**
 * A picture put on a billboard is drawn afresh, so what a camera or a program hides in the file never
 * reaches the film (spec 03 section 1.9; S8's request on #1716). This is the real function on the
 * browser's real canvas: `picture.test.ts` has only a stand-in for one. It looks for the words
 * planted here, not for "Exif", as a browser may write a harmless block of its own.
 */
const PLANTED = ['PLANTED-MAKER', 'PLANTED-DAY', 'PLANTED-PLACE', 'PLANTED-NOTE', 'PLANTED-COPY'];

const latin = (text: string) => Buffer.from(text, 'latin1');
const u16 = (n: number) => Buffer.from([n >> 8, n & 255]);
const u32 = (n: number) => {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
};
const u32le = (n: number) => {
  const b = Buffer.alloc(4);
  b.writeUInt32LE(n);
  return b;
};

/** What a camera writes: who made it, when, where, that it's on its side, and a small copy. */
function details(smallCopy: Buffer): Buffer {
  type Field = readonly [tag: number, type: 2 | 3 | 4, value: Buffer | number];
  const fields = (first: number, list: readonly Field[], next: number) => {
    const head = first + 2 + list.length * 12 + 4;
    let rest = Buffer.alloc(0);
    const rows = list.map(([tag, type, value]) => {
      if (typeof value === 'number')
        return Buffer.concat([u16(tag), u16(type), u32(1), type === 3 ? u16(value) : u32(value)]);
      const row = Buffer.concat([u16(tag), u16(type), u32(value.length), u32(head + rest.length)]);
      rest = Buffer.concat([rest, value]);
      return row;
    });
    const padded = rows.map((row) => Buffer.concat([row, Buffer.alloc(12 - row.length)]));
    return Buffer.concat([u16(list.length), ...padded, u32(next), rest]);
  };
  const place = fields(400, [[0x001b, 2, latin('PLANTED-PLACE 51.49 N\0')]], 0);
  const copy = fields(
    600,
    [
      [0x0201, 4, 700],
      [0x0202, 4, smallCopy.length],
    ],
    0,
  );
  const main = fields(
    8,
    [
      [0x010f, 2, latin('PLANTED-MAKER\0')],
      [0x0112, 3, 6],
      [0x0132, 2, latin('PLANTED-DAY 2026\0')],
      [0x8825, 4, 400],
    ],
    600,
  );
  const all = Buffer.alloc(700);
  Buffer.concat([latin('MM'), u16(42), u32(8), main]).copy(all);
  place.copy(all, 400);
  copy.copy(all, 600);
  return Buffer.concat([all, smallCopy]);
}

const jpegPart = (marker: number, data: Buffer) =>
  Buffer.concat([Buffer.from([0xff, marker]), u16(data.length + 2), data]);

function inJpeg(plain: Buffer, smallCopy: Buffer): Buffer {
  return Buffer.concat([
    plain.subarray(0, 2),
    jpegPart(0xe1, Buffer.concat([latin('Exif\0\0'), details(smallCopy)])),
    jpegPart(0xfe, latin('PLANTED-NOTE')),
    plain.subarray(2),
  ]);
}

function inPng(plain: Buffer, smallCopy: Buffer): Buffer {
  const chunk = (name: string, data: Buffer) => {
    const body = Buffer.concat([latin(name), data]);
    return Buffer.concat([u32(data.length), body, u32(crc32(body))]);
  };
  // After the signature and IHDR.
  return Buffer.concat([
    plain.subarray(0, 33),
    chunk('eXIf', details(smallCopy)),
    chunk('tEXt', latin('Comment\0PLANTED-NOTE')),
    plain.subarray(33),
  ]);
}

function inWebp(plain: Buffer, smallCopy: Buffer, width: number, height: number): Buffer {
  const chunk = (name: string, data: Buffer) =>
    Buffer.concat([latin(name), u32le(data.length), data, Buffer.alloc(data.length % 2)]);
  const side = (n: number) => u32le(n - 1).subarray(0, 3);
  // An extended file, which says that it holds Exif and XMP. The browser's may be one already.
  const extended = plain.subarray(12, 16).equals(latin('VP8X'));
  const flags = (extended ? plain[20]! : 0) | 0x0c;
  const all = Buffer.concat([
    latin('WEBP'),
    chunk('VP8X', Buffer.concat([Buffer.from([flags, 0, 0, 0]), side(width), side(height)])),
    plain.subarray(extended ? 30 : 12),
    chunk('EXIF', details(smallCopy)),
    chunk('XMP ', latin('<x>PLANTED-NOTE</x>')),
  ]);
  return Buffer.concat([latin('RIFF'), u32le(all.length), all]);
}

const root = fileURLToPath(new URL('../../../', import.meta.url)).replaceAll('\\', '/');
const code = `/@fs/${root.replace(/^\//, '')}packages/production/src/redraw-picture.ts`;

test('a picture drawn afresh keeps none of what its file hides', async ({ page }) => {
  await page.goto(`${DEV_STUDIO}/components.html`);
  const [width, height] = [64, 32];
  // Red on the left and blue on the right, in each kind, from the browser itself.
  const plain = await page.evaluate(
    async ([w, h]) => {
      const canvas = new OffscreenCanvas(w!, h!);
      const draw = canvas.getContext('2d')!;
      draw.fillStyle = '#f00';
      draw.fillRect(0, 0, w! / 2, h!);
      draw.fillStyle = '#00f';
      draw.fillRect(w! / 2, 0, w! / 2, h!);
      const made: Record<string, number[]> = {};
      for (const type of ['image/jpeg', 'image/png', 'image/webp']) {
        const blob = await canvas.convertToBlob({ type, quality: 0.9 });
        if (blob.type === type) made[type] = [...new Uint8Array(await blob.arrayBuffer())];
      }
      return made;
    },
    [width, height],
  );
  const jpeg = Buffer.from(plain['image/jpeg']!);
  const smallCopy = Buffer.concat([
    jpeg.subarray(0, 2),
    jpegPart(0xfe, latin('PLANTED-COPY')),
    jpeg.subarray(2),
  ]);
  const picked = {
    jpeg: inJpeg(jpeg, smallCopy),
    png: inPng(Buffer.from(plain['image/png']!), smallCopy),
    webp: inWebp(Buffer.from(plain['image/webp']!), smallCopy, width, height),
  };

  for (const [kind, bytes] of Object.entries(picked)) {
    for (const word of PLANTED) expect(bytes.includes(word), `${word} in the ${kind}`).toBe(true);
    const made = await page.evaluate(
      async ({ code, bytes }) => {
        const { redrawPicture } = await import(/* @vite-ignore */ code);
        const { bytes: out, width, height } = await redrawPicture(new Uint8Array(bytes));
        const bitmap = await createImageBitmap(new Blob([out]));
        const draw = new OffscreenCanvas(width, height).getContext('2d')!;
        draw.drawImage(bitmap, 0, 0);
        const at = (x: number, y: number) => {
          const [red, , blue] = draw.getImageData(x, y, 1, 1).data;
          return red! > blue! ? 'red' : 'blue';
        };
        const corners = [at(2, 2), at(width - 3, height - 3)];
        return { out: [...out] as number[], width, height, corners };
      },
      { code, bytes: [...bytes] },
    );
    const out = Buffer.from(made.out);
    for (const word of PLANTED)
      expect(out.includes(word), `${word} left from the ${kind}`).toBe(false);
    expect(made.corners, kind).toEqual(['red', 'blue']);
    // The photo was on its side, so the browser did read what was planted, and it's now upright.
    if (kind === 'jpeg') expect(made).toMatchObject({ width: height, height: width });
  }
});

test('a picture is stretched whole to its board for the Alice import', async ({ page }) => {
  await page.goto(`${DEV_STUDIO}/components.html`);
  const made = await page.evaluate(async (code) => {
    const { redrawPicture } = await import(/* @vite-ignore */ code);
    // A square, red but for its last quarter across and its last quarter down, which are blue.
    const square = new OffscreenCanvas(64, 64);
    const paint = square.getContext('2d')!;
    paint.fillStyle = '#00f';
    paint.fillRect(0, 0, 64, 64);
    paint.fillStyle = '#f00';
    paint.fillRect(0, 0, 48, 48);
    const png = new Uint8Array(await (await square.convertToBlob()).arrayBuffer());
    const looks = [];
    for (const proportions of [4, 0.25]) {
      const { bytes, width, height } = await redrawPicture(png, { proportions });
      const draw = new OffscreenCanvas(width, height).getContext('2d')!;
      draw.drawImage(await createImageBitmap(new Blob([bytes])), 0, 0);
      const at = (x: number, y: number) =>
        draw.getImageData(width * x, height * y, 1, 1).data[0]! > 127 ? 'red' : 'blue';
      looks.push([width, height, at(0.7, 0.7), at(0.8, 0.1), at(0.1, 0.8)]);
    }
    return looks;
  }, code);
  expect(made).toEqual([
    [256, 64, 'red', 'blue', 'blue'],
    [64, 256, 'red', 'blue', 'blue'],
  ]);
});
