/**
 * The contact sheet: every option for every need, drawn the same way, with a tick box and a notes
 * box for each. It is one page that works with no internet. The teacher ticks, writes, and sends
 * the choices back as plain words, by copying them or saving them as a file.
 */
const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ESCAPES[c]!);

export interface ContactOption {
  /** What the teacher calls it: A1, A2, B1. */
  code: string;
  name: string;
  /** Pictures and sound as `data:` addresses, so the page needs nothing else. */
  picture?: string;
  /** From the front, side and back. */
  others?: string;
  /** The Storyboard's black and white drawings of it. */
  drawings?: string[];
  /** Its front or its side, cut to its edges, with its real size in metres. */
  outline?: { picture: string; width: number; height: number };
  sound?: string;
  facts: string[];
  licence: string;
  credit?: string;
  page?: string;
  /** StoryStage has it already, so nothing needs importing. */
  inBackstage?: boolean;
  /** Its height, where there's no outline to stand beside the others. */
  height?: number;
  staysInSchool?: boolean;
  /** What Claude wants to say about it. */
  note?: string;
  look: string[];
  /** Why StoryStage would refuse it. It can't be ticked. */
  problems: string[];
}
export interface ContactNeed {
  code: string;
  need: string;
  why?: string;
  options: ContactOption[];
}
export interface Contact {
  topic: string;
  needs: ContactNeed[];
}

/** A child of 1.2 metres, to judge sizes by. */
const CHILD = 1.2;
const CHILD_PICTURE =
  '<svg viewBox="0 0 40 120" aria-hidden="true"><circle cx="20" cy="13" r="12"/><path d="M9 28h22a5 5 0 0 1 5 5v32h-6V40h-1v78H21V80h-2v38h-8V40h-1v25H4V33a5 5 0 0 1 5-5z"/></svg>';
const metres = (m: number) => (m < 1 ? `${Math.round(m * 100)} cm` : `${m.toFixed(1)} m`);

function sizes(options: readonly ContactOption[]): string {
  const shown = options.filter((o) => o.outline);
  const ours = options.filter((o) => o.height !== undefined);
  if (!shown.length) return '';
  const tallest = Math.max(CHILD, ...shown.map((o) => o.outline!.height));
  const across = CHILD / 3 + shown.reduce((n, o) => n + o.outline!.width, 0);
  const k = Math.min(170 / tallest, 620 / across);
  const px = (m: number) => Math.max(2, m * k).toFixed(1);
  return `<h3>Side by side, at their real sizes</h3><div class="sizes" role="img" aria-label="${esc(
    shown.map((o) => `${o.code} is ${metres(o.outline!.height)} tall`).join(', '),
  )}, beside a child of ${metres(CHILD)}">
<figure><span class="child" style="width:${px(CHILD / 3)}px;height:${px(CHILD)}px">${CHILD_PICTURE}</span><figcaption>A child,<br>${metres(CHILD)}</figcaption></figure>
${shown.map((o) => `<figure><img src="${o.outline!.picture}" alt="" style="width:${px(o.outline!.width)}px;height:${px(o.outline!.height)}px"><figcaption><b>${o.code}</b><br>${metres(o.outline!.height)}</figcaption></figure>`).join('\n')}</div>${ours.length ? `<p>Already in StoryStage: ${ours.map((o) => `<b>${o.code}</b> is ${metres(o.height!)} tall`).join(', ')}.</p>` : ''}`;
}

