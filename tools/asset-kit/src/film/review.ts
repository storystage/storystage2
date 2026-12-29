/**
 * The review page of each stage: every frame with a comment box under it, what the viewer can do,
 * the cast, and a decision, sent back to Claude as plain words. One page that works with no
 * internet, laid out like the kit's contact sheet.
 */
const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
import { APP, APP_WORDS as W } from './app-words.ts';
import { REVIEW_MARK } from './review-mark.ts';

export const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ESCAPES[c]!);

export interface ReviewFrame {
  readonly name: string;
  readonly shot: string;
  readonly seconds: number;
  /** An SVG. */
  readonly drawing: string;
  readonly caption: string;
  readonly lines: readonly { readonly who: string | null; readonly text: string }[];
  /** "What happens", "Camera", "Effects", "Sound". */
  readonly plan: readonly (readonly [string, string])[];
  /** Real pictures from the film, as `data:` addresses: its start, middle and end. */
  readonly pictures?: readonly { readonly at: string; readonly url: string }[];
  /** The automatic check's words, in the Production stage. */
  readonly checks?: readonly string[];
  readonly after?: string;
}
export interface ReviewChoice {
  readonly name: string;
  readonly does: string;
  readonly how: string;
  readonly kind: 'choice' | 'extra';
  readonly goes?: string;
  readonly from: 'script' | 'suggested';
  readonly problems?: readonly string[];
}
export interface ReviewScene {
  readonly name: string;
  readonly number: number;
  readonly heading: string;
  readonly place: string;
  readonly frames: readonly ReviewFrame[];
  readonly viewer: readonly ReviewChoice[];
  readonly leads?: string;
}
export interface ReviewCast {
  readonly name: string;
  /** Not of a voice nobody sees. */
  readonly model?: string;
  readonly height?: string;
  readonly picture?: string;
  readonly drawing: string;
  readonly why?: string;
  readonly voice?: string;
  readonly credit: string;
  readonly others: readonly { readonly name: string; readonly picture?: string }[];
}
export interface ReviewPage {
  readonly stage: 'storyboard' | 'film';
  readonly title: string;
  readonly version: number;
  readonly code: string;
  readonly kind: 'linear' | 'interactive';
  readonly logline: string;
  readonly synopsis: string;
  readonly seconds: number;
  readonly file: string;
  readonly cast: readonly ReviewCast[];
  readonly scenes: readonly ReviewScene[];
  /** Every model that's drawn or pictured on the page, with its maker's credit. */
  readonly models: readonly { readonly name: string; readonly credit: string }[];
  /** The drawings, once each (`Drawings.shared`). */
  readonly drawings: string;
  /** What the person should know first, such as why there are no pictures. */
  readonly notes: readonly string[];
}

const clock = (s: number) =>
  s < 60 ? `${Math.round(s)} seconds` : `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`;
const comment = (on: string, label: string, rows = 2) => {
  const id = `c-${on.replace(/\W+/g, '-')}`;
  return `<label for="${id}">${esc(label)}</label><textarea id="${id}" data-on="${esc(on)}" rows="${rows}"></textarea>`;
};

