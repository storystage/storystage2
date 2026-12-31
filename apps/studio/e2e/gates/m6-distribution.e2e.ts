import { expect, test } from '@playwright/test';
import { ALL_FORMATS, BufferSource, Input } from 'mediabunny';
import { inFolder, readFromFolder, standInFolder } from '../filmFolder.ts';
import { openSettings, settingsTab } from '../openSettings.ts';

// The M6 gate, "Distribution" (workplan section 5; WP18.2): signed apps for Windows, macOS, iPad
// and Android; the browser version live; MP4 export works. The manual script is
// docs/test/M6-distribution.md, and most of this gate is the owner's, on the devices: installing
// the signed apps and playing the film in each one's own player. This is the part CI can check on
// every pull request: the export, from the Screening room to the files saved, read back.
//
// The native layer's parts of WP15's done-when have their own tests in CI (desktop.yml): the
// policy and the school lock, the allowlist that refuses an unlisted model or system prompt, and
// thirty clients backing off without a retry storm. The rollback drill is spec 05, section 4.7.

/** The MP4 read back: its tracks, size, frames and length, as the export's own test reads them. */
async function readBack(bytes: Uint8Array) {
  const input = new Input({ formats: ALL_FORMATS, source: new BufferSource(bytes) });
  const video = await input.getPrimaryVideoTrack();
  const audio = await input.getPrimaryAudioTrack();
  return {
    duration: await input.computeDuration(),
    video: video && {
      codec: video.codec,
      width: video.codedWidth,
      height: video.codedHeight,
      frames: (await video.computePacketStats()).packetCount,
    },
    audio: audio && { codec: audio.codec, channels: audio.numberOfChannels },
  };
}

test('M6: the three-scene film exports to an MP4, with its captions saved beside it', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await standInFolder(page);
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto('/?example');

  await page.getByRole('tab', { name: /Screening room/ }).click();
  await page.getByRole('button', { name: 'Export film' }).click();
  const dialog = page.getByRole('dialog', { name: 'Export film' });
  await expect(dialog).toBeVisible();
  // The automatic check runs first; the film can be exported whatever it finds.
  await expect(dialog.getByText('Checking the film against its storyboard…')).toHaveCount(0, {
    timeout: 60_000,
  });
  await dialog.getByRole('textbox', { name: 'Under the title' }).fill('A film by Gate Class');
  await dialog.getByRole('button', { name: 'Export film' }).click();
  // Chromium asks for a folder as Export film is pressed, and the film is written there as it's
  // made (11.11), so nothing more is pressed.
  await expect(dialog.getByText(/is saved, with its captions beside it\./)).toBeVisible({
    timeout: 200_000,
  });

  const title = 'The Lost Penguin (demo)';
  expect(Object.keys(await inFolder(page)).sort()).toEqual(
    ['.mp4', '.srt', '.vtt'].map((end) => `${title}${end}`),
  );

  // The MP4: H.264 at 720p, 30 frames a second for the whole film. The demo has no speak lines,
  // so nothing in it makes a sound; a film that has one carries AAC (the export's own test).
  const film = await readBack(await readFromFolder(page, `${title}.mp4`));
  console.log(`M6 export: ${JSON.stringify(film)}`);
  expect(film.video).toMatchObject({ codec: 'avc', width: 1280, height: 720 });
  expect(film.video!.frames).toBe(Math.round(film.duration * 30));
  // Three scenes (1, 1.5 and 1 seconds), the title card, and the credits.
  expect(film.duration).toBeGreaterThan(3.5);
  if (film.audio) expect(film.audio.codec).toBe('aac');

  // The captions, in both formats: each line the film says, timed.
  const vtt = new TextDecoder().decode(await readFromFolder(page, `${title}.vtt`));
  const srt = new TextDecoder().decode(await readFromFolder(page, `${title}.srt`));
  expect(vtt.startsWith('WEBVTT')).toBe(true);
  expect(srt).toMatch(/^1\r?\n\d\d:\d\d:\d\d,\d\d\d --> \d\d:\d\d:\d\d,\d\d\d/);
  // A cue's words: not its timing line ("start --> end").
  const cues = (text: string) =>
    text.split(/\r?\n/).filter((l) => /\w/.test(l) && !l.includes(' --> '));
  expect(cues(vtt).length).toBeGreaterThan(1);
  for (const said of cues(srt).filter((l) => !/^\d+$/.test(l))) expect(vtt).toContain(said);
});

test('M6: the browser version has no Prompter, key or speech input, and loads only from itself', async ({
  page,
  baseURL,
}) => {
  test.setTimeout(120_000);
  // Everything the page asks for, from start-up through each tab and Settings.
  const asked: string[] = [];
  page.on('request', (r) => asked.push(r.url()));
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto('/?example');
  await page.getByRole('tab', { name: /Production stage/ }).click();
  await expect(
    page
      .getByRole('region', { name: 'Scene view' })
      .getByRole('button', { name: 'Rehearse', exact: true }),
  ).toBeEnabled({ timeout: 60_000 });
  await page.getByRole('tab', { name: /Screening room/ }).click();
  await expect(page.getByRole('region', { name: 'Rough cut' })).toBeVisible({ timeout: 60_000 });
  await openSettings(page, 'Checks & updates');
  await expect(page.getByRole('heading', { name: 'Self-test' })).toBeVisible();

  // WP15.6: the Prompter, the key and speech input are the apps' alone.
  const headings = await page.getByRole('heading').allInnerTexts();
  expect(headings.join(' | ')).not.toMatch(/Prompter|Talk to type|key/i);
  for (const name of [/Prompter/, /Talk to type/, /Spoken steps/, /Add a key/i])
    await expect(page.getByRole('button', { name })).toHaveCount(0);
  // Its tab in Settings says that it isn't here.
  await settingsTab(page, 'The Prompter');
  await expect(
    page.getByRole('tabpanel').getByText(/^The Prompter isn’t part of the browser version/),
  ).toBeVisible();

  // No StoryStage server, accounts or analytics: every request is to the page's own site.
  const origin = new URL(baseURL!).origin;
  const elsewhere = asked.filter((u) => !u.startsWith(origin) && !/^(data|blob):/.test(u));
  expect(elsewhere).toEqual([]);
});

test.fixme('M6: the signed apps install and open on Windows, macOS, iPad and Android', () => {
  // Waits on code signing (WP15.4: the owner's certificate and notarisation) and the store
  // accounts (WP15.5). Until then desktop.yml and mobile.yml build unsigned. By hand: the script's
  // section 2, on each reference device.
});

test.fixme('M6: the exported film plays in each device’s own player, with captions', () => {
  // A device check (WP11's done-when): Windows, macOS, iPad and ChromeOS. By hand: section 3.
});
