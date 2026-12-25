---
title: Get StoryStage
description: StoryStage apps for Windows, iPad and Chromebook, and a browser version for any device, including a Mac.
order: 2
---

# Get StoryStage

StoryStage is free on every device. The apps include the optional Prompter and talk to type; the browser version doesn't.

**The Windows app** can be downloaded from this page. **The browser version** is open to anyone at [app.storystage.org](https://app.storystage.org/), with nothing to install. **The iPad and Chromebook apps** are coming next, in the UK app stores first (decision 0084). **[Open: the store links, when each listing is live (15.5).]**

| Device | How to get it | The Prompter | Talk to type |
|---|---|---|---|
| **Windows** 10 or 11 | **[Download for Windows: link, version and size, from S8]** Then see [Installing it on Windows](#installing-it-on-windows). For many school computers, IT staff use the MSI: see [IT requirements](it-requirements.md#installing-and-locking-it) | Yes | Yes |
| **iPad** (iPadOS **[version]** or later) | Coming soon, in the App Store **[link, once it's live]** | Yes | Yes |
| **Chromebook** that can run Android apps | Coming soon, in Google Play **[link, once it's live]**; schools will be able to use managed Google Play | Yes | Yes |
| **Any other device**, including a Mac, or a Chromebook where Android apps are blocked | The browser version at **[app.storystage.org](https://app.storystage.org/)** in an up-to-date Chrome, Edge, Safari or Firefox | No | No |

## Installing it on Windows

1. Choose **Download for Windows** on this page.
2. Open the file when it has downloaded. Its name starts with **StoryStage-2** and ends with **setup.exe**.
3. Follow the steps on the screen. You don't need to be an administrator.

**On a school computer, ask your IT staff first.** Schools often stop people installing apps themselves.

**[Open: keep one of these two sections, whichever fits the installer (decision 0085; S8 says whether it's signed).]**

### If Windows shows a warning (the installer isn't signed)

Windows will probably say **"Windows protected your PC"**. It says this about new apps that it doesn't recognise. It doesn't mean that Windows has found something wrong.

Windows recognises an app more easily when it's signed, which means that Microsoft has checked who made it. Microsoft is still checking our details, so this version isn't signed yet.

- **First, check where the file came from.** If you got it anywhere but this page, delete it and download it again from here.
- **To carry on,** choose **More info**, then **Run anyway**. Windows says that the publisher is unknown, because the app isn't signed.
- **If there's no Run anyway,** the computer's settings don't allow it. Don't turn off any of Windows' security to get round this. Use the [browser version](https://app.storystage.org/), or ask your IT staff.
- **If you'd rather wait for a signed version,** the browser version works now, with nothing to install.

### If Windows shows a warning (the installer is signed)

StoryStage for Windows is signed by **Sensonido Limited**, the company that provides it. Windows may still say **"Windows protected your PC"** at first, because the app is new and not many people have installed it yet.

- **Choose More info, and look at the publisher.** It should be **Sensonido Limited**. If it is, choose **Run anyway**.
- **If it names anyone else, or says the publisher is unknown,** don't run the file. Delete it, download it again from this page, and [tell us](feedback.md) if it happens again.
- **If there's no Run anyway,** the computer's settings don't allow it. Don't turn off any of Windows' security to get round this. Use the [browser version](https://app.storystage.org/), or ask your IT staff.

## What you need

- **A screen at least 1024 pixels wide.** That means a laptop, a Chromebook, or an iPad held sideways. On a narrower window StoryStage asks you to turn the iPad or widen the window.
- **3D graphics (WebGL 2),** which every recent laptop, Chromebook and iPad has. StoryStage is tested on a 4 GB Chromebook and a standard iPad, not just fast computers.
- **Room for the app:** several hundred megabytes, because every model, sound and voice in Backstage comes with the app, so nothing has to download in class. **[Open: the size on each device, with the signed builds.]**
- **The internet only for some things:** the apps work offline, except the Prompter and the daily update check. Talk to type works offline too: its speech model is built into the app. The browser version needs the internet to open.

## The browser version

The browser version is the same StoryStage, run from this website: the Storyboard, the Production stage, the Screening room, Backstage with its models and sounds, the characters' voices, both code editors, the automatic check and MP4 export all work. It leaves out the Prompter, talk to type and teachers' model search, so it needs no Claude account, no set-up, and contacts no site but its own. It is the quickest way to try StoryStage, and it works where a school doesn't allow apps.

Work in the browser version is kept in the browser on that device until it's saved to a file. It's never saved on a StoryStage server. On a shared computer, save it before you go: StoryStage shows a reminder until you do.

![The Production stage in the browser version, with a note that the Prompter isn't part of it](screenshots/production-stage-browser.png)

## For schools

- **Install through device management:** your usual tools (for example Microsoft Intune, Jamf or the Google Admin console) can push the apps to class devices and set the school lock. [The school lock](set-up.md#the-school-lock)
- **Chromebooks:** if your school blocks Android apps, use the browser version; it needs nothing installed.
- **A Mac app** comes if schools ask for one. Until then, use the browser version on a Mac.
- **Updates:** the Windows app from the setup .exe checks once a day and updates itself; schools that install the MSI push new versions with their own tools. The school lock can choose the **stable** or **pilot** channel, hold a version through a term, or turn the check off. The iPad and Chromebook apps update through the App Store and Google Play.

## Older versions

StoryStage 1, the earlier version built on Alice 3, is still used in the pilot schools until StoryStage 2 replaces it. StoryStage 2 can open Alice 3 worlds. **[Open: link to StoryStage 1's page, if it is kept.]**
