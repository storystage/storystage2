import { describe, expect, it } from 'vitest';
import type { CollectedFile } from './files.ts';
import type { Invoke } from './speech.ts';
import {
  AT_HEADER,
  FILES_HEADER,
  NAME_HEADER,
  PICKER_COMMANDS,
  SESSION_HEADER,
  readPickerKind,
  tauriPicker,
} from './tauri-picker.ts';

const bytes = (text: string) => new TextEncoder().encode(text);
const text = (data: Uint8Array) => new TextDecoder().decode(data);

interface Call {
  readonly command: string;
  readonly args: unknown;
  readonly headers?: Record<string, string>;
}

/**
 * The native commands as the Rust side answers them, with a dialog the test scripts: `null` is
 * the person closing it. Collect writes into `written`; Hand back reads from `chosen`.
 */
function native(
  dialog: { open?: { name: string; bytes: Uint8Array } | null; folder?: boolean } = {},
  chosen: CollectedFile[] = [],
) {
  const calls: Call[] = [];
  const written: Record<string, string> = {};
  const sessions = new Set<string>();
  const invoke: Invoke = async (command, args, options) => {
    calls.push({ command, args, headers: options?.headers });
    const header = (name: string) => decodeURIComponent(options?.headers?.[name] ?? '');
    const named = (args ?? {}) as Record<string, unknown>;
    switch (command) {
      case PICKER_COMMANDS.save:
        return dialog.folder === false ? Promise.reject('cancelled') : undefined;
      case PICKER_COMMANDS.open: {
        if (!dialog.open) throw 'cancelled';
        const name = bytes(dialog.open.name);
        const reply = new Uint8Array(4 + name.length + dialog.open.bytes.length);
        new DataView(reply.buffer).setUint32(0, name.length);
        reply.set(name, 4);
        reply.set(dialog.open.bytes, 4 + name.length);
        return reply.buffer;
      }
      case PICKER_COMMANDS.collectStart:
      case PICKER_COMMANDS.handBackStart: {
        if (dialog.folder === false) throw 'cancelled';
        const session = `picked-${sessions.size}`;
        sessions.add(session);
        if (command === PICKER_COMMANDS.collectStart) return session;
        return { session, files: chosen.map(({ folder, file }) => ({ folder, file })) };
      }
      case PICKER_COMMANDS.collectWrite:
        if (!sessions.has(header(SESSION_HEADER))) throw 'internal';
        written[header(NAME_HEADER)] = text(args as Uint8Array);
        return undefined;
      case PICKER_COMMANDS.handBackRead: {
        if (!sessions.has(named.session as string)) throw 'internal';
        const file = chosen[named.index as number];
        if (!file) throw 'not_found';
        return file.bytes.slice().buffer;
      }
      case PICKER_COMMANDS.collectFinish:
        if (!sessions.delete(named.session as string)) throw 'internal';
        return undefined;
      case PICKER_COMMANDS.end:
        sessions.delete(named.session as string);
        return undefined;
      default:
        throw 'internal';
    }
  };
  return { invoke, calls, written, sessions };
}

const film = (folder: string, file = 'Film.storystage', data = 'x'): CollectedFile => ({
  folder,
  file,
  bytes: bytes(data),
});

