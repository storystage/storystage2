# 0077 Learn's guided films and tips, and a KS1–KS2 teacher pack, before the pilot

- **Status:** settled
- **Decided:** 29 Nov 2026, by the owner
- **Source:** the owner's answers in the D session to "Do we know what the KS1 and KS2 pathway and resources are for supporting learners and teachers on StoryStage?"

## Context

What supports KS1 and KS2 classes today (29 Nov 2026):

- **For teachers:** the teacher guide (`website/teacher-guide/`, 11 pages); eight use cases with lesson-by-lesson outlines (`docs/curriculum/use-cases/`), six of them for ages 6–11; the curriculum arc templates; and the curriculum mapping. All are drafts. The use cases still need their review with teachers (16.6), and the teacher interviews (16.7) haven't happened yet.
- **For learners, in the app:** storyboard first, the storyboard check, Blocks or Tiles, Explain only for the Prompter, talk to type, captions, the bundled voices and bigger text.

Two things were missing:

1. **Learn is empty.** The header's **Learn** button opens a blank page. The approved mock-ups (0044; Direction A screens 13a–13c) had guided films with step cards, first-time tips and tips read aloud, but no workplan item built them. This matters most for learners aged 6–8, who can't yet follow long written instructions.
2. **Teachers have outlines but no materials.** There's no year-by-year progression and no ready-made class films, although use cases 1 and 2 ask the teacher to prepare one. There are no printable sheets and no slides. The mock-up's note, "lesson plans and slides are in Settings, Help and guides", points to nothing.

## Decision

1. **Learn is built before the release candidate, so the pilot has it** (workplan 12.6). The design is Direction A's screens 13a–13c:
   - **Guided films:** short step sequences, each checked against the film's actual state. A step card has **Check my step**, **Show me where** (it highlights the control and shows the drop target), **Read aloud** and **Back**, with progress shown. The first four are the mock-up's:
     1. Plan your first frame;
     2. Make the owl speak;
     3. Same code, new look: Tiles;
     4. Check and export your film.
   - **First-time tips:** each shows once, the first time a control is used, with **Read aloud** and **Got it**. **Show tips** and **Read tips aloud** are switches in Learn.
   - **It works without the Prompter**, in the browser version, and with no class list.
   - **Read aloud** uses the bundled voices (0068).
   - **No videos** in the first release.
2. **D drafts a KS1–KS2 teacher pack before the pilot** (workplan 16.9). Its parts:
   - **A progression map for ages 6–11:** England Years 1–6, Scotland P2–P7, Wales steps 1–3 and Northern Ireland P3–P7. It shows which use case comes when, and what each one adds in story, film and coding.
   - **Printable sheets:** the storyboard frame sheet, block cards for away from the screen, and a logline sheet.
   - **A ready-made class film for each use case that needs one,** such as use case 2's storyboarded film with no code and its version with a bug.
   - **Lesson slides for each use case.**

   The map and sheets come first. The class films and slides follow the use cases' review with teachers (16.6), so they're made once, for the reviewed lessons.

## Who does what

- **D:**
  - writes the guided films' steps and wording and the tips' wording, for S5 to build, starting with the four films;
  - writes the teacher pack and publishes it with the teacher guide (19.2);
  - specifies each class film and checks it in the app.
- **S5** (Studio interface) builds Learn as 12.6 and writes its section in spec 07. During a study task, guided films aren't offered: the study logs Learn opened as help (spec 07 section 2.1, "The study session"), and a guided film would change what the study measures.
- **S4 or S5** (whoever has time) helps D make the class films as `.storystage` files once their use cases are reviewed.
- **S1** checks the estimates in `tools/plan/schedule.yaml` (WP12c, WP16c), which D added on 29 Nov.

## What follows

- The release candidate waits for WP12c, and the pilot for WP16c.
- Settings gains **Help and guides**, which links to the teacher guide and the pack (S5, with 12.6).
- Whether guided films go beyond the first four is decided after the pilot, from what teachers say. (The owner added a fifth before it: see below.)

## Amendment, 25 Dec 2026: one path, then a fifth film

The owner asked that the guided films say at the start whether the film is linear or interactive (decision 0097), and whether that needs two pathways. They chose **one path, then a fifth film**:

- film 1's intro says that the first film made will be linear, which people watch straight through;
- films 1 to 4 make that linear film, as before;
- film 5, **Make your film interactive**, turns the same film interactive: the learner chooses Interactive, next to the Arc, makes a character answer a click, and clicks the picture in the Screening room.

Two separate pathways would have taught planning, blocks and exporting twice. D writes the words and S5 builds it, for the same release as linear and interactive films.
