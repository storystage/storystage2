/**
 * Encodes the baked box (out/frames) in the formats 23.6 might export, for MapMap to try:
 * `node src/encode.ts`. Needs FFmpeg on the PATH (the owner's 9.1, 29 Nov).
 *
 * - `box-vp9.webm`: VP9 in WebM, what 23.6 exports for Pixera;
 * - `box-h264.mp4`: H.264 in MP4, what every system plays;
 * - `box-hap.mov`: HAP in QuickTime, the media servers' codec;
 * - `box-counter.mp4`: H.264 with the frame number burnt in, to see two layers keep in step.
 *
 * All at the show's frame rate, constant, and exactly its length.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const out = resolve(import.meta.dirname, '../out');
const { fps } = JSON.parse(readFileSync(join(out, 'layout.json'), 'utf8')) as { fps: number };
const input = [
  '-y',
  '-v',
  'error',
  '-framerate',
  String(fps),
  '-i',
  join(out, 'frames/box_%05d.png'),
];
const ffmpeg = (...args: string[]) =>
  execFileSync('ffmpeg', [...input, ...args], { stdio: 'inherit' });

ffmpeg(
  '-c:v',
  'libvpx-vp9',
  '-b:v',
  '0',
  '-crf',
  '30',
  '-row-mt',
  '1',
  '-pix_fmt',
  'yuv420p',
  '-r',
  String(fps),
  join(out, 'box-vp9.webm'),
);
ffmpeg(
  '-c:v',
  'libx264',
  '-crf',
  '18',
  '-pix_fmt',
  'yuv420p',
  '-movflags',
  '+faststart',
  '-r',
  String(fps),
  join(out, 'box-h264.mp4'),
);
ffmpeg('-c:v', 'hap', '-format', 'hap', '-r', String(fps), join(out, 'box-hap.mov'));
const font = process.platform === 'win32' ? 'C\\:/Windows/Fonts/arial.ttf' : 'DejaVuSans';
ffmpeg(
  '-vf',
  `drawtext=fontfile='${font}':text='%{frame_num}':start_number=1:fontsize=120:fontcolor=white:box=1:boxcolor=black:x=60:y=760`,
  '-c:v',
  'libx264',
  '-crf',
  '18',
  '-pix_fmt',
  'yuv420p',
  '-r',
  String(fps),
  join(out, 'box-counter.mp4'),
);
for (const f of ['box-vp9.webm', 'box-h264.mp4', 'box-hap.mov', 'box-counter.mp4'])
  console.log(
    f,
    execFileSync(
      'ffprobe',
      [
        '-v',
        'error',
        '-select_streams',
        'v:0',
        '-count_frames',
        '-show_entries',
        'stream=codec_name,width,height,r_frame_rate,nb_read_frames',
        '-of',
        'csv=p=0',
        join(out, f),
      ],
      { encoding: 'utf8' },
    ).trim(),
  );
