# The iPad: voices, music and the film (WP11, for the launch)

The launch on 18 Dec is iPad only (decision 0080), so the iPad's run comes before the Chromebook's. This sheet is S2's part of it: the voices, the shelf's music and the exported film's sound. Run it in the same sitting as [M6](M6-distribution.md) section 3, which exports a film and plays it on each device; this sheet adds what you hear. **Who:** the owner, on the reference iPad (#6) once it's chosen. **About 15 minutes.** Paste the results into a chat with S2. Record no personal data.

## Before

| # | Do | ✓ |
|---|---|---|
| 1 | Plug the iPad in, connect to Wi-Fi, and close other apps. Note the iPadOS version (Settings → General → About). | |
| 2 | Open the iPad app if it's installed (TestFlight), or else the browser version in Safari. Note which, and the build it shows. In the browser version the voices download once, when you agree; the app has them already. | |

## The run

| # | Do | Expect | Note | ✓ |
|---|---|---|---|---|
| 1 | The Film menu › **New film or experience** › **Granny’s Visitor** (its characters speak from 0.2.0; in 0.1.4, where the menu says **New film**, use a film with “speak line” blocks). In the Production stage, tap **Rehearse**. | Each line is spoken in a voice, with its caption. | Seconds from tapping Rehearse to the first line heard. | |
| 2 | Switch **Code or Sound** to **Sound**. Tap **Add music…**, find **Vltava** on the shelf, and add it. Tap **Rehearse**. | The music plays with the scene, lower while a line is spoken and back up after. The page doesn't reload. | How late the music starts, in seconds (Vltava is the shelf's longest piece, nearly 13 minutes, so this is the slowest it gets). Any stutter. | |
| 3 | Tap **Rehearse** again straight away. | The music starts with the scene this time, as it's already decoded. | Whether it's prompt. | |
| 4 | Open the **Screening room** and play the rough cut. | The same voices and music as in Rehearse. | | |
| 5 | **Export film**, 720p. | A progress bar that makes the voices first, then "… is saved, with its captions beside it." | How long it took. If the dialog says the device can't put sound into a film, or that a sound couldn't be played, copy its words. | |
| 6 | Open the MP4 in **Photos** or **Files**. | You hear the voices and Vltava, the music lower under each line. The credits roll includes **Sound** (Vltava's credit) and **Voices** (Kokoro-82M, then Koniwa and SIWIS), every line within the picture. | | |
| 7 | Watch for the whole run. | No reload or crash in steps 2 to 5. On a PC, Vltava took about 280 MB of memory to decode. | Any reload, crash or "a problem repeatedly occurred". | |
| 8 | **Safari's MP3 start delay** (spec 08 section 4). In Safari, open **https://storystage.github.io/storystage2/** › **11.7 Does an MP3 start on time?**, and tap **Check the MP3 start**. | "On time: the click starts at sample 568, as in Chrome and Edge." Otherwise it says which it saw: late by the MP3's delay, or by that and the decoder's own (13 to 25 ms for this click, too little to hear, so the page measures it). | Copy both lines it shows. | |

## What happens next

- **Steps 2, 3 and 7** say whether Vltava is too much for the iPad. If it is, S3 lets go of a piece no scene still uses, then keeps only the part a cue plays.
- **Step 5** says whether the iPad puts sound into the film. Spike 1.8 found it does, so 11.5 (a device that can't) waits until after the launch, for the Chromebook's run (the owner's choice of 4 Dec).
- **Step 8:** if Safari keeps the delay, the export and Rehearse correct it together on the iPad.
- S2 writes the results into `docs/test/results/` and the lanes.
