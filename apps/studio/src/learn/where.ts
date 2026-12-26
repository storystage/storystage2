/**
 * Show me where (Direction A screen 13b; decision 0077): for each guided film step, the control
 * D's `where` names, found on the screen as the learner sees it. A control is found by its visible
 * name, from the same strings the studio shows, so a renamed control is still found; a block or
 * tile by its palette entry (`data-callee`) or by its place in the film's code. `null` when it
 * isn't on the screen yet, and the step card then says the step's `notYet`.
 */
import type { DropHint } from '@storystage/editor-contract';
import { placeAfter, placeBefore } from '@storystage/story-api/editing';
import { messages } from '@storystage/ui';
import { words } from '../strings.ts';
// The Screening room's own words (`@storystage/screening` doesn't export them), read as it shows
// them, so a renamed button is still found.
import screening from '../../../../packages/screening/src/strings/en-GB.json' with { type: 'json' };
import { castUses, clickEvent, sceneOne, type LearnView } from './checks.ts';

export type Finder = (doc: Document, view: LearnView) => Element | null;

/** Drawn and taking up room: not hidden, and not inside a closed part of the screen. */
const shown = (el: Element): boolean => el.getClientRects().length > 0;

/** An element's text as read out: its own words, leaving out what's hidden from screen readers. */
export function textOf(el: Element): string {
  let text = '';
  const walk = (node: Node) => {
    if (node.nodeType === 3) text += node.textContent ?? '';
    else if (node instanceof Element && node.getAttribute('aria-hidden') !== 'true')
      for (const child of node.childNodes) walk(child);
  };
  walk(el);
  return text.replace(/\s+/gu, ' ').trim();
}

/** An element's name, as a screen reader has it: its label, else its words. */
export function nameOf(el: Element): string {
  const label = el.getAttribute('aria-label');
  if (label) return label.trim();
  const by = el.getAttribute('aria-labelledby');
  if (by) {
    const named = by
      .split(/\s+/u)
      .map((id) => el.ownerDocument.getElementById(id))
      .filter((e): e is HTMLElement => e !== null)
      .map(textOf)
      .join(' ')
      .trim();
    if (named) return named;
  }
  const labels = (el as HTMLInputElement).labels;
  if (labels && labels.length > 0) return [...labels].map(textOf).join(' ').trim();
  return textOf(el);
}

/** The first shown element matching `selector` whose name is `name` (or holds it). */
function named(
  root: ParentNode,
  selector: string,
  name: string,
  how: 'is' | 'holds' = 'is',
): Element | null {
  for (const el of root.querySelectorAll(selector)) {
    if (!shown(el)) continue;
    const n = nameOf(el);
    if (how === 'is' ? n === name : n.includes(name)) return el;
  }
  return null;
}

const BUTTON = 'button, [role="button"]';
const tab =
  (mode: 'storyboard' | 'production' | 'screening'): Finder =>
  (doc) =>
    named(doc, '[role="tab"]', messages.t(`mode.${mode}`));
const button =
  (key: Parameters<typeof words.t>[0]): Finder =>
  (doc) =>
    named(doc, BUTTON, words.t(key));
const box =
  (key: Parameters<typeof words.t>[0]): Finder =>
  (doc) =>
    named(doc, 'input, textarea', words.t(key));

/** A Blocks or Tiles palette's entry for one of the story's blocks, such as `say`. */
const palette =
  (name: string): Finder =>
  (doc) =>
    [...doc.querySelectorAll(`[data-callee="story:${name}"]`)].find(shown) ?? null;

/** A choice in a segmented control, by its words: Blocks or Tiles, or Linear or Interactive. */
const choice =
  (label: string): Finder =>
  (doc) => {
    const group = [...doc.querySelectorAll('[role="radiogroup"]')].find(
      (g) => shown(g) && [...g.querySelectorAll('label')].some((l) => textOf(l) === label),
    );
    return group
      ? ([...group.querySelectorAll('label')].find((l) => textOf(l) === label) ?? null)
      : null;
  };

