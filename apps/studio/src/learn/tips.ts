/**
 * Learn's first-time tips (decision 0077; Direction A screen 13c): a tip shows once, the first
 * time its control is used, with Read aloud and Got it. D writes them (`docs/learn/tips.json`):
 * each names its control as the screen shows it. `tipAt` finds the tip for what the learner just
 * used, by that name, so a renamed control is still found. **Show tips** and **Read tips aloud**
 * are switches in Learn, kept with the tips seen on this device for each learner (or the device).
 */
import { messages } from '@storystage/ui';
import tips from '../../../../docs/learn/tips.json' with { type: 'json' };
import { words } from '../strings.ts';
import { nameOf, textOf } from './where.ts';

export interface Tip {
  /** The control it's for, by its visible name. */
  readonly control: string;
  /** What the tip says, read aloud as written. */
  readonly say: string;
}

export const TIPS: readonly Tip[] = tips;

/** The tip D calls "the mic": the mic beside every place you write, named "Say it: Logline". */
const MIC = 'the mic';

/**
 * A tip's heading: "Tip · Shot". The mic shows only its icon, so its tip is headed by the feature's
 * name in Settings, "Tip · Talk to type" (D, 30 Nov).
 */
export const tipHeading = (tip: Tip): string =>
  words.t('learn.tip', {
    control:
      tip.control === MIC
        ? words.t('settings.talkToType')
        : tip.control.charAt(0).toUpperCase() + tip.control.slice(1),
  });

/** Is `name` the control's name? The mic by its name's start, as each is named for its box. */
function named(tip: Tip, name: string): boolean {
  if (tip.control !== MIC) return name === tip.control;
  const start = messages.t('field.speak', { label: '' });
  return name.startsWith(start) && name.length > start.length;
}

/**
 * What has a tip as it first comes into view, as nobody presses it to use it:
 * - the mark "made with AI" (spec 14, 3j), saved with a film: in Blocks, in Tiles and beside a
 *   scene variable
 * - "change the words to", which can show a score, in the learner's own code: not in Blocks'
 *   palette, where the block hasn't been chosen yet
 */
const BY_SIGHT: Readonly<Record<string, string>> = {
  AI: '.ss-ai-saved, .tl-ai-saved, .pr-ai-saved',
  'change the words to': '.ss-sets-words, .tl-sets-words',
};

/** Is there a tip still to come that waits to be seen? */
export const waitsForSight = (seen: readonly string[]): boolean =>
  Object.keys(BY_SIGHT).some((control) => !seen.includes(control));

/** The first tip not seen yet whose mark is in view now. */
export function sightTip(seen: readonly string[]): TipAt | null {
  for (const [control, marks] of Object.entries(BY_SIGHT)) {
    const tip = seen.includes(control) ? undefined : TIPS.find((t) => t.control === control);
    const mark = tip && topInView(marks);
    if (mark) return { tip, anchor: mark };
  }
  return null;
}

/**
 * The top one of these marks that can be seen: in view, with nothing over it. Blockly draws the
 * blocks below a block before the block's own words, so the page's order won't do.
 */
function topInView(marks: string): Element | null {
  let first: { readonly mark: Element; readonly top: number } | null = null;
  for (const mark of document.querySelectorAll(marks)) {
    // Blocks' palette.
    if (mark.closest('.blocklyFlyout')) continue;
    const { left, top, right, bottom, width } = mark.getBoundingClientRect();
    if (width === 0 || left < 0 || top < 0) continue;
    if (right > window.innerWidth || bottom > window.innerHeight) continue;
    if (first && first.top <= top) continue;
    const over = document.elementFromPoint((left + right) / 2, (top + bottom) / 2);
    if (mark.parentElement?.contains(over)) first = { mark, top };
  }
  return first?.mark ?? null;
}

/** What a learner uses: a button, a tab, a choice, a switch, a box, or a row in a list. */
const USED = [
  'button',
  '[role="button"]',
  '[role="tab"]',
  '[role="radio"]',
  '[role="switch"]',
  '[role="spinbutton"]',
  '[role="row"]',
  '[role="option"]',
  '[role="menuitem"]',
  'input',
  'textarea',
  'select',
].join(', ');

/** A control a tip names, or the labelled group it's in, as `nameOf` reads them. */
export interface TipAt {
  readonly tip: Tip;
  /** What the tip is drawn beside: the control, or its group (Shot's choices). */
  readonly anchor: Element;
  /** Where it was as it was used, should it go as it's pressed (Rehearse becomes Stop). */
  readonly box?: DOMRectReadOnly;
}

/** A control's names: what a screen reader calls it, and its words (Pin, named for its line). */
const ownNames = (el: Element): string[] => [nameOf(el), textOf(el)];

