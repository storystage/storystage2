---
title: IT requirements
description: For school IT staff. The devices StoryStage runs on, what it connects to, where it keeps work, and how to install and lock it.
order: 11
---

# IT requirements

This page is for the people who look after a school's devices and network. In short:
- StoryStage needs no accounts and no server.
- Pupils' work stays on the school's own devices and storage.
- In class, the apps work offline. Only the optional Prompter, a larger speech model and the Windows update check go online.

## Devices

| Device | What it needs | How to get it |
|---|---|---|
| **Windows** | Windows 10 or 11 | The installer from [Get StoryStage](download.md) |
| **iPad** | iPadOS **[Open: the minimum version, with the signed build (15.5)]** | The App Store |
| **Chromebook** | Google Play allowed, so it can run Android apps | Google Play, or managed Google Play |
| **Android tablet** | Android 7.0 or later | Google Play, or managed Google Play |
| **Anything else**, including a Mac, or a Chromebook where Android apps are blocked | An up-to-date Chrome, Edge, Safari or Firefox | The browser version at **app.storystage.org**. Nothing to install |

**Every device also needs:**
- **A screen or window at least 1024 pixels wide.** That means a laptop, a Chromebook, or an iPad held sideways.
- **3D graphics (WebGL 2).** Every recent laptop, Chromebook and iPad has it.
- **At least 4 GB of memory.** StoryStage is tested on a 4 GB school Chromebook and a standard (not Pro) iPad.
- **Headphones** in class, so pupils can hear their characters' voices and music without disturbing each other.
- **A microphone, for talk to type** (in the apps). The device must allow StoryStage to use it.

There is a Mac app only if schools ask for one. Until then, a Mac uses the browser version.

## Space on the device

The apps carry everything with them: every model, sound and voice in Backstage, and the speech model for talk to type. So nothing has to download in class.
- **The app:** several hundred megabytes. **[Open: the installed size on each device, with the signed builds (15.4–15.6).]**
- **Pupils' work:** a film is usually small. Films with imported models or sounds are bigger: an imported sound can be up to 25 MB.

## What StoryStage connects to

Nothing in StoryStage runs on a StoryStage server, and nothing pupils make is uploaded. If your filter blocks by address, these are the only places StoryStage goes:

| Address | What for | When |
|---|---|---|
| `api.anthropic.com` | The Prompter, the optional AI helper. Requests are text only, under the key of the adult who set it up | Only in the apps, and only once an adult has set up the Prompter and the school lock allows it |
| `github.com`, and the GitHub download addresses it sends the app to (`*.githubusercontent.com`) | The Windows app's update check. The larger speech model for talk to type (78 MB), downloaded once, only if someone chooses it in Settings | The update check runs at most once a day, unless the school lock turns it off. The model downloads only when asked for |
| Poly Pizza | Teachers' search for free models from inside StoryStage. Learners never see it **[Open: the exact addresses, when the search is built (decision 0058).]** | Only when a teacher searches, unless the school lock turns it off |
| `app.storystage.org` | The browser version: the app, and its models, sounds and voices | Each time the browser version opens. Characters' voices (about 121 MB) download once on each device, only when someone presses **Download the voices** |
| The App Store and Google Play | Installing and updating the iPad, Chromebook and Android apps | As your device management decides |

**What StoryStage never does:**
- show adverts;
- track pupils;
- use analytics;
- send voice recordings anywhere. Talk to type turns speech into text on the device, and the sound is thrown away;
- send pictures or the class list to the Prompter.

**The browser version** contacts no site but its own. It leaves out the Prompter, talk to type and teachers' model search.

**With a whole class opening the browser version at once,** the first load can be slow on a busy network. Open it on each device before the lesson.

## Where work is kept

