---
name: prepare-sounds
description: Checks, converts and trims music and sound effects for StoryStage. Use when someone says "StoryStage won't take this sound", "convert this OGG / FLAC / AIFF for StoryStage", "trim this sound effect", "get this music ready for our film", or "import sounds into StoryStage".
---

# Prepare sounds

```
node "${CLAUDE_PLUGIN_ROOT}/tools/storystage-assets.mjs" sound "<file>"
```

StoryStage takes **MP3, WAV and M4A**, up to 25 MB and 10 minutes each, and 150 MB in one film. It checks what's in the file, not its ending.

## Steps

1. Search the shelf first: `… backstage "<words>" --sounds`. It has hundreds of sounds and pieces of music.
2. Run the check on each file. If it says yes, leave the file alone.
3. **To convert** OGG, FLAC or AIFF: a pack does it by itself. For one file, add `--out "<folder>"` (and `--music` for music, which keeps more detail). This needs ffmpeg. Without it, Audacity (free) does the same: open the file, then File › Export Audio › MP3.
4. **To trim or even out:**
   - **CC BY, BY-SA and BY-NC sounds: don't cut them here.** Their licence asks for changes to be credited. StoryStage's own trimmer, which opens as each sound is imported, adds "changed for StoryStage" to the credit. The kit refuses, so that this can't be missed.
   - CC0 and the class's own: `--start 0.2 --end 3 --even --licence CC0 --out "<folder>"`. `--even` brings an effect to the same loudness as the shelf's.
5. You can't hear a sound. Say so, and ask the teacher to play each one, all the way through, before a class does.

## Recording in class

Encourage it: footsteps, doors, rain on a window, a shaken tray. Record close, in a quiet room, with two seconds of silence each side. The licence is `own-work`. Record things, not children's voices: StoryStage speaks the lines itself.

## In StoryStage

Sounds are added to one film at a time, once the scene has a storyboard frame: **Production stage**, change **Code** to **Sound**, **Import a sound…**, then type the name, licence, page and maker from the kit's sheet. A sound can be trimmed only once, as it's added.

Well-known songs are in copyright, and so are recordings of old music, even where the tune isn't. "Royalty-free" isn't a licence: find out which licence it means. Licences: see `find-assets`.
