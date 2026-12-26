# Saving a video with its sound

A StoryStage film is a `.storystage` file, which plays and can be changed in StoryStage. A video (MP4) is for sending, a website or a presentation. Make one only when the person asks.

## The right way

```
node "<the kit>/tools/storystage-film.mjs" video "<film>.storystage"
```

`--size 1080p` for a big screen (720p without it), and `--out` for another folder. It opens StoryStage's own web app in Edge or Chrome with nothing on the screen, downloads the voices (about 120 MB each time), and uses **Export film**. The film isn't sent anywhere: the web app works on this computer. It takes from about one to three times the film's length.

StoryStage mixes the voices, music, sound effects and ambience into one track, adds the title, captions and credits, and saves the captions beside it (`.vtt` and `.srt`).

Then the tool looks inside the video and listens to it. Tell the person anything it lists. It says which spoken lines are hard to hear: lower the music in `mix`, or move an effect off the line, and make it again.

**By hand, in StoryStage:** open the film, press **Download the voices** in the Production stage if it's there, then **Screening room › Export film**. Without the voices, the film is saved with its spoken lines silent. That is the commonest fault.

## What's inside, and why

| | StoryStage saves | Why |
| --- | --- | --- |
| File | MP4 | Opens everywhere |
| Picture | H.264 (`avc1`), 30 pictures a second | Every phone, computer and browser plays it |
| Sound | **AAC-LC (`mp4a.40.2`), 48 kHz, one track** | The one kind of sound in an MP4 that iPads, PowerPoint, QuickTime, TVs and video sites all play |

Some browsers can't make AAC: Chrome on a Chromebook, for one. StoryStage's web app carries its own AAC encoder (FFmpeg's) for those, so it's right there too. **Don't record the screen, and don't build a video from pictures and sounds yourself:** browsers' own recorders put Opus sound in, which many players play silent.

## If a video has to be changed

Use ffmpeg, and **copy the sound, don't make it again**:

- Smaller: `ffmpeg -i film.mp4 -c:v libx264 -crf 24 -pix_fmt yuv420p -c:a copy -movflags +faststart smaller.mp4`
- A part: `ffmpeg -ss 10 -i film.mp4 -t 20 -c:v libx264 -crf 20 -pix_fmt yuv420p -c:a aac -b:a 160k -ar 48000 -movflags +faststart part.mp4`
- Another program's video whose sound is Opus, MP3 or missing in some players: `-c:v copy -c:a aac -b:a 160k -ar 48000`

Never give over the first file's name. Then check it:

```
node "<the kit>/tools/storystage-film.mjs" check-video "<film>.mp4"
```

It says whether the picture is H.264, the sound is AAC-LC at the right rate, there is only one track, and it's as long as the picture.

## Limits

- 10 minutes. 4K is made only in the StoryStage app for Windows, up to two and a half minutes.
- Models or sounds marked CC BY-NC or "Not sure" stop the export, because the film can't leave school. StoryStage names them.
- **An interactive story becomes a film to watch.** Nobody can click in a video: each scene plays for as long as you planned, and the scenes follow each other in order, so both endings are in it. Give the `.storystage` file instead.
