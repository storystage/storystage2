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
| **Chromebook** | Google Play allowed, so it can run Android apps | The app is coming next, in Google Play and managed Google Play. For now, use the browser version |
| **Android tablet** | Android 7.0 or later | The same as a Chromebook |
| **iPad** | An up-to-date Safari, for the browser version | The app will follow later, in the App Store. For now, use the browser version |
| **Any other computer**, including a Mac, or a Chromebook where Android apps are blocked | An up-to-date Chrome, Edge, Safari or Firefox | The browser version at **app.storystage.org**. Nothing to install |

**Every device also needs:**
- **A screen or window at least 1024 pixels wide.** That means a laptop, a Chromebook, or an iPad held sideways. StoryStage doesn't work on a mobile phone.
- **3D graphics (WebGL 2).** Every recent laptop, Chromebook and iPad has it.
- **At least 4 GB of memory.** StoryStage is tested on a 4 GB school Chromebook. We haven't tested it on a real iPad yet.
- **Headphones** in class, so pupils can hear their characters' voices and music without disturbing each other.
- **A microphone, for talk to type** (in the apps). The device must allow StoryStage to use it.

A Mac app is planned. For now, a Mac uses the browser version.

## Space on the device

The apps carry everything with them: every model, sound and voice in Backstage, and the speech model for talk to type. So nothing has to download in class.
- **The app:** on Windows, about 1.2 GB, before any films.
- **Pupils' work:** a film is usually small. Films with imported models or sounds are bigger: an imported sound can be up to 25 MB.

## What StoryStage connects to

Nothing in StoryStage runs on a StoryStage server, and nothing pupils make is uploaded. If your filter blocks by address, these are the only places StoryStage goes:

| Address | What for | When |
|---|---|---|
| `api.anthropic.com` | The Prompter, the optional AI helper. Requests are text only, under the key of the adult who set it up | Only in the apps, and only once an adult has set up the Prompter and the school lock allows it |
| `github.com`, and GitHub's file store, which it sends the app on to (`release-assets.githubusercontent.com`; allow `*.githubusercontent.com` in case GitHub changes it) | The Windows app's update check, and its updates. The larger speech model for talk to type (78 MB), downloaded once, only if someone chooses it in Settings | The app looks for updates when it opens, usually no more than once a day, unless the school lock turns that off or it was installed with the MSI. An update (more than 600 MB) downloads only when someone chooses it, or when updates are set to install automatically. The model downloads only when asked for |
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

- **In the apps:** each pupil has a folder inside the app's own data on that device, saved automatically. On Windows, ask pupils to close StoryStage before the computer is shut down or restarted: closing it saves the film first, but a shutdown can lose the last second or two of work. A pupil can also save a film as a `.storystage` file wherever the school allows.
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
  - say how the Windows app updates.
- **Where the lock goes:**
  - **Windows:** a policy file, `%PROGRAMDATA%\StoryStage\policy.properties`. Placing it needs an administrator, whichever installer you use;
  - **iPad:** managed app configuration;
  - **Chromebook and Android:** managed configuration through managed Google Play.
- **If the lock can't be read,** the Prompter, talk to type, importing models, the model search and updates are all off. The code editor isn't locked, though, and pupils start in Blocks.
- **Check the lock once you've put it in place:** Getting started [lists every setting](set-up.md#the-school-lock), and says [how to check it on a Windows computer](set-up.md#check-the-lock-on-a-windows-computer). **[Open: a ready-made example for each platform, with the release (15.3).]**
- **The Windows installers:** each release has two. They hold the same app, and are in the table below. Microsoft is still checking our company's details, so this version isn't signed. Windows shows a warning when someone opens the installer, and some security settings block unsigned apps. To check that a file is ours, compare its SHA-256 with the one in the table. In PowerShell, `Get-FileHash` followed by the file's name shows it.
  - **The MSI** (`StoryStage-2_<version>_x64_en-US.msi`), for deploying through device management such as Intune. It installs into Program Files for every user of the computer, and needs an administrator.
    - **Install it with your management tool,** or from a Windows account that has never had the setup .exe. If you run the MSI by hand on an account that has StoryStage, or once had it, Windows puts the school's copy in that person's own folder, not in Program Files.
    - **If the MSI was run by hand on an account that had its own copy of StoryStage,** the two share one folder. Removing that person's own copy then removes the school's app as well, though Windows still lists it. Films aren't affected. To put it right, sign in as that person and remove **StoryStage 2**, their own copy, in Windows' list of installed apps. Next, remove the MSI with your management tool. Then install it again with the tool. Don't skip removing it: if you install the MSI again over itself, it stays in that person's folder. These steps also work if you've already done that.

      **Then check where it is.** It should be in `C:\Program Files\StoryStage 2`. If it's still in that person's `AppData\Local` folder, use the tool to remove it, then use the tool to install it once more. That can happen if the list showed two copies and the school's was removed there.
  - **The setup .exe** (`StoryStage-2_<version>_x64-setup.exe`), for a single computer. It installs for one user, into that user's own AppData folder, and doesn't need an administrator.

