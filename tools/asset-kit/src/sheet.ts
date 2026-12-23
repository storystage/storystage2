/** The page a teacher follows in StoryStage: what to press, in order, and what to type. */
const esc = (s: string) =>
  s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

import { severalSpeakers } from './script.ts';

export interface SheetSound {
  file: string;
  name: string;
  licenceWords: string;
  page?: string;
  maker?: string;
  length: number | null;
}
export interface Sheet {
  topic: string;
  pack?: {
    file: string;
    models: {
      name: string;
      kind: string;
      size: string;
      credit: string;
      note: string;
      picture?: string;
    }[];
  };
  script?: {
    file: string;
    title: string;
    logline: string;
    synopsis: string;
    scenes: number;
    lines: number;
    counted: string;
    speakers: { name: string; lines: number }[];
    look: string[];
  };
  sounds: SheetSound[];
  stays: string[];
}

export function sheetHtml(s: Sheet): string {
  const steps: string[] = [];
  if (s.script)
    steps.push(`<section><h2>The script</h2><ol>
<li>Start a new film. On the <b>Storyboard</b>, fill in the title, logline and synopsis. StoryStage asks for these first, and doesn't take them from the file.
<dl><dt>Title</dt><dd>${esc(s.script.title)}</dd><dt>Logline</dt><dd>${esc(s.script.logline) || '<i>to write</i>'}</dd><dt>Synopsis</dt><dd>${esc(s.script.synopsis).replace(/\n/g, '<br>') || '<i>to write</i>'}</dd></dl></li>
<li>Before adding any scene, press <b>Import a script</b> and choose <b>${esc(s.script.file)}</b>. It adds ${s.script.scenes} scene${s.script.scenes === 1 ? '' : 's'} and ${esc(s.script.counted)}.</li>
<li>Name the cast as the script does, so each line is said by the right character:
<table><tr><th>Name in the script</th><th>Lines to say</th></tr>${s.script.speakers.map((x) => `<tr><td>${esc(x.name)}${severalSpeakers(x.name) ? '<br><small>More than one speaker: see below</small>' : ''}</td><td>${x.lines}</td></tr>`).join('')}</table></li></ol>
${s.script.look.length ? `<h3>Look at these first</h3><ul>${s.script.look.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>` : ''}</section>`);
  if (s.pack)
    steps.push(`<section><h2>The models</h2><ol><li>Open <b>Settings</b>, then <b>Class set-up</b>. Under <b>Class models</b>, press <b>Open models\u2026</b></li>
<li>Choose <b>${esc(s.pack.file)}</b>. StoryStage checks each model, then says how many it added.</li>
<li>Look for them in Backstage by name. Their licences and credits come with them.</li></ol>
<table><tr><th></th><th>Name</th><th>What it is</th><th>Size</th><th>Credit line</th></tr>${s.pack.models
      .map(
        (m) =>
          `<tr><td>${m.picture ? `<img src="${m.picture}" alt="">` : ''}</td><td><b>${esc(m.name)}</b>${m.note ? `<br><small>${esc(m.note)}</small>` : ''}</td><td>${esc(m.kind)}</td><td>${esc(m.size)}</td><td>${esc(m.credit)}</td></tr>`,
      )
      .join('')}</table></section>`);
  if (s.sounds.length)
    steps.push(`<section><h2>The sounds</h2><p>Sounds are added to one film at a time. In the film, give the scene a frame on the <b>Storyboard</b> if it has none. Then on the <b>Production stage</b> change <b>Code</b> to <b>Sound</b>, and press <b>Import a sound\u2026</b> for each one. Play it, then type what's in its row.</p>
<table><tr><th>File, in the Sounds folder</th><th>Name</th><th>Licence to choose</th><th>Its page</th><th>Who made it</th></tr>${s.sounds
      .map(
        (x) =>
          `<tr><td>${esc(x.file)}${x.length ? `<br><small>${x.length < 10 ? x.length.toFixed(1) : Math.round(x.length)} s</small>` : ''}</td><td>${esc(x.name)}</td><td>${esc(x.licenceWords)}</td><td class="url">${esc(x.page ?? 'not asked for')}</td><td>${esc(x.maker ?? 'not asked for')}</td></tr>`,
      )
      .join('')}</table></section>`);
  if (s.stays.length)
    steps.push(
      `<section class="stays"><h2>These keep a film in school</h2><p>A film that uses any of these can be shown in class, but StoryStage won't export it for sharing outside school: ${s.stays.map((x) => `<b>${esc(x)}</b>`).join(', ')}.</p></section>`,
    );
  return `<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(s.topic)}: what to do in StoryStage</title><style>
body{font:16px/1.5 system-ui,sans-serif;color:#1d2433;background:#fff;max-width:60rem;margin:2rem auto;padding:0 1rem}
h1{font-size:1.7rem;line-height:1.2}h2{font-size:1.25rem;margin:2rem 0 .5rem}h3{font-size:1rem;margin:1rem 0 .3rem}
table{border-collapse:collapse;width:100%;margin:.6rem 0}th,td{text-align:left;vertical-align:top;padding:.45rem .6rem;border-bottom:1px solid #cfd6e0}
img{width:84px;height:84px;object-fit:contain;background:#eef3f8;border-radius:6px}.url{word-break:break-all}dt{font-weight:600;margin-top:.4rem}dd{margin:0}
small{color:#4a5468}.stays{border-left:4px solid #b45309;padding-left:1rem}li{margin:.35rem 0}section{break-inside:auto}tr{break-inside:avoid}
@media print{body{margin:0;max-width:none;font-size:12px}}</style></head><body><h1>${esc(s.topic)}: what to do in StoryStage</h1>${steps.join('\n')}</body></html>`;
}
