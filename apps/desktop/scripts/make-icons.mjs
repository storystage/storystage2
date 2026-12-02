// Makes every app icon from the logo mark: `node scripts/make-icons.mjs` in apps/desktop.
//
// The sources are in ../icon-source (the brand pack's mark, Brand/01-logo, December 2026):
// - app-icon.svg, the rounded tile, for Windows and Android's older launchers;
// - app-icon-macos.svg, the same tile on Apple's 824-of-1024 grid, for the macOS icon;
// - app-icon-ios.svg, square to the edges, since iPadOS rounds the corners itself;
// - android-foreground.svg, Android's adaptive icon's front layer, over the tile's colour;
// - android-round.svg, the same mark on the tile's colour, for older launchers' round icon,
//   which would otherwise cut the rounded tile's lamp at the circle.
//
// Tauri's icon command makes each set; this keeps the macOS and iPad sets from their own sources.
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const desktop = resolve(import.meta.dirname, '..');
const source = join(desktop, 'icon-source');
const icons = join(desktop, 'src-tauri/icons');
const TILE = '#2B2520';
const temp = mkdtempSync(join(tmpdir(), 'storystage-icons-'));

const tauri = (input, out, ...more) =>
  execFileSync('corepack', ['pnpm', 'exec', 'tauri', 'icon', input, '-o', out, ...more], {
    cwd: desktop,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });

try {
  const manifest = join(source, 'icons.json');
  writeFileSync(
    manifest,
    JSON.stringify({
      default: 'app-icon.svg',
      bg_color: TILE,
      android_fg: 'android-foreground.svg',
      android_fg_scale: 100,
    }),
  );
  // Paths relative to apps/desktop: on Windows the command goes through a shell, which would split
  // a path with spaces.
  tauri('icon-source/icons.json', join(temp, 'all'));
  rmSync(manifest);
  tauri('icon-source/app-icon-macos.svg', join(temp, 'macos'));
  tauri('icon-source/app-icon-ios.svg', join(temp, 'ios'), '--ios-color', TILE);
  tauri('icon-source/android-round.svg', join(temp, 'round'));

  cpSync(join(temp, 'all'), icons, { recursive: true });
  cpSync(join(temp, 'macos/icon.icns'), join(icons, 'icon.icns'));
  cpSync(join(temp, 'ios/ios'), join(icons, 'ios'), { recursive: true });
  // Saved as RGB, with no alpha channel: App Store Connect can refuse an app icon that has one,
  // even when every pixel is opaque (ITMS-90717; S8's review of #934). Needs FFmpeg.
  for (const file of readdirSync(join(icons, 'ios')).filter((f) => f.endsWith('.png'))) {
    const png = join(icons, 'ios', file);
    const rgb = join(temp, `rgb-${file}`);
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', png, '-pix_fmt', 'rgb24', rgb]);
    cpSync(rgb, png);
  }

  // Android's adaptive background is the tile's colour, not a picture of it.
  const android = join(icons, 'android');
  for (const density of ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi']) {
    const folder = `mipmap-${density}`;
    rmSync(join(android, folder, 'ic_launcher_background.png'), { force: true });
    cpSync(
      join(temp, 'round/android', folder, 'ic_launcher_round.png'),
      join(android, folder, 'ic_launcher_round.png'),
    );
  }
  writeFileSync(
    join(android, 'mipmap-anydpi-v26/ic_launcher.xml'),
    '<?xml version="1.0" encoding="utf-8"?>\n<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n  <foreground android:drawable="@mipmap/ic_launcher_foreground"/>\n  <background android:drawable="@color/ic_launcher_background"/>\n</adaptive-icon>',
  );
  writeFileSync(
    join(android, 'values/ic_launcher_background.xml'),
    `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n  <color name="ic_launcher_background">${TILE}</color>\n</resources>`,
  );
} finally {
  rmSync(temp, { recursive: true, force: true });
}
