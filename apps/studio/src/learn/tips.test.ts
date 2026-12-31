import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import enGB from '../strings/en-GB.json' with { type: 'json' };
import api from '../../../../packages/story-api/src/strings/en-GB.json' with { type: 'json' };
import ui from '../../../../packages/ui/src/strings/en-GB.json' with { type: 'json' };
import { placeTip, readTips, tipAt, TIP_DEFAULTS, tipHeading, TIPS, writeTips } from './tips.ts';

// The first-time tips (decision 0077; Direction A 13c): each found by the name its control shows.

/** jsdom says a script drives it; a learner's browser doesn't. */
const driven = (value: boolean) =>
  Object.defineProperty(navigator, 'webdriver', { value, configurable: true });

beforeEach(() => driven(false));
afterEach(() => {
  document.body.innerHTML = '';
  localStorage.clear();
  delete (navigator as { webdriver?: boolean }).webdriver;
});

const page = (html: string) => {
  document.body.innerHTML = html;
};
const at = (selector: string) => tipAt(document.querySelector(selector));

describe('first-time tips', () => {
  it('names each control as the studio shows it', () => {
    const words = api['entry.Text.setValue'].replace(' {text}', '');
    const shown = new Set([...Object.values(enGB), ...Object.values(ui), words]);
    expect(TIPS.length).toBeGreaterThan(0);
    for (const { control } of TIPS)
      if (control !== 'the mic') expect(shown, control).toContain(control);
  });

  it('finds a button by its name, and nothing for a press on nothing', () => {
    page(`<div><button>Rehearse</button><p>Rehearse</p><button>Rehearse to here</button></div>`);
    expect(at('button')?.tip.control).toBe('Rehearse');
    expect(at('button')?.anchor).toBe(document.querySelector('button'));
    expect(at('p')).toBeNull();
    expect(at('button:last-child')).toBeNull();
    expect(tipAt(null)).toBeNull();
  });

  it('finds a choice by its group, and draws the tip by the group', () => {
    page(`<span id="l">Shot</span>
      <div role="radiogroup" aria-labelledby="l"><label><input type="radio" />Wide</label></div>`);
    const found = at('input');
    expect(found?.tip.control).toBe('Shot');
    expect(found?.anchor).toBe(document.querySelector('[role="radiogroup"]'));
  });

  it('finds a choice in a menu’s list, and draws the tip by the menu’s control, as the list closes', () => {
    // React Aria's Select, as the Shot menu draws it (one menu of six since 9 Dec): the list is
    // in a popover, named by the control's label.
    page(`<div class="sb-shot"><label id="l">Shot</label><button>Wide</button></div>
      <div data-trigger="Select"><div role="listbox" aria-labelledby="l">
        <div role="option">Close-up</div></div></div>`);
    const found = at('[role="option"]');
    expect(found?.tip.control).toBe('Shot');
    expect(found?.anchor).toBe(document.querySelector('.sb-shot'));
  });

  it('finds Tiles by its own name, and a box by its label', () => {
    page(`<label>Tiles<input type="radio" /></label>
      <label for="t">Logline</label><textarea id="t"></textarea>`);
    expect(at('input')?.tip.control).toBe('Tiles');
    expect(at('textarea')?.tip.control).toBe('Logline');
  });

  it('finds a choice pressed on its label, as React Aria draws Wide', () => {
    page(`<div role="radiogroup" aria-label="Shot">
      <label><span><input type="radio" /></span><b>Wide</b></label></div>`);
    expect(at('b')?.tip.control).toBe('Shot');
  });

  it('finds Length from its − by the field’s label, and Pin by its words', () => {
    page(`<div><label>Length</label><div role="group"><button aria-label="Shorter">−</button></div></div>
      <button aria-label="Pin line 2 to a frame"><span>Pin</span></button>`);
    expect(at('[aria-label="Shorter"]')?.tip.control).toBe('Length');
    expect(at('[aria-label^="Pin"]')?.tip.control).toBe('Pin');
  });

  it('finds Sketches from a sketch, a row in its column', () => {
    page(`<aside aria-labelledby="h"><h2 id="h">Sketches</h2>
      <div role="grid" aria-label="Cast and props"><div role="row" aria-label="Add penguin to frame 1.1">
      <span>penguin</span></div></div></aside>`);
    expect(at('span')?.tip.control).toBe('Sketches');
  });

  it('heads each tip by its control, and the mic by Talk to type (D, 30 Nov)', () => {
    const named = (control: string) => TIPS.find((t) => t.control === control)!;
    expect(tipHeading(named('Shot'))).toBe('Tip · Shot');
    expect(tipHeading(named('the mic'))).toBe('Tip · Talk to type');
  });

  it('finds the mic beside any place you write, by its name', () => {
    page(`<button aria-label="Say it: Logline"></button><button aria-label="Say it: "></button>`);
    expect(at('button')?.tip.control).toBe('the mic');
    expect(at('button:last-child')).toBeNull();
  });

  it('keeps the switches and the tips seen for each learner', () => {
    expect(readTips('ada')).toEqual(TIP_DEFAULTS);
    writeTips('ada', { show: false, read: true, seen: ['Shot'] });
    expect(readTips('ada')).toEqual({ show: false, read: true, seen: ['Shot'] });
    expect(readTips(null)).toEqual(TIP_DEFAULTS);
    localStorage.setItem('storystage.tips.bo', '{"show":"yes","seen":[3,"Pin"]}');
    expect(readTips('bo')).toEqual({ show: true, read: false, seen: ['Pin'] });
  });

  it('starts off in a browser a script drives, unless switched on', () => {
    driven(true);
    expect(readTips('cy').show).toBe(false);
    writeTips('cy', { show: true, read: false, seen: [] });
    expect(readTips('cy').show).toBe(true);
  });

  it('goes below its control, else above, else beside it, and always in view', () => {
    const view = { width: 1000, height: 700 };
    const size = { width: 300, height: 150 };
    const box = (left: number, top: number, w = 100, h = 40) => ({
      left,
      top,
      right: left + w,
      bottom: top + h,
    });
    expect(placeTip(box(100, 100), size, view)).toEqual({ left: 100, top: 148 });
    expect(placeTip(box(100, 600), size, view)).toEqual({ left: 100, top: 442 });
    expect(placeTip(box(900, 100), size, view)).toEqual({ left: 692, top: 148 });
    // A tall column: beside it.
    expect(placeTip(box(10, 20, 200, 660), size, view)).toEqual({ left: 218, top: 20 });
  });
});
