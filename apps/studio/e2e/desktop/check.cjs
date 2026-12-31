// node check.cjs <film.mp4> <folder for pictures>: is the film whole, and do words and sound agree?
const { spawnSync } = require('child_process'); const fs = require('fs'); const path = require('path');
const [film, out] = process.argv.slice(2); fs.mkdirSync(out, { recursive: true });
const run = (c, a) => spawnSync(c, a, { encoding: 'utf8', maxBuffer: 1 << 28 });
const p = JSON.parse(run('ffprobe', ['-v','error','-show_streams','-show_format','-count_packets','-of','json',film]).stdout);
for (const s of p.streams) console.log(s.codec_type, s.codec_name, s.width ? `${s.width}x${s.height}` : `${s.channels} ch`, `${(+s.duration).toFixed(2)} s`, `${s.nb_read_packets} packets`);
console.log(`${(fs.statSync(film).size / 1e6).toFixed(1)} MB, ${(+p.format.duration / 60).toFixed(2)} min`);
const all = run('ffmpeg', ['-hide_banner','-nostats','-v','error','-i',film,'-f','null','-']);
const whole = all.status === 0 && !all.stderr.trim(); if (!whole) process.exitCode = 1;
console.log('decoded to the end:', all.status === 0 && !all.stderr.trim() ? 'yes, no errors' : 'NO: ' + all.stderr.slice(0, 600));
const secs = (t) => t.split(':').reduce((a, b) => a * 60 + +b, 0);
const base = film.replace(/\.mp4$/i, '');
const cues = [...fs.readFileSync(base + '.vtt', 'utf8').matchAll(/([\d:.]+) --> ([\d:.]+).*\r?\n([^\r\n]+)/g)].map((m) => [secs(m[1]), secs(m[2]), m[3]]);
console.log(cues.length, 'captions; the last ends at', cues.at(-1)?.[1]);
console.log('beside it:', fs.readdirSync(path.dirname(film)).join(', '));
const loud = (at, len) => +(/mean_volume: ([-\d.]+)/.exec(run('ffmpeg', ['-hide_banner','-ss',String(Math.max(0, at)),'-t',String(len),'-i',film,'-vn','-af','volumedetect','-f','null','-']).stderr)?.[1] ?? NaN);
for (const [name, i] of [['start', 0], ['quarter', cues.length >> 2], ['middle', cues.length >> 1], ['three quarters', (cues.length * 3) >> 2], ['end', cues.length - 1]]) {
  const c = cues[i]; if (!c) continue;
  const mid = (c[0] + c[1]) / 2;
  run('ffmpeg', ['-v','error','-y','-ss',String(mid),'-i',film,'-frames:v','1',path.join(out, `${name}.png`)]);
  console.log(`${name}: ${c[0].toFixed(2)}-${c[1].toFixed(2)} "${c[2]}"; sound during ${loud(c[0], c[1] - c[0])} dB, just before ${loud(c[0] - 0.6, 0.5)} dB`);
}
// A line said again and again is the same sound, so each can be laid over the first: how far off is it?
const RATE = 8000;
const raw = spawnSync('ffmpeg', ['-v','error','-i',film,'-vn','-ac','1','-ar',String(RATE),'-f','f32le','-'], { maxBuffer: 1 << 30 }).stdout;
const pcm = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + (raw.length & ~3)));
const byText = new Map(); for (const c of cues) byText.set(c[2], [...(byText.get(c[2]) ?? []), c]);
for (const [text, all] of byText) {
  if (all.length < 3) continue;
  // The second is the pattern: the first may have more going on around it.
  const [a, b] = all[1]; const from = Math.round(a * RATE), len = Math.round((b - a) * RATE), reach = Math.round(0.5 * RATE);
  let pp = 0; for (let i = 0; i < len; i++) pp += pcm[from + i] ** 2;
  const found = all.map(([at]) => {
    const start = Math.round(at * RATE); let best = [-1, 0];
    for (let lag = -reach; lag <= reach; lag++) {
      let xy = 0, yy = 0;
      for (let i = 0; i < len; i++) { const y = pcm[start + lag + i] || 0; xy += pcm[from + i] * y; yy += y * y; }
      const like = xy / (Math.sqrt(pp * yy) || 1); if (like > best[0]) best = [like, lag];
    }
    return { at, like: best[0], ms: (best[1] / RATE) * 1000 };
  });
  const worst = found.reduce((m, f) => (Math.abs(f.ms) > Math.abs(m.ms) ? f : m)), least = found.reduce((m, f) => (f.like < m.like ? f : m));
  console.log(`"${text}" ${all.length} times, ${all[0][0].toFixed(1)} to ${all.at(-1)[0].toFixed(1)} s: the furthest from its caption is ${worst.ms.toFixed(1)} ms (at ${worst.at.toFixed(1)} s); the least alike is ${least.like.toFixed(2)} (at ${least.at.toFixed(1)} s)`);
  for (const i of [0, all.length >> 2, all.length >> 1, (all.length * 3) >> 2, all.length - 1]) console.log(`  at ${found[i].at.toFixed(2)} s: ${found[i].ms.toFixed(1)} ms off, ${found[i].like.toFixed(2)} alike`);
  if (Math.abs(worst.ms) > 50) process.exitCode = 1;
}