function card(o: ContactOption): string {
  const refused = o.problems.length > 0;
  const id = `n-${o.code}`;
  const link = o.page && /^https?:\/\//i.test(o.page) ? o.page : null;
  return `<li class="card${refused ? ' refused' : ''}">
${o.picture ? `<img class="main" src="${o.picture}" alt="${esc(o.name)}, seen from the front and one side">` : ''}
${o.others ? `<img class="others" src="${o.others}" alt="${esc(o.name)} from the front, the side and the back">` : ''}
${o.drawings?.length ? `<figure class="drawn"><div>${o.drawings.map((d, i) => `<img src="${d}" alt="${i ? '' : `Line drawings of ${esc(o.name)}`}">`).join('')}</div><figcaption>In the Storyboard</figcaption></figure>` : ''}
${o.sound ? `<audio controls preload="none" src="${o.sound}" aria-label="Play ${esc(o.name)}"></audio>` : ''}
<h3><span class="code">${o.code}</span> ${esc(o.name)}</h3>
<p>${o.facts.map(esc).join('<br>')}</p>
<p>${o.inBackstage ? '<b class="tag good">Already in StoryStage</b> ' : ''}${esc(o.licence)}${o.credit ? `<br><small>${esc(o.credit)}</small>` : ''}${link ? `<br><a href="${esc(link)}" target="_blank" rel="noopener noreferrer">Its page</a>` : ''}</p>
${o.staysInSchool ? '<p class="tag warn">A film that uses this must stay in school</p>' : ''}
${o.note ? `<p class="say">${esc(o.note)}</p>` : ''}
${o.look.length ? `<ul class="look">${o.look.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>` : ''}
${refused ? `<p class="tag bad">Can’t be used: ${esc([...new Set(o.problems)].join(' '))}</p>` : `<label class="tick"><input type="checkbox" data-code="${o.code}" data-name="${esc(o.name)}"> Use ${o.code}</label>`}
<label for="${id}">Notes on ${o.code}</label><textarea id="${id}" data-note="${o.code}" rows="2"></textarea></li>`;
}

/** Runs in the page. Kept to what every browser has, as a school's may be old. */
const SCRIPT = `(function () {
  var all = function (q, at) { return Array.prototype.slice.call((at || document).querySelectorAll(q)); };
  var out = document.getElementById('out'), said = document.getElementById('said');
  var title = document.body.getAttribute('data-topic'), key = 'storystage-contact:' + document.body.getAttribute('data-key');
  var fields = all('input[type=checkbox], textarea:not(#out)');
  function note(at) { return at.value.replace(/\\s+/g, ' ').trim(); }
  function write() {
    var lines = ['My choices for StoryStage: ' + title], open = [];
    all('section[data-need]').forEach(function (s) {
      var code = s.getAttribute('data-need'), name = s.getAttribute('data-name');
      var ticked = all('input[data-code]', s).filter(function (x) { return x.checked; });
      var none = s.querySelector('input[data-none]').checked;
      lines.push('', code + '. ' + name);
      ticked.forEach(function (x) { lines.push('USE ' + x.getAttribute('data-code') + ': ' + x.getAttribute('data-name')); });
      if (none) lines.push('LOOK AGAIN: ' + (ticked.length ? 'find more like this' : 'none of these'));
      if (!ticked.length && !none) { lines.push('NOT DECIDED'); open.push(code); }
      all('textarea[data-note]', s).forEach(function (t) { if (note(t)) lines.push('NOTE on ' + t.getAttribute('data-note') + ': ' + note(t)); });
    });
    var more = note(document.getElementById('more'));
    if (more) lines.push('', 'ANYTHING ELSE: ' + more);
    out.value = lines.join('\\n');
    said.textContent = open.length ? 'Still to decide: ' + open.join(', ') + '.' : 'Every need has an answer.';
    try { localStorage.setItem(key, JSON.stringify(fields.map(function (f) { return f.type === 'checkbox' ? f.checked : f.value; }))); } catch (e) {}
  }
  try {
    var kept = JSON.parse(localStorage.getItem(key) || 'null');
    if (kept && kept.length === fields.length) fields.forEach(function (f, i) { if (f.type === 'checkbox') f.checked = kept[i] === true; else f.value = String(kept[i]); });
  } catch (e) {}
  document.addEventListener('input', function (e) { if (e.target !== out) write(); });
  document.addEventListener('change', function (e) { if (e.target !== out) write(); });
  document.getElementById('copy').addEventListener('click', function () {
    var done = function () { said.textContent = 'Copied. Now paste it into your chat with Claude.'; };
    var byHand = function () {
      out.focus(); out.select();
      var ok = false; try { ok = document.execCommand('copy'); } catch (e) {}
      if (ok) done(); else said.textContent = 'Your choices are selected. Press Ctrl+C (Cmd+C on a Mac), then paste them into your chat with Claude.';
    };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(out.value).then(done, byHand); else byHand();
  });
  document.getElementById('save').addEventListener('click', function () {
    var a = document.createElement('a');
    a.href = 'data:text/plain;charset=utf-8,' + encodeURIComponent(out.value);
    a.download = document.body.getAttribute('data-file');
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    said.textContent = 'Saved as “' + a.download + '”, usually in your Downloads folder. Tell Claude it’s there.';
  });
  write();
})();`;

const STYLE = `*{box-sizing:border-box}body{font:17px/1.5 system-ui,sans-serif;color:#1d2433;background:#f4f6f9;margin:0}
main{max-width:76rem;margin:0 auto;padding:1.5rem 1rem 3rem}h1{font-size:1.8rem;line-height:1.2;margin:.2rem 0 .6rem}h2{font-size:1.35rem;margin:0}h3{font-size:1.05rem;margin:.6rem 0 .2rem}p{margin:.35rem 0}
section{background:#fff;border:1px solid #cfd6e0;border-radius:12px;padding:1rem 1.1rem;margin:1.2rem 0}
.cards{list-style:none;padding:0;margin:.8rem 0;display:grid;grid-template-columns:repeat(auto-fill,minmax(15.5rem,1fr));gap:1rem}
.card{border:2px solid #cfd6e0;border-radius:10px;padding:.7rem;display:flex;flex-direction:column}.card:has(input[data-code]:checked){border-color:#0f6b5c;background:#effaf7}
.card label[for]{font-size:.9rem;margin-top:auto;padding-top:.5rem}.refused .main,.refused .others{opacity:.55}
img.main{width:100%;aspect-ratio:1;object-fit:contain;background:#e2ecf4;border-radius:8px}img.others{width:100%;margin-top:.3rem;border-radius:6px}.say{background:#eef1f6;border-radius:6px;padding:.4rem .5rem;font-size:.9rem}.drawn{margin:.3rem 0 .4rem}.drawn div{display:flex;gap:.4rem;justify-content:space-around;background:#fff;border:1px solid #c5cedb;border-radius:6px;padding:.35rem}.drawn img{flex:0 1 auto;min-width:0;max-width:32%;height:4.6rem;object-fit:contain}.drawn img:only-child{max-width:95%}.drawn figcaption{font-size:.8rem;color:#48566a;text-align:center}.refused .drawn{opacity:.55}audio{width:100%}
.code{background:#1d2433;color:#fff;border-radius:6px;padding:.05rem .45rem}small{color:#4a5468}a{color:#0b5cad}
.tick{display:flex;align-items:center;gap:.6rem;font-weight:700;padding:.5rem 0;cursor:pointer}input[type=checkbox]{width:1.5rem;height:1.5rem;flex:none;accent-color:#0f6b5c}
textarea{width:100%;font:inherit;padding:.45rem;border:1px solid #6b7688;border-radius:6px;background:#fff;color:inherit;resize:vertical}
.tag{font-weight:600}.good{color:#0f6b5c}.warn{color:#8a3d00}.bad{color:#a11212}.look{margin:.3rem 0;padding-left:1.1rem;color:#8a3d00}
.sizes{display:flex;align-items:flex-end;gap:1.4rem;overflow-x:auto;padding:.6rem;background:#e2ecf4;border-radius:8px}figure{margin:0;text-align:center;font-size:.85rem}.sizes img,.child{display:block;margin:0 auto}.child svg{width:100%;height:100%;fill:#5c6a80}
button{font:inherit;font-weight:700;padding:.6rem 1.1rem;border-radius:8px;border:2px solid #0f6b5c;background:#0f6b5c;color:#fff;cursor:pointer;margin:.3rem .5rem .3rem 0}button.second{background:#fff;color:#0f6b5c}
:focus-visible{outline:3px solid #0b5cad;outline-offset:2px}
@media print{body{background:#fff;font-size:12px}section{break-inside:auto}.card,.sizes{break-inside:avoid}button,audio,.send p{display:none}}`;

export function contactHtml(c: Contact, file: string): string {
  const key = `${c.topic}|${c.needs.map((n) => n.options.map((o) => `${o.code}${o.name}`).join()).join('|')}`;
  return `<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; media-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<title>Choose for ${esc(c.topic)}</title><style>${STYLE}</style></head>
<body data-topic="${esc(c.topic)}" data-key="${esc(key)}" data-file="${esc(file)}"><main>
<h1>Choose for ${esc(c.topic)}</h1>
<p>Tick what you’d like to use. You can tick more than one for each need, or none. Write anything you’d like changed in the notes, such as “taller” or “call it Gull Rock”. Then send your choices to Claude, with the buttons at the bottom.</p>
${c.needs
  .map(
    (
      n,
    ) => `<section data-need="${n.code}" data-name="${esc(n.need)}" aria-labelledby="h-${n.code}"><h2 id="h-${n.code}">${n.code}. ${esc(n.need)}</h2>${n.why ? `<p>${esc(n.why)}</p>` : ''}
<ul class="cards">${n.options.map(card).join('\n')}</ul>
${sizes(n.options)}
<label class="tick"><input type="checkbox" data-none="${n.code}"> Look for others for “${esc(n.need)}”</label></section>`,
  )
  .join('\n')}
<section class="send" aria-labelledby="h-send"><h2 id="h-send">Send your choices to Claude</h2>
<label for="more">Anything else Claude should know</label><textarea id="more" rows="2"></textarea>
<p><button type="button" id="copy">Copy my choices</button><button type="button" id="save" class="second">Save my choices as a file</button></p>
<p id="said" role="status"></p>
<label for="out">Your choices, as Claude will read them</label><textarea id="out" rows="10" readonly></textarea></section>
</main><script>${SCRIPT}</script></body></html>`;
}
