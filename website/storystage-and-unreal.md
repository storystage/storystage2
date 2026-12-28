---
title: From StoryStage to Unreal Engine
description: For teachers. What learners take with them from StoryStage's code to Unreal Engine's Blueprints, C++ and Verse, what will be new, and how Unreal is changing.
order: 14
slug: storystage-and-unreal-engine
---

# From StoryStage to Unreal Engine

**For teachers.** Some learners will go on from StoryStage to Unreal Engine, the game engine used for games, films and virtual production. This page says what they take with them, what will be new, and what is changing at Unreal. It sits beside [StoryStage and other tools](other-tools.md).

**Checked on 6 December 2026** against Epic Games' own documentation and announcements, linked at the end. Unreal is changing quickly. If something here is wrong or out of date, tell us at [feedback@storystage.org](mailto:feedback@storystage.org) and we'll correct it.

## The short answer

- **The ideas carry over; the notation doesn't.** Events, procedures with inputs, objects of a kind, doing things in order or together, and thinking in shots all have a match in Unreal. Learners won't find blocks or tiles there: Unreal uses wired nodes (Blueprints) or typed code (C++ and Verse).
- **Unreal's next language is closer to StoryStage than its current ones.** Epic says Unreal Engine 6 will build gameplay in **Verse**, and won't include Blueprints. Verse code can take time and run several things at once, as a StoryStage scene does. Blueprints and C++ work frame by frame instead.
- **The biggest jump is the tool, not the ideas.** Unreal needs a powerful Windows PC or Mac, an Epic account, and typed code that has to be built before it runs.

## What is changing at Unreal

- **Unreal Engine 5 (now, 5.9):** gameplay is made with **Blueprints** (visual nodes joined by wires) or **C++**, and the editor can be scripted with **Python**. Epic's C++ guide assumes some experience of C++, and C++ is built with Visual Studio or Xcode.
- **Unreal Editor for Fortnite (UEFN, now):** builds Fortnite islands with **Verse**, on a Windows PC.
- **Unreal Engine 6 (Early Access expected at the end of 2027):** brings UE5 and UEFN together into one engine. Epic said on 20 November 2026 that UE6 won't include Blueprints or the Actor gameplay framework. Gameplay moves to Verse and a new framework, **Scene Graph**. Epic also plans to make glTF and USD first-class file formats.

So a learner who starts with Unreal in 2027 will probably meet Blueprints and C++ in UE5 first, and Verse soon after. The tables have a column for each.

## How we compared them

Five lenses, each a question a teacher might ask:

1. **How a program runs and is written:** what starts it, how time passes, how actions overlap, and how mistakes are caught.
2. **Objects, space and characters:** what things in a scene are, how they are placed and turned, and how characters move and speak.
3. **Making a film:** cameras, shots and the finished film.
4. **Trying it out:** how quickly learners see the result of a change, and how they find what went wrong.
5. **Getting started:** devices, accounts and cost.

## How a program runs and is written

| | StoryStage | Unreal Engine 5: Blueprints and C++ | Verse: UEFN now, UE6 next | What carries over |
|---|---|---|---|---|
| **How you write it** | Blocks or Tiles. A read-only text view shows the same code in a style like Python or Java | Blueprints: nodes joined by wires. C++: typed text, with Unreal's own macros | Typed text. Epic says it should feel familiar to people who know Python or C# | Reading the text view prepares learners for typed code |
| **What starts it** | **When the scene starts** | **Event BeginPlay** | A device's **OnBegin** function | The same idea |
| **How time passes** | Each action takes time, 1 second unless you say otherwise. The scene is a script that plays | Code runs once per frame (**Tick**). Waiting uses **Delay**, timers or a **Timeline** | A function marked `<suspends>` can take time: `Sleep(1.0)` waits a second, and moving a prop takes the time you give it | Close in Verse. In Blueprints and C++, learners must think in frames |
| **Doing things at the same time** | **Do together** | No single node: separate timelines, timers or animations overlap | `sync` runs several things at once and waits for them all. `race` and `rush` stop at the first to finish | **Do together** is `sync` |
| **Events** | When a key is pressed, an object is clicked, things touch or come near, and more | Input actions, overlap and hit events, event dispatchers | Devices' events, which code subscribes to or waits for | The same idea |
| **Procedures and inputs** | Procedures and functions with inputs (parameters) | Functions, custom events and macros | Functions, with typed parameters and results | The same idea, with types to write |
| **Values** | Numbers, text, true or false, objects, positions, colours and more, chosen from menus | Typed variables, arrays, maps and sets, structs | Typed values. `var` and `set` for anything that changes | The same values. Maps, sets and records are new |
| **Mistakes** | A block only goes where it fits. A few mistakes, such as dividing by zero or going off the end of a list, stop the film at that block with an explanation. A scene can also run and not do what you meant: the automatic check compares it with the storyboard | Blueprints are checked when compiled. C++ can compile and still crash | Strict types, checked before it runs. Code that might fail must say what happens if it does | Learners will meet many more error messages. In Verse they also write what happens when something fails |

