/**
 * A script typed in Word (or as plain text) into Fountain, for StoryStage's **Import a script**.
 * No word is changed. What can't be decided for certain is listed for a person to look at, every
 * word left out is reported, and the result is read back with StoryStage's own Fountain reader.
 */
import { FOUNTAIN_LIMITS, readFountain, sceneId, lineId } from '@storystage/production';
import type { Para } from './docx.ts';

export type Line =
  { kind: 'action'; text: string } | { kind: 'dialogue'; character: string; text: string };
export interface Scene {
  heading: string;
  lines: Line[];
}
export interface Script {
  title: string;
  logline: string;
  synopsis: string;
  /** Names in the script's own list of characters. */
  cast: string[];
  scenes: Scene[];
  /** Places a person should look at, in plain words. */
  look: string[];
  /** What was changed or left out, in plain words. */
  changed: string[];
}

const NUMBER =
  '(?:\\d+[a-z]?|[ivxl]+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty)';
const SCENE = new RegExp(
  `^(?:scene|sc\\.)\\s*(${NUMBER})\\b\\s*[-:.\\u2013\\u2014)]*\\s*([\\s\\S]*)$`,
  'i',
);
const ACT = new RegExp(`^(?:act|part|chapter)\\s+${NUMBER}\\b`, 'i');
const SLUG = /^(?:int|ext|est|int\.?\/ext|i\/e)[.\s]/i;
const LABEL =
  /^(title|film title|logline|log line|synopsis|summary|characters?|cast|cast list|character list|dramatis personae|written by|author|by)\b\s*(?:[-:\u2013\u2014]\s*([\s\S]*))?$/i;
/** Words before a colon that name a cue or a note, not a speaker. */
const CUES =
  /^(sfx|fx|sound|sounds|sound effects?|music|song|lights?|lighting|setting|set|place|location|time|date|props?|costumes?|camera|shot|note|notes|stage directions?|action|cut to|fade in|fade out|later|then|next|warning|remember|curtain)$/i;
