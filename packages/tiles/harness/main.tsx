/**
 * The tile editor on its own, over a test host, for the end-to-end tests and for looking at it
 * (spec 14, section 7). `pnpm --filter @storystage/tiles harness`, then http://localhost:4183/.
 * `?statements=500` opens a method that long instead (spec 14, 3h). `?list=squares` gives the scene a
 * list of nine whole numbers called that (2.7.1).
 */
import { applyEdits, idMinter, type Program } from '@storystage/ast';
import { TestHost } from '@storystage/editor-contract/testing';
import { addSceneList, blankItems } from '@storystage/story-api/editing';
import { TileEditor } from '../src/editor.tsx';
import { fixture, large } from '../src/fixture.ts';

const query = new URLSearchParams(location.search);
const size = Number(query.get('statements') ?? 0);

function withList(program: Program, name: string | null): Program {
  if (name === null) return program;
  const whole = { kind: 'story', name: 'WholeNumber' } as const;
  const items = blankItems(whole, 9, idMinter(program));
  const added = addSceneList(program, program.types[0]!.id, name, whole, items);
  return added ? applyEdits(program, added.edits) : program;
}

const program = withList(size > 0 ? large(size) : fixture(), query.get('list'));
const host = new TestHost(program, { apply: (p, edits) => applyEdits(p, edits) });
const editor = new TileEditor();
editor.mount(document.getElementById('tiles')!, host);

// For the end-to-end tests, which drive the editor through the contract as the studio would.
Object.assign(window, { tiles: { editor, host } });
