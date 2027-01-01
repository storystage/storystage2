import type { Timeline } from '@storystage/playback';
import { nodeId, type Statement } from '@storystage/ast';
import { exampleProduction, sceneId, withFilmKind, type Production } from '@storystage/production';
import { estimateBytes, longestFilm } from '@storystage/export';
import { micros } from '@storystage/story-api';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ExportDialog, type ExportChoices, type ExportDialogProps } from './ExportDialog.tsx';

const line = (kind: Timeline['lines'][number]['kind']): Timeline['lines'][number] => ({
  scene: sceneId('s1'),
  object: 'owl',
  text: 'Hello',
  kind,
  start: 0,
  duration: micros(1),
  length: micros(1),
});

const timeline = (waits = false): Timeline => ({
  scenes: [
    {
      scene: sceneId('s1'),
      transition: null,
      start: 0,
      length: micros(30),
      own: micros(30),
      waits: false,
    },
    {
      scene: sceneId('s2'),
      transition: { kind: 'cut', duration: 0 },
      start: micros(30),
      length: micros(30),
      own: micros(30),
      waits,
    },
  ],
  blocks: [],
  lines: [line('caption')],
  length: micros(60),
  end: { kind: 'ended' },
  missing: [],
});

function setup(over: Partial<ExportDialogProps> = {}) {
  const p = exampleProduction();
  const production: Production = {
    ...p,
    manifest: {
      ...p.manifest,
      ownCredits: { above: [{ heading: 'Story and code', names: ['Ana', 'Sam'] }], below: [] },
    },
  };
  const props: ExportDialogProps = {
    isOpen: true,
    onOpenChange: vi.fn(),
    production,
    timeline: timeline(),
    refusals: [],
    job: { kind: 'idle' },
    onExport: vi.fn<(c: ExportChoices) => void>(),
    onStop: vi.fn(),
    onSaveAgain: vi.fn(),
    ...over,
  };
  render(<ExportDialog {...props} />);
  return props;
}

