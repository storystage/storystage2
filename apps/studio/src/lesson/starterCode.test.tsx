import type { NodeId } from '@storystage/ast';
import { applyEdits } from '@storystage/ast';
import { TestHost } from '@storystage/editor-contract/testing';
import { openProduction, type Production } from '@storystage/production';
import { checkProgram } from '@storystage/story-api/program-check';
import { TileEditor } from '@storystage/tiles';
import { act } from '@testing-library/react';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { soundWords } from '../sound/codeWords.ts';

// The nine story starters (decisions 0081 and 0108) open as a learner's own film, so their code is the first
// a learner sees in Tiles: every scene's code shows, reads in words, and is code the Story API
// accepts. `starters.test.tsx` checks New film; this checks what's in the films.

// Run from the studio or from the workspace (`import.meta.url` isn't a file's in jsdom).
const folder = [join('public', 'starters'), join('apps', 'studio', 'public', 'starters')]
  .map((f) => join(process.cwd(), f, '/'))
  .find((f) => existsSync(f))!;
const starters = JSON.parse(readFileSync(`${folder}starters.json`, 'utf8')) as readonly {
  readonly id: string;
  readonly title: string;
}[];

function open(id: string): Production {
  const opened = openProduction(new Uint8Array(readFileSync(`${folder}${id}.storystage`)));
  if (opened.status !== 'ok') throw new Error(`${id}: ${JSON.stringify(opened)}`);
  return opened.production;
}

/** A word key shown as it is, where its words are missing: `entry.Biped.walk`, `param.speed`. */
const KEY =
  /\b(?:entry|param|detail|control|slot|words|tiles|event|enum|story|production)\.[A-Za-z]/;
const text = (el: Element) => (el.textContent ?? '').replace(/\s+/g, ' ').trim();

let editor: TileEditor | null = null;
afterEach(() => {
  if (editor) act(() => void editor!.unmount());
  editor = null;
  document.body.innerHTML = '';
});

/** Each row Tiles draws for `method`, as words. */
function rows(production: Production, method: NodeId): string[] {
  const host = new TestHost(production.program, { apply: (p, edits) => applyEdits(p, edits) });
  const element = document.createElement('div');
  document.body.append(element);
  editor = new TileEditor({
    studio: true,
    ...soundWords(() => ({ production, shelf: [] })),
  });
  act(() => editor!.mount(element, host, { method, selection: [], focus: null }));
  const shown = [...element.querySelectorAll('[role="treeitem"]')].map(text);
  act(() => void editor!.unmount());
  editor = null;
  element.remove();
  return shown;
}

describe('the story starters’ code in Tiles', () => {
  it('lists nine', () => {
    expect(starters).toHaveLength(9);
  });

  for (const { id, title } of starters) {
    it(`${title}: every scene's code is the Story API's and shows in words`, () => {
      const production = open(id);
      expect(checkProgram(production.program)).toEqual([]);
      const methods = production.program.types.flatMap((t) => t.methods);
      expect(methods.length).toBeGreaterThan(0);
      const shown: string[] = [];
      for (const m of methods) {
        const drawn = rows(production, m.id);
        shown.push(`# ${m.name}`, ...drawn);
        // Each scene of a starter has code, so a scene drawn empty is one Tiles couldn't show.
        expect(drawn.length, `${title}, ${m.name}`).toBeGreaterThan(0);
        expect(
          drawn.filter((r) => KEY.test(r)),
          `${title}, ${m.name}`,
        ).toEqual([]);
        expect(
          drawn.filter((r) => r === ''),
          `${title}, ${m.name}`,
        ).toEqual([]);
      }
      // To read them: STARTER_ROWS=<a file> writes each starter's rows to it.
      if (process.env.STARTER_ROWS)
        appendFileSync(process.env.STARTER_ROWS, `\n== ${title}\n${shown.join('\n')}\n`);
    });
  }
});
