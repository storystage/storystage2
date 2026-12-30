---
title: Get StoryStage
description: The StoryStage app for Windows, and a browser version for other computers and large tablets, including a Mac.
order: 2
---

# Get StoryStage

StoryStage is free on every device. The apps include the optional Prompter and talk to type; the browser version doesn't.

**The Windows app** can be downloaded from this page. **The browser version** is open to anyone at [app.storystage.org](https://app.storystage.org/), with nothing to install. **The app for Chromebooks and Android tablets** is coming next, and **the iPad app** will follow later. Until then, those devices can use the browser version.

| Device | How to get it | The Prompter | Talk to type |
|---|---|---|---|
| **Windows** 10 or 11 | **[Download for Windows](https://github.com/storystage/storystage2/releases/download/v0.1.4/StoryStage-2_0.1.4_x64-setup.exe)** (version 0.1.4, 616 MB). Then see [Installing it on Windows](#installing-it-on-windows). For many school computers, IT staff use the MSI: see [IT requirements](it-requirements.md#installing-and-locking-it) | Yes | Yes |
| **Chromebook** that can run Android apps, or an Android tablet | The app is coming next, in Google Play. For now, use the browser version | When the app is out | When the app is out |
| **iPad** | The app will follow later, in the App Store. For now, use the browser version | When the app is out | When the app is out |
| **Any other computer**, including a Mac, or a Chromebook where Android apps are blocked | The browser version at **[app.storystage.org](https://app.storystage.org/)** in an up-to-date Chrome, Edge, Safari or Firefox | No | No |

## Installing it on Windows

1. Choose **Download for Windows** on this page. The file is large (616 MB), and it comes from StoryStage's own page on GitHub, `github.com/storystage`. Your browser may ask if you want to keep it: choose to keep it only if you got it from this page.
2. Open the file when it has downloaded. Its name starts with **StoryStage-2** and ends with **setup.exe**.
3. Follow the steps on the screen. You don't need to be an administrator.

**On a school computer, ask your IT staff first.** Schools often stop people installing apps themselves.

### If Windows shows a warning

Windows will probably say **"Windows protected your PC"**, and that it stopped "an unrecognised app from starting". It says this about new apps that it doesn't recognise. It doesn't mean that Windows has found something wrong.

Windows recognises an app more easily when it's signed, which means that Microsoft has checked who made it. Microsoft is still checking our company's details, so this version isn't signed.

- **First, check where the file came from.** If you didn't get it with the button on this page, delete it and download it again from here.
- **To carry on,** choose **More info**. Windows then shows the file's name, `StoryStage-2_0.1.4_x64-setup.exe`, and says **Unknown publisher**, because the app isn't signed. If the name is the same, choose **Run anyway**.
- **If there's no Run anyway,** the computer's settings don't allow it. Some newer computers don't allow apps that aren't signed. Don't turn off any of Windows' security to get round this. Use the [browser version](https://app.storystage.org/), or ask your IT staff.
- **If you'd rather not carry on,** use the browser version. There's nothing to install.

<a id="updating-from-version-011"></a>

## Updating from an earlier version

**In a class, update every computer together.** Version 0.1.2 can open and change a film saved in version 0.1.4. But it shows models you've imported as grey shapes, and may stop at a block that plays one of their own animations. Version 0.1.1 can't change the film: it opens only to watch, and to read its code. If the film has a marker, version 0.1.1 can't open it at all. The browser version is up to date each time you open or reload it.

**If you're updating from version 0.1.1, watch your films again afterwards.** Some may run a little longer or shorter. [What's new in version 0.1.2](https://github.com/storystage/storystage2/releases/tag/v0.1.2) says why.

[What's new in version 0.1.4](https://github.com/storystage/storystage2/releases/tag/v0.1.4)

<a id="known-problems"></a>

## Known problems in the Windows app, version 0.1.4

We plan to fix these in a later version.

- **Before you remove a pupil from the class list,** go to **Settings › Class set-up › Pupils and folders**, choose their name, and check that all their films are there. Very rarely, StoryStage can't open a film, so the film isn't shown. If you remove the pupil, that film goes to the bin with them, though the bin doesn't show it. It comes back if you restore them, but emptying the bin deletes it for good. If a film is missing, close StoryStage and open it again. If it's still missing, don't remove the pupil: email feedback@storystage.org.
- **Collect:** if one of the pupils' films can't be opened, Collect may stop before it copies anything, or leave that film out without saying so. Afterwards, check that each pupil's films are in the folder.
- **Shutting down:** if Windows shuts down or signs you out while StoryStage is open, you may lose your last change. Close StoryStage first: it saves your film as it closes.
- **Models you import:** in Backstage, the card for a model you've imported shows a plain icon until a film uses it. The model itself works.

## Updates on Windows

The Windows app looks for a new version when you open it, usually no more than once a day. It only looks: you choose whether to update, and when.

1. **A note appears** at the foot of **My films** when there's a new version. It gives the size of the download and **What's new**. Choose **Download**, or **Not now** to hide the note for a week, or until there's a newer version still.
2. **Keep working while it downloads.** An update is about as big as the app itself.
3. **When it's ready,** choose **Close and update now** or **Update when I close**. StoryStage saves your film first, and an update doesn't change your films.

- **To look at any time,** go to **Settings › Updates** and choose **Check for updates**.
- **To have updates installed for you,** turn on **Update automatically** there. StoryStage then downloads each one by itself and installs it when you close StoryStage.
- **Close StoryStage before you shut down or restart the computer.** When you close StoryStage, it saves your film first, and tells you if it can't. If Windows shuts down while StoryStage is open, the last second or two of work can be lost, and an update isn't installed.
- **In class:** on a computer with a class list, the note doesn't appear on My films. Teachers find updates in Settings.
- **If a version has a fault,** the note says what's wrong and which version to use instead, which may be an older one. **Not now** hides that note only until you next open StoryStage.

## Removing StoryStage from Windows

1. **If you added a Claude key for the Prompter,** open StoryStage first, go to **Settings** and choose **Remove key**. Removing StoryStage doesn't remove the key: it stays in Windows' own password store.
2. **Close StoryStage.** Then find **StoryStage 2** in Windows' list of installed apps, and choose **Uninstall**. StoryStage's own window opens.
3. **Choose what happens to your films,** then choose **Uninstall** again. Leave the box empty to keep your films on the computer. If you tick **Also delete my films, sounds and settings**, StoryStage's own copies are deleted for good. Films you saved or exported somewhere else are kept.

**If you left the box empty,** your films are there again when you install StoryStage on the same computer, with the same Windows account. To be safe, first open each film that matters, choose **Save a copy…** in the Film menu, and keep the copy somewhere else.

## What you need

- **A screen at least 1024 pixels wide.** That means a laptop, a Chromebook, or an iPad held sideways. On a narrower window StoryStage asks for more room. It doesn't work on a mobile phone.
- **3D graphics (WebGL 2),** which every recent laptop, Chromebook and iPad has. StoryStage is tested on a 4 GB Chromebook, not just fast computers. We haven't tested it on a real iPad yet.
- **Room for the app:** on Windows, about 1.2 GB once it's installed, plus 616 MB for the file you download, which you can delete afterwards. The app is big because every model, sound and voice in Backstage comes with it, so nothing has to download in class.
- **The internet only for some things:** the apps work offline, except the Prompter and the daily update check. Talk to type works offline too: its speech model is built into the app. The browser version needs the internet to open.

## The browser version

The browser version is the same StoryStage, run from this website: the Storyboard, the Production stage, the Screening room, Backstage with its models and sounds, the characters' voices, both code editors, the automatic check and MP4 export all work. It leaves out the Prompter, talk to type and teachers' model search, so it needs no Claude account, no set-up, and contacts no site but its own. It is the quickest way to try StoryStage, and it works where a school doesn't allow apps.

Work in the browser version is kept in the browser on that device until it's saved to a file. It's never saved on a StoryStage server. On a shared computer, save it before you go: StoryStage shows a reminder until you do.

![The Production stage in the browser version, with a note that the Prompter isn't part of it](screenshots/production-stage-browser.png)

## For schools

- **Install through device management:** your usual tools (for example Microsoft Intune, Jamf or the Google Admin console) can push the apps to class devices and set the school lock. [The school lock](set-up.md#the-school-lock)
- **Chromebooks:** if your school blocks Android apps, use the browser version; it needs nothing installed.
- **A Mac app** is planned. For now, use the browser version on a Mac.
- **Updates:** on a computer where the Windows app was installed with the setup .exe, someone chooses when to update, unless the school lock says otherwise. The app installed with the MSI never updates itself: push new versions with your own tools. [How updates work, for IT staff](it-requirements.md#updates). The iPad and Chromebook apps update through the App Store and Google Play.

## Older versions

StoryStage 1, the earlier version built on Alice 3, is still used in the pilot schools until StoryStage 2 replaces it. StoryStage 2 can open Alice 3 worlds. **[Open: link to StoryStage 1's page, if it is kept.]**