## Objects, space and characters

| | StoryStage | Unreal Engine 5: Blueprints and C++ | Verse: UEFN now, UE6 next | What carries over |
|---|---|---|---|---|
| **What a thing is** | An object of a class from Backstage, such as a person, an animal or a prop, with what its class can do | An **Actor** made of **Components**. Classes built on Actor or Character | Verse classes. In UE6, **entities** made of **components** (Scene Graph) | Objects of a kind with their own procedures |
| **Which way is up** | Up, forward and left, right-handed, as in glTF files | Z up, X forward, Y right, left-handed | **Left, Up, Forward**, right-handed, since UEFN 36.00 | **The same axes as Verse.** UE5's are different |
| **Distances and turns** | Metres; turns as parts of a whole turn | Centimetres; degrees | Unreal's centimetres; angles in degrees or radians | Metres become centimetres, and quarter turns become 90 degrees |
| **Characters** | Walk to, gestures, faces, looking at and reaching | **MetaHumans**, an Animation Blueprint (a state machine of idle, walk, run), Control Rig, montages | Fortnite characters and AI characters told where to go | A walk to a place is a navigation request in both |
| **Speech** | Say and think, with a voice and captions | Sound, dialogue and subtitles, set up by hand | Devices that show messages and play sound | Captions and voices are worth more work in Unreal |
| **Models** | Backstage's library, or your own glTF file | Imported from FBX, glTF, USD and more | UEFN's assets. In UE6, glTF and USD as first-class formats | glTF models go to both |

## Making a film

| | StoryStage | Unreal Engine 5: Blueprints and C++ | Verse: UEFN now, UE6 next | What carries over |
|---|---|---|---|---|
| **Planning** | A **Storyboard** of frames, which the automatic check compares with the film | None built in | None built in | Planning shots is a habit for any tool |
| **Cameras and shots** | Camera moves and shot types in the code | **CineCamera** and **Sequencer**, a timeline of tracks | Sequencer in UEFN, played by a Cinematic Sequence device | Shot types and camera moves have the same names |
| **The finished film** | An MP4 with captions and credits, from the **Screening room** | Rendered from Sequencer to video or frames | Played inside Fortnite; recording it is up to you | A film is still made of shots |

## Trying it out

| | StoryStage | Unreal Engine 5: Blueprints and C++ | Verse: UEFN now, UE6 next | What carries over |
|---|---|---|---|---|
| **Seeing a change** | **Rehearse** plays the scene at once, at half, normal or double speed, and **Rehearse to here** runs to a chosen block | **Play in Editor**. C++ is built first; **Live Coding** rebuilds while the editor is open | Build the Verse code, then play the island, or push the change to a session that is running | Rehearse, change, rehearse again |
| **Finding what went wrong** | The running block is marked, and where an error stopped it | Breakpoints and watched values; **Print String** | Build errors, and `Print` messages | Watching where it goes wrong |

## Getting started

| | StoryStage | Unreal Engine 5: Blueprints and C++ | Verse: UEFN now, UE6 next |
|---|---|---|---|
| **Devices** | An app for Windows, and a browser on other computers and large tablets. Apps for Chromebooks and iPads are to come | Windows, Mac or Linux. Epic recommends 32 GB of memory and a graphics card with 8 GB | A Windows PC |
| **Accounts** | None | An Epic account for the launcher | An Epic account. Publishing in Fortnite is for people aged 18 and over |
| **Cost** | Free. Only the Prompter costs anything | Free to learn and teach with | Free |

