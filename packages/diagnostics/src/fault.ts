/**
 * What a problem report says of an error: its kind, and where in StoryStage it happened. Never
 * its message, which may quote a film: a character's name, a line, a file.
 */

/** A few frames say where; the rest is how it got there. */
const FRAMES = 4;
const CAUSES = 3;
/** A kind of error is one plain word, such as "TypeError". */
const KIND = /^[A-Za-z]{1,40}$/;

/**
 * One line of a stack, as each browser writes it: `at draw (https://…/index-B3x.js:10:20)` in
 * Chrome and Edge, `draw@https://…/index-B3x.js:10:20` in Safari and Firefox.
 */
const FRAME_LINE = /^\s*at |^[^\s@]*@|^[a-z][a-z.+-]*:\/\//;
/** The file, line and column a frame ends with: never its folder, its address or its query. */
const PLACE = /([\w.-]{1,120}\.(?:[cm]?js|tsx?))(?:\?[^\s:()]*)?:(\d+):(\d+)\)?\s*$/;
/** No frame is longer; a message may be. */
const LONGEST_LINE = 1_000;

const isError = (value: unknown): value is Error =>
  value instanceof Error || Object.prototype.toString.call(value) === '[object Error]';

function places({ message, stack }: Error): string[] {
  if (typeof stack !== 'string') return [];
  // Chrome's stack starts with the message, which can run over several lines.
  const said = typeof message === 'string' && message ? stack.indexOf(message) : -1;
  const found: string[] = [];
  for (const line of stack.slice(said < 0 ? 0 : said + message.length).split('\n')) {
    if (found.length === FRAMES) break;
    if (line.length > LONGEST_LINE || !FRAME_LINE.test(line)) continue;
    const place = PLACE.exec(line);
    if (place) found.push(`${place[1]}:${place[2]}:${place[3]}`);
  }
  return found;
}

/** "(TypeError at stage.js:3:14, index.js:1:200, from RangeError at …)"; '' if it isn't an error. */
export function fault(error: unknown): string {
  const said: string[] = [];
  try {
    let e = error;
    while (isError(e) && said.length <= CAUSES) {
      const kind = typeof e.name === 'string' && KIND.test(e.name) ? e.name : 'Error';
      const at = places(e);
      said.push(at.length > 0 ? `${kind} at ${at.join(', ')}` : kind);
      e = e.cause;
    }
  } catch {
    // An error whose own parts can't be read: what was found so far.
  }
  return said.length > 0 ? `(${said.join('; from ')})` : '';
}