describe('the native picker (spec 05 section 6.5)', () => {
  it('saves a copy as a raw body, with its name encoded in a header', async () => {
    const { invoke, calls } = native();
    await tauriPicker(invoke).saveCopy('Zoë’s Owl.storystage', bytes('owl'));
    expect(calls).toEqual([
      {
        command: 'picker_save',
        args: bytes('owl'),
        headers: { [NAME_HEADER]: encodeURIComponent('Zoë’s Owl.storystage') },
      },
    ]);
  });

  it('opens a file, its name and bytes in one raw reply', async () => {
    const { invoke } = native({ open: { name: 'Zoë.storystage', bytes: bytes('a film') } });
    const opened = await tauriPicker(invoke).open();
    expect(opened.name).toBe('Zoë.storystage');
    expect(text(opened.bytes)).toBe('a film');
  });

  it('says cancelled when the person closes the dialog', async () => {
    const { invoke } = native({ open: null, folder: false });
    const picker = tauriPicker(invoke);
    await expect(picker.open()).rejects.toMatchObject({ code: 'cancelled' });
    await expect(picker.collect([film('Ava')])).rejects.toMatchObject({ code: 'cancelled' });
    await expect(picker.handBack()).rejects.toMatchObject({ code: 'cancelled' });
  });

  it('collects every file into the picked folder, then forgets it', async () => {
    const { invoke, written, sessions } = native();
    expect(await tauriPicker(invoke).collect([film('Ava'), film('Zoë', 'Owl.storystage')])).toBe(2);
    expect(written).toEqual({ 'Ava/Film.storystage': 'x', 'Zoë/Owl.storystage': 'x' });
    expect(sessions.size).toBe(0);
  });

  it('refuses a clash, an unsafe name or a file over the limit before asking for a folder', async () => {
    const { invoke, calls } = native();
    const picker = tauriPicker(invoke, false, 3);
    for (const files of [
      [film('Sam', 'Pip.storystage'), film('sam', 'pip.storystage')],
      [film('../Ava')],
      [film('Ava', 'Film.exe')],
    ]) {
      await expect(picker.collect(files)).rejects.toMatchObject({ code: 'invalid' });
    }
    await expect(picker.collect([film('Ava', 'Film.storystage', 'long')])).rejects.toMatchObject({
      code: 'too_big',
    });
    await expect(picker.saveCopy('Film.storystage', bytes('long'))).rejects.toMatchObject({
      code: 'too_big',
    });
    expect(calls).toEqual([]);
  });

  it('hands back what the native layer found, then forgets the folder', async () => {
    const chosen = [film('Ava', 'Film.storystage', 'a'), film('Ben', 'Owl.storystage', 'b')];
    const { invoke, sessions } = native({}, chosen);
    const back = await tauriPicker(invoke).handBack();
    expect(back.map((file) => `${file.folder}/${file.file}=${text(file.bytes)}`)).toEqual([
      'Ava/Film.storystage=a',
      'Ben/Owl.storystage=b',
    ]);
    expect(sessions.size).toBe(0);
  });

  it('forgets the folder even when a write fails part-way', async () => {
    const { invoke, sessions } = native();
    const failing: Invoke = (command, args, options) =>
      command === PICKER_COMMANDS.collectWrite
        ? Promise.reject('full')
        : invoke(command, args, options);
    await expect(tauriPicker(failing).collect([film('Ava')])).rejects.toMatchObject({
      code: 'full',
    });
    expect(sessions.size).toBe(0);
  });

  it('refuses a reply that isn’t what the command gives', async () => {
    const wrong: Invoke = async () => 'nonsense';
    await expect(tauriPicker(wrong).open()).rejects.toMatchObject({ code: 'internal' });
    await expect(tauriPicker(wrong).handBack()).rejects.toMatchObject({ code: 'internal' });
  });
});

describe('saving an exported film in the apps', () => {
  const films = (mp4 = 'video') => [
    { file: 'The Owl.mp4', bytes: bytes(mp4) },
    { file: 'The Owl.vtt', bytes: bytes('WEBVTT') },
    { file: 'The Owl.srt', bytes: bytes('1') },
  ];
  const sent: Call[] = [];
  const recording =
    (reply: () => Promise<unknown>): Invoke =>
    async (command, args, options) => {
      sent.push({ command, args, headers: options?.headers });
      return reply();
    };

  it('sends the three files as one body, with their lengths and a safe name to suggest', async () => {
    sent.length = 0;
    await tauriPicker(recording(async () => undefined)).saveFilm?.('The Owl: part 1', films());
    expect(sent).toHaveLength(1);
    const [call] = sent;
    expect(call?.command).toBe(PICKER_COMMANDS.saveFilm);
    expect(decodeURIComponent(call?.headers?.[NAME_HEADER] ?? '')).toBe('The Owl part 1');
    expect(call?.headers?.[FILES_HEADER]).toBe('mp4:5,vtt:6,srt:1');
    expect(text(call?.args as Uint8Array)).toBe('videoWEBVTT1');
  });

  it('says cancelled when the person closes the dialog', async () => {
    const closed = tauriPicker(recording(() => Promise.reject('cancelled')));
    await expect(closed.saveFilm?.('The Owl', films())).rejects.toMatchObject({
      code: 'cancelled',
    });
  });

  it('refuses no files, another kind of file, a repeat or one over the limit before the dialog', async () => {
    sent.length = 0;
    const picker = tauriPicker(
      recording(async () => undefined),
      false,
      5,
    );
    for (const files of [
      [],
      [{ file: 'The Owl.mov', bytes: bytes('x') }],
      [{ file: 'The Owl', bytes: bytes('x') }],
      [
        { file: 'The Owl.vtt', bytes: bytes('x') },
        { file: 'Other.VTT', bytes: bytes('x') },
      ],
    ]) {
      await expect(picker.saveFilm?.('The Owl', files)).rejects.toMatchObject({ code: 'invalid' });
    }
    await expect(picker.saveFilm?.('The Owl', films('longer'))).rejects.toMatchObject({
      code: 'too_big',
    });
    expect(sent).toEqual([]);
  });
});

