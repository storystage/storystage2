/**
 * Blender, the free 3D program, which gives a character its skeleton (`tools/rig.py`, the script
 * Backstage's own characters are rigged with). The kit never carries it: a teacher installs it.
 *
 * Claude's commands may run on the teacher's computer, where Blender can be started from here, or
 * in a sealed-off machine that can't see it. So the job is a folder that works both ways: this
 * starts it, or the teacher opens its small script in Blender and presses Run Script.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

/** The oldest Blender the script has been written for. */
const OLDEST = [4, 2] as const;

export interface FoundBlender {
  path: string;
  version: string;
}

const PROGRAM = { win32: 'blender.exe', darwin: 'Contents/MacOS/Blender' } as Record<
  string,
  string
>;

/** Where Blender may be, by how its own installers and downloads leave it. */
export function blenderPlaces(
  platform: string = process.platform,
  home: string = homedir(),
  env: NodeJS.ProcessEnv = process.env,
): string[] {
  const program = PROGRAM[platform] ?? 'blender';
  const inside = (folder: string, name: RegExp): string[] => {
    try {
      return readdirSync(folder)
        .filter((f) => name.test(f))
        .map((f) => join(folder, f));
    } catch {
      return [];
    }
  };
  const own = ['Documents', 'Downloads', 'Desktop', ''].map((f) => join(home, f));
  if (platform === 'darwin')
    return [
      ...['/Applications', join(home, 'Applications')].flatMap((f) =>
        inside(f, /^Blender.*\.app$/i),
      ),
    ].map((f) => join(f, program));
  // A zip unpacked by Windows is a folder of its own name in a folder of the same name.
  const unpacked = own
    .flatMap((f) => inside(f, /^blender-\d+\.\d+.*/i))
    .flatMap((f) => [f, ...inside(f, /^blender-\d+\.\d+.*/i)]);
  if (platform !== 'win32') return [...unpacked.map((f) => join(f, program)), '/usr/bin/blender'];
  const programs = [
    env['ProgramFiles'],
    env['LOCALAPPDATA'] && join(env['LOCALAPPDATA'], 'Programs'),
  ];
  return [
    ...programs.flatMap((f) => (f ? inside(join(f, 'Blender Foundation'), /^Blender/i) : [])),
    ...unpacked,
  ].map((f) => join(f, program));
}

/** The newest Blender on this computer that will do, or why there's none. */
export function findBlender(given?: string): FoundBlender | { missing: string } {
  const places = given ? [given] : [...blenderPlaces(), 'blender'];
  let old: FoundBlender | null = null;
  const found: FoundBlender[] = [];
  for (const path of places) {
    if (path !== 'blender' && !(existsSync(path) && statSync(path).isFile())) continue;
    const asked = spawnSync(path, ['--version'], { encoding: 'utf8', timeout: 60_000 });
    const version = /^Blender (\d+\.\d+(?:\.\d+)?)/m.exec(asked.stdout ?? '')?.[1];
    if (!version) continue;
    if (newer(version, OLDEST.join('.')) >= 0) found.push({ path, version });
    else old = { path, version };
  }
  found.sort((a, b) => newer(b.version, a.version));
  if (found[0]) return found[0];
  if (old)
    return { missing: `Blender ${old.version} is too old. It needs ${OLDEST.join('.')} or later.` };
  return {
    missing: given ? `There's no Blender at ${given}.` : 'Blender wasn\u2019t found from here.',
  };
}

/** Above 0 when `a` is the newer. */
export function newer(a: string, b: string): number {
  const [x, y] = [a, b].map((v) => v.split('.').map(Number));
  for (let i = 0; i < 3; i++) if ((x![i] ?? 0) !== (y![i] ?? 0)) return (x![i] ?? 0) - (y![i] ?? 0);
  return 0;
}

/** How the job is run, by this tool or by the teacher's own Blender. */
const RUN = ['-b', '--factory-startup', '--python-exit-code', '1', '--python'] as const;

export function runBlender(blender: string, folder: string): { ok: boolean; said: string } {
  const run = spawnSync(
    blender,
    [...RUN, join(folder, 'rig.py'), '--', join(folder, 'job.json'), join(folder, 'done'), '-'],
    { encoding: 'utf8', timeout: 9 * 60_000, maxBuffer: 64 * 1024 * 1024 },
  );
  return { ok: run.status === 0, said: `${run.stdout ?? ''}\n${run.stderr ?? ''}` };
}

/** What the teacher opens in Blender. It starts Blender again, unseen, on the job beside it. */
export const BUTTON = `# StoryStage's asset kit: gives a character a skeleton.
# In Blender: Scripting (at the top), Open, choose this file, then press Run Script (the triangle).
# It starts a second Blender, unseen, on the files beside it, and changes nothing else.
import os
import subprocess

import bpy

text = getattr(bpy.context.space_data, "text", None)
where = bpy.path.abspath(text.filepath) if text and text.filepath else __file__
here = os.path.dirname(os.path.abspath(where))
done = os.path.join(here, "done")
run = subprocess.run(
    [bpy.app.binary_path, ${RUN.map((a) => JSON.stringify(a)).join(', ')},
     os.path.join(here, "rig.py"), "--", os.path.join(here, "job.json"), done, "-"],
    capture_output=True, text=True, encoding="utf-8", errors="replace",
)
with open(os.path.join(here, "what happened.txt"), "w", encoding="utf-8") as f:
    f.write(run.stdout + "\\n" + run.stderr)
said = "Done. Go back to Claude and say it's finished." if run.returncode == 0 else (
    "It didn't work. Tell Claude: what happened.txt says why.")
bpy.context.window_manager.popup_menu(
    lambda self, context: self.layout.label(text=said), title="StoryStage")
print(said)
`;