- **In the apps:** each pupil has a folder inside the app's own data on that device, saved automatically. A pupil can also save a film as a `.storystage` file wherever the school allows.
- **Moving work between devices:** the teacher uses **Collect** to copy every pupil's work into the school's own storage, such as a shared drive, OneDrive or Google Drive. **Hand back** returns it next lesson. StoryStage doesn't sign in to anything: it uses the storage the device can already reach.
- **In the browser version:** work is kept in the browser on that device until it's saved as a file. On a shared computer, pupils should save before they go. StoryStage reminds them until they do.
- **The class list** (pupils' first names, or a word and a picture) stays on the device. It never goes into a film, an export or a study log.

## Installing and locking it

- **Device management:** push the apps with your usual tools, such as Microsoft Intune, Jamf or the Google Admin console.
- **The school lock:** fixes StoryStage's settings so they can't be changed on the device. It can:
  - keep the Prompter off, or set its level and daily limit;
  - turn talk to type off;
  - choose the code editor pupils see first;
  - say who may import models;
  - turn teachers' model search off;
  - choose the update channel.
- **Where the lock goes:**
  - **Windows:** a policy file, `%PROGRAMDATA%\StoryStage\policy.properties`. Placing it needs an administrator, whichever installer you use;
  - **iPad:** managed app configuration;
  - **Chromebook and Android:** managed configuration through managed Google Play.
- **If the lock can't be read,** the Prompter stays off. Every setting is listed in [Getting started](set-up.md#the-school-lock). **[Open: a ready-made example for each platform, with the release (15.3).]**
- **The Windows installers:** each release has two. **[Open: keep one of these two sentences, whichever fits the installers (decision 0085; S8 says).]** **Signed:** both, and every program file they install, are signed by **Sensonido Limited** with a timestamp, so you can check the publisher before allowing them. **Not signed yet:** Microsoft is still checking our company's details, so this version isn't signed. Windows shows a warning when someone opens the installer, and some security settings block unsigned apps. To check that a file is ours, compare its SHA-256 with the one here: **[Open: the SHA-256 of each file, from S8]**. In PowerShell, `Get-FileHash` followed by the file's name shows it.
  - **The MSI** (`StoryStage-2_<version>_x64_en-US.msi`), for deploying through device management such as Intune. It installs into Program Files for every user of the computer, and needs an administrator.
  - **The setup .exe** (`StoryStage-2_<version>_x64-setup.exe`), for a single computer. It installs for one user, into that user's own AppData folder, and doesn't need an administrator.

## Updates

- **iPad, Chromebook and Android:** updates come through the App Store and Google Play, as your device management allows.
- **Windows, installed with the MSI:** the app doesn't update itself on learners' or staff accounts without administrator rights, and never asks them for an administrator's password. Push each new version with your device management, as you deployed it. To stop it checking for updates at all, set `update.channel` to `off` in the school lock.
- **Windows, installed with the setup .exe:** the app checks once a day and updates itself. It downloads an update in the background and installs it when the app is next closed, never during a lesson. The school lock can:
  - choose the **stable** or **pilot** channel;
  - hold a version through a term (`update.pin`);
  - turn the check off (`update.channel`).

## The Prompter's key

The Prompter is off until an adult adds a Claude key from their own Anthropic account. Do this on the adult's own login on the device, not one that pupils share.
- **Where the key is kept:** the device's secure store (Windows Credential Manager, the iPad Keychain or the Android Keystore).
- **Where it never goes:** it is never shown again, and never saved in films, exports or logs.
- **Its use:** Anthropic bills the key's owner for what the Prompter uses. StoryStage gets nothing.

How to set it up: [Getting started](set-up.md#an-adult-adding-the-prompter).

## Data protection

- StoryStage is provided by Sensonido Limited. The [privacy notice](privacy.md) says what is processed, and where.
- **For your school's own assessment,** the project's data protection impact assessment (DPIA) is published with StoryStage's source code. It lists every flow of data, its lawful basis and the risks: [the DPIA on GitHub](https://github.com/storystage/storystage2/blob/main/docs/dpia.md).
- **Problems:** **Report a problem** in Settings makes a report with the versions, the settings in force and a self-test, with the Claude key and pupils' names left out. Nothing is sent automatically. See [Feedback and problems](feedback.md).

**Questions** from IT staff: email [feedback@storystage.org](mailto:feedback@storystage.org).

StoryStage is a not-for-profit initiative of Sensonido Limited.

_Text: CC BY 4.0. From StoryStage (storystage.org)._
