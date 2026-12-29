# Videos

**The finished video is made in StoryStage, by the person.** Claude's own video is a copy to check the film by.

## The finished film: in StoryStage

Send them there, with the name of the file to open:

1. Open [StoryStage](https://app.storystage.org). Press the film's name at the top ("Untitled film" the first time), then **Open a copy…**, and choose the `.storystage` file.
2. **Screening room**: press **Download the voices** if it's there, and wait for it to finish. Without them, the film is saved with its spoken lines silent. That is the commonest fault.
3. Press **Play** and watch it all. They can change anything in the Production stage. If it offers to set up a scene from the storyboard, they choose **Not now**, because you've done it: **Place everything** would change the opening. **Save a copy…** keeps their changes safe, as a browser can clear the films kept in it.
4. **Export film**, in the Screening room. They choose 720p or 1080p, the title card and what's under the title, and whether the captions are on the picture. Then **Export film** again. Chrome and Edge ask for a folder to keep it in, either straight away or once the film is made (**Choose a folder…**). The caption files are saved beside the film (`.vtt` and `.srt`).

StoryStage gives them the rest as well: **Print storyboard** and **Export the script** in the Storyboard, and **Save a copy…** under the film's name.

## A copy to check: Claude's

Only for somebody who can't open StoryStage now, or to listen to the sound yourself:

```
node "<the kit>/tools/storystage-film.mjs" video "<film>.storystage"
```

It's always **720p**, with **FOR INTERNAL REVIEW ONLY** in the top right of every picture, and "for internal review" in its name. Tell the person that when you give it to them. **Never crop, cover or edit the mark out,** and never give the copy as the finished film. If they want one without the mark, or bigger, they export it in StoryStage.

`--out` puts it in another folder. The tool opens StoryStage's own web app in Edge or Chrome with nothing on the screen, downloads the voices (about 120 MB each time), and uses its **Export film**. The film isn't sent anywhere: the web app works on this computer. It takes from about one to three times the film's length.

StoryStage mixes the voices, music, sound effects and ambience into one track, and adds the title, captions and credits. Then the tool looks inside the video and listens to it. Tell the person anything it lists. It says which spoken lines are hard to hear: lower the music in `mix`, or move an effect off the line, and make the film again.

## What's inside, and why

| | StoryStage saves | Why |
| --- | --- | --- |
| File | MP4 | Opens everywhere |
| Picture | H.264 (`avc1`), 30 pictures a second | Every phone, computer and browser plays it |
| Sound | **AAC-LC (`mp4a.40.2`), 48 kHz, one track** | The one kind of sound in an MP4 that iPads, PowerPoint, QuickTime, TVs and video sites all play |

Some browsers can't make AAC: Chrome on a Chromebook, for one. StoryStage's web app carries its own AAC encoder (FFmpeg's) for those, so it's right there too. **Don't record the screen, and don't build a video from pictures and sounds yourself:** browsers' own recorders put Opus sound in, which many players play silent.

## If a finished video has to be changed

This is for a video the person exported from StoryStage. Use ffmpeg, and **copy the sound, don't make it again**:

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
