import { exampleProduction } from '@storystage/production';
import { IDENTITY } from '@storystage/story-api';
import { placeBefore } from '@storystage/story-api/editing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addMarker } from '../production/markers.ts';
import { castUses, sceneOne, type LearnView } from './checks.ts';
import { FILMS } from './films.ts';
import { NO_SCREEN } from './signals.ts';
import { dropFor, findWhere, foldedOver, nameOf, textOf, WHERE } from './where.ts';

// Show me where's finders (decision 0077; Direction A 13b): each step's control, found on the
// screen by its visible name, its palette entry or its place in the film's code.

const example = exampleProduction();
const view = (over: Partial<LearnView> = {}): LearnView => ({
  production: example,
  mode: 'production',
  scene: null,
  screen: NO_SCREEN,
  exportOpen: false,
  exported: 'idle',
  ...over,
});

/** jsdom lays nothing out: an element is drawn unless it's inside something hidden. */
beforeEach(() => {
  vi.spyOn(Element.prototype, 'getClientRects').mockImplementation(function (this: Element) {
    return (this.closest('[hidden]') ? [] : [new DOMRect(0, 0, 10, 10)]) as unknown as DOMRectList;
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

const page = (html: string) => {
  document.body.innerHTML = html;
};
const found = (film: string, step: string, v = view()) => findWhere(film, step, v);

describe('Show me where', () => {
  it('has a finder for every step of every film', () => {
    for (const { film } of FILMS)
      expect(Object.keys(WHERE[film.id] ?? {}).sort(), film.id).toEqual(
        film.steps.map((s) => s.id).sort(),
      );
  });

  it('names an element as a screen reader does', () => {
    page(`
      <button id="a" aria-label="Close the guided film">x</button>
      <span id="t">Compare with storyboard</span><section id="b" aria-labelledby="t"></section>
      <label for="c">Title</label><input id="c">
      <div id="d"><span aria-hidden="true">movie</span> Production   stage</div>`);
    const byId = (id: string) => document.getElementById(id)!;
    expect(nameOf(byId('a'))).toBe('Close the guided film');
    expect(nameOf(byId('b'))).toBe('Compare with storyboard');
    expect(nameOf(byId('c'))).toBe('Title');
    expect(textOf(byId('d'))).toBe('Production stage');
  });

  it('finds a mode tab, a box and a button by their names, and only if shown', () => {
    page(`
      <div role="tab"><span aria-hidden="true">edit</span>Storyboard</div>
      <label for="t">Title</label><input id="t">
      <div hidden><button>Add a scene</button></div>`);
    expect(found('first-frame', 'open-storyboard')?.textContent).toContain('Storyboard');
    expect(found('first-frame', 'title')?.id).toBe('t');
    expect(found('first-frame', 'add-scene')).toBeNull();
  });

  // The scene view keeps room for its controls with unseen copies of them (27 Dec 2026).
  it('finds the Rehearse a learner can see, never the copy that keeps its room', () => {
    const copy = '<div style="visibility: hidden" inert><button>Rehearse</button></div>';
    page(`${copy}<button id="real">Rehearse</button>`);
    expect(found('make-them-speak', 'rehearse')?.id).toBe('real');
    // While the scene plays there's no Rehearse to press.
    page(`${copy}<button>Pause</button>`);
    expect(found('make-them-speak', 'rehearse')).toBeNull();
  });

  it('finds Blocks for, whose picker is named by its choice and then its label', () => {
    page(`
      <button id="bf" aria-labelledby="v l"><span id="v">the scene</span></button>
      <span id="l">Blocks for</span>`);
    expect(found('make-them-speak', 'blocks-for')?.id).toBe('bf');
  });

  it('finds a palette’s say, in Blocks or Tiles, by its entry', () => {
    page(
      `<div class="tl-palette"><div role="option" data-callee="story:say">penguin say</div></div>`,
    );
    expect(found('make-them-speak', 'say-block')?.textContent).toBe('penguin say');
    expect(found('same-code-tiles', 'turn-tile')).toBeNull();
  });

  it('finds the say in the film’s code, not the palette’s', () => {
    const scene = sceneOne(example)!;
    const say = castUses(example, scene, 'say')[0]!.call.id;
    page(`
      <div class="blocklyFlyout"><div class="blocklyBlockCanvas"><g data-id="${say}"></g></div></div>
      <div class="blocklyBlockCanvas"><g id="block" data-id="${say}">
        <g id="gap" class="blocklyTextInputField"></g></g></div>`);
    expect(found('same-code-tiles', 'find')?.id).toBe('block');
  });

  it('finds Check the whole film under Automatic check, and Export film in its window', () => {
    page(`
      <section><h2 id="sr-check-title">Automatic check</h2>
        <button>Keep</button><button id="run">Check the whole film</button></section>
      <button id="open">Export film</button>
      <div role="dialog"><button id="save">Export film</button></div>`);
    expect(found('check-and-export', 'look')?.id).toBe('run');
    expect(found('check-and-export', 'save')?.id).toBe('save');
  });

  it('finds Export film above the film until its window is open', () => {
    page('<button id="open">Export film</button>');
    expect(found('check-and-export', 'save')?.id).toBe('open');
  });

  it('finds the Shot menu as the frame panel draws it, its label a span', () => {
    page(`<div class="sb-shot" id="shot"><span id="l">Shot</span>
      <button aria-labelledby="v l"><span id="v">Medium</span></button></div>`);
    expect(found('first-frame', 'shot')?.id).toBe('shot');
  });

  it('finds Unfold for the film details a rolled-up card hides, and only for those', () => {
    page('<button id="unfold" aria-label="Unfold your film’s details">Unfold</button>');
    expect(foldedOver('first-frame', 'logline')?.id).toBe('unfold');
    expect(foldedOver('first-frame', 'synopsis')?.id).toBe('unfold');
    expect(foldedOver('first-frame', 'title')).toBeNull();
    expect(foldedOver('make-it-interactive', 'interactive')?.id).toBe('unfold');
    page('<button aria-label="Roll up your film’s details">Roll up</button>');
    expect(foldedOver('first-frame', 'logline')).toBeNull();
  });

  it('finds Look around, then Circle round to the right once it’s chosen', () => {
    page(`<div role="radiogroup"><label id="cam">Camera view</label>
      <label id="look">Look around</label></div><button id="round" aria-label="Circle round to the right"></button>
      <button id="zoom" aria-label="Zoom in"></button>`);
    const scene = sceneOne(example)!;
    const step = (id: string, looking: boolean) =>
      found('mark-the-spot', id, view({ screen: { ...NO_SCREEN, view: { scene, looking } } }))?.id;
    expect(step('look-around', false)).toBe('look');
    expect(step('look-around', true)).toBe('round');
    expect(step('zoom-in', false)).toBe('look');
    expect(step('zoom-in', true)).toBe('zoom');
    expect(step('camera-view', true)).toBe('cam');
  });

  it('finds the marker in the list until it’s chosen, then its button, or its card’s Unfold', () => {
    const scene = sceneOne(example)!;
    const added = addMarker(example, scene, IDENTITY, (name) => name);
    if (!added.ok) throw new Error('not added');
    const v = view({ production: added.step.production });
    const list = `<div class="pr-objects-list"><div role="option">Penguin</div>
      <div role="option" id="row">marker1</div></div>`;
    page(list);
    expect(found('mark-the-spot', 'ground', v)?.id).toBe('row');
    expect(found('mark-the-spot', 'rename', v)?.id).toBe('row');
    page(`${list}<button id="down">Put on the ground</button><button id="name">Rename</button>`);
    expect(found('mark-the-spot', 'ground', v)?.id).toBe('down');
    expect(found('mark-the-spot', 'rename', v)?.id).toBe('name');
    page(`<button>Rename</button><div role="dialog"><button id="again">Rename</button></div>`);
    expect(found('mark-the-spot', 'rename', v)?.id).toBe('again');
    page('<button id="unfold" aria-label="Unfold the objects in this scene">Unfold</button>');
    expect(found('mark-the-spot', 'ground', v)).toBeNull();
    expect(foldedOver('mark-the-spot', 'ground')?.id).toBe('unfold');
    expect(foldedOver('mark-the-spot', 'rename')?.id).toBe('unfold');
    expect(foldedOver('mark-the-spot', 'add')).toBeNull();
  });

  it('finds walk to, or move to for a character with no walk to', () => {
    page(`<div id="move" data-callee="story:moveTo"></div>
      <div id="walk" data-callee="story:walkTo"></div>`);
    expect(found('mark-the-spot', 'go')?.id).toBe('walk');
    page('<div id="move" data-callee="story:moveTo"></div>');
    expect(found('mark-the-spot', 'go')?.id).toBe('move');
    expect(dropFor('mark-the-spot', 'go', view())?.words).toBe('Drop your block here');
  });

  it('finds Unfold for the list of blocks, for the steps that take a block from it', () => {
    page('<button id="unfold" aria-label="Unfold the list of blocks">Unfold</button>');
    expect(foldedOver('make-them-speak', 'say-block')?.id).toBe('unfold');
    expect(foldedOver('make-them-speak', 'speak-line')?.id).toBe('unfold');
    expect(foldedOver('make-it-interactive', 'answer')?.id).toBe('unfold');
    expect(foldedOver('first-frame', 'logline')).toBeNull();
    page('<button aria-label="Roll up the list of blocks">Roll up</button>');
    expect(foldedOver('make-them-speak', 'say-block')).toBeNull();
  });

  it('finds the Screening room’s tab, then Play and its picture', () => {
    page(`<div role="tab" id="room">Screening room</div><button id="play">Play</button>
      <div class="sr-canvas"><canvas id="film"></canvas></div>`);
    const step = (id: string, mode: LearnView['mode']) =>
      found('make-it-interactive', id, view({ mode }))?.id;
    expect(step('play', 'production')).toBe('room');
    expect(step('play', 'screening')).toBe('play');
    expect(step('click', 'screening')).toBe('film');
  });

  it('finds Choose a folder… where the browser saves into a folder', () => {
    page(`<div role="dialog"><button id="folder">Choose a folder…</button></div>`);
    expect(found('check-and-export', 'save')?.id).toBe('folder');
  });

  it('finds Save it once the film is made but not saved', () => {
    page(`<div role="dialog"><button id="again">Save it</button></div>`);
    expect(found('check-and-export', 'save')?.id).toBe('again');
  });

  it('says where a step’s block goes in the code, for the editor to draw', () => {
    const scene = sceneOne(example)!;
    const method = example.scenes.find((s) => s.id === scene)!.method;
    const body = example.program.types.flatMap((t) => t.methods).find((m) => m.id === method)!.body;
    const say = castUses(example, scene, 'say')[0]!.call.id;
    const { parent, slot, index } = placeBefore(example.program, say)!;
    const place = { parent, slot, index };
    // At the end of When the scene starts.
    expect(dropFor('make-them-speak', 'say-block', view())).toEqual({
      at: { parent: method, slot: 'body', index: body.length },
      words: 'Drop the say block here',
    });
    // Under the say, and above it.
    expect(dropFor('make-them-speak', 'speak-line', view())).toEqual({
      at: { ...place, index: place.index + 1 },
      words: 'Drop the speak line block here',
    });
    expect(dropFor('same-code-tiles', 'turn-tile', view())).toEqual({
      at: place,
      words: 'Drop the turn tile here',
    });
    // A step that drops nothing, and a say that isn't there yet.
    expect(dropFor('make-them-speak', 'rehearse', view())).toBeNull();
    expect(dropFor('first-frame', 'title', view())).toBeNull();
    const noCode: LearnView = view({
      production: {
        ...example,
        program: {
          ...example.program,
          types: example.program.types.map((t) => ({
            ...t,
            methods: t.methods.map((m) => (m.id === method ? { ...m, body: [] } : m)),
          })),
        },
      },
    });
    expect(dropFor('make-them-speak', 'speak-line', noCode)).toBeNull();
    expect(dropFor('make-them-speak', 'say-block', noCode)?.at).toEqual({
      parent: method,
      slot: 'body',
      index: 0,
    });
  });

  it('finds Tiles and Blocks by the Code editor’s own words', () => {
    page(`<div role="radiogroup"><label id="b">Blocks</label><label id="t">Tiles</label></div>`);
    expect(found('same-code-tiles', 'switch')?.id).toBe('t');
    expect(found('same-code-tiles', 'back-to-blocks')?.id).toBe('b');
  });
});