**Version 0.1.4, for Windows:**

| File | Size | SHA-256 |
|---|---|---|
| **[The MSI](https://github.com/storystage/storystage2/releases/download/v0.1.4/StoryStage-2_0.1.4_x64_en-US.msi)**, for device management | 759 MB (758,993,907 bytes) | `3b0e6195ea33d865bd525ca78e4e6e9a907a7df2ba60ffc96117baea3edc9d2c` |
| **[The setup .exe](https://github.com/storystage/storystage2/releases/download/v0.1.4/StoryStage-2_0.1.4_x64-setup.exe)**, for a single computer | 616 MB (616,386,529 bytes) | `708edafc1f2b370f25ecf57a170eefa6ded423d74e2e6d7e5071119881ca318c` |

[Known problems in this version](download.md#known-problems), and [what's new](https://github.com/storystage/storystage2/releases/tag/v0.1.4)

## Updates

- **iPad, Chromebook and Android:** updates come through the App Store and Google Play, as your device management allows.
- **Windows, installed with the MSI:** the app never looks for updates or updates itself, whatever your school lock says, and never asks for an administrator's password. Push each new version with your device management, as you deployed it.
- **Version 0.1.4 needs pushing to every computer that has the MSI.** Do a whole class together, while StoryStage is closed. It replaces the older MSI version, and pupils' films and the school lock stay as they are.
- **Update a class's computers together,** whichever installer you used. Version 0.1.2 can open and change films from version 0.1.4, but it shows imported models as grey shapes. In version 0.1.1 those films open only to watch, and one with a marker doesn't open.
- **Windows, installed with the setup .exe:** the app looks for a new version when it opens, usually no more than once a day. It also looks at the first start after its version changes, and each time it opens if its own version has a fault or a downloaded update is waiting to be installed. With no school lock, it only looks, and the person using it chooses when to download and install. On a computer with a class list, only the teacher's pages offer an update.

**The school lock can change this.** It always wins over what anyone chooses in the app:

| Setting | What it does |
|---|---|
| `update.channel` = `stable` or `pilot` | Your school gets updates from that channel. They download by themselves and install when the app is next closed, unless `update.automatic` is `false` |
| `update.automatic` = `true` or `false` | Updates install automatically, or wait for someone to choose them. Nobody can change it in the app |
| `update.pin` = a version | Holds that version, for a term for example. A device with a different version moves to it by itself |
| `update.channel` = `off` | The app never looks for updates, even if `update.pin` is set |

**Good to know:**
- **An update is more than 600 MB,** and each computer downloads its own. It needs room for the download and for the installer's copy of it, and StoryStage says how much if there isn't enough. With a whole class on one connection, spread them out, or push the MSI from your own server.
- **On a metered connection,** such as a phone's hotspot, automatic downloads wait, including one for a version you hold with `update.pin`. Windows decides which connections are metered. An update that someone chooses downloads straight away.
- **On shared computers, use the MSI.** The setup .exe installs StoryStage for one Windows account, so each account would have its own copy and download its own updates. The MSI installs one copy for everyone.
- **Nothing installs while Windows is shutting down,** restarting or signing out. An update goes in when StoryStage itself is closed.
- **Each update is checked before it's installed.** StoryStage refuses one that isn't signed with the project's own update key.
- **If a version has a fault,** StoryStage says what it is and which version to use instead.

## The Prompter's key

The Prompter is off until an adult adds a Claude key from their own Anthropic account. Do this on the adult's own login on the device, not one that pupils share.
- **Where the key is kept:** the device's secure store (Windows Credential Manager, the iPad Keychain or the Android Keystore).
- **Before you share, pass on or reset a Windows computer,** choose **Remove key** in StoryStage's Settings. Removing StoryStage itself leaves the key in Credential Manager.
- **Where it never goes:** it is never shown again, and never saved in films, exports or logs.
- **Its use:** Anthropic bills the key's owner for what the Prompter uses. StoryStage gets nothing.

How to set it up: [Getting started](set-up.md#an-adult-adding-the-prompter).

## Data protection

- StoryStage is provided by Sensonido Limited. The [privacy notice](privacy.md) says what is processed, and where.
- **For your school's own assessment,** the project's data protection impact assessment (DPIA) is published with StoryStage's source code. It lists every flow of data, its lawful basis and the risks: [the DPIA on GitHub](https://github.com/storystage/storystage2/blob/main/docs/dpia.md).
- **Problems:** **Report a problem** in Settings makes a report with the versions, the settings in force, a self-test and any recent problems. It leaves out the Claude key, pupils' names and films. Nothing is sent automatically. See [Feedback and problems](feedback.md).

**Questions** from IT staff: email [feedback@storystage.org](mailto:feedback@storystage.org).

StoryStage is a not-for-profit initiative of Sensonido Limited.

_Text: CC BY 4.0. From StoryStage (storystage.org)._