**Epic accounts for children.** A child under 13, or under their country's age of digital consent if that is higher (13 in the UK), gets a cabined account: chat, spending and some other features are off until a parent or guardian consents. See Epic's [Cabined Accounts](https://safety.epicgames.com/cabined-accounts) page.

## What carries over, at a glance

| Idea | From StoryStage to Unreal 5 | From StoryStage to Verse |
|---|---|---|
| Events, procedures with inputs, objects of a kind | Strong | Strong |
| Actions that take time | Weak: Unreal 5 works frame by frame | Strong: `<suspends>` and `Sleep` |
| Doing things at the same time | Weak: no single node | Strong: `sync` |
| Axes | Different: Z up, left-handed | The same: Left, Up, Forward |
| Units | Different: centimetres, degrees | Different: centimetres, degrees or radians |
| Shots and camera moves | Strong: Sequencer | Strong: Sequencer in UEFN |
| Blocks that only fit where they make sense | New: error messages and crashes | New: strict types and checks |
| Typed code | New: C++ is a big step | New, but nearer to Python |

## Advice for teachers

- **Name the ideas as Unreal does.** "Do together" runs things at the same time: in Verse that is `sync`. "When the scene starts" is BeginPlay in Unreal 5 and OnBegin in Verse.
- **Use the text view.** Before learners type code, have them read their own scene as text and explain it line by line.
- **Talk about time.** A StoryStage action takes a second unless you say otherwise; in Unreal 5 code runs many times a second. Asking "how long does this take, and what else happens meanwhile?" helps in both.
- **Point older learners at Verse.** Unreal's future is in Verse, and Epic's C++ guide assumes some C++ already. For older learners with a Windows PC, UEFN is a free way to start. Check Epic's age rules for accounts and publishing first.
- **Keep the film-making.** Storyboards, shots and camera moves are as useful in Sequencer as in StoryStage.

## Sources

Epic Games' pages, checked on 6 December 2026:

- **C++:** [Programming with C++ in Unreal Engine](https://dev.epicgames.com/documentation/unreal-engine/programming-with-cplusplus-in-unreal-engine) and [setting up for C++](https://dev.epicgames.com/documentation/unreal-engine/setting-up-your-development-environment-for-cplusplus-in-unreal-engine)
- **Devices:** [hardware and software specifications](https://dev.epicgames.com/documentation/unreal-engine/hardware-and-software-specifications-for-unreal-engine)
- **Axes and units:** [coordinate system and spaces in Unreal Engine](https://dev.epicgames.com/documentation/unreal-engine/coordinate-system-and-spaces-in-unreal-engine) and [units of measurement](https://dev.epicgames.com/documentation/unreal-engine/units-of-measurement-in-unreal-engine)
- **Verse:**
  - [the Verse language reference](https://dev.epicgames.com/documentation/en-us/fortnite/verse-language-reference)
  - [time flow and concurrency in Verse](https://dev.epicgames.com/documentation/en-us/fortnite/time-flow-and-concurrency-in-verse)
  - [the Left-Up-Forward coordinate system in UEFN](https://dev.epicgames.com/documentation/en-us/fortnite/leftupforward-coordinate-system-in-unreal-editor-for-fortnite)
- **Unreal Engine 6:** [The road to Unreal Engine 6](https://www.unrealengine.com/news/the-road-to-ue-6) (22 June 2026) and [An update on Blueprints and the path to UE6](https://www.unrealengine.com/news/an-update-on-blueprints-and-the-path-to-ue6) (20 November 2026). The Early Access date is from [CG Channel's report](https://www.cgchannel.com/2026/06/10-things-cg-artists-need-to-know-about-unreal-engine-6/) of Unreal Fest 2026
- **Children's accounts:** [Cabined Accounts](https://safety.epicgames.com/cabined-accounts)
- **A learner's view:** [Coding in Unreal Engine](https://dev.epicgames.com/community/learning/tutorials/5EDp/metahuman-epic-for-indies-coding-in-unreal-engine), a tutorial written by a member of Epic's community, for Unreal Engine 4.27 and 5

StoryStage's side is from the [Story API 0.13.1](https://github.com/storystage/storystage2/releases/tag/story-api-v0.13.1) and its [notes comparing it with Alice and Unreal](https://github.com/storystage/storystage2/blob/main/docs/spec/10-crosswalk.md).

Unreal Engine, UEFN, Verse, MetaHuman and Fortnite are trade marks of Epic Games, Inc. StoryStage isn't connected with, or endorsed by, Epic Games.

---

Text: CC BY 4.0. From StoryStage (storystage.org).
