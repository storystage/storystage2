/**
 * The scene's music and background sounds, in the Sound view (`07-ux.md` section 7.7; decision
 * 0076, workplan 7.17 and 11.13): the timeline, a ruler in seconds over Speech, Music, Background
 * sound and Sound FX, with Zoom in, Zoom out and Fit, the playhead and its Time box; **Add music…**
 * and **Add background sound…**, which start a cue at the playhead; **Music in this scene** and
 * **Background sounds in this scene**, which choose a cue without the timeline; the chosen cue's
 * controls; and what an earlier scene carries on, with **Stop here** (`CarriedSound.tsx`).
 *
 * The ruler is the scene's last whole Rehearse run, and Speech and Sound FX are where its speak
 * lines and sounds played, each a bar that offers Go to the block. Before a run, the ruler is the
 * storyboard's planned length and says so.
 *
 * A bar drags to move its cue; the chosen bar has a handle at each end of the part it plays and a
 * corner for each fade, each a slider by keys. A drag is drawn as it goes and written as one step
 * when it's let go; Esc during one puts it back.
 *
 * The playhead follows Rehearse while it runs in this scene, kept in sight; while nothing runs, a
 * click on the ruler or the Time box moves it.
 */
import {
  mixOf,
  SOUND_LIMITS,
  SOUND_LINES,
  withSceneStop,
  type MusicCue,
  type Production,
  type SceneId,
  type SoundLine,
} from '@storystage/production';
import { Button } from '@storystage/ui';
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { Input, Label, NumberField } from 'react-aria-components';
import { sceneNumber, sceneSeconds } from '../storyboard/edits.ts';
import { words } from '../strings.ts';
import type { Studio } from '../studio.ts';
import type { NodeId } from '@storystage/ast';
import type { RehearsalState } from '../production/rehearsal.ts';
import type { SceneTiming, TimedSound } from '../production/runTiming.ts';
import { AddMusic } from './AddMusic.tsx';
import { CarriedSound, stopLabel } from './CarriedSound.tsx';
import { CueControls } from './CueControls.tsx';
import { ShelfDialog, type ShelfSource } from './ShelfDialog.tsx';
import type { FilmSounds } from './filmSounds.ts';
import {
  addCue,
  changeCue,
  clipOf,
  dragCue,
  heardMusic,
  LATEST_START,
  latestStop,
  musicOf,
  partOf,
  putStop,
  removeCue,
  shelfCueSound,
  soundOf,
  rulerStep,
  SHORTEST_CUE,
  tenth,
  toBackground,
  type CarriedCue,
  type CueChange,
  type CueSound,
  type ShelfLookup,
  type CueGrip,
  type HeardCue,
  type HeardMusic,
  type SceneLength,
} from './music.ts';
import type { SoundPlayer } from './player.ts';
import { secondsWords } from './TrimDialog.tsx';
import './sound.css';

/** Pixels a second at each zoom. */
const ZOOMS = [5, 10, 20, 40, 80, 160, 320];
/** The track heads' width, in px, beside the lanes. */
const HEAD = 128;
/** How far a pointer goes before a press on a bar is a drag. */
const DRAG_AFTER = 4;

/** Rehearse in this scene, for the playhead to follow: how it is, and where (seconds, each frame). */
export interface RehearseClock {
  readonly status: RehearsalState['status'];
  readonly time: () => number;
}

/** While Rehearse is starting, playing or paused, the playhead is its. */
const FOLLOWS: readonly RehearsalState['status'][] = ['starting', 'playing', 'paused'];

/** A drag under way: what's held, and the production and zoom when it began. */
interface Drag {
  readonly line: SoundLine;
  readonly grip: CueGrip | 'stop';
  /** The cue, or `STOP` for the line's stop. */
  readonly index: number;
  readonly x0: number;
  readonly px: number;
  readonly base: Production;
  moved: boolean;
  /** The last place it could be, which pointer-up writes before React has drawn it. */
  last: Draft | null;
}

/** What a drag shows until it's let go. */
interface Draft {
  readonly production: Production;
  readonly line: SoundLine;
  readonly index: number;
  readonly px: number;
}

/** In place of a cue's index: a line's stop. */
const STOP = -1;

/** A cue: its line, and its place there in start order. */
interface CuePlace {
  readonly line: SoundLine;
  readonly index: number;
}

export interface MusicProps {
  readonly studio: Studio;
  readonly scene: SceneId;
  readonly readOnly: boolean;
  readonly sounds: FilmSounds;
  readonly player: SoundPlayer;
  readonly onAnnounce: (text: string) => void;
  /** Go to scene `scene`: where a cue carried in from it is changed. */
  readonly onGoToScene?: ((scene: SceneId) => void) | undefined;
  /** Import a sound…, from either Add: added, it's placed on `line` at `start` in the same step. */
  readonly onImport: (line: SoundLine, start: number) => void;
  /** The scene's last whole Rehearse run, if it has had one. */
  readonly timing?: SceneTiming | null;
  /** Go to the block: Code, open at the block that played a speak line or a sound. */
  readonly onGoToBlock?: ((node: NodeId) => void) | undefined;
  /** Rehearse in this scene, if a run has been made: the playhead follows it while it runs. */
  readonly rehearse?: RehearseClock | null;
  /** Backstage's sound shelf, for music from it (spec 17 section 2b). */
  readonly shelf?: ShelfSource | undefined;
}