/** Where a block of scene 1's code is drawn, in Blocks or in Tiles: the first of a cast member's. */
function drawn(doc: Document, view: LearnView, name: string): Element | null {
  const scene = sceneOne(view.production);
  if (scene === null) return null;
  for (const use of castUses(view.production, scene, name)) {
    const id = CSS.escape(use.call.id);
    const el =
      [...doc.querySelectorAll(`.blocklyBlockCanvas [data-id="${id}"]`)].find(
        (b) => shown(b) && !b.closest('.blocklyFlyout'),
      ) ?? [...doc.querySelectorAll(`[data-key="${id}"]`)].find(shown);
    if (el) return el;
  }
  return null;
}

/** Blocks for, the picker of whose blocks the palette shows, in Blocks and in Tiles. */
const blocksFor: Finder = (doc) => named(doc, BUTTON, words.t('production.blocksFor'), 'holds');

/** Play, in the Screening room. */
const play = button('screening.play');

const rehearse: Finder = (doc) =>
  named(doc, BUTTON, words.t('production.rehearse')) ??
  named(doc, BUTTON, messages.t('action.rehearse'));

/** Each film's finders, by step id: what D's `where` names. */
export const WHERE: Readonly<Record<string, Readonly<Record<string, Finder>>>> = {
  'first-frame': {
    'open-storyboard': tab('storyboard'),
    title: box('storyboard.title'),
    logline: box('storyboard.logline'),
    synopsis: box('storyboard.synopsis'),
    'add-scene': button('storyboard.scene.add'),
    heading: box('storyboard.scene.heading'),
    // Backstage's Cast, beside the Storyboard: its button on the rail, not the scene's Cast.
    cast: (doc) =>
      [...doc.querySelectorAll('.pr-rail-button')].find(
        (b) => shown(b) && textOf(b) === words.t('production.backstage.cast'),
      ) ?? null,
    'add-frame': button('storyboard.frames.add'),
    sketch: (doc) => {
      const heading = named(doc, 'h2, h3, h4, header, legend', words.t('storyboard.library.cast'));
      return heading?.closest('section, [role="group"], fieldset') ?? heading;
    },
    // The Shot menu, its label and its button (one menu of the six since 9 Dec). By its class:
    // React Aria draws a menu's label as a span, not a label.
    shot: (doc) => [...doc.querySelectorAll('.sb-shot')].find(shown) ?? null,
    caption: box('storyboard.caption'),
  },
  'make-them-speak': {
    'open-production': tab('production'),
    place: (doc) =>
      named(doc, BUTTON, words.t('production.fromStoryboard.everything')) ??
      named(doc, BUTTON, words.t('production.setStage.placeAll')) ??
      named(doc, BUTTON, words.t('production.fromStoryboard.button')),
    'blocks-for': blocksFor,
    'say-block': palette('say'),
    rehearse,
    'speak-line': palette('speakLine'),
    listen: rehearse,
  },
  'same-code-tiles': {
    'open-production': tab('production'),
    switch: choice(words.t('production.tiles')),
    find: (doc, view) => drawn(doc, view, 'say'),
    'blocks-for': blocksFor,
    'turn-tile': palette('turn'),
    rehearse,
    'back-to-blocks': choice(words.t('production.blocks')),
  },
  'check-and-export': {
    'open-screening': tab('screening'),
    play,
    compare: (doc) => named(doc, 'section', words.t('screening.compare')),
    // Check the whole film, under Automatic check: the Screening room's check panel's button.
    look: (doc) => {
      const panel = doc.getElementById('sr-check-title')?.closest('section');
      return panel ? named(panel, BUTTON, screening['check.run']) : null;
    },
    // Export film, above the film, then in its window once that's open.
    save: (doc) => {
      const dialog = [...doc.querySelectorAll('[role="dialog"]')].find(shown);
      // Export film starts it; once the film is made, Save it (or Choose a folder…) saves it.
      return dialog
        ? (named(dialog, BUTTON, screening['export.start']) ??
            named(dialog, BUTTON, screening['export.saveAgain']) ??
            named(dialog, BUTTON, screening['export.chooseFolder']))
        : named(doc, BUTTON, words.t('screening.exportFilm'));
    },
  },
  'make-it-interactive': {
    'open-storyboard': tab('storyboard'),
    interactive: choice(words.t('filmKind.interactive')),
    'open-production': tab('production'),
    event: (doc) => [...doc.querySelectorAll('.pr-new')].find(shown) ?? null,
    'blocks-for': blocksFor,
    answer: palette('speakLine'),
    play: (doc, view) => (view.mode === 'screening' ? play : tab('screening'))(doc, view),
    click: (doc) => [...doc.querySelectorAll('.sr-canvas canvas')].find(shown) ?? null,
  },
};