/** Brackets after a name that say how it's filmed, not how it's said. */
const FILM_MARK =
  /^(?:v\.?\s?o\.?|o\.?\s?s\.?|o\.?\s?c\.?|cont(?:'|\u2019)?d\.?|continued|off|offstage|off screen|voice ?over)$/i;

/** What the Storyboard's boxes hold. */
const HEADER = { title: 80, logline: 200, synopsis: 1000 };

const hasLetter = (s: string) => /\p{L}/u.test(s);
const capitals = (s: string) => hasLetter(s) && s === s.toUpperCase();
const squash = (s: string) => s.replace(/[ \t]+/g, ' ').trim();
const key = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const upperFirst = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "FIRE (giggling)" as the name and what's in the brackets. */
function splitName(raw: string): { name: string; marks: string[] } {
  const marks: string[] = [];
  let name = raw.trim();
  for (;;) {
    const m = /^(.*\S)\s*\(([^()]*)\)$/.exec(name);
    if (!m) break;
    name = m[1]!;
    marks.unshift(m[2]!.trim());
  }
  return { name: name.replace(/^["'\u201c\u2018]|["'\u201d\u2019]$/g, '').trim(), marks };
}

/** "NAME: words", or "NAME - words" where the name is in capitals; null if it isn't a speech. */
function asSpeech(text: string): { raw: string; said: string; dash: boolean } | null {
  const m = /^([^:\n\t]{1,80}?)\s*(?::|\t)\s*([\s\S]+)$/.exec(text);
  if (m && plausibleName(splitName(m[1]!).name)) return { raw: m[1]!, said: m[2]!, dash: false };
  const d = /^([^:\n]{1,60}?)\s+[-\u2013\u2014]\s+([\s\S]+)$/.exec(text);
  if (d && plausibleName(splitName(d[1]!).name)) return { raw: d[1]!, said: d[2]!, dash: true };
  return null;
}

const plausibleName = (name: string) =>
  hasLetter(name) &&
  name.length <= FOUNTAIN_LIMITS.nameLength &&
  name.split(/\s+/).length <= 5 &&
  !/[.!?,;]\s|[!?;]$/.test(name) &&
  !CUES.test(name) &&
  !SCENE.test(name) &&
  !SLUG.test(name);

/** Text over a line's limit, cut between sentences, then words. No word is lost. */
export function cutLong(text: string, max: number = FOUNTAIN_LIMITS.lineLength): string[] {
  const out: string[] = [];
  let rest = text.trim();
  while (rest.length > max) {
    const head = rest.slice(0, max + 1);
    let at = -1;
    for (const m of head.matchAll(/[.!?\u2026]["'\u201d\u2019)]*(?=\s)/g))
      at = m.index! + m[0].length;
    if (at < max * 0.3) at = head.lastIndexOf(' ');
    if (at <= 0) at = max;
    out.push(rest.slice(0, at).trim());
    rest = rest.slice(at).trim();
  }
  if (rest) out.push(rest);
  return out;
}

export function toScript(paras: readonly Para[], fileTitle = ''): Script {
  const s: Script = {
    title: '',
    logline: '',
    synopsis: '',
    cast: [],
    scenes: [],
    look: [],
    changed: [],
  };
  const look = (text: string) => void (s.look.includes(text) || s.look.push(text));
  const changed = (text: string) => void (s.changed.includes(text) || s.changed.push(text));

  // Rows of a two-column table are "speaker | words".
  const all = paras.map((p) => {
    const cells = p.cells?.map(squash).filter(Boolean);
    return cells && cells.length === 2 && plausibleName(splitName(cells[0]!).name)
      ? { ...p, text: `${cells[0]}: ${p.cells!.filter((c) => c.trim())[1]}` }
      : cells && cells.length === 2 && CUES.test(cells[0]!)
        ? { ...p, text: `${cells[0]}: ${cells[1]}` }
        : p;
  });

  // Who speaks: a name before a colon counts if it's in capitals, in the script's own list of
  // characters, or used more than once.
  const seen = new Map<string, number>();
  for (const p of all) {
    const sp = asSpeech(p.text);
    if (sp && !sp.dash) {
      const k = key(splitName(sp.raw).name);
      seen.set(k, (seen.get(k) ?? 0) + 1);
    } else if (!sp && !p.text.includes('\n')) {
      const { name } = splitName(squash(p.text));
      if (capitals(name) && plausibleName(name))
        seen.set(key(name), (seen.get(key(name)) ?? 0) + 1);
    }
  }
  const castKeys = new Set<string>();
  const isSpeaker = (raw: string, dash: boolean) => {
    const { name } = splitName(raw);
    const k = key(name);
    if (capitals(name) || castKeys.has(k)) return true;
    return !dash && /^\p{Lu}/u.test(name) && (seen.get(k) ?? 0) > 1;
  };
  const isHeading = (p: Para) => /scene heading|slug ?line/.test(p.style);
  const isWordHeading = (p: Para) => /^heading [1-4]$/.test(p.style);
  const anyScene = all.some((p) => SCENE.test(p.text) || SLUG.test(p.text) || isHeading(p));

  let scene: Scene | null = null;
  const start = (heading: string) => {
    scene = { heading: squash(heading), lines: [] };
    s.scenes.push(scene);
  };
  const current = () => {
    if (!scene) start('');
    return scene!;
  };
  const action = (raw: string, keepBrackets = false) => {
    let text = raw.split('\n').map(squash).filter(Boolean).join('\n');
    const whole = keepBrackets ? null : /^\(([^()]*)\)$/.exec(text);
    if (whole) text = whole[1]!.trim();
    if (!text) return;
    const parts = cutLong(text);
    if (parts.length > 1)
      changed(
        `A long paragraph is cut into ${parts.length} lines, because a line holds ${FOUNTAIN_LIMITS.lineLength} characters: ${short(text)}`,
      );
    for (const t of parts) current().lines.push({ kind: 'action', text: t });
  };
  const speech = (raw: string, said: string) => {
    const { name, marks } = splitName(raw);
    const directions: string[] = [];
    for (const m of marks) {
      if (FILM_MARK.test(m))
        changed(
          `\u201c(${m})\u201d is taken off ${name}'s name, so the line matches a cast member called ${name}.`,
        );
      else if (m) directions.push(m);
    }
    let text = said.split('\n').map(squash).filter(Boolean).join('\n');
    const lead = /^\(([^()]*)\)\s*/.exec(text);
    if (lead) {
      if (lead[1]!.trim()) directions.push(lead[1]!.trim());
      text = text.slice(lead[0].length);
    }
    const trail = /\s*\(([^()]*)\)[.!?]?$/.exec(text);
    let after = '';
    if (trail && trail.index > 0) {
      after = trail[1]!.trim();
      text = text.slice(0, trail.index).trim();
    }
    text = text.replace(/^[\u201c"]([^\u201c\u201d"]*)[\u201d"]$/, '$1');
    if (directions.length || after)
      changed(
        'Directions in brackets beside a speech, such as (giggling), are on a line of their own. StoryStage says every word of a speech aloud, brackets too.',
      );
    for (const d of directions) action(`(${name}: ${d})`, true);
    if (text) {
      const parts = cutLong(text);
      if (parts.length > 1)
        changed(`A long speech is cut into ${parts.length} lines: ${short(text)}`);
      for (const t of parts) current().lines.push({ kind: 'dialogue', character: name, text: t });
    }
    if (after) action(`(${name}: ${after})`, true);
  };

  /** Which part of the front matter is being read. */
  let front: 'title' | 'logline' | 'synopsis' | 'cast' | null = 'title';
  let waiting: { raw: string; at: number } | null = null;
  const giveUpWaiting = () => {
    if (!waiting) return;
    action(waiting.raw);
    waiting = null;
  };

  for (let i = 0; i < all.length; i++) {
    const p = all[i]!;
    const text = p.text.trim();
    if (text === '') continue;
    const flat = squash(text.replace(/\n/g, ' '));

    // A cut from one shot to the next: StoryStage's films change scene by themselves.
    if (
      /^(?:(?:smash |match |jump )?cut to|dissolve to|fade (?:to|in|out)(?: black)?)\s*[:.]?$/i.test(
        flat,
      )
    ) {
      giveUpWaiting();
      changed(`\u201c${flat}\u201d is left out: StoryStage goes from scene to scene by itself.`);
      continue;
    }

    // A scene, with anything typed under it in the same paragraph as its first line.
    const [top, ...under] = text.split('\n').map(squash).filter(Boolean);
    if (under.length && (SCENE.exec(top!)?.[2] || SLUG.test(top!))) {
      all.splice(i, 1, { ...p, text: top! }, { ...p, style: '', text: under.join('\n') });
      i--;
      continue;
    }
    const numbered = SCENE.exec(flat);
    if (
      (numbered && flat.length <= 200) ||
      SLUG.test(flat) ||
      isHeading(p) ||
      (!anyScene && isWordHeading(p) && !LABEL.test(flat) && !ACT.test(flat))
    ) {
      giveUpWaiting();
      front = null;
      let heading = numbered ? upperFirst(numbered[2]!.trim()) || `Scene ${numbered[1]}` : flat;
      if (SLUG.test(heading))
        heading = heading.replace(/^(int|ext|est|int\.?\/ext|i\/e)\.?\s+/i, (m) => m.toUpperCase());
      if (heading.length > FOUNTAIN_LIMITS.headingLength) {
        const cut = heading.slice(0, FOUNTAIN_LIMITS.headingLength + 1);
        const pause = Math.max(
          cut.lastIndexOf('. ') + 1,
          cut.lastIndexOf(', '),
          cut.lastIndexOf(' - '),
        );
        const stop = pause > 25 ? pause : cut.lastIndexOf(' ');
        look(
          `A scene heading is longer than ${FOUNTAIN_LIMITS.headingLength} characters, so the rest of it is the scene's first line: ${short(heading)}`,
        );
        start(heading.slice(0, stop));
        action(heading.slice(stop).replace(/^[,\s-]+/, ''));
      } else start(heading);
      continue;
    }
    if (ACT.test(flat) && flat.length <= 80) {
      giveUpWaiting();
      front = null;
      changed(`\u201c${flat}\u201d is left out: a film in StoryStage has scenes, not acts.`);
      continue;
    }

    // The front matter: title, logline, synopsis, characters.
    const label = s.scenes.length === 0 && flat.length <= 1500 ? LABEL.exec(flat) : null;
    if (label) {
      const which = label[1]!.toLowerCase();
      const rest = (label[2] ?? '').trim();
      // "Synopsis - What happens from beginning to end?" is the worksheet's question.
      const value = /\?$/.test(rest) && rest.length < 90 ? '' : rest;
      if (rest && !value) changed(`The worksheet's question is left out: ${short(flat)}`);
      if (/title/.test(which)) {
        front = 'title';
        s.title = value;
      } else if (/log ?line/.test(which)) {
        front = 'logline';
        s.logline = value;
      } else if (/synopsis|summary/.test(which)) {
        front = 'synopsis';
        s.synopsis = value;
      } else if (/written by|author|^by$/.test(which)) {
        changed(
          `The author's line is left out, as StoryStage never puts a pupil's name in a script file: \u201c${which}\u201d`,
        );
      } else {
        front = 'cast';
        for (const n of value.split(/[,;]/)) addCast(n);
      }
      continue;
    }
    if (/^by\s+\S/i.test(flat) && s.scenes.length === 0 && flat.length < 60) {
      changed("The author's line is left out, as a script file is often shared.");
      continue;
    }
    // The first line of a script with scene headings is its title, even one with a colon in it,
    // such as "EPISODE 1: THE LOST KEY", unless that name speaks again later.
    if (front === 'title' && !s.title && anyScene && s.scenes.length === 0 && flat.length <= 150) {
      const sp = asSpeech(text);
      const who = sp ? splitName(sp.raw).name : '';
      if (sp && (seen.get(key(who)) ?? 0) < 2 && !/^(narrator|voice)/i.test(who)) {
        s.title = flat;
        continue;
      }
    }
    if (
      s.scenes.length === 0 &&
      front &&
      !(asSpeech(text) && isSpeaker(asSpeech(text)!.raw, false) && front !== 'cast')
    ) {
      if (front === 'title' && !s.title) {
        s.title = flat;
        continue;
      }
      if (front === 'logline' || front === 'synopsis') {
        s[front] = s[front] ? `${s[front]}\n${flat}` : flat;
        continue;
      }
      if (front === 'cast' && flat.length <= 200) {
        for (const line of text.split('\n')) addCast(line);
        continue;
      }
    }
    front = null;

    // A screenplay's layout: the name on a line of its own, then the words.
    if (waiting) {
      const w = waiting as { raw: string; at: number };
      waiting = null;
      if (!asSpeech(text) || !isSpeaker(asSpeech(text)!.raw, false)) {
        speech(
          w.raw,
          /^\([^()]*\)$/.test(flat) && all[i + 1]?.text.trim()
            ? `${flat} ${all[++i]!.text.trim()}`
            : text,
        );
        continue;
      }
      action(w.raw);
    }
    const alone = splitName(flat).name;
    const nameAlone =
      /^(character|speaker)/.test(p.style) ||
      (capitals(alone) &&
        plausibleName(alone) &&
        !/^(the end|fin|end|blackout|curtain)$/i.test(alone));
    if (nameAlone && !text.includes('\n')) {
      const next = all[i + 1]?.text.trim() ?? '';
      const known =
        castKeys.has(key(alone)) ||
        (seen.get(key(alone)) ?? 0) > 1 ||
        /^(character|speaker)/.test(p.style);
      if (next !== '' || known) {
        if (next || all[i + 2]?.text.trim()) {
          waiting = { raw: flat, at: i };
          if (!known)
            look(
              `${short(flat)} is read as a speaker, because the words come under it. If it's a title or a sign, change it.`,
            );
          continue;
        }
      }
    }
    // "BLOOM" then the words after Shift+Enter, in one paragraph.
    const [firstLine, ...others] = text.split('\n');
    if (
      others.length &&
      capitals(splitName(firstLine!).name) &&
      plausibleName(splitName(firstLine!).name) &&
      !asSpeech(firstLine!)
    ) {
      speech(firstLine!, others.join('\n'));
      continue;
    }

    // Lines typed one under another with Shift+Enter, each its own speech.
    const spoken = (l: string) => {
      const sp = asSpeech(l);
      return sp !== null && isSpeaker(sp.raw, false);
    };
    const speeches = text.split('\n').filter(spoken).length;
    if (others.length && spoken(firstLine!) && speeches === 1) {
      // One speaker, with more words on the lines under it: all theirs, and surely so in a table.
      const sp = asSpeech(text)!;
      if (!p.cells)
        look(
          `Does ${splitName(sp.raw).name} say all of this? The lines were typed together: ${short(flat)}`,
        );
      speech(sp.raw, sp.said);
      continue;
    }
    if (others.length && speeches > 1 && text.split('\n').some((l) => l.trim() && !spoken(l)))
      look(`Some lines here have no speaker's name, so they're kept as action: ${short(flat)}`);
    const pieces =
      others.length &&
      text.split('\n').some((l) => asSpeech(l) && isSpeaker(asSpeech(l)!.raw, false))
        ? text.split('\n')
        : [text];
    for (const piece of pieces) {
      const sp = asSpeech(piece);
      if (sp && isSpeaker(sp.raw, sp.dash)) {
        speech(sp.raw, sp.said);
        continue;
      }
      const direction = /^(?:stage directions?|action)\s*:\s*(\S[\s\S]*)$/i.exec(piece);
      if (direction) {
        changed(
          'Labels such as \u201cStage direction:\u201d are left out, as every line that nobody speaks is one.',
        );
        action(direction[1]!);
        continue;
      }
      if (sp && !sp.dash && /^\p{Lu}/u.test(sp.raw))
        look(`Is this somebody speaking? It's kept as action: ${short(piece)}`);
      else if (/[\u201c"][^\u201d"]{2,}[\u201d"]/.test(piece))
        look(`Speech inside a sentence is kept as action, so no one says it: ${short(piece)}`);
      action(piece);
    }
  }
  giveUpWaiting();

  function addCast(raw: string) {
    const name = splitName(
      squash(raw)
        .replace(/^[-\u2022*\d.)\s]+/, '')
        .split(/\s[-\u2013\u2014]\s|:|,/)[0]!,
    ).name;
    if (!name || !plausibleName(name) || castKeys.has(key(name))) return;
    castKeys.add(key(name));
    s.cast.push(name);
  }

  if (capitals(s.title)) {
    const small = /^(a|an|and|at|but|by|for|in|of|on|or|the|to|with)$/;
    s.title = s.title
      .toLowerCase()
      .split(' ')
      .map((w, i, a) => (i > 0 && !a[i - 1]!.endsWith(':') && small.test(w) ? w : upperFirst(w)))
      .join(' ');
    changed('The title was in capitals, so it has capitals only where a title needs them.');
  }
  if (!s.title) s.title = fileTitle;
  if (s.scenes.length === 1 && !s.scenes[0]!.heading) {
    s.scenes[0]!.heading = 'Scene 1';
    look(
      'No scene headings were found, so everything is in one scene. Add a line such as \u201cScene 2 - The river\u201d wherever the place or the time changes.',
    );
  } else if (s.scenes[0] && !s.scenes[0].heading) {
    s.scenes[0].heading = 'Opening';
    look(
      'Some lines come before the first scene heading. They are in a scene called \u201cOpening\u201d.',
    );
  }
  spokenAloud(s.scenes).forEach(look);
  for (const [name, text, max] of [
    ['title', s.title, HEADER.title],
    ['logline', s.logline, HEADER.logline],
    ['synopsis', s.synopsis, HEADER.synopsis],
  ] as const)
    if (text.length > max)
      look(
        `The ${name} is ${text.length} characters long, and StoryStage's box holds ${max}. It needs shortening.`,
      );
  if (!s.logline) look('No logline was found. StoryStage needs one before it imports a script.');
  if (!s.synopsis) look('No synopsis was found. StoryStage needs one before it imports a script.');
  return s;
}

const short = (t: string) => `\u201c${t.length > 70 ? `${t.slice(0, 67).trim()}\u2026` : t}\u201d`;

/** What to look at in any script, however it was made. */
export function spokenAloud(scenes: readonly Scene[]): string[] {
  const out = new Set<string>();
  for (const sc of scenes) {
    if (!sc.lines.length) out.add(`The scene \u201c${sc.heading}\u201d has no lines.`);
    for (const l of sc.lines) {
      if (l.kind !== 'dialogue') continue;
      if (/\([^()]*\)/.test(l.text))
        out.add(`${l.character} would say the words in brackets aloud: ${short(l.text)}`);
      if (severalSpeakers(l.character))
        out.add(
          `${l.character} is more than one speaker. A line plays only for a cast member with exactly that name: give it to one character, or repeat it for each.`,
        );
    }
  }
  return [...out];
}
export const severalSpeakers = (name: string) =>
  /\s(?:&|and|\+)\s|\//i.test(name) || /^(all|both|everyone|everybody|together)$/i.test(name);

/** "9 lines: 5 spoken, 4 of action". */
export function countLines(scenes: readonly Scene[]): string {
  const all = scenes.flatMap((x) => x.lines);
  const said = all.filter((l) => l.kind === 'dialogue').length;
  return `${all.length} line${all.length === 1 ? '' : 's'} (${said} spoken, ${all.length - said} of action)`;
}

// ---- Fountain ----------------------------------------------------------------------------------

const misreadAction = (text: string) => {
  const first = text.split('\n')[0]!;
  return (
    /^[.!@#=~>]/.test(first) ||
    first.startsWith('[[') ||
    first.startsWith('/*') ||
    SLUG.test(first) ||
    capitals(first)
  );
};
const misreadName = (n: string) =>
  !capitals(n) ||
  SLUG.test(n) ||
  /TO:$/.test(n) ||
  /^[.!@#=~>]/.test(n) ||
  n.startsWith('[[') ||
  n.startsWith('/*') ||
  n.endsWith('^');

export function fountainText(s: Script): string {
  const one = (t: string) => t.replace(/\s*\n\s*/g, ' ').trim();
  const out = [`Title: ${one(s.title)}`, `Logline: ${one(s.logline)}`, 'Synopsis:'];
  for (const l of s.synopsis.split('\n').filter((x) => x.trim())) out.push(`    ${l}`);
  out.push('');
  for (const sc of s.scenes) {
    out.push(`.${sc.heading}`, '');
    for (const l of sc.lines)
      if (l.kind === 'dialogue')
        out.push(misreadName(l.character) ? `@${l.character}` : l.character, l.text, '');
      else out.push(`${misreadAction(l.text) ? '!' : ''}${l.text}`, '');
  }
  return `${out.join('\n').trimEnd()}\n`;
}

const ids = () => {
  let n = 0;
  return { scene: () => sceneId(`s${++n}`), line: () => lineId(`l${++n}`) };
};

/** Why StoryStage would refuse a script, in its own limits; null if it reads it. */
export function refusal(text: string): string | null {
  const read = readFountain(text, ids());
  if (!read.ok) {
    const { code, limit } = read.problem;
    return {
      tooBig: `The script is over ${Math.round(limit / 1024)} KB.`,
      tooManyScenes: `It has more than ${limit} scenes.`,
      tooManyLines: `It has more than ${limit} lines.`,
      lineTooLong: `A line is longer than ${limit} characters.`,
      headingTooLong: `A scene heading is longer than ${limit} characters.`,
      nameTooLong: `A speaker's name is longer than ${limit} characters.`,
    }[code];
  }
  return read.script.scenes.length === 0 ? 'There are no scenes or lines in it.' : null;
}

/** What StoryStage reads from a Fountain script: its scenes, with their lines. */
export function readBack(text: string): Scene[] {
  const read = readFountain(text, ids());
  if (!read.ok) throw new Error(refusal(text) ?? 'StoryStage could not read it.');
  return read.script.scenes.map((sc) => ({
    heading: sc.heading,
    lines: read.script.lines
      .filter((l) => l.scene === sc.id)
      .map((l) =>
        l.kind === 'dialogue'
          ? { kind: 'dialogue' as const, character: l.character ?? '', text: l.text }
          : { kind: 'action' as const, text: l.text },
      ),
  }));
}

/** Where what StoryStage reads differs from the script; null when it's the same. */
export function difference(s: Script, text: string): string | null {
  const got = readBack(text);
  if (got.length !== s.scenes.length)
    return `StoryStage reads ${got.length} scenes, not ${s.scenes.length}.`;
  for (const [i, sc] of s.scenes.entries())
    if (JSON.stringify(sc) !== JSON.stringify({ heading: got[i]!.heading, lines: got[i]!.lines }))
      return `StoryStage reads scene ${i + 1}, \u201c${sc.heading}\u201d, differently.`;
  return null;
}

const wordsOf = (t: string) => t.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

/** Words in the source that aren't in the result, a paragraph's at a time. */
export function wordsMissing(paras: readonly Para[], s: Script): string[] {
  const have = new Map<string, number>();
  const add = (t: string) => wordsOf(t).forEach((w) => have.set(w, (have.get(w) ?? 0) + 1));
  [s.title, s.logline, s.synopsis, ...s.cast].forEach(add);
  for (const sc of s.scenes) {
    add(sc.heading);
    for (const l of sc.lines) add(l.kind === 'dialogue' ? `${l.character} ${l.text}` : l.text);
  }
  const missing: string[] = [];
  // Labels, scene numbers and film marks are meant to go.
  const kept = (t: string) => {
    const flat = squash(t.replace(/\n/g, ' '));
    const scene = SCENE.exec(flat);
    const label = LABEL.exec(flat);
    const text = scene?.[2]?.trim() ? scene[2] : label ? (label[2] ?? '') : t;
    return text.replace(/\(([^()]*)\)/g, (all, m: string) =>
      FILM_MARK.test(m.trim()) ? ' ' : all,
    );
  };
  for (const p of paras) {
    const gone: string[] = [];
    for (const w of wordsOf(kept(p.text))) {
      const n = have.get(w) ?? 0;
      if (n > 0) have.set(w, n - 1);
      else gone.push(w);
    }
    if (gone.length) missing.push(gone.join(' '));
  }
  return missing;
}

/** Each speaker, with how many lines they have, in the order they first speak. */
export function speakers(scenes: readonly Scene[]): { name: string; lines: number }[] {
  const by = new Map<string, { name: string; lines: number }>();
  for (const sc of scenes)
    for (const l of sc.lines)
      if (l.kind === 'dialogue') {
        const k = key(l.character);
        const was = by.get(k);
        if (was) was.lines++;
        else by.set(k, { name: l.character, lines: 1 });
      }
  return [...by.values()];
}