describe('a film written as it’s made, in the Windows and Mac apps', () => {
  const session = 'a'.repeat(32);
  /** The native side's answers, by command, and what it was sent, in the order it arrived. */
  function films(answers: Partial<Record<string, () => Promise<unknown>>> = {}) {
    const sent: Call[] = [];
    const invoke: Invoke = async (command, args, options) => {
      sent.push({ command, args, headers: options?.headers });
      const answer = answers[command];
      if (answer) return answer();
      if (command === PICKER_COMMANDS.filmStart) return { session, free: 5_000_000_000 };
      if (command === PICKER_COMMANDS.filmFinish) return { name: 'Our film', captions: true };
      return undefined;
    };
    return { sent, picker: tauriPicker(invoke, true), commands: () => sent.map((s) => s.command) };
  }
  const captions = [
    { file: 'film.vtt', bytes: bytes('WEBVTT') },
    { file: 'film.srt', bytes: bytes('1') },
  ];

  it('is offered only where the native layer can', () => {
    expect(tauriPicker(async () => undefined).startFilm).toBeUndefined();
    expect(films().picker.startFilm).toBeDefined();
  });

  it('sends a safe name, each piece with its place, then the captions', async () => {
    const { picker, sent } = films();
    const film = await picker.startFilm!('The Owl: part 1 é');
    expect(film.free).toBe(5_000_000_000);
    await film.write(0, bytes('pictures'));
    await film.write(8, bytes('more'));
    expect(await film.finish(captions)).toEqual({ name: 'Our film', captions: true });
    expect(decodeURIComponent(sent[0]?.headers?.[NAME_HEADER] ?? '')).toBe('The Owl part 1 é');
    expect(sent.slice(1).map((s) => [text(s.args as Uint8Array), s.headers])).toEqual([
      ['pictures', { [SESSION_HEADER]: session, [AT_HEADER]: '0' }],
      ['more', { [SESSION_HEADER]: session, [AT_HEADER]: '8' }],
      ['WEBVTT1', { [SESSION_HEADER]: session, [FILES_HEADER]: 'vtt:6,srt:1' }],
    ]);
  });

  it('finishes a film with no captions, and says when the room isn’t known', async () => {
    const { picker, sent } = films({
      [PICKER_COMMANDS.filmStart]: async () => ({ session, free: null }),
    });
    const film = await picker.startFilm!('Our film');
    expect(film.free).toBeNull();
    await film.finish([]);
    expect(sent.at(-1)?.headers).toEqual({ [SESSION_HEADER]: session });
  });

  it('gives the native side’s answers: cancelled, locked, and captions that aren’t there', async () => {
    const closed = films({ [PICKER_COMMANDS.filmStart]: () => Promise.reject('cancelled') });
    await expect(closed.picker.startFilm!('Our film')).rejects.toMatchObject({ code: 'cancelled' });

    const answers = [
      () => Promise.reject('locked'),
      async () => ({ name: 'Our film', captions: false }),
      async () => ({ name: 'Our film', captions: true }),
    ];
    const { picker } = films({ [PICKER_COMMANDS.filmFinish]: () => answers.shift()!() });
    const film = await picker.startFilm!('Our film');
    await expect(film.finish(captions)).rejects.toMatchObject({ code: 'locked' });
    expect(await film.finish(captions)).toEqual({ name: 'Our film', captions: false });
    expect(await film.finish(captions)).toEqual({ name: 'Our film', captions: true });
  });

  it('tells the studio once when a film went into its place by its path', async () => {
    let told = 0;
    const by = async (byPath: boolean) => {
      const invoke: Invoke = async (command) =>
        command === PICKER_COMMANDS.filmStart
          ? { session, free: null }
          : { name: 'Our film', captions: false, byPath };
      const film = await tauriPicker(invoke, true, undefined, () => told++).startFilm!('Our film');
      expect(await film.finish(captions)).toEqual({ name: 'Our film', captions: false });
      await film.finish(captions);
    };
    await by(false);
    expect(told).toBe(0);
    await by(true);
    expect(told).toBe(1);
  });

  it('takes its calls in turn, and is taken away only once', async () => {
    let written = () => {};
    const { picker, commands } = films({
      [PICKER_COMMANDS.filmWrite]: () => new Promise<void>((done) => (written = done)),
    });
    const film = await picker.startFilm!('Our film');
    const all = [film.write(0, bytes('x')), film.discard(), film.discard()];
    await new Promise((done) => setTimeout(done));
    expect(commands()).toEqual([PICKER_COMMANDS.filmStart, PICKER_COMMANDS.filmWrite]);
    written();
    await Promise.all(all);
    expect(commands().slice(2)).toEqual([PICKER_COMMANDS.filmDiscard]);
  });
});

describe('which picker the apps use', () => {
  it('is native where the native layer says so, and the browser’s otherwise', async () => {
    expect(await readPickerKind(async () => 'native')).toBe('native');
    expect(await readPickerKind(async () => 'native-films')).toBe('native-films');
    expect(await readPickerKind(async () => 'something else')).toBe('browser');
    expect(await readPickerKind(async () => 'browser')).toBe('browser');
    expect(await readPickerKind(() => Promise.reject(new Error('no such command')))).toBe(
      'browser',
    );
  });
});