/**
 * A part of the screen's name, if it has one: its label (Shot's choices, the Sketches column), or
 * the label beside a field's parts (Length, whose − and + are named Shorter and Longer).
 */
function groupName(el: Element): string | null {
  if (el.hasAttribute('aria-label') || el.hasAttribute('aria-labelledby')) return nameOf(el);
  const label = el.querySelector(':scope > label');
  return label ? textOf(label) : null;
}

/**
 * The tip for what was just used, if any: the control itself by its name, else the nearest named
 * part of the screen round it (a choice in Shot, the − in Length). Not a press on nothing.
 */
export function tipAt(target: EventTarget | null, from: readonly Tip[] = TIPS): TipAt | null {
  if (!(target instanceof Element)) return null;
  // A choice drawn as a label round its input (Wide, Tiles) is pressed on the label.
  const label = target.closest('label');
  const used = target.closest(USED) ?? label?.control ?? null;
  if (!used) return null;
  const find = (...names: (string | null)[]) =>
    from.find((t) => names.some((n) => n !== null && named(t, n)));
  const own = find(...ownNames(used));
  if (own) return { tip: own, anchor: used };
  for (let el = used.parentElement; el && el !== el.ownerDocument.body; el = el.parentElement) {
    const tip = find(groupName(el));
    if (tip) return { tip, anchor: anchorFor(el, used) };
  }
  return null;
}

/**
 * Where a tip found by a part of the screen is drawn. A choice in a menu's list (Shot's six) is
 * beside the menu's own control, which the list is named by: the list closes as the choice is
 * made. A tall part of the screen (the Sketches column) points at what was used in it.
 */
function anchorFor(el: Element, used: Element): Element {
  const by = el.closest('[data-trigger]') ? el.getAttribute('aria-labelledby') : null;
  const label = by ? el.ownerDocument.getElementById(by.split(' ')[0]!) : null;
  if (label?.parentElement) return label.parentElement;
  return el.getBoundingClientRect().height > 240 ? used : el;
}

/** The learner's tips: shown or not, read aloud or not, and those seen. */
export interface TipSettings {
  readonly show: boolean;
  readonly read: boolean;
  readonly seen: readonly string[];
}

/** As Direction A 13a draws them: Show tips on, Read tips aloud off. */
export const TIP_DEFAULTS: TipSettings = { show: true, read: false, seen: [] };

/**
 * A browser a script is driving (Playwright, WebDriver) starts with tips off, so a tip never
 * covers what a scripted run presses next. A run that tests tips switches them on in Learn.
 */
const startsOff = () => globalThis.navigator?.webdriver === true;
const defaults = (): TipSettings => (startsOff() ? { ...TIP_DEFAULTS, show: false } : TIP_DEFAULTS);

const keyOf = (learner: string | null) => `storystage.tips.${learner ?? 'device'}`;

export function readTips(learner: string | null): TipSettings {
  try {
    const raw = globalThis.localStorage?.getItem(keyOf(learner));
    const kept = (raw ? JSON.parse(raw) : {}) as Partial<Record<keyof TipSettings, unknown>> | null;
    if (typeof kept !== 'object' || kept === null) return defaults();
    return {
      show: typeof kept.show === 'boolean' ? kept.show : defaults().show,
      read: typeof kept.read === 'boolean' ? kept.read : TIP_DEFAULTS.read,
      seen: Array.isArray(kept.seen) ? kept.seen.filter((s) => typeof s === 'string') : [],
    };
  } catch {
    return defaults();
  }
}

export function writeTips(learner: string | null, settings: TipSettings): void {
  try {
    globalThis.localStorage?.setItem(keyOf(learner), JSON.stringify(settings));
  } catch {
    // Kept for this session only.
  }
}

/** Where a tip goes beside its control: below it, else above, else beside it; always in view. */
export function placeTip(
  at: {
    readonly left: number;
    readonly top: number;
    readonly right: number;
    readonly bottom: number;
  },
  size: { readonly width: number; readonly height: number },
  view: { readonly width: number; readonly height: number },
): { readonly left: number; readonly top: number } {
  const GAP = 8;
  const MARGIN = 8;
  const clamp = (v: number, most: number) => Math.max(MARGIN, Math.min(v, most - MARGIN));
  const left = clamp(at.left, view.width - size.width);
  if (at.bottom + GAP + size.height <= view.height - MARGIN) return { left, top: at.bottom + GAP };
  if (at.top - GAP - size.height >= MARGIN) return { left, top: at.top - GAP - size.height };
  const top = clamp(at.top, view.height - size.height);
  const right = at.right + GAP;
  if (right + size.width <= view.width - MARGIN) return { left: right, top };
  return { left: clamp(at.left - GAP - size.width, view.width - size.width), top };
}