/** The control a step's `where` names, if it's on the screen. */
export function findWhere(
  film: string,
  step: string,
  view: LearnView,
  doc = document,
): Element | null {
  return WHERE[film]?.[step]?.(doc, view) ?? null;
}

/** The steps whose control the film's card hides when it's rolled up. */
const FOLDS: Readonly<Record<string, readonly string[]>> = {
  'first-frame': ['logline', 'synopsis'],
  'make-it-interactive': ['interactive'],
};

/**
 * Unfold, when the step's box is in the film's card and that's rolled up: Show me where rings it,
 * and the card says to press it (D's words, 25 Dec). The title still shows on a rolled-up card.
 * The same when the step's block is in Blocks' list of blocks, and that's rolled up.
 */
export function foldedOver(film: string, step: string, doc = document): Element | null {
  if (dropsBlock(film, step)) return named(doc, BUTTON, words.t('production.palette.unfold'));
  if (!FOLDS[film]?.includes(step)) return null;
  return named(doc, BUTTON, words.t('storyboard.unfoldFilm'));
}

/** Where a step's block goes in scene 1's code (its drop target), if the film has that place. */
type Drop = (view: LearnView) => DropHint | null;

/** At the end of When the scene starts: scene 1's own method. */
const atTheEnd =
  (key: Parameters<typeof words.t>[0]): Drop =>
  ({ production: p }) => {
    const scene = p.scenes.find((s) => s.id === sceneOne(p));
    const method = p.program.types.flatMap((t) => t.methods).find((m) => m.id === scene?.method);
    if (!method) return null;
    return {
      at: { parent: method.id, slot: 'body', index: method.body.length },
      words: words.t(key),
    };
  };

/** Just before or after the first say of scene 1's cast. */
const bySay =
  (key: Parameters<typeof words.t>[0], side: 'before' | 'after'): Drop =>
  ({ production: p }) => {
    const scene = sceneOne(p);
    const say = scene === null ? undefined : castUses(p, scene, 'say')[0];
    if (!say) return null;
    const at = (side === 'before' ? placeBefore : placeAfter)(p.program, say.call.id);
    return at
      ? { at: { parent: at.parent, slot: at.slot, index: at.index }, words: words.t(key) }
      : null;
  };

/** The steps that drag a block into the code, by film: where it goes, and D's words for it. */
const DROPS: Readonly<Record<string, Readonly<Record<string, Drop>>>> = {
  'make-them-speak': {
    'say-block': atTheEnd('learn.drop.say'),
    'speak-line': bySay('learn.drop.speakLine', 'after'),
  },
  'same-code-tiles': {
    'turn-tile': bySay('learn.drop.turn', 'before'),
  },
  'make-it-interactive': {
    answer: ({ production: p }) => {
      const event = clickEvent(p);
      return event
        ? {
            at: { parent: event.id, slot: 'body', index: event.body.length },
            words: words.t('learn.drop.speakLine'),
          }
        : null;
    },
  },
};

/** Whether a step drops a block, which then asks for its values in a menu. */
export const dropsBlock = (film: string, step: string): boolean =>
  DROPS[film]?.[step] !== undefined;

/** Where Show me where's drop target goes for a step, or `null` for a step that drops nothing. */
export function dropFor(film: string, step: string, view: LearnView): DropHint | null {
  return DROPS[film]?.[step]?.(view) ?? null;
}
