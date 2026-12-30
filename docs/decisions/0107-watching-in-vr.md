# 0107 Watching in a VR headset: a trial first, then "Watch in VR" and the Meta Store

- **Status:** settled
- **Decided:** 29 Dec 2026, by the owner
- **Source:** the owner's question to S1 that day, whether the plan for the StoryStage Player includes the Meta Store, and their yes to S1's answer
- **Changes:** the roadmap's "Headset viewing" line (workplan 6b), and 0105's release 2, which said only "headsets"

## Decision

The owner: Meta's headsets "are widely invested in my schools and colleges and Alice has an app deployed on the Meta Store", so "We should probably include in our roadmap if doable with babylon.js and related tech".

1. **A trial, once the bigger release with games is out** (22.10): three real films on a Quest 3 or 3S, in its own browser. It answers the questions below, and nothing else is built until it has.
2. **If it passes, "Watch in VR", in release 2** (22.11): in the headset's browser, from the shared player that "Watch in AR" and the StoryStage Player already use (22.5, 0088).
3. **Then the StoryStage Player for Quest, on the Meta Store, in release 2** (22.12). It's for watching only, as the Player is on phones and tablets: no making, no Prompter and no key.
4. **The owner may move points 2 and 3 up to release 1.3,** beside the Player, if the trial goes well.

Making a film in a headset isn't part of this. Trails stay on phones and tablets, as headsets don't suit a walking route.

## Why it looks doable

- Babylon.js, which draws our stage, supports WebXR: headsets, their controllers and hand tracking.
- Meta has [a tool that packages a web app](https://developers.meta.com/horizon/documentation/web/pwa-packaging/) for its headsets, including one that opens straight into VR, and [web-based VR apps are in its store](https://www.uploadvr.com/webxr-apps-on-quest-meta-horizon-store-can-now-use-in-app-payments/) already. So most of our code can be used again.
- [Alice's Player](https://www.alice.org/get-alice/alice-3-player/) works in the same way: a world is made on a computer and then opened in the headset.

This comes from reading, on 29 December 2026. Nothing has been tried on a headset yet.

## What the trial has to answer

- **Speed and memory.** A headset draws every picture twice, and needs far more pictures a second than a film does. The trial finds which films and which picture quality keep up.
- **Comfort.** Camera moves and cuts can make people feel sick. So the film's camera isn't used: viewers watch from a seat in the audience, or walk round a small stage, as in AR (WP22). StoryStage never moves the viewer.
- **Opening a film** on the headset, and whether anything works without the internet. A packaged web app may need to be online, which matters in schools.
- **Taps, choices, questions and captions** with a controller and with hands, for interactive films.
- **What the headset reports.** Where the viewer's head and hands are is used to draw the picture, and is never kept or sent. The DPIA is updated before anyone but the owner uses it (22.9, 17.3).

## What to know before building

- **Age.** [Meta doesn't allow under-10s](https://www.meta.com/quest/parent-info/) to use its headsets, and those aged 10 to 12 need an account that a parent manages. StoryStage is for ages 6 to 13, so this suits its older learners, and colleges. S1 didn't find Meta's rule for headsets that a school manages: D checks it before any page mentions VR.
- **Which headsets.** Quest 2 [takes no new apps after December 2027](https://developers.meta.com/horizon/blog/meta-quest-2-quest-pro-end-of-feature-development-what-to-know/). Meta's tools for managing a school's headsets are [reported to get no new features](https://thexrschool.com/meta-quest-school-headset-management-changes/), with support until January 2030.
- **The trial needs a headset,** borrowed or bought: the owner's to arrange. Nothing is needed before the bigger release is out.
- **Each public step needs the owner's own yes:** a Meta developer account, the store page and the app itself.

## Options set aside

- **An app of its own, in Unity or Unreal:** a second player to build and keep up, where a film could play differently.
- **Building it now:** it would take time from the games release.
- **Leaving it as one line in release 2:** the plan's reason for waiting was "Few schools have them", and the owner knows otherwise.
