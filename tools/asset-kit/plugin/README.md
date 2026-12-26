# StoryStage asset kit

For teachers and trainers who use [StoryStage](https://storystage.org) with young people. Ask Claude in your own words. It makes a film or an interactive story from your script, with a storyboard for you to approve first, and it gets scripts, models, pictures and sounds ready to import.

## What to ask for

- "Make this script into a StoryStage film." (attach a Fountain, Word or text script)
- "Make this story interactive, so the viewer chooses what happens."
- "Make a review copy of the film for the team to check."
- "Get everything ready for a StoryStage lesson about the seaside, for Year 5."
- "Convert this Word script for StoryStage." (attach the .docx)
- "Turn these drawings into characters for StoryStage." (attach photos)
- "Find a lighthouse we're allowed to use."
- "Show me the options side by side."
- "Will this model work in StoryStage?"
- "This character can't walk. Can you give it a skeleton?"
- "StoryStage won't take this sound."

## Making a film or an interactive story

Claude works in two stages, and waits for you between them.

1. **The storyboard.** You get a page with a drawing of every shot, the cast to choose from, and a comment box under each frame, and a StoryStage file of the storyboard. In an interactive story, the page shows every choice and where it leads. Write your comments, press **Copy my review**, and paste them into the chat. Nothing is coded until you approve it.
2. **The production.** Claude writes the blocks: how the characters move, look and speak, the camera, light, weather, effects, music and sounds. It plays the film, checks it, and gives you a second page, with real pictures of each shot beside its drawing, and the StoryStage file.

In your script you can say what the viewer does: `[[Viewer: clicks the door]]`. Everything Claude writes has a note in the film saying it was made with AI.

**Then finish it in StoryStage.** Open [StoryStage](https://app.storystage.org), press the film's name at the top ("Untitled film" the first time), then **Open a copy…**, and pick the file Claude made. In the **Screening room**, press **Download the voices** if you see it, then **Play**. When you're happy, press **Export film** there for your finished video. You can change any block in the **Production stage**. If it offers to set up a scene from your storyboard, choose **Not now**: Claude has already done it. **Save a copy…** keeps your changes safe. You can print the storyboard and export the script there too.

If someone needs a quick look first, ask Claude for a **review copy**. It's a 720p video with "FOR INTERNAL REVIEW ONLY" in the top right of every picture, so nobody mistakes it for the finished film.

## Choosing

When there are several options, Claude gives you a list to download into your Downloads folder. Tell it when they're there. It then makes a **contact sheet**, a page that opens in your browser and shows every option side by side, with its size, its licence and the black and white drawing the Storyboard will use, and sounds to play. Tick the ones you want, write notes ("taller", "call it Gull Rock"), and send your choices back with one button. Claude prepares only what you ticked.

## What you get

A folder with your script, one file with all the models in it, the sounds, and a page called **What to do in StoryStage**, which says which buttons to press and what to type.

## The skills

| Skill            | What it does                                                                           |
| ---------------- | -------------------------------------------------------------------------------------- |
| make-linear-film | Makes a film to watch from a script: a storyboard to approve, then the film            |
| make-interactive | Makes a story the viewer clicks and chooses in, in the same two stages                 |
| plan-assets      | Works out what a lesson or film needs, looks in StoryStage first, and packs the folder |
| find-assets      | Finds openly licensed models, pictures and sounds, and checks each licence             |
| choose-assets | Shows the options on a contact sheet, with tick boxes and notes, and does what you chose |
| prepare-models   | Tries a model with StoryStage's own import, and fixes its size and direction           |
| add-skeletons    | Gives a person without a skeleton one, so it can walk and gesture, and helps you install Blender |
| prepare-pictures | Turns drawings and pictures into cut-outs, painted walls and floors                    |
| prepare-sounds   | Checks, converts and trims sounds                                                      |
| convert-script   | Turns a Word script into the format StoryStage opens, without changing the words       |

## What it needs

- **Node 20 or later.** Claude's own workspace has it. On your own computer it's free from nodejs.org.
- **Microsoft Edge or Google Chrome**, for real pictures of a film, and to make a review copy. Without one, Claude still makes the film, and you watch it in StoryStage.
- **The internet**, only to make a film or a review copy. See Privacy.
- **ffmpeg**, only to convert or trim sounds. Without it, use Audacity.
- **Blender** (free, from blender.org), only to give a character a skeleton. Claude tells you how to install it when you need it, and there's a way that needs no administrator rights.

## Privacy

The kit's tools work on the files you give them, on the computer they run on, and send nothing of yours anywhere. Preparing scripts, models, pictures and sounds never goes online. **Making a film does, to fetch StoryStage's own files:** its public models and drawings, from GitHub, and, for a review copy, its web app and voices, from app.storystage.org. As on any website, those see your internet address and which files were fetched. They never see your script or your film. Claude itself reads what you share in the conversation, so follow your school's policy, and leave out pupils' faces, voices and full names.

**Which Claude account to use:**

- **Use your school's own Claude plan** (such as Team or Enterprise). By default, Anthropic doesn't use chats on those plans to improve its models.
- **Use a personal account only if your school doesn't have a plan.** First turn off **Model Improvement** in Claude's privacy settings: when it's on, Anthropic can use your chats to improve its models. A personal account opened with a school email address is still a personal account.

**When you use a child's drawing,** ask the child first, photograph only the drawing, and delete the chat when your files are ready.

## Good to know

- Checking a licence is your decision in the end. The kit never guesses: if it can't tell, it says "Not sure", and StoryStage keeps that film in school.
- It was built with the import rules, models and blocks of StoryStage in December 2026. If StoryStage changes, StoryStage's own answer counts.

Apache-2.0, © 2026 Sensonido Limited. Other people's code in the tool: THIRD-PARTY-NOTICES.txt.
