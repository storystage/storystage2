# 0086 A Deep Space room, with a video export first

- **Status:** settled
- **Decided:** 12 Dec 2026, by the owner
- **Source:** the owner's instruction in the S1 session ("Add the Deep Space template to the workplan, video first"), after S1's review of Ars Electronica Futurelab's [UE-DeepSpace-Starter](https://github.com/ArsElectronicaFuturelab/UE-DeepSpace-Starter) (v3.2.5, MIT) and Ars Electronica's Deep Space pages (section "What the sources say")

## Decision

1. **The projection stage gets a Deep Space room template (23.12).** Deep Space is Ars Electronica's projected wall and floor, in Linz and at partner venues. The template has two surfaces, a wall and a floor meeting at the foot of the wall, and the audience's eye. Ars Electronica's own sources give different sizes (below), so the template takes the surfaces' sizes, their pixel sizes and the eye point from one venue profile: the UE starter's until Ars Electronica confirms the room's current figures.
2. **Video first.** The export bakes the film from the audience's eye onto each surface (spike 23.1's renderer, as Export for MapMap does in 23.11) and writes one video for the wall and one for the floor, the same length, with the soundtrack, in the format Ars Electronica confirms for Deep Space's player. Until it does: each surface at its calibrated pixel size, 60 frames a second (the room runs mono content at 60 Hz), and a stereo soundtrack. There's no virtual projector: Deep Space has its own projectors and calibration.
3. **S1 builds it after 23.11,** which brings the surfaces, the bake and the video writer it reuses; S3 reviews the stage parts. It comes after the release candidate, as the rest of WP23 does (schedule item WP23g, 1.5 weeks).
4. **A public showing is distribution beyond the school:** WP20's licence rule applies (non-commercial and "not sure" items block the export), credits are on screen, the flashing check (23.8) passes, and the school has consent to show the pupils' work.
5. **Both kinds of film** (the owner, 26 Dec 2026): Deep Space is for interactive films as well as linear ones. The video export (23.12) plays an interactive film with no viewer. An interactive film that visitors set off is 23.13, whose design comes first.
6. **Later:** stereo (two eye views, 6.4 cm apart, as the starter's cameras; the room alternates the eyes at 120 Hz), and the Unreal route: 20.2's plugin brings a production into the starter's Deep Space level, and floor tracking (the starter's AefPharus plugin) can then turn StoryStage's listeners into "when someone stands here", once 23.13 settles how those events run there. Ars Electronica says its own 3D content is now made in Unreal Engine.

## Options set aside

- **Unreal first.** It needs the scene-exchange file (spec 16, still a skeleton), the baker (22.2) and 20.2's plugin, and every film would have to be packaged in Unreal on a Windows PC. The video route reuses 23.11 and needs nothing from the venue but its player.
- **Only a mention in the pathway guide.** It would leave pupils with no way to stage for the room's size and viewpoint.

## What the sources say

Read 12 Dec 2026. None gives a video format for playback.

| Source | Surfaces | Pixels | Eye (sweet spot) | Frame rate, stereo | Sound |
|---|---|---|---|---|---|
| **UE-DeepSpace-Starter** v3.2.5 (Nov 2026), nDisplay set-up | wall and floor 15.00 × 8.45 m each; floor tracking 15 × 8.3 m | not set (its exported set-up is a test layout) | 1.80 m up, centred, 0.925 m in from the floor's back edge (7.525 m from the wall) | not set | not set |
| **Deep Space Development Kit for Unity, guidelines 1.4.1** (EU Immersify project, dated 28 Dec 2019, released May 2020) | wall 14.96 × 8.8 m, floor 14.96 × 9.003 m | 8192 × 4320 each before edge blending; calibrated wall **6467 × 3830**, floor **6467 × 3595** | key data: centre of the floor at 1.7 m; the kit's camera set-up: middle of the back of the floor | "active stereo (120 Hz)"; mono "60 Hz" | "5.1 Surround-Sound", wired to the wall's computer only |
| Ars Electronica blog, "Deep Space 8K – The Next Generation" (11 Aug 2015) | 16 × 9 m wall and floor | "8,192 × 4,320" | not given | refreshed at 120 Hz, "more fluid motions during rapid camera pans"; stereo 3D | not given |
| Futurelab, Deep Space 8K (2015 upgrade) | not given | "4096 x 2160" per projector, four per projection area | not given | "calculated 120 times per second" | not given |
| Futurelab, Deep Space EVOLUTION (2022 upgrade) | 16 × 9 m wall, equally large floor | eight laser projectors, "over 50 million pixels" | not given | not given | not given |
| Christie Digital spotlight (18 Jul 2024) | not given | Griffyn and M 4K RGB pure laser projectors, native 4K UHD | not given | "120Hz active stereo in frame-sequential mode" | not given |
| Immersify webinar "Lost in Resolution" (10 Sep 2020) | the wall | 360° video at 16K × 8K, an 8K view of it shown | the gamepad turns and zooms the view | not given | higher-order ambisonics (up to 7th order), decoded to the room's speakers |

The Prix Ars Electronica FAQ's "mp4 with H264 Codec", stereo 16-bit 44.1 kHz, is for videos uploaded with competition entries, not for Deep Space playback.

The floor's calibrated pixels (6467 × 3595, about 1.80 : 1) fit the 15 × 8.3 m tracked floor better than the kit's 14.96 × 9.003 m (1.66 : 1). The calibration dates from before the 2022 laser upgrade.

## Open

- **For Ars Electronica** (the owner asks, with a test slot):
  - one flat video per surface, as 23.12 plans, or one 360° video from the audience's eye that its player maps to the room (as in 2020);
  - each surface's calibrated size now, in metres and pixels, and where the sweet spot is;
  - the codec and container. H.264 hardware decoders often stop at 4096 pixels wide, so a 6467-pixel-wide surface may need HEVC, HAP or an image sequence; and how the wall's and floor's videos are started together;
  - the frame rate (60 for mono?) and how stereo films are delivered;
  - stereo, 5.1 or ambisonic sound.
- In S1's review, the starter's tracking plugin may not show people on the floor node with its shipped settings (`UseActorPool=false`; only the primary node, the wall, creates actors). It matters only for the Unreal route, and is for Ars Electronica Futurelab to confirm.
