---
name: convert-script
description: Converts a script typed in Word or plain text into a Fountain file that StoryStage's "Import a script" opens, keeping the young writer's own words. Use when someone says "convert this script for StoryStage", "turn this Word document into Fountain", "import our script into StoryStage", "StoryStage won't open our script", or gives a .docx or .txt script, screenplay or play.
---

# Convert a script to Fountain

```
node "${CLAUDE_PLUGIN_ROOT}/tools/storystage-assets.mjs" script "<file.docx>" --out "<folder>"
```

The tool reads the Word file, writes the Fountain, reads it back with StoryStage's own reader, and says what it changed. **Never retype a script yourself:** words get lost or improved without anyone noticing.

## It's the young person's writing

Don't correct spelling, grammar, names or jokes, and don't fill in a thin scene. If something looks like a slip, list it for the teacher and leave it. The writer decides.

## Steps

1. Run it. `.doc`, `.pdf`, `.odt` or Pages: ask for a copy saved as Word (.docx). A photo of handwriting has to be typed by a person first.
2. **Read the report, then the Fountain file beside the document.** Go through each item under **LOOK AT THESE**:
   - _Is this somebody speaking?_ A name used once, in lower case. If it's a speaker, put the name in capitals in the Word file.
   - _Read as a speaker._ Check that it isn't a sign or a title.
   - _Does … say all of this?_ Several lines typed together under one name. They're all given to that speaker; check that none is an action.
   - _More than one speaker_ ("SAM & PRIYA"). A line plays only for a cast member with that exact name. Ask who says it.
   - _Speech inside a sentence._ `Sam said "Run!"` is kept as action, so no one says it. Show the teacher the line as it would be: `SAM: Run!`
   - _Words in brackets aloud._ StoryStage says every word of a speech, brackets too. The tool moves the ones at the start and end of a speech to a line of action, `(PRIYA: laughing)`, which nobody says.
   - _Too long_: a logline holds 200 characters, a synopsis 1,000.
3. Check the **speakers list** for one person under two names (TOM and OLD TOM).
4. Check the words reported as left out. Each needs a reason: an author's name, "Act 2", "Cut to".
5. Fix mistakes **in a copy of the Word file**, with the teacher's agreement, and run it again. Edit the Fountain only for a single small thing, then check it: `… script "<file.fountain>"`.

## What to tell the teacher

- Type the **title, logline and synopsis** into the Storyboard first: the import needs the last two, and doesn't take them from the file. Give all three, ready to copy. If the script has none, help the writer to make them. Don't invent them.
- The **Import a script** button shows only while the film has no scenes.
- **Name the cast exactly as in the script** (capitals don't matter). Give the list of names, with how many lines each has.
- Then each scene needs a storyboard frame before its code opens.

## How to type a script so it converts first time

Offer this to a class. It's how the tool likes it best:

```
The Lost Kite
Logline: Two friends chase a kite across town.
Synopsis: What happens, from start to end.

Scene 1 - The windy hill
Sam and Priya fly a kite. The string snaps.
SAM: Hold on tight!
PRIYA: (laughing) I am!

Scene 2 - The market
```

A table with the speaker on the left and the words on the right works too, and so does a screenplay layout. Details and limits: `${CLAUDE_PLUGIN_ROOT}/references/limits.md`.
