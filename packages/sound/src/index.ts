/**
 * @storystage/sound: when and how loud the film's music plays (decision 0076, workplan 11.7), and
 * Rehearse's player. The Sound view's timeline draws it (`heardMusic`), and Rehearse's player
 * (`LiveSounds`, through `createSoundOut`) and the export play it (`musicPlays`), so the film sounds
 * as the timeline shows and as Rehearse played it. Both lower the music under speech by `duckOf`
 * (S2, the owner's numbers of 27 Nov 2026). Background sounds are a second line by the same rules,
 * on the Sound FX track (workplan 11.13).
 *
 * Owner: S3. Spec: `docs/spec/03-production-format.md`, section 2.3; `07-ux.md`, section 7.7.
 */
export * from './duck.ts';
export * from './effects.ts';
export * from './live.ts';
export * from './music.ts';
export * from './out.ts';
export * from './plays.ts';
