/**
 * The gate between the two stages. Each review page carries a code made from what's on it, and
 * what the person sends back carries it too, so an approval is of this storyboard and no other.
 */
import { createHash } from 'node:crypto';
import type { FilmPlan } from './plan.ts';

/** Without letters and numbers that look alike. */
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/**
 * The storyboard's code: the story, the cast, the scenes, and each frame's shot, people, lines and
 * caption, and the viewer's choices. Where exactly someone stands, and how long a frame lasts, can
 * be adjusted as the film is made without asking again.
 */
export function codeOf(plan: FilmPlan, script: string): string {
  const story = [
    [plan.title, plan.kind, plan.logline, plan.synopsis, script.replace(/\r\n?/g, '\n').trim()],
    plan.cast.map((c) => [c.name, c.model ?? null, c.paint ?? null, c.on ?? null]),
    plan.scenes.map((s) => [
      s.name,
      s.ground ?? null,
      s.sky,
      s.next ?? null,
      Object.entries(s.set ?? {}).map(([k, v]) => [k, v.model]),
      s.frames.map((f) => [f.name, f.shot, f.on, f.lines ?? [], f.caption, f.after ?? null]),
      (s.viewer ?? []).map((v) => [v.name, v.does, v.event, v.kind, v.goes ?? null]),
    ]),
  ];
  const hash = createHash('sha256').update(JSON.stringify(story)).digest();
  const letters = [...hash.subarray(0, 8)].map((b) => LETTERS[b % LETTERS.length]);
  return `${letters.slice(0, 4).join('')}-${letters.slice(4).join('')}`;
}

export interface Review {
  readonly stage: 'storyboard' | 'film';
  readonly code: string;
  readonly approved: boolean;
  readonly comments: readonly { readonly on: string; readonly words: string }[];
  /** Who should be played by another model: that needs a new storyboard before any approval. */
  readonly recast: readonly string[];
}

/** What a review page's Copy button gives, read back; or null if this isn't from one. */
export function readReview(text: string): Review | null {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const head = /^\s*My review of the (storyboard|film):/.exec(
    lines.find((l) => /My review of/.test(l)) ?? '',
  );
  const code = /^\s*Code: ([A-Z2-9]{4}-[A-Z2-9]{4})\s*$/m.exec(text)?.[1];
  const decision = /^\s*DECISION: (.+)$/m.exec(text)?.[1];
  if (!head || !code || !decision) return null;
  return {
    stage: head[1] as Review['stage'],
    code,
    approved: /^APPROVED\b/.test(decision),
    recast: lines.flatMap((l) => /^\s*CAST ([^:]+): ./.exec(l)?.[1]?.trim() ?? []),
    comments: lines.flatMap((l) => {
      const c =
        /^\s*(?:COMMENT on|CAST) ([^:]+): (.+)$/.exec(l) ?? /^\s*(ANYTHING ELSE): (.+)$/.exec(l);
      return c ? [{ on: c[1]!.trim(), words: c[2]!.trim() }] : [];
    }),
  };
}