export function Music(props: MusicProps) {
  const { studio, scene, readOnly, sounds, player, onAnnounce, onGoToScene, onImport } = props;
  const { timing = null, onGoToBlock, rehearse = null, shelf } = props;
  const shelfSounds = shelf?.sounds;
  // A shelf sound by id: its name and length, for a cue that plays it.
  const lookup = useMemo<ShelfLookup>(() => {
    const byId = new Map((shelfSounds ?? []).map((s) => [s.id, s]));
    return (id) => byId.get(id);
  }, [shelfSounds]);
  const [fromShelf, setFromShelf] = useState<SoundLine | null>(null);
  const following = rehearse !== null && FOLLOWS.includes(rehearse.status);
  const time = following ? rehearse.time : null;
  const p = studio.production;
  const n = sceneNumber(p, scene);
  const length: SceneLength = timing
    ? { seconds: timing.timing.length, from: 'run' }
    : { seconds: sceneSeconds(p, scene), from: 'plan' };
  const [draft, setDraft] = useState<Draft | null>(null);
  // While a drag goes on, the timeline draws it; it's written when let go.
  const shown = draft?.production ?? p;
  const heard: Record<SoundLine, HeardMusic> = {
    music: heardMusic(shown, scene, length, 'music'),
    background: heardMusic(shown, scene, length, 'background'),
  };
  const [playhead, setPlayhead] = useState(0);
  const [chosen, setChosen] = useState<CuePlace | null>(null);
  // A speak line's or a sound's bar, chosen in this run's timing: it offers Go to the block. A
  // cue chosen, or another run, ends it.
  const played = timing?.timing.sounds ?? [];
  const [heardChosen, setHeardChosen] = useState<{ sounds: unknown; index: number } | null>(null);
  const heardIndex = chosen === null && heardChosen?.sounds === played ? heardChosen.index : null;
  const chosenSound = heardIndex !== null ? (played[heardIndex] ?? null) : null;
  const [adding, setAdding] = useState<SoundLine | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [zoom, setZoom] = useState<number | null>(null);
  const [width, setWidth] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const line = useRef<HTMLDivElement>(null);
  // The zoom when Rehearse began, so Fit doesn't rescale the timeline under the playhead.
  const [heldPx, setHeldPx] = useState<number | null>(null);
  // The production as the last change left it, for a run of keys before React draws.
  const latest = useRef(p);
  useEffect(() => {
    latest.current = p;
  });

  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const seen = new ResizeObserver(() => setWidth(el.clientWidth));
    seen.observe(el);
    setWidth(el.clientWidth);
    return () => seen.disconnect();
  }, []);

  // The timeline shows the playhead too, wherever it's put for music to come.
  const span = Math.max(heard.music.span, heard.background.span, playhead);
  const fit = width > HEAD ? (width - HEAD - 24) / span : 20;
  // A drag keeps the zoom it began with, so Fit doesn't move the timeline under it.
  const px = draft?.px ?? zoom ?? heldPx ?? Math.min(ZOOMS.at(-1)!, Math.max(ZOOMS[0]!, fit));
  const pxNow = useRef(px);
  useEffect(() => {
    pxNow.current = px;
  });

  useEffect(() => {
    setHeldPx(following ? pxNow.current : null);
  }, [following]);

  // Each frame while Rehearse runs: the line moves smoothly, the Time box by tenths, and the
  // timeline scrolls to keep it in sight. Its first step is before the paint, as the line is the
  // loop's from then.
  useLayoutEffect(() => {
    if (!time) return;
    let frame = 0;
    const step = () => {
      const t = Math.max(0, time());
      const x = HEAD + t * pxNow.current;
      if (line.current) line.current.style.left = `${x}px`;
      const scroller = box.current;
      if (
        scroller &&
        (x < scroller.scrollLeft + HEAD || x > scroller.scrollLeft + scroller.clientWidth - 24)
      )
        scroller.scrollLeft = Math.max(0, x - HEAD - 24);
      setPlayhead(tenth(t));
      frame = requestAnimationFrame(step);
    };
    step();
    return () => cancelAnimationFrame(frame);
  }, [time]);
  const at: CuePlace | null = draft && draft.index !== STOP ? draft : chosen;
  const isAt = (line: SoundLine, index: number) => at?.line === line && at.index === index;
  const cue = at ? (musicOf(shown, scene, at.line)[at.index] ?? null) : null;

  const nameOf = (c: MusicCue) => soundOf(p, c, lookup)?.label ?? words.t('sound.missing');
  // A shelf sound's file is read when it's first played; one the shelf hasn't got is missing.
  const missing = (c: MusicCue) => {
    const clip = clipOf(p, c);
    return clip ? !sounds.bytes(clip) : !lookup(c.sound);
  };

  const refuse = (message: string) => {
    setRefusal(message);
    onAnnounce(message);
  };

  /** A change to a cue, one step; a key joins a run of them, named where it stopped. */
  const apply = (line: SoundLine, label: string, result: CueChange, key?: string) => {
    if (!result.ok) {
      if (result.reason === 'taken')
        refuse(words.t(`sound.${line}.taken`, { time: secondsWords(result.at) }));
      else if (result.reason === 'full')
        refuse(words.t(`sound.${line}.full`, { n: String(SOUND_LIMITS.cues) }));
      return false;
    }
    setRefusal(null);
    latest.current = result.production;
    studio.commit(label, result.production, key, key ? 'last' : 'first');
    setChosen({ line, index: result.index });
    if (!key) onAnnounce(label);
    return true;
  };

  const change = (
    { line, index }: CuePlace,
    patch: Partial<Omit<MusicCue, 'sound'>>,
    label: string,
    key?: string,
  ) => apply(line, label, changeCue(latest.current, scene, index, patch, lookup, line), key);

  const add = (line: SoundLine, clip: CueSound) => {
    const label = words.t(`sound.step.add.${line}`, { name: clip.label });
    if (apply(line, label, addCue(latest.current, scene, clip, playhead, line))) {
      setAdding(null);
      setFromShelf(null);
    }
  };

  /** A change to a line's stop, one step, as a cue's are. */
  const setStop = (label: string, next: Production, key?: string) => {
    setRefusal(null);
    latest.current = next;
    studio.commit(label, next, key, key ? 'last' : 'first');
    if (!key) onAnnounce(label);
  };

  const remove = ({ line, index }: CuePlace) => {
    const c = musicOf(latest.current, scene, line)[index];
    if (!c) return;
    const label = words.t(`sound.step.remove.${line}`, { name: nameOf(c) });
    latest.current = removeCue(latest.current, scene, index, line);
    studio.commit(label, latest.current);
    setChosen(null);
    onAnnounce(label);
  };

  const onBarKey = (e: KeyboardEvent<HTMLButtonElement>, line: SoundLine, h: HeardCue) => {
    if (readOnly) return;
    const now = musicOf(latest.current, scene, line)[h.index] ?? h.cue;
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      remove({ line, index: h.index });
      return;
    }
    const step = e.shiftKey ? 1 : 0.1;
    const moves: Record<string, number> = {
      ArrowLeft: now.start - step,
      ArrowRight: now.start + step,
      Home: 0,
    };
    if (!(e.key in moves)) return;
    e.preventDefault();
    let at = tenth(Math.max(0, moves[e.key]!));
    // An arrow steps over another cue's start, so a bar can pass it.
    const others = new Set(
      musicOf(latest.current, scene, line)
        .filter((_, i) => i !== h.index)
        .map((c) => c.start),
    );
    const dir = Math.sign(at - now.start);
    if (e.key !== 'Home') while (others.has(at) && at > 0) at = tenth(at + dir * step);
    at = Math.max(0, at);
    if (at === now.start) return;
    const label = words.t('sound.step.moveCue', { name: nameOf(now), time: secondsWords(at) });
    const moved = changeCue(latest.current, scene, h.index, { start: at }, lookup, line);
    if (apply(line, label, moved, 'cue:bar')) {
      onAnnounce(label);
      // Past another cue, its bar is another in start order: focus follows it.
      if (moved.ok && moved.index !== h.index)
        refocus.current = `[data-track="${line}"] .sd-cue[data-index="${moved.index}"]`;
    }
  };
  /** A handle's or a corner's keys: Left and Right 0.1 s, with Shift 1 s, Home and End as far as it goes. */
  const onGripKey = (
    e: KeyboardEvent<HTMLElement>,
    line: SoundLine,
    grip: CueGrip,
    index: number,
  ) => {
    if (readOnly) return;
    const by = gripKeyMove(e);
    if (by === null) return;
    e.preventDefault();
    const result = dragCue(latest.current, scene, index, grip, by, lookup, line);
    if (!result.ok) {
      apply(line, '', result);
      return;
    }
    const after = musicOf(result.production, scene, line)[result.index]!;
    const before = musicOf(latest.current, scene, line)[index];
    if (before && sameCue(before, after)) return;
    const label = gripLabel(grip, after, nameOf(after), n);
    if (apply(line, label, result, `grip:${grip}`)) {
      onAnnounce(label);
      if (result.index !== index)
        refocus.current = `[data-track="${line}"] [data-for="${result.index}"][data-grip="${grip}"]`;
    }
  };

  /** The production with `line`'s stop at `at`, kept to where it can be, and its step's name. */
  const stopAt = (base: Production, line: SoundLine, at: number) => {
    const production = putStop(base, scene, length, line, { at });
    const carried = heardMusic(production, scene, length, line).carried;
    return {
      production,
      at: carried?.stop?.at ?? null,
      label: stopLabel('at', carried ? nameOf(carried.cue) : '', carried?.stop?.at ?? 0),
    };
  };
  const removeStop = (line: SoundLine) => {
    const { carried } = heard[line];
    setStop(
      carried?.stop
        ? words.t('sound.step.removeStop', { name: nameOf(carried.cue) })
        : words.t('sound.step.removeIdleStop'),
      withSceneStop(latest.current, scene, line, null),
    );
  };
  /** The stop mark's keys, as a handle's. */
  const onStopKey = (e: KeyboardEvent<HTMLElement>, line: SoundLine) => {
    if (readOnly) return;
    const by = gripKeyMove(e);
    const now = heardMusic(latest.current, scene, length, line).carried?.stop;
    if (by === null || !now) return;
    e.preventDefault();
    const moved = stopAt(latest.current, line, heardStop(now.at, line) + by);
    if (moved.at === now.at) return;
    setStop(moved.label, moved.production, 'stop:mark');
    onAnnounce(moved.label);
  };
  /** Where a line's stop is heard: at a run's end at the latest. */
  const heardStop = (at: number, line: SoundLine) =>
    Math.min(at, latestStop(latest.current, scene, length, line));

  // What to focus once it's drawn, after a change put its cue in another place. While that's under
  // way, leaving the old place doesn't end its run of keys.
  const refocus = useRef<string | null>(null);
  useEffect(() => {
    if (refocus.current === null) return;
    box.current?.querySelector<HTMLElement>(refocus.current)?.focus();
    refocus.current = null;
  });

  // A drag, by the bar or a handle or a corner.
  const drag = useRef<Drag | null>(null);
  // A bar let go after a drag is clicked too; that click doesn't choose again.
  const dragged = useRef(false);
  const startDrag = (
    e: PointerEvent<HTMLElement>,
    line: SoundLine,
    grip: CueGrip | 'stop',
    index: number,
  ) => {
    dragged.current = false;
    if (readOnly || e.button !== 0) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    drag.current = {
      line,
      grip,
      index,
      x0: e.clientX,
      px,
      base: latest.current,
      moved: false,
      last: null,
    };
  };
  const moveDrag = (e: PointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x0;
    if (!d.moved && Math.abs(dx) < DRAG_AFTER) return;
    d.moved = true;
    const { line } = d;
    if (d.grip === 'stop') {
      const stop = heardMusic(d.base, scene, length, line).carried?.stop;
      if (!stop) return;
      const { production } = stopAt(d.base, line, heardStop(stop.at, line) + dx / d.px);
      d.last = { production, line, index: STOP, px: d.px };
    } else {
      const result = dragCue(d.base, scene, d.index, d.grip, dx / d.px, lookup, line);
      // Onto another cue's start, the drag stays where it last could be.
      if (!result.ok) return;
      d.last = { production: result.production, line, index: result.index, px: d.px };
    }
    setDraft(d.last);
  };
  const endDrag = (e: PointerEvent<HTMLElement>) => {
    const d = drag.current;
    drag.current = null;
    if (e.currentTarget.hasPointerCapture?.(e.pointerId))
      e.currentTarget.releasePointerCapture(e.pointerId);
    if (!d?.moved) return;
    if (d.grip === 'move') dragged.current = true;
    setDraft(null);
    const draft = d.last;
    if (!draft) return;
    const { line } = d;
    if (d.grip === 'stop') {
      const [from, to] = [d.base, draft.production].map(
        (x) => heardMusic(x, scene, length, line).carried,
      );
      if (to?.stop && to.stop.at !== from?.stop?.at)
        setStop(stopLabel('at', nameOf(to.cue), to.stop.at), draft.production);
      return;
    }
    const before = musicOf(d.base, scene, line)[d.index];
    const after = musicOf(draft.production, scene, line)[draft.index]!;
    if (before && sameCue(before, after)) return;
    apply(line, gripLabel(d.grip, after, nameOf(after), n), { ok: true, ...draft });
  };
  const cancelDrag = () => {
    drag.current = null;
    setDraft(null);
  };
  // Esc during a drag puts it back.
  const dragging = draft !== null;
  useEffect(() => {
    if (!dragging) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      cancelDrag();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [dragging]);

  const onRuler = (e: MouseEvent<HTMLDivElement>) => {
    if (following) return;
    const r = e.currentTarget.getBoundingClientRect();
    setPlayhead(tenth(Math.min(span, Math.max(0, (e.clientX - r.left) / px))));
  };

  const zoomBy = (dir: 1 | -1) => {
    const next =
      dir > 0 ? ZOOMS.find((z) => z > px + 1e-6) : [...ZOOMS].reverse().find((z) => z < px - 1e-6);
    if (next !== undefined) setZoom(next);
  };

  const lane = span * px + 24;
  const step = rulerStep(px);
  const ticks: number[] = [];
  for (let t = 0; t <= span + 1e-9; t += step) ticks.push(t);
  const mix = mixOf(p);
  const widthOf = (h: HeardCue) => Math.max(24, (h.end - h.start) * px);
  const percent = (v: number) => `${Math.round(v * 100)}%`;
  const carriedName = (c: CarriedCue) => nameOf(c.cue);
  const carriedWords = (c: CarriedCue) =>
    words.t('sound.cue.carried', {
      name: carriedName(c),
      n: String(sceneNumber(p, c.scene)),
    });
  // A run of keys on a bar or a handle is one step until focus leaves it for anything else.
  const sealUnlessFollowing = () => {
    if (refocus.current === null) studio.seal();
  };
  const cuesOn = (line: SoundLine) => musicOf(shown, scene, line);

  return (
    <section className="sd-music" aria-labelledby="sd-timeline-title">
      <h3 className="sd-heading" id="sd-timeline-title">
        {words.t('sound.timeline.title', { n: String(n) })}
      </h3>
      <p className="sd-note">
        {words.plural(
          length.from === 'run' ? 'sound.timeline.run' : 'sound.timeline.plan',
          tenth(length.seconds),
        )}
      </p>
      {timing?.changed && <p className="sd-note">{words.t('sound.timeline.changed')}</p>}
      <div className="sd-tl-tools">
        <Button
          variant="quiet"
          icon="zoom_out"
          isDisabled={px <= ZOOMS[0]!}
          onPress={() => zoomBy(-1)}
        >
          {words.t('sound.zoom.out')}
        </Button>
        <Button
          variant="quiet"
          icon="zoom_in"
          isDisabled={px >= ZOOMS.at(-1)!}
          onPress={() => zoomBy(1)}
        >
          {words.t('sound.zoom.in')}
        </Button>
        <Button
          variant="quiet"
          icon="fullscreen"
          isDisabled={zoom === null}
          onPress={() => setZoom(null)}
        >
          {words.t('sound.zoom.fit')}
        </Button>
        <NumberField
          className="pr-number sd-seconds sd-time"
          value={playhead}
          isReadOnly={following}
          minValue={0}
          maxValue={LATEST_START}
          step={0.1}
          formatOptions={{ maximumFractionDigits: 1 }}
          onChange={(t) => {
            if (Number.isFinite(t)) setPlayhead(tenth(Math.min(LATEST_START, Math.max(0, t))));
          }}
        >
          <Label className="pr-number-label">{words.t('sound.time')}</Label>
          <Input className="ss-input pr-number-input" />
        </NumberField>
        {!readOnly &&
          SOUND_LINES.map((line) => (
            <Button
              key={line}
              variant="secondary"
              icon="music_note"
              onPress={() => {
                setRefusal(null);
                setAdding(line);
              }}
            >
              {words.t(`sound.${line}.add`)}
            </Button>
          ))}
      </div>
      {refusal !== null && <p className="sd-refusal">{refusal}</p>}
      <div className="sd-tl-scroll" ref={box}>
        <div className="sd-tl-body" style={{ width: HEAD + lane }}>
          <div className="sd-tl-row sd-tl-ruler-row">
            <div className="sd-tl-head" />
            {/* A click moves the playhead, while Rehearse isn't running; the Time box is the same by keyboard. */}
            <div className="sd-ruler" aria-hidden="true" style={{ width: lane }} onClick={onRuler}>
              {ticks.map((t) => (
                <span key={t} className="sd-tick" style={{ left: t * px }}>
                  {words.t('sound.timeline.tick', { n: String(t) })}
                </span>
              ))}
              <span className="sd-scene-end" style={{ left: length.seconds * px }} />
            </div>
          </div>
          {(['speech', ...SOUND_LINES, 'effects'] as const).map((track) => {
            const name = words.t(`sound.track.${track}`);
            return (
              <div key={track} className="sd-tl-row" data-track={track}>
                <div className="sd-tl-head">
                  <span className="sd-name">{name}</span>
                  <span className="sd-length">
                    {/* A background sound's volume is on top of Sound FX's. */}
                    {percent(mix[track === 'background' ? 'effects' : track])}
                  </span>
                </div>
                {track === 'speech' || track === 'effects' ? (
                  <HeardTrack
                    name={name}
                    width={lane}
                    px={px}
                    timed={timing !== null}
                    sounds={played}
                    kind={track === 'speech' ? 'speech' : 'sound'}
                    chosen={heardIndex}
                    nameOf={(s) => heardName(p, s, lookup)}
                    onChoose={(i) => {
                      setChosen(null);
                      setHeardChosen({ sounds: played, index: i });
                    }}
                  />
                ) : (
                  <ul className="sd-tl-lane sd-tl-music" aria-label={name} style={{ width: lane }}>
                    {heard[track].carried && (
                      <CarriedBar
                        carried={heard[track].carried}
                        name={carriedWords(heard[track].carried)}
                        px={px}
                      >
                        {heard[track].carried.stop && !readOnly && (
                          <div
                            className="sd-grip"
                            role="slider"
                            tabIndex={0}
                            data-grip="stop"
                            aria-label={words.t('sound.stopHere.mark', {
                              name: carriedName(heard[track].carried),
                            })}
                            aria-orientation="horizontal"
                            aria-valuemin={0}
                            aria-valuemax={latestStop(shown, scene, length, track)}
                            aria-valuenow={tenth(heard[track].carried.end)}
                            aria-valuetext={secondsWords(tenth(heard[track].carried.end))}
                            style={{ left: heard[track].carried.end * px }}
                            onKeyDown={(e) => onStopKey(e, track)}
                            onBlur={sealUnlessFollowing}
                            onPointerDown={(e) => startDrag(e, track, 'stop', STOP)}
                            onPointerMove={moveDrag}
                            onPointerUp={endDrag}
                            onPointerCancel={cancelDrag}
                          />
                        )}
                      </CarriedBar>
                    )}
                    {heard[track].cues.map((h) => (
                      <li
                        key={h.index}
                        className="sd-cue-slot"
                        data-dragging={
                          (draft?.line === track && draft.index === h.index) || undefined
                        }
                        style={{ left: h.start * px, width: widthOf(h) }}
                      >
                        <button
                          type="button"
                          className="sd-cue"
                          aria-pressed={isAt(track, h.index)}
                          data-index={h.index}
                          data-past={h.past || undefined}
                          data-missing={missing(h.cue) || undefined}
                          aria-label={barWords(
                            h,
                            nameOf(h.cue),
                            missing(h.cue) && clipOf(p, h.cue) !== null,
                          )}
                          onClick={() => {
                            if (dragged.current) dragged.current = false;
                            else setChosen({ line: track, index: h.index });
                          }}
                          onKeyDown={(e) => onBarKey(e, track, h)}
                          onPointerDown={(e) => startDrag(e, track, 'move', h.index)}
                          onPointerMove={moveDrag}
                          onPointerUp={endDrag}
                          onPointerCancel={cancelDrag}
                          onBlur={sealUnlessFollowing}
                        >
                          <Envelope
                            cue={h}
                            before={
                              h.index === 0
                                ? heard[track].carried?.cue
                                : heard[track].cues[h.index - 1]?.cue
                            }
                            px={px}
                          />
                          <span className="sd-cue-name" aria-hidden="true">
                            {nameOf(h.cue)}
                            {missing(h.cue) && clipOf(p, h.cue)
                              ? ` · ${words.t('sound.missing')}`
                              : ''}
                          </span>
                        </button>
                        {isAt(track, h.index) &&
                          !readOnly &&
                          gripsOf(h, widthOf(h), px, soundOf(shown, h.cue, lookup)).map((g) => (
                            <div
                              key={g.grip}
                              className="sd-grip"
                              role="slider"
                              tabIndex={0}
                              data-grip={g.grip}
                              data-for={h.index}
                              aria-label={words.t(`sound.cue.${g.grip}`)}
                              aria-orientation="horizontal"
                              aria-valuemin={g.min}
                              aria-valuemax={g.max}
                              aria-valuenow={tenth(g.value)}
                              aria-valuetext={secondsWords(tenth(g.value))}
                              style={{ left: g.left }}
                              onKeyDown={(e) => onGripKey(e, track, g.grip, h.index)}
                              onBlur={sealUnlessFollowing}
                              onPointerDown={(e) => startDrag(e, track, g.grip, h.index)}
                              onPointerMove={moveDrag}
                              onPointerUp={endDrag}
                              onPointerCancel={cancelDrag}
                            />
                          ))}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
          <div
            ref={line}
            className="sd-playhead"
            aria-hidden="true"
            // While Rehearse runs, the frame loop places it, to the frame.
            style={following ? undefined : { left: HEAD + playhead * px }}
          />
        </div>
      </div>
      {chosenSound && (
        <div className="sd-heard-chosen">
          <p>{heardWords(chosenSound, heardName(p, chosenSound, lookup))}</p>
          {onGoToBlock && (
            <Button
              variant="secondary"
              icon="arrow_forward"
              onPress={() => onGoToBlock(chosenSound.node)}
            >
              {words.t('sound.goToBlock')}
            </Button>
          )}
        </div>
      )}
      {SOUND_LINES.map((line) => {
        const { carried } = heard[line];
        return (
          <CarriedSound
            key={line}
            line={line}
            heard={heard[line]}
            latest={latestStop(shown, scene, length, line)}
            name={carried ? carriedName(carried) : ''}
            from={carried ? sceneNumber(p, carried.scene) : 0}
            readOnly={readOnly}
            onStop={() => {
              const stopped = stopAt(latest.current, line, playhead);
              setStop(stopped.label, stopped.production);
            }}
            onChange={(patch, label, key) =>
              setStop(label, putStop(latest.current, scene, length, line, patch), key)
            }
            onSeal={() => studio.seal()}
            onRemove={() => removeStop(line)}
            onGoToScene={carried && onGoToScene ? () => onGoToScene(carried.scene) : undefined}
          />
        );
      })}
      <div className="sd-cue-lists">
        {SOUND_LINES.map((line) => (
          <div key={line}>
            <h4 className="sd-subheading" id={`sd-${line}-list-title`}>
              {words.t(`sound.${line}.list`)}
            </h4>
            {cuesOn(line).length === 0 ? (
              <p className="sd-note">{words.t(`sound.${line}.none`)}</p>
            ) : (
              <ul className="sd-list sd-music-list" aria-labelledby={`sd-${line}-list-title`}>
                {cuesOn(line).map((c, i) => (
                  <li key={i}>
                    <button
                      type="button"
                      className="sd-music-item"
                      aria-pressed={isAt(line, i)}
                      onClick={() => setChosen({ line, index: i })}
                    >
                      {words.t('sound.music.item', {
                        name: nameOf(c),
                        time: secondsWords(c.start),
                      })}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </div>
      {cue && at && (
        <CueControls
          key={`${at.line}${at.index}`}
          line={at.line}
          cue={cue}
          name={nameOf(cue)}
          scene={n}
          clip={soundOf(p, cue, lookup)}
          readOnly={readOnly}
          onChange={(patch, label, key) => change(at, patch, label, key)}
          onSeal={() => studio.seal()}
          onRemove={() => remove(at)}
          onToBackground={
            at.line === 'music'
              ? () =>
                  apply(
                    'background',
                    words.t('sound.step.toBackground', { name: nameOf(cue) }),
                    toBackground(latest.current, scene, at.index),
                  )
              : undefined
          }
        />
      )}
      {adding && (
        <AddMusic
          line={adding}
          clips={p.manifest.sounds ?? []}
          sounds={sounds}
          player={player}
          start={playhead}
          full={cuesOn(adding).length >= SOUND_LIMITS.cues}
          refusal={refusal}
          onAdd={(clip) => add(adding, clip)}
          onImport={() => {
            setAdding(null);
            onImport(adding, playhead);
          }}
          {...(shelfSounds && shelfSounds.length > 0
            ? {
                onShelf: () => {
                  setAdding(null);
                  setFromShelf(adding);
                },
              }
            : {})}
          onClose={() => setAdding(null)}
        />
      )}
      {fromShelf && shelf && (
        <ShelfDialog
          sounds={shelf.sounds}
          bytes={shelf.bytes}
          player={player}
          choose={words.t('sound.music.addOne')}
          chooseNamed={(name) => words.t('sound.music.addNamed', { name })}
          refusal={
            cuesOn(fromShelf).length >= SOUND_LIMITS.cues
              ? words.t(`sound.${fromShelf}.fullAdd`)
              : refusal
          }
          onChoose={(s) => add(fromShelf, shelfCueSound(s))}
          onClose={() => setFromShelf(null)}
        />
      )}
    </section>
  );
}

/** How far a key moves a handle: 0.1 s, with Shift 1 s, or as far as it goes; `null` for others. */
function gripKeyMove(e: KeyboardEvent): number | null {
  const step = e.shiftKey ? 1 : 0.1;
  const moves: Record<string, number> = {
    ArrowLeft: -step,
    ArrowRight: step,
    Home: -LATEST_START,
    End: LATEST_START,
  };
  return moves[e.key] ?? null;
}

/** A cue carried on from an earlier scene: outlined, with its fade into a stop, and its mark. */
function CarriedBar(props: {
  readonly carried: CarriedCue;
  readonly name: string;
  readonly px: number;
  readonly children: ReactNode;
}) {
  const { carried: c, name, px, children } = props;
  const width = c.stop ? c.end * px : Math.max(8, c.end * px);
  return (
    <li className="sd-carried-slot">
      <span className="sd-cue-carried" data-stops={c.stop !== null || undefined} style={{ width }}>
        {c.fadeOut && (
          <svg
            className="sd-envelope"
            aria-hidden="true"
            focusable="false"
            viewBox={`0 0 ${Math.max(1, width)} 100`}
            preserveAspectRatio="none"
          >
            <polygon
              className="sd-envelope-fill"
              points={`${c.fadeOut[0] * px},20 ${width},100 ${c.fadeOut[0] * px},100`}
            />
          </svg>
        )}
        <span className="sd-cue-name">{name}</span>
      </span>
      {children}
    </li>
  );
}

/** Where the chosen bar's handles and corners are, and the times each can say. */
function gripsOf(h: HeardCue, width: number, px: number, clip: CueSound | null) {
  const c = h.cue;
  const part = partOf(c);
  const x = (seconds: number) => Math.min(width, Math.max(0, seconds * px));
  const all: {
    grip: Exclude<CueGrip, 'move'>;
    left: number;
    value: number;
    min: number;
    max: number;
  }[] = [
    { grip: 'from', left: 0, value: c.from, min: 0, max: tenth(c.to - SHORTEST_CUE) },
    {
      grip: 'to',
      left: x(part),
      value: c.to,
      min: tenth(c.from + SHORTEST_CUE),
      max: clip ? tenth(clip.trim.end - clip.trim.start) : c.to,
    },
    { grip: 'fadeIn', left: x(c.fadeIn), value: c.fadeIn, min: 0, max: tenth(part) },
  ];
  // The fade out's corner, wherever it's heard: as the cue ends by itself, or where the scene stops
  // it (the owner's choice, 27 Nov). A drag moves it by how far it goes, so only its place moves.
  // With no fade yet it sits at the cue's own end, where one starts from.
  if (h.fadeOut || h.until === 'own')
    all.push({
      grip: 'fadeOut',
      left: h.fadeOut ? x(h.fadeOut[0] - h.start) : x(part - c.fadeOut),
      value: c.fadeOut,
      min: 0,
      max: tenth(part),
    });
  return all;
}

/** Whether two cues play the same part at the same time, as loud and faded the same way. */
const sameCue = (a: MusicCue, b: MusicCue) =>
  a.start === b.start &&
  a.from === b.from &&
  a.to === b.to &&
  a.fadeIn === b.fadeIn &&
  a.fadeOut === b.fadeOut;

/** A drag's step, named for what it changed. */
function gripLabel(grip: CueGrip, cue: MusicCue, name: string, scene: number): string {
  switch (grip) {
    case 'move':
      return words.t('sound.step.moveCue', { name, time: secondsWords(cue.start) });
    case 'from':
    case 'to':
      return words.t('sound.step.trimCue', { name, n: String(scene) });
    case 'fadeIn':
      return words.t('sound.step.fadeIn', { name, time: secondsWords(cue.fadeIn) });
    case 'fadeOut':
      return words.t('sound.step.fadeOut', { name, time: secondsWords(cue.fadeOut) });
  }
}

/** A bar's name: the sound, when it's heard, and what it does. */
/** A speak line by its words; a sound by its name, from the film, the shelf or its own id. */
function heardName(p: Production, s: TimedSound, shelf: ShelfLookup): string {
  if (s.kind === 'speech') return words.t('sound.heard.line', { text: s.text ?? '' });
  if (s.missing) return words.t('sound.missing');
  const clip = p.manifest.sounds?.find((c) => c.id === s.ref);
  if (clip) return clip.label;
  return shelf(s.ref ?? '')?.displayName ?? (s.ref ?? '').split('/').at(-1)!.replaceAll('-', ' ');
}

/** A speak line's or sound's bar, said: what it is and when it played. */
function heardWords(s: TimedSound, name: string): string {
  return s.length > 0
    ? words.t('sound.heard.bar', {
        name,
        start: String(tenth(s.start)),
        end: String(tenth(s.start + s.length)),
      })
    : words.t('sound.heard.at', { name, start: String(tenth(s.start)) });
}

/** Speech or Sound FX: a bar for each that played in the last whole run, to choose. */
function HeardTrack(props: {
  readonly name: string;
  readonly width: number;
  readonly px: number;
  readonly timed: boolean;
  readonly sounds: readonly TimedSound[];
  readonly kind: TimedSound['kind'];
  readonly chosen: number | null;
  readonly nameOf: (s: TimedSound) => string;
  readonly onChoose: (index: number) => void;
}) {
  const { name, width, px, timed, sounds, kind, chosen, nameOf, onChoose } = props;
  const here = sounds.flatMap((s, index) => (s.kind === kind ? [{ s, index }] : []));
  if (!timed || here.length === 0)
    return (
      <div className="sd-tl-lane" style={{ width }}>
        <p className="sd-note sd-tl-untimed">
          {words.t(timed ? 'sound.timeline.noneRun' : 'sound.timeline.untimed')}
        </p>
      </div>
    );
  return (
    <ul className="sd-tl-lane sd-tl-heard" aria-label={name} style={{ width }}>
      {here.map(({ s, index }) => (
        <li
          key={index}
          className="sd-heard-slot"
          style={{ left: s.start * px, width: Math.max(8, s.length * px) }}
        >
          <button
            type="button"
            className="sd-heard"
            aria-pressed={chosen === index}
            data-missing={s.missing || undefined}
            aria-label={heardWords(s, nameOf(s))}
            onClick={() => onChoose(index)}
          >
            <span className="sd-cue-name" aria-hidden="true">
              {nameOf(s)}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function barWords(h: HeardCue, name: string, missing: boolean): string {
  const parts = [
    words.t('sound.cue.bar', {
      name,
      start: String(tenth(h.start)),
      end: String(tenth(h.end)),
    }),
  ];
  if (h.cue.loop) parts.push(words.t('sound.cue.loops'));
  if (h.fadeIn) parts.push(words.t('sound.cue.fadesIn'));
  if (h.fadeOut) parts.push(words.t('sound.cue.fadesOut'));
  if (h.crossfade) parts.push(words.t('sound.cue.crossfades'));
  if (h.cue.carriesOn) parts.push(words.t('sound.cue.carriesOn'));
  if (missing) parts.push(words.t('sound.missing'));
  if (h.past) parts.push(words.t('sound.cue.past'));
  return parts.join(', ');
}

/**
 * A cue's loudness drawn on its bar: ramps for its fades and the crossfade, and a mark where each
 * loop starts again. Shapes, never colour alone; for sighted learners, as the bar's name says it.
 */
function Envelope({
  cue: h,
  before,
  px,
}: {
  cue: HeardCue;
  /** The cue it comes in under: the one before it, or the one carried in. */
  before: MusicCue | undefined;
  px: number;
}) {
  const w = Math.max(1, (h.end - h.start) * px);
  const x = (t: number) => (t - h.start) * px;
  const height = (cue: MusicCue) => 100 - Math.max(0.15, cue.volume) * 80;
  const top = height(h.cue);
  // It comes in by its own fade in, or under the cue before as they crossfade: the later of the two.
  const up = Math.max(h.fadeIn?.[1] ?? h.start, h.crossfadeIn?.[1] ?? h.start);
  const points: [number, number][] = [[0, up > h.start ? 100 : top]];
  if (up > h.start) points.push([x(up), top]);
  const down = h.fadeOut ?? h.crossfade;
  if (down) points.push([x(down[0]), top], [x(down[1]), 100]);
  else points.push([w, top]);
  points.push([w, 100], [0, 100]);
  return (
    <svg
      className="sd-envelope"
      aria-hidden="true"
      focusable="false"
      viewBox={`0 0 ${w} 100`}
      preserveAspectRatio="none"
    >
      <polygon
        className="sd-envelope-fill"
        points={points.map(([a, b]) => `${a},${b}`).join(' ')}
      />
      {/*
       * The crossfade, drawn on the cue coming in, which is drawn over the one going out: a
       * dashed line for the cue before fading out under its rise, from that cue's own volume
       * (07-ux 7.7; S3's #716 and its review of #727).
       */}
      {h.crossfadeIn && (
        <line
          className="sd-envelope-cross"
          x1={x(h.crossfadeIn[0])}
          y1={before ? height(before) : top}
          x2={x(h.crossfadeIn[1])}
          y2={100}
        />
      )}
      {h.loops.map((t) => (
        <line key={t} className="sd-envelope-loop" x1={x(t)} y1={0} x2={x(t)} y2={100} />
      ))}
    </svg>
  );
}
