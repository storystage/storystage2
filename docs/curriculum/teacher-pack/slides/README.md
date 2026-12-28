# Lesson slides

A deck for each use case, to show on the board in class (16.9, decision 0077). Each one has its lessons in order: words to know, what we are learning, the steps, the questions to ask, the blocks as the editor shows them, and an "I can" check at the end. What the teacher says or does is in each slide's **notes**, not on the slide: a script to say, what to do on the board, timings, and the **answer** to every question, prediction, bug hunt and stretch task set for the class.

They were made before the use cases' review with teachers (16.6), at the owner's request (5 Dec 2026). When a use case changes, change its slides with it.

| Use case | Slides | PDF |
|---|---|---|
| 1 A traditional tale in scenes | [01-tale-in-scenes.pptx](01-tale-in-scenes.pptx) | [PDF](01-tale-in-scenes.pdf) |
| 2 Make it match the storyboard | [02-match-the-storyboard.pptx](02-match-the-storyboard.pptx) | [PDF](02-match-the-storyboard.pdf) |
| 3 Myths and legends | [03-myths-and-legends.pptx](03-myths-and-legends.pptx) | [PDF](03-myths-and-legends.pdf) |
| 4 Dialogue that moves the action on | [04-dialogue-moves-action.pptx](04-dialogue-moves-action.pptx) | [PDF](04-dialogue-moves-action.pdf) |
| 5 Day and night | [05-day-and-night.pptx](05-day-and-night.pptx) | [PDF](05-day-and-night.pdf) |
| 6 Step into the past | [06-historical-setting.pptx](06-historical-setting.pptx) | [PDF](06-historical-setting.pdf) |
| 7 The same scene, staged two ways | [07-two-stagings.pptx](07-two-stagings.pptx) | [PDF](07-two-stagings.pdf) |
| 8 Credit where it's due | [08-credits-and-copyright.pptx](08-credits-and-copyright.pptx) | [PDF](08-credits-and-copyright.pdf) |
| 9 A scene that answers back | [09-scene-answers-back.pptx](09-scene-answers-back.pptx) | [PDF](09-scene-answers-back.pdf) |
| Extra lesson: Mark the spot (markers, 16.13) | [10-mark-the-spot.pptx](10-mark-the-spot.pptx) | [PDF](10-mark-the-spot.pdf) |

**Teachers** may change the PowerPoint files as they like: they are CC BY 4.0, like the rest of the pack. The PDFs are for schools without PowerPoint, and show no notes.

## Changing the slides

The `.md` file is the source: edit it, never the `.pptx`, then build.

```
pnpm --filter @storystage/teacher-slides build --pdf
```

- `--pdf` saves each deck as a PDF too. It needs Windows with PowerPoint installed; without it, build the PowerPoint files only and save the PDFs from PowerPoint by hand (**File › Export › PDF**).
- `--png <folder>` saves every slide as a picture, to look at before committing. Do look: the build checks that words fit, but not how a slide reads.
- Names build only some decks: `build 01 09`.
- With ffmpeg installed, pictures go in as 1600-pixel JPEGs, which keeps each file under about 1.5 MB.

### How a deck is written

```
---
case: 1
title: A traditional tale in scenes
ages: 6–8
---

# A traditional tale in scenes

The words under the title on the first slide.

## steps | Make each frame

1. Drag sketches into the frame.
2. Who is there?

picture: storyboard-frame.png

> The speaker notes: what the teacher says or does.
```

A lesson that isn't a use case has a `label:` line too, such as `label: Extra lesson`, which its title slide shows instead of "Use case 10". Its `case:` is the number its file starts with.

Each `## kind | title` starts a slide:

| Kind | The slide |
|---|---|
| `words` | Words to know, a card each: `- frame: one picture in the storyboard` |
| `lesson` | A lesson's start, on dark: `Lesson 1: …` puts the 1 in a spotlight; the bullets are "We are learning to" |
| `steps` | Numbered steps (`1.`) or bullets (`-`), with an optional picture on the right and a line of example words below |
| `ask` | A question for the class, large, on amber |
| `blocks` | Blocks as the Blocks editor draws them: `- move \| Pip move forward 1`; two more spaces put a block inside the one above. The families are `move`, `speech`, `camera`, `look`, `sound`, `question`, `yours`, `loop`, `control` (do in order, do together, if and else) and `event` (a listener's heading) |
| `picture` | A large picture and a caption |
| `check` | "I can…" statements with boxes to tick |

`picture:` names a picture in `website/screenshots/`, or in `pictures/` here. A slide whose words don't fit stops the build and names the slide: cut words, or split the slide.

**Notes.** Each `> ` line is a paragraph of the slide's notes; `> ` lines before the first `##` are the title slide's. Start each with a label, in this order where it applies:

- `Timing:` how long, and for a lesson slide the lesson's length;
- `Say:` the teacher's words, in quotes;
- `Do:` what the teacher shows on the board;
- `Ask:` a question for the class, then `Answer:` (or `Answers:`), the correct answer, with model answers for an open question and the blocks for a code answer;
- `Watch for:` common mistakes; `If they're stuck:` a prompt;
- `Support:` or `Stretch:`, with the stretch's `Answer:`.

**A question needs its answer.** An `ask` slide, or a slide whose notes start a line with `Ask`, `Stretch` or `Challenge`, must have a note starting `Answer`: the build stops and names the slide if not. The class films' answers come from [class-films.md](../class-films.md); check what Check against the storyboard says against `packages/check/src/strings/en-GB.json`.

**Words on slides** follow the plain-words rules: short, in the learner's voice, readable by the youngest age in the use case with help. Block wording matches the Blocks editor (without its "this"), as on the block cards.
