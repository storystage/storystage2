/**
 * What a film with a scene that waits for the viewer has done so far, live (spec 08 section 2; the
 * owner's choice of 25 Dec 2026). Measuring can't know how long the viewer takes or where a click
 * leads, so in such a film the rough cut follows the run on the stage: its scenes, lines, sounds
 * and blocks, on the live clock. The bar stays the measured film's: it holds at the end of a
 * scene that's waiting, and goes to the next scene the run plays. Pure, apart from what it's told.
 */
import type { NodeId } from '@storystage/ast';
import {
  lineSaid,
  type MeasuredLine,
  type MeasuredSound,
  type PlaybackEvent,
} from '@storystage/playback';
import { waitsForViewer, type Frame, type Production, type SceneId } from '@storystage/production';
import { soundPart, type Micros } from '@storystage/story-api';
import { frameAfter, type Segment } from './rough-cut.ts';

/** The scene and frame on the stage, which the label, the bar and the studio's place follow. */
export interface Showing {
  readonly scene: SceneId;
  readonly frame: Frame | null;
}

/** A sound as the run plays it, numbered so the player can cut it at its scene's end. */
export interface LiveSound extends MeasuredSound {
  readonly seq: number;
}

/** The scene on the stage. */
interface LiveScene {
  readonly scene: SceneId;
  /** On the live clock. */
  readonly start: Micros;
  /** Its part of the bar; `null` for one the measured film never played: only a click leads there. */
  readonly segment: Segment | null;
  readonly waits: boolean;
}

/** Where a run starts. `segment` is `null` for a scene that the measured film never played. */
export type Start = Pick<LiveScene, 'scene' | 'start' | 'segment'>;

export class LiveFilm {
  private readonly production: Production;
  private readonly all: readonly Segment[];
  /** What the run's own time 0 is on the live clock. */
  private readonly offset: Micros;
  private now: LiveScene;
  /** Where the bar was last, for a scene that has no part of it. */
  private held: Micros;
  private ran: { readonly node: NodeId; readonly at: Micros }[] = [];
  private ownEnd: Micros | null = null;
  private sounded = 0;
  /** Its chances aren't the measured film's, or its variables. */
  private readonly chances: boolean;
  /**
   * This scene may not be as it was measured: the viewer has clicked, pressed a key or answered, or
   * the film's chances are new.
   */
  touched: boolean;
  /** Every line and sound since the run began, on the live clock, cut where its scene ended. */
  lines: readonly MeasuredLine[] = [];
  sounds: readonly LiveSound[] = [];

  /** A run from the start of a scene, on a clock that says the bar's time there. */
  constructor(production: Production, all: readonly Segment[], from: Start, chances = false) {
    this.chances = chances;
    this.touched = chances;
    this.production = production;
    this.all = all;
    this.offset = from.start;
    this.held = from.start;
    this.now = { ...from, waits: this.waitsIn(from.scene, from.segment) };
  }

  /** The scene on the stage. */
  get scene(): LiveScene {
    return this.now;
  }

  /** The run says something happened. Gives the lines and sounds that are new. */
  hear(e: PlaybackEvent): { lines: readonly MeasuredLine[]; sounds: readonly LiveSound[] } {
    const { scene, start } = this.now;
    switch (e.kind) {
      case 'scene':
        this.enter(e.scene, this.offset + e.at);
        break;
      case 'commands': {
        const lines = e.commands.flatMap((c) => lineSaid(scene, start, c) ?? []);
        const sounds = e.commands.flatMap((c) =>
          c.kind === 'sound' && !c.missing && c.duration > 0
            ? [
                {
                  scene,
                  sound: c.sound,
                  start: start + c.start,
                  duration: c.duration,
                  ...soundPart(c),
                  seq: this.sounded++,
                },
              ]
            : [],
        );
        if (lines.length > 0) this.lines = [...this.lines, ...lines];
        if (sounds.length > 0) this.sounds = [...this.sounds, ...sounds];
        return { lines, sounds };
      }
      case 'ran':
        for (const b of e.blocks) this.ran.push({ node: b.node, at: this.offset + b.at });
        break;
      case 'own':
        this.ownEnd = this.offset + e.at;
        break;
      case 'viewer':
        this.touched = true;
        break;
      default:
        break;
    }
    return { lines: [], sounds: [] };
  }

  /** The bar's time at `t` on the live clock: never past the end of the scene on the stage. */
  bar(t: Micros): Micros {
    const { segment, start } = this.now;
    if (!segment) return this.held;
    // The end itself is the next scene's start.
    const last = segment.start + Math.max(0, segment.length - 1);
    return Math.min(last, segment.start + Math.max(0, t - start));
  }

  /** The scene has done all its own blocks do, and is waiting for a click or a key. */
  waiting(t: Micros): boolean {
    return this.now.waits && this.ownEnd !== null && t >= this.ownEnd;
  }

  showing(t: Micros): Showing {
    const { scene, start } = this.now;
    const ran = this.ran.filter((b) => b.at <= t).map((b) => b.node);
    return { scene, frame: frameAfter(this.production, scene, ran, t - start) };
  }

  private enter(scene: SceneId, at: Micros): void {
    const before = this.now;
    // The first scene is where the run was asked to start, at its own time 0.
    if (at === this.offset && scene === before.scene && this.ran.length === 0) return;
    this.held = this.bar(at);
    const cut = <T extends { start: Micros; duration: Micros }>(all: readonly T[]) =>
      all
        .filter((x) => x.start < at)
        .map((x) => (x.start + x.duration > at ? { ...x, duration: at - x.start } : x));
    this.lines = cut(this.lines);
    this.sounds = cut(this.sounds);
    this.ran = [];
    this.ownEnd = null;
    this.touched = this.chances;
    // The next time the film plays it, or its first: a click can go back.
    const from = before.segment ? this.all.indexOf(before.segment) : -1;
    const segment =
      this.all.find((s, i) => i > from && s.scene === scene) ??
      this.all.find((s) => s.scene === scene) ??
      null;
    this.now = { scene, start: at, segment, waits: this.waitsIn(scene, segment) };
  }

  private waitsIn(scene: SceneId, segment: Segment | null): boolean {
    const { production } = this;
    return segment?.waits ?? waitsForViewer(production.program, production, scene);
  }
}
