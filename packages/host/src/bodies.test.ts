import { describe, expect, it } from 'vitest';
import { BODY_COMMANDS, BODY_PART, bytesInvoke } from './bodies.ts';
import type { Invoke } from './speech.ts';

/** Everything the two commands and the text bodies can carry; each has only some of it. */
interface Sent {
  readonly id: string;
  readonly at: number;
  readonly total: number;
  readonly text: string;
  readonly parts: string;
}

const from64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

/** The native side where bytes arrive as text: it puts them together as `bodies.rs` does. */
function textOnly(failAt = Infinity) {
  const calls: string[] = [];
  const held = new Map<string, number[]>();
  const took: { command: string; bytes: Uint8Array; headers: unknown }[] = [];
  const invoke: Invoke = async (command, args, options) => {
    calls.push(command);
    if (command === BODY_COMMANDS.kind) return 'text';
    const { id, at, total, text, parts } = args as unknown as Sent;
    if (command === BODY_COMMANDS.drop) return held.delete(id);
    if (command === BODY_COMMANDS.part) {
      if (at === 0) held.set(id, []);
      const body = held.get(id)!;
      if (calls.length > failAt || body.length !== at || total < body.length) throw 'internal';
      body.push(...from64(text));
      return undefined;
    }
    const bytes = text !== undefined ? from64(text) : Uint8Array.from(held.get(parts)!);
    held.delete(parts);
    took.push({ command, bytes, headers: options?.headers });
    return undefined;
  };
  return { invoke, calls, held, took };
}
const film = (length: number) => Uint8Array.from({ length }, (_, i) => (i * 7 + (i >> 8)) % 256);
const headers = { 'x-storystage-path': 'class.json' };

describe('bytes to the native layer', () => {
  it('changes nothing where they arrive raw, or the native layer is older than the question', async () => {
    const raw: Invoke = async () => 'raw';
    expect(await bytesInvoke(raw)).toBe(raw);
    const older: Invoke = () => Promise.reject('unknown command body_kind');
    expect(await bytesInvoke(older)).toBe(older);
  });

  it('asks with a byte, as only a body of bytes shows how they arrive', async () => {
    const asked: unknown[] = [];
    await bytesInvoke(async (...call) => (asked.push(call), 'raw'));
    expect(asked).toEqual([['body_kind', new Uint8Array(1)]]);
  });

  it.each([0, 1, 2, 3, 299, 300, 301, 600, 100_000])(
    'sends %i bytes as text, whole, and in parts over the limit',
    async (length) => {
      const { invoke, calls, held, took } = textOnly();
      await (
        await bytesInvoke(invoke, 300)
      )('classes_write', film(length), { headers });
      expect(took).toEqual([{ command: 'classes_write', bytes: film(length), headers }]);
      const parts = calls.filter((call) => call === BODY_COMMANDS.part).length;
      expect(parts).toBe(length <= 300 ? 0 : Math.ceil(length / 300));
      expect(held.size).toBe(0);
    },
  );

  it('sends anything but bytes as it was', async () => {
    const seen: unknown[] = [];
    const send = await bytesInvoke(async (command, args) => {
      seen.push(args);
      return command === BODY_COMMANDS.kind ? 'text' : 'here';
    });
    expect(await send('classes_list', { path: ['pupils'] })).toBe('here');
    expect(seen[1]).toEqual({ path: ['pupils'] });
  });

  it('gives the failure and leaves nothing behind when a part is refused', async () => {
    const { invoke, held, took } = textOnly(3);
    const send = await bytesInvoke(invoke, 300);
    await expect(send('classes_write', film(1000), { headers })).rejects.toBe('internal');
    expect([held.size, took.length]).toEqual([0, 0]);
  });

  it('keeps two sent at once apart', async () => {
    const { invoke, took } = textOnly();
    const send = await bytesInvoke(invoke, 300);
    await Promise.all([send('a', film(1000)), send('b', film(700))]);
    expect(took.map((t) => [t.command, t.bytes.length]).sort()).toEqual([
      ['a', 1000],
      ['b', 700],
    ]);
  });

  it('has parts whose text joins without padding', () => expect(BODY_PART % 3).toBe(0));
});
