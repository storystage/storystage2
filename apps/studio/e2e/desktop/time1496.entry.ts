// Trial only (issue 1496): timed in the real app, never merged.
export { storedClassFolders } from '../../../../packages/host/src/class-folders.ts';
export { tauriStore } from '../../../../packages/host/src/tauri-store.ts';
export async function run(store: any, make: any) {
  const film = new Uint8Array(60_000).fill(7), b = (t: string) => new TextEncoder().encode(t);
  const folders = make(store); const ids: string[] = [];
  const pupils = await folders.addPupils(Array.from({ length: 30 }, (_, i) => `Pupil ${i}`));
  const damaged: string[][] = [];
  for (const p of pupils) { const f = await folders.folder(p.id); ids.push(p.id);
    for (let i = 0; i < 20; i++) { const { key } = await f.write(null, `Film ${i}`, film); await f.write(key, `Film ${i}`, film);
      if (i === 0) damaged.push(['pupils', p.id, key, 'meta.json']); } }
  const out: Record<string, number[]> = {}; const calls = { n: 0 };
  const time = async (name: string, work: () => Promise<unknown>) => { const a = performance.now(); await work(); (out[name] ??= []).push(performance.now() - a); };
  const round = async (tag: string) => { for (let r = 0; r < 5; r++) for (const id of ids.slice(0, 6)) { const f = await folders.folder(id);
      await time(`${tag}: list() of one pupil`, () => f.list()); await time(`${tag}: unread() of one pupil`, () => f.unread()); } };
  await round('all fine');
  for (const path of damaged) await store.write(path, b('{'));
  await round('one of 20 damaged');
  for (const id of ids) await folders.removePupil(id);
  for (let r = 0; r < 5; r++) { await time('bin() of 600 films', () => folders.bin()); await time('unreadInBin() of 600, 30 damaged', () => folders.unreadInBin()); }
  const n = (await folders.unreadInBin()).length;
  return { found: n, ...Object.fromEntries(Object.entries(out).map(([k, v]) => { v.sort((a, b) => a - b); return [k, `middle ${v[v.length >> 1]!.toFixed(0)} ms, slowest ${v.at(-1)!.toFixed(0)} ms`]; })) };
}
