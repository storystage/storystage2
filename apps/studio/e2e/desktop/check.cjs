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
