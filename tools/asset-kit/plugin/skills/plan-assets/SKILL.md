---
name: plan-assets
description: Plans and packs everything a StoryStage lesson, workshop or film needs, and is the place to start. Use when a teacher or trainer says "get it all ready for StoryStage", "get everything ready for my StoryStage lesson", "what do we need for this film", "prepare assets for StoryStage", "make a StoryStage pack", "put these in one file for StoryStage", or names a topic or script and wants models, pictures and sounds for it.
---

# Plan and pack a lesson's assets

**If they want the film made for them,** and not a pack to make it with, use `make-linear-film`, or `make-interactive` if the viewer takes part.

Take a topic or a script to one folder the teacher can open in StoryStage. Speak plainly: the teacher may never have used a 3D file. Never show them JSON or commands, and name a file format only when they have to choose one to download.

The tool is `node "${CLAUDE_PLUGIN_ROOT}/tools/storystage-assets.mjs"` (written `KIT` below). It needs Node 20 or later, works only on this computer, and never goes on the internet. Run it with no words after it to see every command. If Node is missing, say so and stop: don't install it without asking.

## Steps

1. **Find out what the film needs.** If there's a script, convert it first (the `convert-script` skill), then read it scene by scene. If there's only a topic, ask for the age group and what the young people will make. Always ask whether the film will be **shared outside school**: that decides which licences are any use. Ask at most three questions, all at once, and carry on meanwhile with what doesn't depend on them.
2. **List what each scene needs:** who is in it, what they hold or use, where it happens, what is heard.
3. **Look in Backstage first.** StoryStage already has hundreds of models and sounds, with licences done.
   `KIT backstage "river boat" --limit 8`
   Try two or three plain words for each need ("puppy", then "dog"). Something close is usually better than a new import: a class model travels inside each film, while Backstage's are already there.
4. **Show a short table:** need, what Backstage has, what is missing. Mark each missing thing "must have" or "nice to have". Suggest making some of the missing things in class: a drawing becomes a model in a minute (`prepare-pictures`), and it's the young people's own work.
5. **Get what's missing**, with the skill for each: `find-assets`, `prepare-models`, `prepare-pictures`, `prepare-sounds`.
   Where anything has more than one option, use `choose-assets`: the teacher downloads them, ticks the ones they want on a contact sheet and adds notes. Pack only what they ticked.
   Make anything you need in a new folder, "Working files", inside the folder the teacher gave you for this lesson, so their own files stay as they were.
6. **Pack it.** Drawings, zips and OGG or FLAC sounds can go in the list as they are: `pack` converts them. Write the list file in "Working files" (format in `${CLAUDE_PLUGIN_ROOT}/references/kit-file.md`), then run `KIT pack "<list file>"`. If anything is wrong, nothing is saved and every problem is listed: fix them all, then run it again.
7. **Look before handing over.** `pack` saves a "(views)" picture of each model, and a "(cut out)" one of each drawing, in a folder "(pictures to check)". Open every one, and read every "LOOK" line it prints. Compare the sizes: will the dragon fit through the cave? Fix what you can, pack again, and tell the teacher what is left. A drawing that needs another photo can go in for now (`"cut": "fill"`), if you say so.
8. **Hand over the folder.** Say what's in it in a few lines, and point to **What to do in StoryStage.html**, which has every button to press and every word to type.

## Tell the teacher, every time it applies

- Models go in once for the whole class: **Settings › Class set-up › Class models › Open models…**
- Sounds go into one film at a time, by hand, with the details from the sheet. StoryStage has no sound pack.
- A script imports only into a film with no scenes yet, after its logline and synopsis are typed in.
- Anything marked CC BY-NC or "Not sure" keeps the whole film in school. Name those items, and offer a replacement.

## Rules that don't bend

Read `${CLAUDE_PLUGIN_ROOT}/references/rules.md` before finding or packing anything. In short: never guess a licence, never copy a well-known character, no pupils' faces, voices or full names, and the adult does the downloading.
