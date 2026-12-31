/**
 * Files' bytes on their way to the native layer (spec 05 section 6.4). Tauri sends a `Uint8Array`
 * as a raw body, except on Android, whose web view can't show an app the body of a request: there
 * it becomes a list of numbers, many times its size, which the native layer refuses. So the app
 * asks once, with one byte, how bytes arrive. Where they don't arrive raw they cross as Base64
 * text, in parts, so a big film is never one huge message.
 */
import type { Invoke } from './speech.ts';

export const BODY_COMMANDS = {
  /** Its body is one byte. Answers `raw` or `text`: how that byte arrived. */
  kind: 'body_kind',
  /** One part of a big body: `{ id, at, total, text }`, in order. */
  part: 'body_part',
  /** Forgets the parts of a body that won't be sent: `{ id }`. */
  drop: 'body_drop',
} as const;

/** The most bytes in one message. A multiple of 3, so only the last part's Base64 is padded. */
export const BODY_PART = 3 * 1024 * 1024;

/** `String.fromCharCode` takes only so many arguments at a time. */
const AT_ONCE = 0x8000;

function base64(bytes: Uint8Array): string {
  let text = '';
  for (let at = 0; at < bytes.length; at += AT_ONCE)
    text += String.fromCharCode(...bytes.subarray(at, at + AT_ONCE));
  return btoa(text);
}

/**
 * `invoke`, with bytes sent the way the native layer can take them. A native layer that doesn't
 * know the question gets them raw, as it always has. `part` stands in for `BODY_PART` in tests.
 */
export async function bytesInvoke(invoke: Invoke, part = BODY_PART): Promise<Invoke> {
  const kind = await invoke(BODY_COMMANDS.kind, new Uint8Array(1)).catch(() => 'raw');
  if (kind !== 'text') return invoke;
  let next = 0;
  return async (command, args, options) => {
    if (!(args instanceof Uint8Array)) return invoke(command, args, options);
    if (args.length <= part) return invoke(command, { text: base64(args) }, options);
    const id = `body-${next++}`;
    try {
      for (let at = 0; at < args.length; at += part) {
        const text = base64(args.subarray(at, at + part));
        await invoke(BODY_COMMANDS.part, { id, at, total: args.length, text });
      }
      return await invoke(command, { parts: id }, options);
    } catch (error) {
      await invoke(BODY_COMMANDS.drop, { id }).catch(() => undefined);
      throw error;
    }
  };
}
