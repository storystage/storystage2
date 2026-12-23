---
name: choose-assets
description: Makes a contact sheet so a teacher can choose between several 3D models, drawings or sounds for StoryStage, with a picture, size and licence for each, a tick box and a notes box. Use whenever there is more than one option for something a film needs, or when someone says "show me the options", "make a contact sheet", "let me compare these models", "which of these is best", "I've downloaded them", or pastes "My choices for StoryStage".
---

# Choose between options

A list of links is hard to choose from. Once there are options for anything, the teacher chooses from a contact sheet: every option drawn the same way, from the same angle, at its real size.

The tool is `node "${CLAUDE_PLUGIN_ROOT}/tools/storystage-assets.mjs"` (written `KIT` below).

## 1. Get the files first

The sheet is made from files, never from pictures copied off a website. So anything still on a website has to be downloaded by the teacher **before** you make the sheet.

- If Backstage and the class's own drawings already give two or more options for every need, make the sheet now, and say you can look online too.
- Otherwise, give one list, grouped by need, with two or three options for each: the link to the item's own page, which button to press (only if you've read its name on the page: otherwise say "the download button"), and which format to choose (**GLB** or **glTF** for models, **MP3** or **WAV** for sounds, **PNG** or **JPEG** for pictures).
- Ask for them all to go in the **Downloads** folder, as they come: no renaming, no unzipping. Ask the teacher to tell you when they're done, then **stop and wait**.
- What StoryStage has already, and the class's own drawings, need no download. Put them in too.

When the teacher says they're done, look in the Downloads folder, newest first. If you can't see that folder, ask the teacher to give you access to it, or to attach the files here.

- Match each file to what you asked for, by its name and time. If you're not sure which is which, ask.
- Open only the files you asked for. The rest of that folder is private.
- Copy them into "Working files". Leave the ones in Downloads as they are.
- If one is missing, or its page wouldn't let them download it, say which. Carry on without it only if they say so.

## 2. Make the sheet

Write `compare.json` in "Working files", with each option as `pack` takes it (`${CLAUDE_PLUGIN_ROOT}/references/kit-file.md`), then run `KIT compare "<compare.json>"`.

```json
{
  "topic": "The seaside",
  "needs": [
    {
      "need": "Lighthouse",
      "why": "Scene 2: the light goes out in the storm",
      "options": [
        { "file": "lighthouse.zip", "name": "Striped lighthouse", "kind": "set", "licence": "CC BY 4.0", "maker": "As on its page", "page": "https://its-own-page", "height": 14 },
        { "backstage": "Lighthouse" }
      ]
    }
  ]
}
```

- **backstage** is the exact name `KIT backstage "<words>"` gives, of a model or a sound. If two sections have that name, add `"section"`.
- If the film will be shared outside school, add `"shared": true` beside the topic. Anything that has to stay in school then can't be ticked.
- Give an option a `"note"` for anything the teacher should know about it first.
- If a download looks the same as something Backstage has, it is probably a copy, and its licence may not be the uploader's to give. Say so in its note, and suggest Backstage's own.
- **why** can be left out.
- Give a model its real **height**, unless the file's own is already right. The sheet stands them beside a child of 1.2 metres. A long thing, such as a boat, is shown from the side.
- Read the licence on the item's own page before you write it here. Never guess.
- Needs get letters and options get numbers: A1, A2, B1.

Each option also shows its **Storyboard** drawings: the black and white ones StoryStage makes by itself. The tool warns when one is hard to read.

**Look before the teacher does.** Open every picture in "(pictures to check)". Is anything facing backwards, lying down, or the wrong size? Put it right with `turn`, `tilt` or `height`, and make the sheet again. An option StoryStage would refuse stays on the sheet with the reason, and can't be ticked: say so, and offer another.

## 3. Ask the teacher to choose

Give them **Choose for <topic>.html** to open. Say this, in your own words:

1. Tick what you'd like. More than one is fine, and so is none.
2. Write anything you'd change in the notes: "taller", "call it Gull Rock".
3. Press **Copy my choices** and paste them here, or press **Save my choices as a file** and tell me when it's in Downloads.

Then **stop and wait**. Don't choose for them, and don't prepare anything they haven't ticked. If they'd rather just say "A2 and B1", that's fine too.

## 4. Do what they chose

The choices come back as plain words: `USE A1`, `NOTE on A1: …`, `LOOK AGAIN`, `NOT DECIDED`, `ANYTHING ELSE`.

1. Run `KIT pick "<compare.json>" A1 B2` with every code after USE. It saves the list for `pack`, and says what StoryStage has already.
2. Follow each note in that list. **You can change** the name, the height, which way it faces, and how a drawing is cut. **You can't change** its colours, its shape or its clothes: say so, and offer another option.
   For new colours, offer a painting by the class, stood up as a cut-out (`prepare-pictures`), if there's nothing else. Never change a `title`: the credit needs the maker's own.
3. If they tick something your note warned about, such as a likely copy, and the film will be shared, **ask before packing**, and offer the safe one again.
4. LOOK AGAIN: find two or three new ones, and start again at step 1 for that need only. If it also has a tick, pack the ticked one now. On the new sheet, give the need the same letter and let its numbers carry on: `"code": "B", "from": 6`.
5. NOT DECIDED: ask once. Leave it out if they don't mind.
6. If a note could mean two things, ask before packing.
7. Pack with `--out "<the lesson folder>/<topic> for StoryStage"`, so it isn't lost among the working files. Check and hand over as in `plan-assets`, steps 6 to 8. Say how you followed each note, and what you couldn't do.