describe('ExportDialog', () => {
  it('starts with the title card, a byline from the names, captions and 720p, and exports them', async () => {
    const props = setup();
    expect(screen.getByRole('switch', { name: 'Title card' })).toHaveProperty('checked', true);
    expect(screen.getByRole('textbox', { name: 'Under the title' })).toHaveProperty(
      'value',
      'A film by Ana and Sam',
    );
    expect(screen.getByRole('switch', { name: 'Captions on the picture' })).toHaveProperty(
      'checked',
      true,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Export film' }));
    expect(props.onExport).toHaveBeenCalledWith(
      {
        titleCard: true,
        byline: 'A film by Ana and Sam',
        captionsOnPicture: true,
        resolution: '720p',
      },
      expect.any(Number),
    );
  });

  it('follows the names in the credits until the learner types a byline (WP11.8)', async () => {
    const p = exampleProduction();
    const by = (...names: string[]): Production => ({
      ...p,
      manifest: { ...p.manifest, ownCredits: { above: [{ heading: 'By', names }], below: [] } },
    });
    const props: ExportDialogProps = {
      isOpen: true,
      onOpenChange: vi.fn(),
      production: by('Ana'),
      timeline: timeline(),
      refusals: [],
      job: { kind: 'idle' },
      onExport: vi.fn(),
      onStop: vi.fn(),
      onSaveAgain: vi.fn(),
    };
    const { rerender } = render(<ExportDialog {...props} />);
    const box = () => screen.getByRole<HTMLInputElement>('textbox', { name: 'Under the title' });
    expect(box().value).toBe('A film by Ana');
    // As long as the title card always has room for (the owner, 27 Dec).
    expect(box().maxLength).toBe(120);
    rerender(<ExportDialog {...props} production={by('Ana', 'Sam')} />);
    expect(box().value).toBe('A film by Ana and Sam');
    await userEvent.clear(box());
    await userEvent.type(box(), 'By Willow Class');
    rerender(<ExportDialog {...props} production={by('Ana', 'Sam', 'Jo')} />);
    expect(box().value).toBe('By Willow Class');
  });

  it('estimates the file size, and more for 1080p', async () => {
    setup();
    // 64 seconds (with the title card) at 720p.
    expect(screen.getByText('The file will be about 23 MB.')).toBeTruthy();
    await userEvent.click(screen.getByRole('radio', { name: '1080p' }));
    expect(screen.getByText('The file will be about 49 MB.')).toBeTruthy();
  });

  it('makes films at 720p only on an iPad or iPhone, and says where to make a bigger one', async () => {
    const props = setup({ device: { toDisk: false, computer: 'iPadOrIPhone' } });
    expect(screen.queryByRole('radio')).toBeNull();
    expect(screen.getByText('Size of the picture: 720p')).toBeTruthy();
    expect(screen.getByText(/^On an iPad or iPhone, films are 720p\. .* Save a copy/)).toBeTruthy();
    // Nothing else here tells them to choose a size they haven't got.
    expect(screen.queryByText(/Choose 1080p|4K/)).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Export film' }));
    expect(props.onExport).toHaveBeenCalledWith(
      expect.objectContaining({ resolution: '720p' }),
      expect.any(Number),
    );
  });

  it('never tells a film that’s too long on an iPad to choose 720p, its only size', () => {
    const device = { toDisk: false, computer: 'iPadOrIPhone' } as const;
    const long = { ...timeline(), length: micros(700) };
    setup({ device, timeline: long });
    expect(screen.getByText(/would still be playing after 10 minutes/)).toBeTruthy();
    expect(screen.queryByText(/choose (720p|1080p)/i)).toBeNull();
  });

  it('offers both sizes on a Mac, and where the computer isn’t one it knows', () => {
    for (const device of [{ toDisk: false, computer: 'mac' } as const, { toDisk: true }]) {
      setup({ device });
      expect(screen.getAllByRole('radio')).toHaveLength(2);
      expect(screen.getByRole('radio', { name: '1080p' })).toBeTruthy();
      expect(screen.queryByText(/iPad/)).toBeNull();
      cleanup();
    }
  });

  it('offers 4K where the device can make it, and says so where it can’t', async () => {
    const no = /This computer can’t make films in 4K\. Choose 1080p or 720p\./;
    // Not known yet: neither offered nor refused.
    setup();
    expect(screen.queryByRole('radio', { name: '4K' })).toBeNull();
    expect(screen.queryByText(no)).toBeNull();
    cleanup();
    setup({ fourK: false });
    expect(screen.queryByRole('radio', { name: '4K' })).toBeNull();
    expect(screen.getByText(no)).toBeTruthy();
    cleanup();
    const props = setup({ fourK: true });
    expect(screen.queryByText(no)).toBeNull();
    // 720p is still the one chosen first.
    expect(screen.getByRole('radio', { name: '720p' })).toHaveProperty('checked', true);
    await userEvent.click(screen.getByRole('radio', { name: '4K' }));
    expect(screen.getByText('The file will be about 182 MB.')).toBeTruthy();
    expect(screen.getByText(/^4K looks sharpest.*takes much longer to make\.$/)).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Export film' }));
    expect(props.onExport).toHaveBeenCalledWith(
      expect.objectContaining({ resolution: '4k' }),
      expect.any(Number),
    );
  });

  it('says before exporting that a film is too long for 4K, its credits included', async () => {
    // 142 seconds and a 4-second title card: 146, and a screen of credits at least 3 more.
    const film = { ...timeline(), length: micros(142) };
    const names = (n: number) => [
      { heading: null, lines: Array.from({ length: n }, (_, i) => ({ text: `Learner ${i}` })) },
    ];
    const start = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Export film' });
    setup({ timeline: film, fourK: true, credits: names(2) });
    await userEvent.click(screen.getByRole('radio', { name: '4K' }));
    expect(start().disabled).toBe(false);
    cleanup();

    setup({ timeline: film, fourK: true, credits: names(12) });
    expect(start().disabled).toBe(false);
    await userEvent.click(screen.getByRole('radio', { name: '4K' }));
    expect(screen.getByRole('status').textContent).toBe(
      'This film is too long for 4K. A 4K film can be up to 2 and a half minutes, with its title and credits. Choose 1080p instead.',
    );
    expect(start().disabled).toBe(true);
    await userEvent.click(screen.getByRole('radio', { name: '1080p' }));
    expect(start().disabled).toBe(false);
  });

  it('says first which scene waits for a click, and when it ends instead (#1293)', () => {
    const p = exampleProduction();
    // The example plans 4 seconds for scene 2.
    setup({ timeline: timeline(true), production: p });
    expect(
      screen.getByText(/Scene 2 waits for the viewer, but.*for up to 4 seconds, the length you/),
    ).toBeTruthy();
    cleanup();
    for (const [lengthSeconds, time] of [
      [1, '1 second,'],
      [80, '1 min 20 s,'],
      [120, '2 min,'],
    ] as const) {
      const long = p.frames.map((f) => (f.scene === 's2' ? { ...f, lengthSeconds } : f));
      setup({ timeline: timeline(true), production: { ...p, frames: long } });
      expect(screen.getByText(new RegExp(`for up to ${time}`))).toBeTruthy();
      cleanup();
    }
    const frames = p.frames.filter((f) => f.scene !== 's2');
    setup({ timeline: timeline(true), production: { ...p, frames } });
    expect(
      screen.getByText(/Scene 2 waits for the viewer, but.*ends 5 seconds after its blocks finish/),
    ).toBeTruthy();
  });

  it('says first which scene asks the viewer something, in an interactive film', () => {
    const p = exampleProduction();
    const [first, ...rest] = p.program.types;
    const [main, ...others] = first!.methods;
    const ask: Statement = {
      id: nodeId('askvar'),
      kind: 'local',
      name: 'answer',
      type: { kind: 'story', name: 'Text' },
      value: {
        id: nodeId('askfun'),
        kind: 'functionCall',
        target: { id: nodeId('askself'), kind: 'this' },
        callee: { kind: 'story', name: 'getStringFromUser' },
        args: { message: { id: nodeId('askmsg'), kind: 'text', value: 'Who?' } },
        details: {},
      },
    };
    const types = [{ ...first!, methods: [{ ...main!, body: [ask] }, ...others] }, ...rest];
    const film = { ...p, program: { ...p.program, types } };
    setup({ production: withFilmKind(film, 'interactive') });
    expect(screen.getAllByText(/asks the viewer a question/)).toHaveLength(1);
    expect(screen.getByText(/^Scene 1 asks.*Each answer counts as no, 0 or empty/)).toBeTruthy();
    cleanup();
    setup({ production: withFilmKind(film, 'linear') });
    expect(screen.queryByText(/asks the viewer a question/)).toBeNull();
  });

  it('says first which scene the film stops in, where it reaches the limit (#1293)', () => {
    setup({ timeline: { ...timeline(), end: { kind: 'cap' } } });
    expect(
      screen.getByText(/Scene 2 would still be playing after 10 minutes.*scenes after it won’t be/),
    ).toBeTruthy();
    cleanup();
    const p = exampleProduction();
    const two = p.manifest.runningOrder.slice(0, 2);
    setup({
      timeline: { ...timeline(), end: { kind: 'cap' } },
      production: { ...p, manifest: { ...p.manifest, runningOrder: two } },
    });
    expect(screen.getByText(/Scene 2 would still be playing after 10 minutes/)).toBeTruthy();
    expect(screen.queryByText(/scenes after it/)).toBeNull();
  });

  describe('a film of over 10 minutes (11.11)', () => {
    /** Three scenes, of 6, 5 and 1 minutes. */
    const long = (): Timeline => {
      const [one, two] = timeline().scenes;
      const at = (minutes: number) => micros(minutes * 60);
      return {
        ...timeline(),
        scenes: [
          { ...one!, start: at(0), length: at(6), own: at(6) },
          { ...two!, start: at(6), length: at(5), own: at(5) },
          { ...two!, scene: sceneId('s3'), start: at(11), length: at(1), own: at(1) },
        ],
        length: at(12),
      };
    };
    // The app is named only while it makes 15 minutes itself, so raising its line in `size.ts` is
    // all it takes.
    const app = { toDisk: true, computer: 'windowsApp' } as const;
    const ELSEWHERE =
      longestFilm(app) > micros(600)
        ? 'To make a film of up to 15 minutes, use the Windows app, or Chrome or Edge on a Windows computer.'
        : 'To make a film of up to 15 minutes, use Chrome or Edge on a Windows computer.';
    const stops = /Scene 2 would still be playing after 10 minutes.*The scenes after it won’t be/;
    const notes = () => document.querySelector('.sr-export')!.textContent!;

    it('says where it stops, and where to make a longer one, on a device that holds it in memory', () => {
      setup({ timeline: long() });
      expect(notes()).toMatch(stops);
      expect(notes()).toContain(ELSEWHERE);
      // Nothing in it goes on for ever.
      expect(notes()).not.toContain('loop');
      // The size is of what will be made.
      const made = estimateBytes(604, '720p') / 1_000_000;
      expect(notes()).toContain(`The file will be about ${Math.round(made)} MB.`);
      expect(screen.getByRole('button', { name: 'Export film' })).toHaveProperty('disabled', false);
    });

    it('says nothing where it’s written to the disk as it’s made', () => {
      setup({ timeline: long(), device: { toDisk: true } });
      expect(notes()).not.toMatch(/minutes/);
    });

    it.skipIf(longestFilm(app) > micros(600))(
      'sends the Windows app’s own learners to a browser, until a long one has been made in the app',
      () => {
        setup({ timeline: long(), device: app });
        expect(notes()).toMatch(stops);
        expect(notes()).toContain(
          'To make a film of up to 15 minutes, choose Save a copy in the Film menu. Then go to app.storystage.org in Chrome or Edge on this computer, and choose Open a copy.',
        );
        expect(notes()).not.toContain('the Windows app');
      },
    );

    const chromebook = { toDisk: true, computer: 'chromebook' } as const;
    const chromebookMakesLong = longestFilm(chromebook) > micros(600);

    it.skipIf(chromebookMakesLong)(
      'stops at 10 minutes on a Chromebook at any size, for now, and never sends it to a Chromebook',
      async () => {
        setup({ timeline: long(), device: chromebook });
        for (const size of ['720p', '1080p']) {
          await userEvent.click(screen.getByRole('radio', { name: size }));
          expect(notes()).toMatch(stops);
          expect(notes()).toContain(ELSEWHERE);
        }
      },
    );

    // For when its limit in `size.ts` is raised.
    it.runIf(chromebookMakesLong)('sends a Chromebook to 720p', async () => {
      setup({ timeline: long(), device: chromebook });
      expect(notes()).not.toMatch(/minutes/);
      await userEvent.click(screen.getByRole('radio', { name: '1080p' }));
      expect(notes()).toMatch(stops);
      expect(notes()).toContain('To export up to 15 minutes, choose 720p.');
    });

    it('stops one that never ends at 15 minutes, with nowhere longer to go', () => {
      const film: Timeline = { ...long(), length: micros(900), end: { kind: 'cap' } };
      setup({ timeline: film, device: { toDisk: true } });
      expect(notes()).toContain('Scene 3 would still be playing after 15 minutes');
      expect(notes()).toContain('look for a loop that never ends');
      expect(notes()).not.toMatch(/up to 15 minutes/);
      cleanup();
      // Nor on a device that stops at 10: somewhere else, it would only stop at 15.
      setup({ timeline: film });
      expect(notes()).toContain('Scene 2 would still be playing after 10 minutes');
      // The film stops in scene 2 here, but it's scene 3 that never ends.
      expect(notes()).toContain('If scene 3 should be shorter, look for a loop that never ends.');
      expect(notes()).not.toMatch(/up to 15 minutes/);
      cleanup();
      setup({ job: { kind: 'done', name: 'Kite', capped: true, limit: micros(900) } });
      expect(notes()).toContain('The film is longer than 15 minutes, so it stops there.');
    });
  });

  it('takes a game measured part-way to be as long as a film can be (S1, 30 Dec)', () => {
    const part: Timeline = { ...timeline(), lines: [], end: { kind: 'goesOn' } };
    const later =
      'Scene 2 may still be playing after 10 minutes. If it is, the film will stop there.';
    setup({ timeline: part, fourK: true });
    expect(screen.getByText(later)).toBeTruthy();
    cleanup();
    setup({ timeline: part, fourK: true, workingOut: true });
    expect(
      screen.getByText(
        'StoryStage is working out how long the film will be. Scene 2 may still be playing after 10 minutes. If it is, the film will stop there.',
      ),
    ).toBeTruthy();
    // What's said in the part not measured isn't known, so the captions are still offered.
    expect(screen.getByRole('switch', { name: /captions/i })).toBeTruthy();
    const about = () => screen.getByText(/^The file will be about/).textContent;
    const early = about();
    cleanup();
    setup({ timeline: { ...part, length: micros(600), end: { kind: 'cap' } }, fourK: true });
    expect(about()).toBe(early);
    cleanup();
    // Written to the disk, it may be 15 minutes long.
    setup({ timeline: part, device: { toDisk: true } });
    expect(screen.getByText(/^Scene 2 may still be playing after 15 minutes\./)).toBeTruthy();
    expect(about()).not.toBe(early);
    cleanup();
    // What's measured is over the limit already: it does stop there, and where is known.
    const [one, two] = part.scenes;
    const eleven = [
      { ...one!, start: micros(0), length: micros(660), own: micros(660) },
      { ...two!, start: micros(660), length: micros(30), own: micros(30) },
    ];
    setup({ timeline: { ...part, scenes: eleven, length: micros(690) } });
    expect(screen.getByText(/^Scene 1 would still be playing after 10 minutes/)).toBeTruthy();
  });

  it('refuses before it starts when a model may not leave the school, with the reasons', () => {
    setup({
      refusals: [
        'Owl may only be used for non-commercial work, so this film can be shown in school but not shared outside it.',
      ],
    });
    expect(screen.getByText(/Owl may only be used/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Export film' })).toHaveProperty('disabled', true);
  });

  it('shows the three steps, the bar and the time left, locks the choices, and can stop', async () => {
    const props = setup({
      job: { kind: 'running', step: 'credits', fraction: 0.6, secondsLeft: 90 },
    });
    expect(screen.getByText('Adding captions and credits').getAttribute('aria-current')).toBe(
      'step',
    );
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('60');
    expect(screen.getByText('About 2 minutes left')).toBeTruthy();
    expect(screen.getByRole('switch', { name: 'Title card' })).toHaveProperty('disabled', true);
    await userEvent.click(screen.getByRole('button', { name: 'Stop export' }));
    expect(props.onStop).toHaveBeenCalledOnce();
    await userEvent.click(screen.getByRole('button', { name: 'Keep working' }));
    expect(props.onOpenChange).toHaveBeenCalledWith(false);
  });

  it('says when the film is saved, and that a long film stops at 10 minutes', () => {
    setup({ job: { kind: 'done', name: 'The Lost Penguin', capped: true } });
    expect(screen.getByRole('status').textContent).toBe(
      'The Lost Penguin is saved, with its captions beside it.',
    );
    expect(screen.getByText(/stops there/)).toBeTruthy();
  });

  it('offers the browser version’s voices download before Export, not while exporting', () => {
    const offer = <p>Speak lines need their voices on this device.</p>;
    setup({ voices: offer });
    expect(screen.getByText('Speak lines need their voices on this device.')).toBeTruthy();
    cleanup();
    setup({
      voices: offer,
      job: { kind: 'running', step: 'frames', fraction: 0.2, secondsLeft: 60 },
    });
    expect(screen.queryByText('Speak lines need their voices on this device.')).toBeNull();
  });

  it('says how many speak lines are silent, with their captions', () => {
    setup({
      job: {
        kind: 'done',
        name: 'Kite',
        capped: false,
        sound: { voiced: 3, silent: 2, unencoded: false },
      },
    });
    expect(
      screen.getByText(/2 speak lines are silent, because their voices weren’t ready/),
    ).toBeTruthy();
  });

  it('says when this device can’t put sound into a film', () => {
    setup({
      job: {
        kind: 'done',
        name: 'Kite',
        capped: false,
        sound: { voiced: 3, silent: 0, unencoded: true },
      },
    });
    expect(
      screen.getByText(
        /This device can’t put sound into a film, so this film is silent\. Its captions are still there\. To make it with sound, choose Save a copy… in the Film menu, and export that copy on another computer\./,
      ),
    ).toBeTruthy();
    cleanup();
    // Music only: there are no captions to speak of, before or after.
    setup({
      canSound: false,
      job: {
        kind: 'done',
        name: 'Kite',
        capped: false,
        sound: { voiced: 0, silent: 0, unencoded: true },
        captions: false,
      },
    });
    expect(screen.getByText(/so this film is silent\. To make it with sound/)).toBeTruthy();
    expect(screen.queryByText(/will be silent/)).toBeNull();
  });

  describe('where the device can’t put sound into a film', () => {
    const lines = (...kinds: Parameters<typeof line>[0][]): Timeline => ({
      ...timeline(),
      lines: kinds.map(line),
    });
    const note = () => screen.queryByText(/will be silent/)?.textContent ?? null;

    it('says so before a film with speak lines is exported, and it can still be exported', () => {
      setup({ canSound: false });
      expect(note()).toBe(
        'This device can’t put sound into a film, so this film will be silent. Its captions will still be there. To make it with sound, choose Save a copy… in the Film menu, and export that copy on another computer.',
      );
      const start = screen.getByRole('button', { name: 'Export film' });
      expect(start).toHaveProperty('disabled', false);
    });

    it('leaves out the captions for a film with a sound and no words', () => {
      const knock = { scene: sceneId('s1'), sound: 'sn1', start: 0, duration: micros(1) };
      setup({
        canSound: false,
        timeline: { ...lines(), sounds: [knock] },
      });
      expect(note()).toMatch(/so this film will be silent\. To make it with sound/);
    });

    it('says nothing for a film with nothing to hear, or while it isn’t known', () => {
      setup({ canSound: false, timeline: lines('say', 'think') });
      expect(note()).toBeNull();
      cleanup();
      setup({ canSound: null });
      expect(note()).toBeNull();
      cleanup();
      setup({ canSound: true });
      expect(note()).toBeNull();
      cleanup();
      setup({ canSound: false, timeline: null });
      expect(note()).toBeNull();
    });
  });

  describe('a film with no captions', () => {
    const bare = { ...timeline(), lines: [] };

    it('has no choice about them', () => {
      setup({ timeline: bare });
      expect(screen.queryByRole('switch', { name: 'Captions on the picture' })).toBeNull();
      expect(screen.queryByText(/The captions are saved beside the film/)).toBeNull();
      cleanup();
      // A thought has a caption too.
      setup({ timeline: { ...bare, lines: [line('think')] } });
      expect(screen.getByRole('switch', { name: 'Captions on the picture' })).toBeTruthy();
      cleanup();
      setup({ timeline: null });
      expect(screen.getByRole('switch', { name: 'Captions on the picture' })).toBeTruthy();
    });

    it('is saved by itself, and the words say so', () => {
      setup({ job: { kind: 'done', name: 'Kite', capped: false, captions: false } });
      expect(screen.getByRole('status').textContent).toBe('Kite is saved.');
    });
  });

  it('says how many sounds couldn’t be played, and that they’re silent', () => {
    setup({
      job: {
        kind: 'done',
        name: 'The Owl',
        capped: false,
        sound: { voiced: 0, silent: 0, unencoded: false, unplayed: 2 },
      },
    });
    expect(
      screen.getByText(
        /2 sounds couldn’t be played on this device, so they’re silent in the film./,
      ),
    ).toBeTruthy();
  });

  it('says nothing of sound when every line is voiced', () => {
    setup({
      job: {
        kind: 'done',
        name: 'Kite',
        capped: false,
        sound: { voiced: 3, silent: 0, unencoded: false },
      },
    });
    expect(screen.queryByText(/silent/)).toBeNull();
  });

  it('shows Preparing the voices as the first step for a film with speak lines', () => {
    setup({
      job: { kind: 'running', step: 'voices', fraction: 0, secondsLeft: null },
    });
    const steps = screen.getAllByRole('listitem').map((li) => li.textContent);
    expect(steps.slice(0, 2)).toEqual(['Preparing the voices', 'Drawing every frame']);
  });

  it('offers to save again when the learner backed out of saving', async () => {
    const props = setup({ job: { kind: 'unsaved', name: 'The Lost Penguin' } });
    await userEvent.click(screen.getByRole('button', { name: 'Save it' }));
    expect(props.onSaveAgain).toHaveBeenCalledOnce();
  });

  it('in a browser that asks for a folder, says so before Export film is pressed', () => {
    const folder = /^When you press Export film, the browser asks where to save it\./;
    setup({ saveTo: 'folder' });
    const note = screen.getByText(folder).textContent ?? '';
    expect(note).toContain('Make a new folder for your films');
    expect(note).toContain(
      'Documents, Desktop or Downloads, but a folder inside one of them is fine',
    );
    // Read out with the button it's about.
    const button = screen.getByRole('button', { name: 'Export film' });
    const described = button.getAttribute('aria-describedby')!.split(' ');
    expect(described.map((id) => document.getElementById(id)?.textContent)).toContain(note);
    cleanup();
    setup();
    expect(screen.queryByText(folder)).toBeNull();
    cleanup();
    setup({
      saveTo: 'folder',
      job: { kind: 'running', step: 'frames', fraction: 0.1, secondsLeft: 90 },
    });
    expect(screen.queryByText(folder)).toBeNull();
    // Nor beside Try again, Save it or Save the captions: it names Export film, and was read before.
    for (const job of [
      { kind: 'failed', words: 'No room.' },
      { kind: 'unsaved', name: 'Kite' },
      { kind: 'done', name: 'Kite', capped: false, captionsLeft: true },
    ] as const) {
      cleanup();
      setup({ saveTo: 'folder', job });
      expect(screen.queryByText(folder)).toBeNull();
    }
    cleanup();
    setup({ saveTo: 'folder', job: { kind: 'done', name: 'Kite', capped: false } });
    expect(screen.getByText(folder)).toBeTruthy();
  });

  it('says to keep StoryStage in sight while a film is made, once, on every device', () => {
    // Held in memory, it may be lost with the page, so nothing's promised.
    const line = 'Keep StoryStage on the screen until your film is finished.';
    const waits =
      'Keep StoryStage where you can see it. If it’s hidden, your film may stop and wait until you come back.';
    const props = setup();
    cleanup();
    const { rerender } = render(<ExportDialog {...props} />);
    const show = (job: ExportDialogProps['job']) => rerender(<ExportDialog {...props} job={job} />);
    // There before the film starts, and empty: a screen reader says what's put in it.
    const place = document.querySelector('.sr-export-idle > [aria-live="polite"]')!;
    expect(place.textContent).toBe('');
    const running = { kind: 'running', step: 'frames', fraction: 0.1, secondsLeft: 90 } as const;
    show(running);
    expect(screen.getByText(line)).toBe(place);
    // Only the progress changes from then on, outside it.
    const watch = new MutationObserver(() => undefined);
    watch.observe(place, { childList: true, characterData: true, subtree: true });
    show({ ...running, fraction: 0.5, secondsLeft: 40 });
    expect(watch.takeRecords()).toEqual([]);
    watch.disconnect();
    show({ kind: 'done', name: 'Kite', capped: false });
    expect(screen.queryByText(line)).toBeNull();
    cleanup();
    setup({ job: running, device: { toDisk: true } });
    const saved = screen.getByText(/^Keep StoryStage open and the computer awake/);
    expect(screen.queryByText(line)).toBeNull();
    expect(screen.getByText(waits).compareDocumentPosition(saved)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });

  it('says to leave the place alone while a film is written there', () => {
    const running = { kind: 'running', step: 'frames', fraction: 0.1, secondsLeft: 90 } as const;
    const saved = /^Keep StoryStage open and the computer awake until the film is finished/;
    setup({ job: running, device: { toDisk: true } });
    expect(screen.getByText(saved).textContent).toContain('USB stick, leave it in');
    cleanup();
    setup({ job: running });
    expect(screen.queryByText(saved)).toBeNull();
  });

  it('says when a saved film’s captions aren’t, and saves those', async () => {
    const props = setup({
      job: { kind: 'done', name: 'Kite (2)', capped: false, captions: true, captionsLeft: true },
    });
    const { textContent } = screen.getByRole('alert');
    expect(textContent).toBe('Kite (2) is saved, but its caption files aren’t.');
    expect(screen.queryByText(/with its captions beside it/)).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Save the captions' }));
    expect(props.onSaveAgain).toHaveBeenCalledOnce();
    // Or another film.
    await userEvent.click(screen.getByRole('button', { name: 'Export film' }));
    expect(props.onExport).toHaveBeenCalledOnce();
  });

  it('gives how long the film is with the choices, for the room it needs', async () => {
    const props = setup();
    await userEvent.click(screen.getByRole('button', { name: 'Export film' }));
    // A minute, and the title card.
    expect(props.onExport).toHaveBeenCalledWith(expect.objectContaining({ titleCard: true }), 64);
  });

  it('offers Export film beside Save it, for a learner who changed the film', async () => {
    const props = setup({ job: { kind: 'unsaved', name: 'The Lost Penguin' } });
    await userEvent.click(screen.getByRole('button', { name: 'Export film' }));
    expect(props.onExport).toHaveBeenCalledOnce();
    expect(props.onSaveAgain).not.toHaveBeenCalled();
  });

  it('says why the film could not be saved, and offers to save it, not to make it again', async () => {
    const words = 'The film was made, but it could not be saved. Try saving it again.';
    const props = setup({ job: { kind: 'unsaved', name: 'The Lost Penguin', words } });
    expect(screen.getByRole('alert').textContent).toBe(words);
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Save it' }));
    expect(props.onSaveAgain).toHaveBeenCalledOnce();
    expect(props.onExport).not.toHaveBeenCalled();
  });

  it('says what went wrong, and offers to try again', () => {
    setup({ job: { kind: 'failed', words: 'This device can’t make video files.' } });
    expect(screen.getByRole('alert').textContent).toBe('This device can’t make video files.');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });

  it('lists the check\u2019s flags before export, and still lets the film go', () => {
    setup({
      check: {
        kind: 'ready',
        flags: [
          {
            frame: 'f1' as never,
            frameNumber: '1.1',
            id: 'a',
            words: 'Owl is missing',
            kept: false,
          },
          { frame: 'f1' as never, frameNumber: '1.1', id: 'b', words: 'Kept one', kept: true },
        ],
      },
    });
    expect(screen.getByText(/found one thing to look at. You can export anyway/)).toBeTruthy();
    expect(screen.getByText('Frame 1.1: Owl is missing')).toBeTruthy();
    expect(screen.queryByText('Frame 1.1: Kept one')).toBeNull();
    expect(screen.getByRole('button', { name: 'Export film' })).toHaveProperty('disabled', false);
  });

  it('says when it is checking the film first', () => {
    setup({ check: { kind: 'checking' } });
    expect(screen.getByText('Checking the film against its storyboard…')).toBeTruthy();
  });

  it('says when every frame matches', () => {
    setup({ check: { kind: 'ready', flags: [] } });
    expect(screen.getByText('Every frame matches its storyboard.')).toBeTruthy();
  });

  it("says when the check couldn't finish, can check again, and still lets the film go", async () => {
    const onCheck = vi.fn();
    setup({ check: { kind: 'failed' }, onCheck });
    expect(
      screen.getByText('The check couldn’t finish. You can export anyway, or check again.'),
    ).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Check again' }));
    expect(onCheck).toHaveBeenCalledOnce();
    expect(screen.getByRole('button', { name: 'Export film' })).toHaveProperty('disabled', false);
  });

  it('waits for the film to be measured before it can export', () => {
    setup({ timeline: null });
    expect(screen.getByRole('button', { name: 'Export film' })).toHaveProperty('disabled', true);
  });
});
