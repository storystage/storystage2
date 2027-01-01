---
title: Getting started
description: Start making films straight away, add the optional Prompter with an adult's Claude key, or set StoryStage up for a class.
order: 3
---

# Getting started

There are three ways to start. Pick the one that fits.

- [A learner, on their own or at home](#a-learner-on-their-own): start making films straight away.
- [An adult adding the Prompter](#an-adult-adding-the-prompter): the optional AI helper, with your own Claude key.
- [A school or club](#a-school-or-club): set up a class, and lock the settings.

## A learner on their own

StoryStage opens straight onto your films: choose **New film** and start. Everything works without the Prompter, and an adult can add it at any time.

**Learn** (top right) has short guided films that walk through the first steps, and tips appear the first time you use something. To talk instead of typing, turn on **Talk to type** in Settings: a mic appears beside every place you write.

## An adult adding the Prompter

The Prompter is an AI helper in the apps. It coaches, and when a learner asks it to, it suggests a plan in plain words; nothing changes until the learner chooses **Build these steps**. It never writes the learner's story.

It runs on **Claude**, an AI service from Anthropic, using **a Claude key from an adult's own account**. The adult who sets it up is Anthropic's customer, and pays Anthropic for what the Prompter uses. StoryStage gets nothing, and never sees the requests.

![Meet the Prompter: the set-up screen that explains the Prompter to the adult and the learner](../docs/design/direction-a/screenshots/10b-setup-about-the-prompter.png)

### Before you start

You need to be **18 or over**. A learner never sees or types the key. Set it up on **your own login** on the device, not one that pupils share.

**[Open: whether a parent at home may hold the key is being confirmed with Anthropic (WP17.5). Until it is, this section is for teachers and club leaders; parents follow once Anthropic confirms.]**

### Step 1: get a Claude key

1. Go to the **Claude Console** at [platform.claude.com](https://platform.claude.com), and sign up or sign in with your own account. Anthropic calls the key an "API key".
2. Add credit or billing.
3. Make a workspace called "StoryStage", and **set a monthly spend limit** on it. This is the real cap on what you can be charged.
4. Create a key in that workspace. If the Console asks about identity federation, choose to carry on with a key instead. Copy the key straight away: the Console shows it only once.

Keep the key private, as you would a password. Never put it in an email, a document or a chat.

### Step 2: add it to StoryStage

1. Choose **Set up…**: it's in the Prompter's panel, under "Ask an adult to set up the Prompter.", and on **The Prompter** card in Settings.
2. Choose **I'm the adult who owns the Claude key**.
3. Read **Meet the Prompter** with the learner if you can, tick the box to agree, and choose **I agree, continue**.
4. Press **Add key**. A small box from the device's own system opens: paste the key there and press **Add**. StoryStage checks it.

The key never passes through StoryStage's own screens. It is kept in the device's secure store (Windows Credential Manager, the iPad Keychain, or the Android Keystore), never appears again, and is never saved in films, exports or study logs. To remove it, choose **Remove key** on **The Prompter** card in Settings; the Prompter switches off.

### What the Prompter sees

When a learner asks the Prompter something, StoryStage sends Anthropic the request and what the Prompter needs to answer it, all as text: the storyboard, the script, the code and what's in the scenes. **It never sends pictures, recordings of anyone's voice or the class list.** Talk to type turns speech into words on the device, and the sound is thrown away. Anthropic doesn't use what it receives to train its models. More in [Privacy](privacy.md).

## A school or club

**[Open: how the Prompter reaches a whole class (WP24.3, M1). For the pilot, the Prompter runs where an adult who owns the key is working with a small group or club (route A). This section gains the class options when that is decided.]**

### Class set-up

Teachers set up each device's class in **Settings › Class set-up**:

| Part | What it does |
|---|---|
| **Pupils and folders** | Add the class once, by name, or paste a class list. Each pupil gets a folder; at the start of a lesson they choose their name on "Who's making films today?" and their work opens. Autosave keeps it there. Deleted films go to **the bin**, which only the teacher sees |
| **Class models** | Import 3D models for the whole class, with where each came from and its licence, and copy them to other devices |
| **Collect and hand back** | **Collect** copies every pupil's films into the school's own storage (a drive, OneDrive or Google Drive), one folder for each pupil; **Hand back** returns them next lesson. On iPad and Android it's one zip file. StoryStage doesn't sign in to anything |
| **The Prompter's use today** | How many requests each pupil has made today, against the daily limit |
| **Study** | Only in pilot schools taking part in the editor study: tick the pupils taking part, and export the study logs. The logs have no names |

For now, how much of the Prompter pupils get, which code editor they see first and who may import models are set in the school lock, below. **[Open: whether a teacher can also choose these in Class set-up (WP24).]**

### The school lock

IT managers can fix the settings so they can't be changed on the device: with a policy file on Windows, and through device management on iPad and Chromebooks (managed app configuration). A lock set this way overrides everything on the device, for example to keep the Prompter off during an exam.

**Where it goes:**

- **Windows:** `%PROGRAMDATA%\StoryStage\policy.properties`, created by an administrator. Make the file in that folder, or copy it there. Don't drag it in, as StoryStage may then treat it as not made by an administrator.
- **iPad:** managed app configuration, from your device management.
- **Chromebook (and Android):** managed configuration, through managed Google Play.

| Setting | In plain words |
|---|---|
| `prompter.enabled` | The Prompter allowed or not. Off means off: nobody can switch it on |
| `prompter.explainOnly` | Explain only: explanations, the story coach and Script check, no plans |
| `prompter.planOnly` | Plan only: plans, but pupils build every block themselves |
| `prompter.dailyCap`, `prompter.capAction` | Requests per pupil per day, and what happens at the limit: Explain only for the rest of the day, or off |
| `prompter.voiceInput` | Speaking a request to the Prompter |
| `speech.dictation` | Talk to type, in every place pupils write |
| `editor.default`, `editor.locked` | The code editor pupils see first (Blocks or Tiles), and whether they can switch |
| `backstage.import` | Who may import models: off, teachers, or learners too |
| `backstage.search` | Teachers' search of Poly Pizza's free models from inside StoryStage: on unless the lock switches it off. Learners never see it, and models about guns are screened out |
| `storyboard.allowImportedWithoutStoryboard` | Let imported Alice worlds be coded before they are storyboarded |
| `study.enabled` | The editor study, in pilot schools only |
| `update.channel`, `update.automatic`, `update.pin` | On Windows: stable or pilot updates, or none; whether they install automatically or wait for someone to choose them; and holding a version through a term. [More on updates](it-requirements.md#updates) |

**Who may import models** is about adding models to the class's Backstage. It doesn't stop anybody opening a film, or an Alice world, that already has its own models. Those models stay in that film only, and go through the same checks as any import. If nobody has said where one came from, the film can be shown in school but not shared outside it.

The Prompter's four levels come from the first three: off, Explain only, Plan only, or Full. A lock only ever narrows what's allowed: it can't switch the Prompter on for a learner, who still needs an adult to set it up. If the policy can't be read, the Prompter, talk to type, importing models, the model search and updates are all off. The code editor isn't locked, though, and pupils start in Blocks. **[Open: a ready-made example for each platform, with the release (WP15.3).]**

#### Check the lock on a Windows computer

The Windows app doesn't show a warning if a setting is misspelt. So check once after you put the lock in place:

1. Close StoryStage and open it again. It reads the lock only when it starts.
2. In **Settings**, under **Report a problem**, choose **Make the report**. Nothing is sent.
3. Find "Settings in force", then "Set by":
   - **file**, with nothing after it: the policy file was read, and an administrator made it.
   - **none:** no policy file was found.
   - **unreadable (narrowing only):** none of your settings is in force. The line that starts "policy file:" says why.
4. Compare the list after "The school set" with the settings you meant to make. If one is missing, look for a line that starts "policy file:". It says which line is wrong, and why.

If "Set by" says "file (narrowing only)", an administrator didn't make the policy file, or it was dragged into the folder. StoryStage then ignores any setting that allows more, or that chooses the code editor or updates. To put it right:

1. Copy `policy.properties` to a safe place.
2. Delete the StoryStage folder in `C:\ProgramData`. StoryStage keeps nothing else there.
3. As an administrator, make the folder and the file again, from your own list of settings if you have one. If you use the copy, read it through first, as somebody else may have written it.

Follow these steps, not the report's advice to run `takeown`: whoever made the file could still change it afterwards.

The browser version doesn't read the school lock.

## Something wrong?

**Report a problem** (in Settings) makes a report about the device: the versions, the settings in force, a self-test and any recent problems. It leaves out the Claude key, pupils' names and films. Copy it into an email to **feedback@storystage.org**, or save it and attach it. Nothing is sent automatically. If the Prompter ever says something worrying, stop, keep a note of the words, follow your school's safeguarding procedure, and tell us. How to send it, and what to leave out: [Feedback and problems](feedback.md).