function frame(f: ReviewFrame): string {
  return `<li class="frame" id="f-${f.name.replace('.', '-')}"><h4><span class="code">${f.name}</span> ${esc(f.shot)} <small>${f.seconds.toFixed(1).replace('.0', '')} s</small></h4>
<figure>${f.drawing}${f.pictures ? '<figcaption>The storyboard</figcaption>' : ''}</figure>
${f.pictures?.length ? `<div class="pictures">${f.pictures.map((p) => `<figure><img src="${p.url}" alt="Frame ${f.name}, ${esc(p.at)}" loading="lazy"><figcaption>${esc(p.at)}</figcaption></figure>`).join('')}</div>` : ''}
<p class="caption">${esc(f.caption)}</p>
${f.lines.length ? `<div class="lines">${f.lines.map((l) => (l.who ? `<p><b>${esc(l.who)}</b> ${esc(l.text)}</p>` : `<p class="act">${esc(l.text)}</p>`)).join('')}</div>` : ''}
${f.plan.length ? `<dl>${f.plan.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>` : ''}
${f.checks?.length ? `<ul class="look">${f.checks.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>` : ''}
${comment(f.name, `Your comments on ${f.name}`)}</li>`;
}

function viewer(s: ReviewScene): string {
  if (!s.viewer.length) return '';
  return `<div class="viewer"><h4>What the viewer can do in this scene</h4><ul>${s.viewer
    .map(
      (
        v,
      ) => `<li><p><b>${esc(v.does)}</b> <span class="tag ${v.from === 'script' ? 'good' : 'new'}">${v.from === 'script' ? 'In the script' : 'Suggested by Claude'}</span><br>
${esc(v.how)}. ${v.kind === 'extra' ? 'Something small happens, and the story carries on.' : `Leads to ${esc(v.goes ?? '')}.`}</p>
${v.problems?.length ? `<ul class="look">${v.problems.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>` : ''}
${comment(`${s.name} ${v.name}`, `Your comments on “${v.does}”`, 1)}</li>`,
    )
    .join('')}</ul></div>`;
}

function scene(s: ReviewScene): string {
  const main = s.frames.filter((f) => !f.after);
  const branches = s.viewer.filter((v) => s.frames.some((f) => f.after === v.name));
  return `<section aria-labelledby="h-${s.name}"><h2 id="h-${s.name}">Scene ${s.number}. ${esc(s.heading)}</h2><p>${esc(s.place)}</p>
<ul class="frames">${main.map(frame).join('\n')}</ul>
${viewer(s)}
${branches
  .map(
    (v) =>
      `<h3>After “${esc(v.does)}”</h3><ul class="frames">${s.frames
        .filter((f) => f.after === v.name)
        .map(frame)
        .join('\n')}</ul>`,
  )
  .join('\n')}
${s.leads ? `<p class="leads">${esc(s.leads)}</p>` : ''}
${comment(`scene ${s.number}`, `Your comments on the whole of scene ${s.number}`)}</section>`;
}

function person(c: ReviewCast, stage: ReviewPage['stage']): string {
  const pick = stage === 'storyboard' && c.others.length > 0;
  const name = `cast-${c.name.replace(/\W+/g, '-')}`;
  return `<li class="card">${c.picture ? `<img src="${c.picture}" alt="${esc(c.model ?? '')}">` : ''}${c.drawing}
<h3>${esc(c.name)}</h3><p>${c.model ? `${esc(c.model)}, ${esc(c.height ?? '')}` : 'Heard, and never seen'}${c.voice ? `<br>Voice: ${esc(c.voice)}` : ''}</p>${c.why ? `<p>${esc(c.why)}</p>` : ''}<p><small>${esc(c.credit)}</small></p>
${
  pick
    ? `<fieldset><legend>Play ${esc(c.name)} with</legend><label><input type="radio" name="${name}" data-cast="${esc(c.name)}" value="" checked> ${esc(c.model ?? '')}</label>${c.others
        .map(
          (o) =>
            `<label><input type="radio" name="${name}" data-cast="${esc(c.name)}" value="${esc(o.name)}">${o.picture ? `<img class="small" src="${o.picture}" alt="">` : ''} ${esc(o.name)}</label>`,
        )
        .join('')}</fieldset>`
    : ''
}
${comment(c.name, `Your comments on ${c.name}`, 1)}</li>`;
}

/** Runs in the page. Kept to what every browser has, as a school's may be old. */
const SCRIPT = `(function () {
  var all = function (q) { return Array.prototype.slice.call(document.querySelectorAll(q)); };
  var body = document.body, out = document.getElementById('out'), said = document.getElementById('said');
  var stage = body.getAttribute('data-stage'), key = 'storystage-review:' + body.getAttribute('data-key');
  var fields = all('input, textarea:not(#out)');
  function note(at) { return at.value.replace(/\\s+/g, ' ').trim(); }
  function write() {
    var lines = ['My review of the ' + stage + ': ' + body.getAttribute('data-title'), 'Version: ' + body.getAttribute('data-version'), 'Code: ' + body.getAttribute('data-code')];
    var yes = document.getElementById('yes').checked, no = document.getElementById('no').checked, n = 0, casts = 0;
    lines.push('DECISION: ' + (yes ? body.getAttribute('data-yes') : no ? 'NOT YET. Please make my changes and show me again.' : 'NOT DECIDED'), '');
    all('input[data-cast]').forEach(function (r) { if (r.checked && r.value) { casts++; lines.push('CAST ' + r.getAttribute('data-cast') + ': use ' + r.value); } });
    all('textarea[data-on]').forEach(function (t) { if (note(t)) { n++; lines.push('COMMENT on ' + t.getAttribute('data-on') + ': ' + note(t)); } });
    var more = note(document.getElementById('more'));
    if (more) lines.push('ANYTHING ELSE: ' + more);
    if (!n && !more && !casts) lines.push('No comments.');
    out.value = lines.join('\\n');
    said.textContent = !yes && !no ? 'Choose one of the two above, then send your review.' : n + (n === 1 ? ' comment.' : ' comments.') + (yes && casts ? ' You have asked for different cast, so choose “Not yet” to see them first.' : '');
    try { localStorage.setItem(key, JSON.stringify(fields.map(function (f) { return f.type === 'radio' ? f.checked : f.value; }))); } catch (e) {}
  }
  try {
    var kept = JSON.parse(localStorage.getItem(key) || 'null');
    if (kept && kept.length === fields.length) fields.forEach(function (f, i) { if (f.type === 'radio') f.checked = kept[i] === true; else f.value = String(kept[i]); });
  } catch (e) {}
  document.addEventListener('input', function (e) { if (e.target !== out) write(); });
  document.addEventListener('change', function (e) { if (e.target !== out) write(); });
  all('.copy').forEach(function (b) { b.addEventListener('click', function () {
    write();
    var done = function () { said.textContent = 'Copied. Now paste it into your chat with Claude.'; };
    var byHand = function () {
      out.focus(); out.select();
      var ok = false; try { ok = document.execCommand('copy'); } catch (e) {}
      if (ok) done(); else said.textContent = 'Your review is selected. Press Ctrl+C (Cmd+C on a Mac), then paste it into your chat with Claude.';
    };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(out.value).then(done, byHand); else byHand();
  }); });
  document.getElementById('save').addEventListener('click', function () {
    write();
    var a = document.createElement('a');
    a.href = 'data:text/plain;charset=utf-8,' + encodeURIComponent(out.value);
    a.download = body.getAttribute('data-file');
    body.appendChild(a); a.click(); body.removeChild(a);
    said.textContent = 'Saved as “' + a.download + '”, usually in your Downloads folder. Tell Claude it’s there.';
  });
  write();
})();`;

const STYLE = `*{box-sizing:border-box}body{font:17px/1.5 system-ui,sans-serif;color:#1d2433;background:#f4f6f9;margin:0}
main{max-width:84rem;margin:0 auto;padding:1.5rem 1rem 3rem}h1{font-size:1.8rem;line-height:1.2;margin:.2rem 0 .6rem}h2{font-size:1.35rem;margin:0}h3{font-size:1.1rem;margin:.8rem 0 .3rem}h4{font-size:1rem;margin:0 0 .4rem}p{margin:.35rem 0}
section{background:#fff;border:1px solid #cfd6e0;border-radius:12px;padding:1rem 1.1rem;margin:1.2rem 0}ul{padding-left:1.1rem}
.frames,.cards{list-style:none;padding:0;margin:.8rem 0;display:grid;grid-template-columns:repeat(auto-fill,minmax(min(24rem,100%),1fr));gap:1.1rem}.cards{grid-template-columns:repeat(auto-fill,minmax(min(16rem,100%),1fr))}
.frame,.card{border:2px solid #cfd6e0;border-radius:10px;padding:.8rem;display:flex;flex-direction:column;min-width:0}
.frame>label,.card>label{font-size:.9rem;margin-top:auto;padding-top:.5rem}
.drawing{display:block;width:100%;aspect-ratio:16/9;background:#fff;border:1px solid #1d2433;border-radius:4px;overflow:hidden}
figure{margin:0}figcaption{font-size:.82rem;color:#48566a;text-align:center}
.pictures{display:grid;grid-template-columns:repeat(3,1fr);gap:.3rem;margin-top:.4rem}.pictures img{width:100%;display:block;border-radius:4px;aspect-ratio:16/9;object-fit:cover;background:#222}
.film .pictures{grid-template-columns:1fr 1fr}.film .pictures figure:last-child{grid-column:1/-1;grid-row:1}.film .drawing{width:62%;margin:0 auto}
.film .frames{grid-template-columns:repeat(auto-fill,minmax(min(30rem,100%),1fr))}
.caption{font-weight:600}.lines{border-left:3px solid #b9c4d3;padding-left:.6rem}.act{color:#48566a;font-style:italic}
dl{margin:.3rem 0;display:grid;grid-template-columns:auto 1fr;gap:.1rem .7rem;font-size:.92rem}dt{font-weight:600;color:#48566a}dd{margin:0}
.card img{width:100%;aspect-ratio:1;object-fit:contain;background:#e2ecf4;border-radius:8px}.card img.small{width:2.6rem;height:2.6rem;flex:none}.one{height:5rem;max-width:100%;margin:.4rem auto 0;display:block}
fieldset{border:1px solid #b9c4d3;border-radius:8px;margin:.4rem 0;padding:.3rem .6rem}legend{font-weight:600;font-size:.92rem}fieldset label{display:flex;gap:.5rem;align-items:center;padding:.25rem 0}
input[type=radio]{width:1.3rem;height:1.3rem;flex:none;accent-color:#0f6b5c}.decide label{font-weight:700;font-size:1.05rem}
.code{background:#1d2433;color:#fff;border-radius:6px;padding:.05rem .45rem}small{color:#4a5468;font-weight:400}
textarea{width:100%;font:inherit;padding:.45rem;border:1px solid #6b7688;border-radius:6px;background:#fff;color:inherit;resize:vertical}
.viewer{background:#eef4fb;border-radius:10px;padding:.7rem .9rem;margin:.8rem 0}.viewer>ul{list-style:none;padding:0;display:grid;gap:.8rem;grid-template-columns:repeat(auto-fill,minmax(min(20rem,100%),1fr))}
.tag{font-size:.82rem;font-weight:600;border-radius:5px;padding:.08rem .4rem;white-space:nowrap}.good{color:#0b5a4d;background:#dff3ee}.new{color:#7a3500;background:#fdebd8}.look{margin:.3rem 0;color:#8a3d00}.leads{font-weight:600}
.notes{background:#fff7e6;border:1px solid #e6cf9a;border-radius:10px;padding:.5rem 1rem}
button{font:inherit;font-weight:700;padding:.6rem 1.1rem;border-radius:8px;border:2px solid #0f6b5c;background:#0f6b5c;color:#fff;cursor:pointer;margin:.3rem .5rem .3rem 0}button.second{background:#fff;color:#0f6b5c}
:focus-visible{outline:3px solid #0b5cad;outline-offset:2px}
@media print{body{background:#fff;font-size:11px}section{border:0;padding:0}.frames{grid-template-columns:1fr 1fr 1fr}.frame,.card{break-inside:avoid}button,.send>p{display:none}}`;

/** Where the person watches it, and where the finished film is made: in StoryStage, by them. */
export function inStoryStage(p: Pick<ReviewPage, 'stage' | 'kind' | 'file'>): string {
  const b = (words: string) => `<b>${esc(words)}</b>`;
  const menu = `Press the film’s name at the top, beside the StoryStage logo (it says “${esc(W.untitled)}” the first time)`;
  const open = `<li>Open <a href="${APP}" target="_blank" rel="noopener">StoryStage</a>. ${menu}, then ${b(`${W.openCopy}…`)}, and choose “${esc(p.file)}”.</li>`;
  if (p.stage === 'storyboard')
    return `<section class="open" aria-labelledby="h-open"><h2 id="h-open">See the draft in StoryStage</h2><ol>${open}
<li>The Storyboard has every drawing, caption and plan. Use ${b(W.print)} for a copy on paper, and ${b(W.exportScript)} for the script.</li></ol>
<p>There’s nothing to play or export yet: the film is made after you approve this storyboard. <b>Write your changes on this page.</b> Claude works from here, and doesn’t see changes made in your StoryStage copy.</p></section>`;
  return `<section class="open" aria-labelledby="h-open"><h2 id="h-open">Watch it in StoryStage, and export your finished film there</h2><ol>${open}
<li>In the ${b(W.screening)}, press ${b(W.voices)} if you see it, and wait for it to finish. Then press ${b(W.play)} and watch it all.${p.kind === 'interactive' ? ' Click everything, in every order.' : ''}</li>
<li>Want something different? Write it under the frames below, and Claude makes a new version. Or change it yourself in the ${b(W.production)}. If StoryStage offers to set up a scene from your storyboard, choose ${b(W.notNow)}: Claude has already done it. Then press the film’s name again and use ${b(W.saveCopy)} to keep your changes safe. Carry on with that copy: Claude doesn’t see changes made there, so a new version from Claude won’t have them.</li>
<li>When you’re happy, press ${b(W.exportFilm)} in the ${b(W.screening)}. Choose the size, the title card and the captions, and press ${b(W.exportFilm)} again. In Chrome and Edge, StoryStage asks for a folder to save the video in, either straight away or once it’s made (${b(`${W.chooseFolder}…`)}). Its caption files go beside it.${p.kind === 'interactive' ? ' Nobody can click in a video, so to share the story to play, share the StoryStage file.' : ''}</li>
<li>Need more? The Storyboard has ${b(W.print)} and ${b(W.exportScript)}.</li></ol>
<p>A video from Claude is only for checking. It says “${REVIEW_MARK}” on every picture.</p></section>`;
}

/** Each model's credit once, under the names that share it. */
export function credits(models: ReviewPage['models']): string {
  const by = new Map<string, Set<string>>();
  for (const { name, credit } of models)
    if (credit) by.set(credit, (by.get(credit) ?? new Set()).add(name));
  if (!by.size) return '';
  return `<section aria-labelledby="h-credits"><h2 id="h-credits">Who made the models</h2><ul>${[
    ...by,
  ]
    .map(
      ([credit, names]) =>
        `<li><small><b>${esc([...names].join(', '))}</b>: ${esc(credit)}</small></li>`,
    )
    .join('')}</ul></section>`;
}

export function reviewHtml(p: ReviewPage): string {
  const film = p.stage === 'film';
  const count = p.scenes.reduce((n, s) => n + s.frames.length, 0);
  const suggested = p.scenes.flatMap((s) => s.viewer).filter((v) => v.from === 'suggested').length;
  const name = film ? 'The film' : 'The storyboard';
  const yes = film ? 'APPROVED. The film is finished.' : 'APPROVED. Go on to the Production stage.';
  return `<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<title>${esc(p.title)}: ${name.toLowerCase()} ${p.version}</title><style>${STYLE}</style></head>
<body class="${p.stage}" data-stage="${p.stage}" data-title="${esc(p.title)}" data-version="${p.version}" data-code="${p.code}" data-key="${esc(`${p.title}|${p.stage}|${p.version}|${p.code}`)}" data-yes="${yes}" data-file="${esc(`Review of ${p.stage} ${p.version}.txt`)}">${p.drawings}<main>
<h1>${esc(p.title)}: ${name.toLowerCase()}, version ${p.version}</h1>
<p>${p.kind === 'linear' ? 'A linear film' : 'An interactive film'}, about ${clock(p.seconds)}${p.kind === 'interactive' ? ' for one way through' : ''}: ${p.scenes.length} ${p.scenes.length === 1 ? 'scene' : 'scenes'}, ${count} frames.</p>
<p>${
    film
      ? 'Each frame has its storyboard drawing, and pictures taken from the film itself. Watch the film in StoryStage too: it moves, and it has sound.'
      : 'Each drawing shows how its shot ends. Nothing has been coded yet: that starts only when you approve this.'
  } Write what you’d like changed under any frame, then send your review to Claude with the buttons at the bottom. Leave a box empty if you’re happy.</p>
${suggested && !film ? `<p><b>${suggested} of the viewer’s choices ${suggested === 1 ? 'was' : 'were'} suggested by Claude</b>, not in the script. They’re marked. Say if you don’t want one.</p>` : ''}
${p.notes.length ? `<div class="notes">${p.notes.map((n) => `<p>${esc(n)}</p>`).join('')}</div>` : ''}
${inStoryStage(p)}
<section aria-labelledby="h-story"><h2 id="h-story">The story</h2><p><b>${esc(p.logline)}</b></p><p>${esc(p.synopsis)}</p>${comment('the story', 'Your comments on the story')}</section>
<section aria-labelledby="h-cast"><h2 id="h-cast">The cast</h2><ul class="cards">${p.cast.map((c) => person(c, p.stage)).join('\n')}</ul></section>
${p.scenes.map(scene).join('\n')}
<section class="send" aria-labelledby="h-send"><h2 id="h-send">Send your review to Claude</h2>
<label for="more">Anything else Claude should know</label><textarea id="more" rows="3"></textarea>
<fieldset class="decide"><legend>Your decision</legend><label><input type="radio" name="decision" id="no"> Not yet. Make my changes and show me again.</label><label><input type="radio" name="decision" id="yes"> ${film ? 'I’m happy with the film.' : 'I approve this storyboard. Go on to the Production stage.'}</label></fieldset>
<p><button type="button" class="copy">Copy my review</button><button type="button" id="save" class="second">Save my review as a file</button></p>
<p id="said" role="status"></p>
<label for="out">Your review, as Claude will read it</label><textarea id="out" rows="10" readonly></textarea>
<p><small>The StoryStage file that goes with this page is “${esc(p.file)}”.</small></p></section>
${credits(p.models)}
</main><script>${SCRIPT}</script></body></html>`;
}
