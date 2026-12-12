# 0086 A Deep Space room, with a video export first

- **Status:** settled
- **Decided:** 12 Dec 2026, by the owner
- **Source:** the owner's instruction in the S1 session ("Add the Deep Space template to the workplan, video first"), after S1's review of Ars Electronica Futurelab's [UE-DeepSpace-Starter](https://github.com/ArsElectronicaFuturelab/UE-DeepSpace-Starter) (v3.2.5, MIT) and Ars Electronica's Deep Space pages

## Decision

1. **The projection stage gets a Deep Space room template (23.12).** Deep Space is Ars Electronica's projected wall and floor, in Linz and at partner venues. The template has two surfaces, a wall and a floor, each 15.00 × 8.45 m and meeting at the foot of the wall, and the audience's eye 1.80 m above the floor, centred, 0.925 m in from the floor's near edge. These figures come from the starter's nDisplay set-up and are checked against the venue's before release.
2. **Video first.** The export bakes the film from the audience's eye onto each surface (spike 23.1's renderer, as Export for MapMap does in 23.11) and writes one video for the wall and one for the floor, the same length, with the soundtrack, in the format Ars Electronica confirms for Deep Space's player. Until it does, H.264 in MP4 at the film's frame rate. There's no virtual projector: Deep Space has its own projectors and calibration.
3. **S1 builds it after 23.11,** which brings the surfaces, the bake and the video writer it reuses; S3 reviews the stage parts. It comes after the release candidate, as the rest of WP23 does (schedule item WP23g, 1.5 weeks).
4. **A public showing is distribution beyond the school:** WP20's licence rule applies (non-commercial and "not sure" items block the export), credits are on screen, the flashing check (23.8) passes, and the school has consent to show the pupils' work.
5. **Later:** stereo (two eye views, 6.4 cm apart, as the starter's cameras), and the Unreal route: 20.2's plugin brings a production into the starter's Deep Space level, and floor tracking (the starter's AefPharus plugin) can then turn StoryStage's listeners into "when someone stands here".

## Options set aside

- **Unreal first.** It needs the scene-exchange file (spec 16, still a skeleton), the baker (22.2) and 20.2's plugin, and every film would have to be packaged in Unreal on a Windows PC. The video route reuses 23.11 and needs nothing from the venue but its player.
- **Only a mention in the pathway guide.** It would leave pupils with no way to stage for the room's size and viewpoint.

## Open

- Deep Space's video format (codec, resolution, frame rate, how wall and floor stay together) isn't published: the owner asks Ars Electronica, with a test slot.
- One lead, from Ars Electronica's webinar "Lost in Resolution" (Ars Electronica Festival, 10 Sep 2020, the EU Immersify project with Spin Digital and PSNC): Deep Space then played 360° video of 16K × 8K, showing an 8K view of it that the audience could turn and zoom with a gamepad, with higher-order ambisonic sound (the player took up to 7th order; the films used up to 5th) decoded live to the room's speakers. It named no codec or frame rate and didn't say how the floor was used. So the question to Ars Electronica is also which of two kinds of film it wants: one flat video per surface, as 23.12 plans, or one 360° video from the audience's eye, with its sound as ambisonics, which its player maps to the room. StoryStage could render either from the same eye point.
- What Ars Electronica Futurelab's own pages say (read 12 Dec 2026): the 2015 upgrade gave each projection area "the pixel rate of 4096 x 2160" with four projectors, "calculated 120 times per second"; Deep Space EVOLUTION (2022) has eight laser projectors for a 16 × 9 m wall and an equally large floor, "over 50 million pixels", seven workstations, a 3D tracking system beside Pharus, and "3D content development now relies on the Unreal Engine". If each surface is four 4096 × 2160 projectors in a 2 × 2 grid, it's up to 8192 × 4320 before edge blending, but no page says so, nor gives a frame rate for content, the stereo rate per eye, or the audio. The Prix Ars Electronica FAQ's "mp4 with H264 Codec", stereo 16-bit 44.1 kHz, is for videos uploaded with competition entries, not for Deep Space playback.
- In S1's review, the starter's tracking plugin may not show people on the floor node with its shipped settings (`UseActorPool=false`; only the primary node, the wall, creates actors). It matters only for the Unreal route, and is for Ars Electronica Futurelab to confirm.
