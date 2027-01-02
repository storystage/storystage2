# StoryStage 2: workplan

From the agreed design ([StoryStage Next Generation: Storyboards and Multi-Scene Productions](https://claude.ai/code/artifact/86ce9310-7262-4435-88c6-0819651ca9c7), decisions of 17 Oct 2026) to a product ready to pilot.

- **Status:** agreed 17 Oct 2026; work starts immediately. Updated 18 Oct 2026: AR for audiences and distribution (WP22), the roadmap (section 6b, including AR trails), and the parallel delivery sequence (section 5a). Updated 18 Oct 2026 after the Visionaries and Code Bench board reviews: Linux dropped from the first release; later strands held until the release candidate; threat model (WP0.9), classroom ground truth (WP1.11), the teacher's journey and class set-up (WP24); a native policy enforcement point (15.2); versioning, rollback and scene-exchange contracts; a sharper editor study; milestone M12. Updated 13 Dec 2026 (0087–0091): AR trails, the StoryStage Player and a trails directory on storystage.org (WP25, M13, M14). Earlier on 18 Oct: the model gallery renamed **Backstage**, with Cast, Props, Set and Backdrops sections (WP3); two code editors in the first release with a study to choose between them (WP7, WP7c, WP19), and projection mapping with Export to Pixera (WP23).
- **Owner key:** **C** is Claude (Claude Code development sessions). **U** is the project owner (Andrew Dakers). U tasks are kept to the ones only a person can do.
- **How to use this file:** copy it into the new repository as `docs/WORKPLAN.md`. Work through the work packages (WPs) in the parallel sequence of section 5a. Each pull request names its WP and task number and ticks the boxes it completes.

---

## 1. What StoryStage 2 is

StoryStage 2 is a new, web-technology version of StoryStage, written from scratch. Learners plan a film in a **Storyboard**, build and code its scenes on the **Production stage**, and watch and export it in the **Screening room**. An optional Claude assistant, **the Prompter**, helps at each stage using the learner's (or school's) own Claude API key.

It is not an upgrade of the Alice 3 fork. StoryStage 1 (the Java fork, `storystage/storystage`) keeps running for the Test Release 1 (TR1) pilot until StoryStage 2 can replace it. StoryStage 2 contains **no Alice code**. It keeps from Alice:

- **Alice's own 3D models**, converted to glTF, subject to the licence check in WP3.
- **The Story API vocabulary:** procedure, function and joint names, and the detail options.
- **Alice's program semantics:** do in order, do together, the loops and the event kinds.
- **Opening Alice `.a3p` worlds** through an importer.

It keeps from StoryStage 1, as designs rather than code:

- the Prompter protocol and tools;
- keys, privacy and the off switches;
- the speech design;
- the evaluation set;
- the self-test.

### The learner's journey (core sequence)

1. **Storyboard** (required before coding a scene):
    - title, logline, synopsis, then the arc template;
    - scene cards;
    - the script written against each scene;
    - frames illustrated by dragging black-and-white sketches, a 2D library that mirrors **Backstage** (the 3D models) one to one, in the same sections.
2. **Production stage**: the scene view (set, cast, camera), with **Backstage** to choose from (Cast, Props, Set and Backdrops), and the **Code editor**, with a read-only text view. The first release has two code editors that learners can switch between: Blockly made to look and behave like Alice's tiles, and a rebuilt Alice-style tile editor. A pilot study picks one. Opening a scene for the first time offers to set the stage from the storyboard: cast, props, set, backdrop and camera.
3. **Screening room**: rough-cut playback of the whole production with transitions, compare-with-storyboard, notes, and **Export for distribution** (MP4, title card, credits, captions; later an AR pack and a mixed-reality film, WP22).

A production can also be shown **in AR as a play**: on a table or life-size, with the audience walking round it (WP22). The film is the cinema version; AR is the theatre version.

## 2. Fixed decisions

| Area | Decision | Date |
|---|---|---|
| Product | StoryStage 2: a rewrite on web technology, keeping the ideas, the Prompter design and (subject to licence) Alice's own models | 17 Oct 2026 |
| Start | Immediately | 17 Oct 2026 |
| Delivery | Tauri 2 apps on Windows, macOS, iPad (iOS) and Chromebook (Android, where allowed), all with the Prompter. A browser version on any device, with the Prompter switched off. Linux is not in the first release (decided 18 Oct 2026) | 17 Oct 2026; Linux dropped 18 Oct 2026 |
| Not before the release candidate | WP20 (pathway), WP21 (AR design mode), WP22 (AR for audiences) and WP23 (projection mapping) start only after the release candidate. Their spikes (1.9, 23.1, 23.2, 23.10) may run earlier, and Export for MapMap (23.11) comes first of WP23, in release 1.2 (0078, changed by 0105) | 18 Oct 2026 |
| API key | The user's or school's own key, in the OS secure store (Credential Manager, Keychain, Android Keystore). Claude requests are sent from the app's native layer, so web code never sees the key. Never stored in a settings file. No StoryStage server | 17 Oct 2026 |
| UI | React + TypeScript | 17 Oct 2026 |
| 3D | Babylon.js (Apache-2.0), WebGL2, with WebGPU where available | 17 Oct 2026 |
| Models | glTF 2.0, built from four sources: Alice's own models converted (after the licence check); MakeHuman (CC0) for everyday people; a commissioned cast of public-domain storybook characters; Kenney (CC0) and museum CC0 scans for props and sets. Blender Studio characters (CC-BY) as an optional extra. No Sims 2 models unless EA gives written permission | 17 Oct 2026 |
| Blocks | Two code editors in the first release, over the same program: **option B**, Blockly (Apache-2.0) customised to look and behave like Alice's tiles; **option C**, an Alice-style tile editor rebuilt in React. Learners can switch at any time; the teacher sets each class's default. A pilot study (WP19.5–19.8) decides which one continues. Both have a read-only text view | 18 Oct 2026 (replaces Blockly only, 17 Oct) |
| Language | Typed AST stored as JSON with stable node ids. An interpreter in a Web Worker, with a scheduler for do together | 17 Oct 2026 |
| Project file | `.storystage`: a zip holding the AST JSON, the storyboard, the script, frame layouts and any learner audio. No plain-Alice compatibility needed | 17 Oct 2026 |
| Storyboard | Required: a scene is storyboarded before its code can be started. A teacher can switch this rule off for imported Alice worlds | 17 Oct 2026 |
| Backstage | The library of 3D models is called **Backstage**, in four sections: **Cast** (anything that can act), **Props** (things characters pick up, use or ride), **Set** (scenery: buildings, trees, furniture fixed in place) and **Backdrops** (ground, sky, lighting and fog). Each model has one home section; search covers all four. The sketch library, the Prompter's catalogue and film credits use the same sections | 18 Oct 2026 |
| Drawings | No import of outside drawings. Frames use the sketch library only | 17 Oct 2026 |
| Tabs | Storyboard, Production stage, Screening room. The Code editor is a view inside the Production stage | 17 Oct 2026 |
| Script header | A logline and a synopsis open every script | 17 Oct 2026 |
| Export | MP4 export is in scope for the first release | 17 Oct 2026 |
| Curriculum | Map against all four UK nations' curricula. 3- and 5-part arc templates ship regardless; curriculum templates follow the mapping | 17 Oct 2026 |
| Prompter model | `claude-opus-5-5` (from StoryStage 1 spec 01), configurable in one place | Carried over |
| Speech in | whisper.cpp in WebAssembly, on the device; audio never leaves it | 17 Oct 2026 |
| Speech out | Browser speech synthesis using only voices that run on the device; captions always shown | 17 Oct 2026 |
| Off switches | User switch (off by default); school or exam lock; a build without the Prompter | Carried over |
| Projection mapping | A Projection stage (surfaces, virtual projectors, preview), classroom projection from the desktop app, and Export for projection, including an Export to Pixera package (WP23). Pixera's project file format isn't published, so the export is a package plus a build script for Pixera's API, not a Pixera project file | 18 Oct 2026 |
| AR | AR design mode for learners (WP21), and AR as an audience experience and distribution format (WP22): play a production in AR in StoryStage, export an AR pack (GLB and USDZ, with a web page and QR codes) that opens without StoryStage, and a mixed-reality film. AR trails are on the roadmap, not in the first release | 18 Oct 2026 |

## 3. Constraints

1. **Development PC:** 4 GB RAM, 2 cores, about 7 GB free disk. Rust and Tauri builds, mobile builds and full end-to-end runs happen on GitHub Actions. Locally: TypeScript editing, unit tests and the Vite dev server only.
2. **No live API key in CI or in chat.** Prompter tests use a fake Claude server with recorded responses. Live runs are done by the owner on their own machine.
3. **Low-end devices first.** Every WP that touches rendering, speech or memory is checked against a 4 GB Chromebook and a non-Pro iPad from the last few years (WP1 picks the reference devices).
4. **Children's data:** UK GDPR and the ICO Children's code (15 standards) apply to a service likely to be used by children. Privacy by default: no analytics, no accounts, no StoryStage server.
5. **Licences:** permissive dependencies preferred (MIT, BSD, Apache-2.0). File-level copyleft (MPL-2.0) is acceptable unmodified. GPL is acceptable only for build tools whose output we ship (for example Blender used offline), never linked into the app. One LGPL exception: the AAC encoder, in the browser version only (0094). Every dependency is recorded in `NOTICE` with its licence.
6. **Accessibility:** WCAG 2.2 AA for every StoryStage-built screen. Full keyboard paths through all three tabs. Captions for all speech.

## 4. Repository and stack

- **Repository:** `storystage/storystage2` (new; StoryStage 1 stays in `storystage/storystage`). Default branch `main`, short-lived feature branches, pull requests with CI green, squash merge.
- **Tooling:** pnpm workspaces, TypeScript (`strict`), Vite, ESLint, Prettier, Vitest, Playwright; Rust stable for `apps/desktop`.
- **Layout:**

```
apps/
  studio/          React app: the three tabs, Prompter panel, settings (runs in the browser and inside Tauri)
  desktop/         Tauri 2 shell: key store, Claude transport and policy enforcement point, files, policy, sidecars; Windows, macOS, iOS and Android targets
packages/
  ast/             AST types, JSON schema, node ids, validation, edit operations (undo/redo), migrations
  story-api/       StoryStage 2 Story API: classes, procedures, functions, details, joints (vocabulary from Alice)
  runtime/         Interpreter in a Web Worker, scheduler (do in order / do together / loops / events), fixed time step
  stage/           Babylon.js scene, model loading, joints, cameras and markers, picking, transforms, offscreen render
  backstage/       Backstage: model manifest (ids, sections, classes, joints, licences), loader, thumbnails
  sketches/        2D sketch library (generated), frame canvas model
  editor-contract/ The interface both code editors implement (WP0.8): read the program, apply edit operations, highlight a node, focus, keyboard commands
  blocks/          Option B: Blockly block definitions, Alice-style renderer, typing, AST <-> Blockly mapping
  tiles/           Option C: Alice-style tile editor in React (rows, drop targets, cascading menus, add detail)
  text-view/       Read-only text view, with switchable wording (Python-like or Java-like), shared by both editors
  projection/      Projection stage: surface templates and checks, virtual projectors, surface bake renderer, warped output
  production/      .storystage format, scenes, running order, transitions, storyboard data, links, Fountain import/export
  prompter/        Tool schemas, context builders, conversation loop, modes; transport-agnostic (talks to the native layer)
  speech/          whisper.cpp WASM input, speech synthesis output, narration queue
  playback/        Plays a production on the page: the runtime worker, the stage and the production's player; used by Rehearse, the Screening room and export (decision 0067)
  progress/        Where somebody had got to in a film: made into what may be saved on the device, and read back only if it still fits (27.2)
  screening/       The Screening room's screen: rough cut, compare, retake notes, export (decision 0067)
  check/           The automatic check against the storyboard: the comparison, its words and the runner (decision 0071)
  study/           Study mode (7.13): the pseudonymous study log on the device, session codes, the study tasks, the export file
  export/          Frame-by-frame render to MP4 (WebCodecs + muxer), captions (WebVTT/SRT), title and credits; AR pack (baker, GLB, USDZ, page, QR)
  ar/              AR placement and playback: WebXR (Android), bridge to the native ARKit plugin (iPad), recording
  host/            The host interface (decision 0028): what the build hands the studio (policy in force, Prompter transport, files)
  a3p-import/      Alice .a3p reader -> StoryStage 2 AST
  selftest/        Built-in self-test
tools/
  convert-alice-models/   Offline converter: Alice .a3r/.a3t models -> glTF (uses StoryStage 1's Java loader; not shipped)
  make-sketches/          Offline renderer: glTF -> black-and-white sketch views
  fake-claude/            Fake Claude server replaying recorded streams
  plan/                   schedule.yaml: the WP dependency model; `pnpm schedule` makes section 5a from it
docs/
  WORKPLAN.md  spec/  decisions/  eval/  privacy.md  NOTICE
```

- **`CLAUDE.md`** (WP0.4) records:
  - the commands;
  - the package boundaries (`ast` depends on nothing; `runtime` on `ast` + `story-api`; `studio` on everything; nothing depends on `studio`);
  - the rule "no key in web code";
  - the low-end device rule;
  - the plain-English UI wording rules from StoryStage 1 spec 04 §5.

## 5. Milestones

| Milestone | Work packages | Gate (owner sees) |
|---|---|---|
| **M0 Foundations** | WP0, WP16 (start), WP17 (start) | Repo, CI and spec skeleton exist; CMU and asset licence questions sent |
| **M1 Spikes** | WP1 | Go/no-go report: each spike passes on the reference devices, or the plan changes |
| **M2 One scene, coded** | WP2, WP3, WP4, WP5, WP6, WP7, WP7c | In the browser: add models to a scene, code it with blocks, Rehearse it |
| **M3 Productions** | WP8, WP9, WP11 (rough cut) | Several scenes in one `.storystage` file play in order with cuts and fades |
| **M4 Storyboard** | WP10, WP12 | A production is planned in the Storyboard, frames link to code, the cast is placed from frames |
| **M5 Prompter and speech** | WP13, WP14 | The Prompter works in the desktop app with the owner's key; voice in and out work on the device |
| **M6 Distribution** | WP11 (export), WP15, WP18 | Signed apps for Windows, iPad and Android and the Mac (0106); the browser version is live; MP4 export works |
| **Public launch, 18 Dec 2026** (0080) | WP11 (export), WP15.4–15.6, WP16.10, WP19.1, WP19.9–19.11 | The apps for Windows, iPad and Android, and the browser version, are public. **Changed 17 Dec (0084 point 4):** the browser version went public on 17 Dec 2026 (milestone LAUNCH). **Changed 27 Dec (0105):** the Windows app is on the website since 27 Dec; Google Play opens to everyone with the bigger release (milestone GAMES), and the Microsoft Store and the iPad app come in 1.1 (milestones APPS and R11). storystage.org has its pages, the teacher guide and the teacher pack at their fixed addresses, the story starters and its policy pages |
| **M7 Pilot ready** | WP16, WP17, WP19.1–19.6, WP24 | Curriculum mapping published; DPIA done; pilot schools recruited; a class can be set up (WP24) |
| **M8 Pathway** | WP20 | A production opens in Unreal and Unity; pathway guide published |
| **M9 AR design mode** | WP21 | A scene placed and rehearsed on a real table on Android and iPad |
| **M10 AR for audiences** | WP22 | A production plays in AR in the StoryStage apps; its AR pack opens on an Android phone and an iPad without StoryStage |
| **M11 Projection mapping** | WP23 | A production is projected onto a model in a classroom from the desktop app, and Export to Pixera from the Windows app builds a working Pixera timeline |
| **M12 Pilot complete** | WP19.7–19.8 | The pilot has run, feedback is triaged, and the code editor is chosen |
| **M13 Trails and the Player** | WP25.1–25.11 | A five-stop trail, hosted by a venue, plays offline in the StoryStage Player on iPhone, iPad and Android (release 1.3) |
| **M14 Trails directory** (upgrade) | WP25.12–25.15 | storystage.org lists approved public trails from partner venues, with review, consent and takedown working (after M13) |

**The order of the releases is decision [0105](decisions/0105-release-plan-of-27-december.md)** (27 Dec 2026), and the schedule has a milestone for each: UPDATE1 (0.1.2), GAMES (the bigger release, 0.2.0, planned for Thursday 7 January 2027), R03 (0.3, late January) and R10 (1.0, the stable release, 15 February; both [0111](decisions/0111-0-3-and-1-0.md)), R11 (1.1), R12 (1.2) and M13 (1.3). M14, the trails directory, is in release 2, once partner venues are publishing trails. WP25, M13 and M14 appear in every schedule, Gantt chart, RAG report and product roadmap (13 Dec 2026).

Milestones are **gates, not phases**. Work does not wait for the previous milestone: each WP starts as soon as its own dependencies are met (section 5a), so several milestones are in progress at once. WP16 (curriculum mapping) and WP17 (legal and privacy) run alongside everything from the start. M8 to M11 start after the release candidate (only their spikes run earlier). M9 and M10 ship in release 1.1, M8 and classroom projection in 1.2, and Export to Pixera in release 2 (0105).

## 5a. Dependencies and the parallel sequence

The aim is to run as many WPs in parallel as the dependencies allow. Four changes make that possible:
- **Dependencies at task level, not WP level.** Most WPs have an early part that needs little (a spec, a tool, an engine) and a later part that joins things up. Section 6 now gives each WP's dependencies by task.
- **Contracts first (WP0.8).** Interfaces and stub packages for the stage (with a fake stage), the runtime, the production data, the Backstage manifest and the Prompter transport. Each lane codes against these, so the runtime, Story API, Storyboard and Prompter don't wait for the real stage.
- **Go/no-go per spike (WP1.10),** recorded as each spike finishes, rather than one report at the end.
- **Long lead-time owner tasks start on day one:** the CMU and EA letters, the storybook-cast commission, the mock-ups, the curriculum mapping, code-signing and store accounts.

### Planning assumptions

- **Durations are rough estimates** of elapsed weeks for one lane (one Claude Code session working the item, plus owner review). The capacity probe (1.12) measures the first two weeks; recalibrate at M1.
- **Where sessions run:** the development PC (4 GB RAM, 2 cores) can't host eight local worktrees, so parallel lanes run as cloud Claude Code sessions, each on its own branch, with CI doing the builds.
- **Week 0 is Monday 19 October 2026.**
- **Lanes:** each lane is one Claude Code session in its own git worktree and branch, keeping to its own packages.
- **Owner time is the real limit.** Reviews, device runs and decisions sit on the critical path. Owner tasks are marked U in section 6.
- **School holidays** (Christmas, February half-term, Easter) don't slow development, but they do affect owner availability and the pilot window.

### How many lanes?

The same dependencies, scheduled with a cap on parallel Claude Code sessions. Owner-only tasks are not capped, and first-release work goes first; the later strands (AR, pathway, projection) start only after the release candidate:

<!-- schedule:lanes -->

| Parallel lanes | Release candidate | Pilot ends |
|---|---|---|
| Unlimited (22 at the peak, in weeks 19–19.5) | week 18.5 (26 Feb 2027) | week 44.2 (24 Aug 2027) |
| **9 (recommended)** | **week 18.5** | **week 44.2** |
| 8 | week 21 | week 47.7 |
| 6 | week 26.5 | week 52.2 |
| 5 | week 30.5 | week 58.2 |
| 4 | week 37 | week 64.7 |

<!-- /schedule:lanes -->

**Nine lanes, the eight code sessions and the documents session, reach the shortest possible schedule, including both code editors, the threat model and class set-up.** Eight did until the pilot waited for the teacher pack (16.9, decision 0077; 30 Nov 2026), which takes a session of its own. Beyond nine, the dependencies, not the number of sessions, set the pace. Run every lane only if the owner can review their pull requests promptly; otherwise six is the practical choice.

**The session roster** (`handover/README.md`, generated from `tools/plan/schedule.yaml`) gives each of eight code sessions its own area and packages, plus a documents session for the curriculum, legal and privacy work, and still meets these dates. Each session has its own brief and kickoff prompt in `handover/`.

### Forecast from actual dates

The tables in this section are the plan: estimates only, from week 0. This forecast puts in what has actually happened, from the start and finish dates in `tools/plan/schedule.yaml` (WP1.12). Each session records its own dates there; S1 brings them up to date at each milestone.

<!-- schedule:forecast -->

**As of 2 Jan 2027** (`as_of` in `tools/plan/schedule.yaml`), with 102 of 164 items finished and 24 more started:

- **Release candidate:** week 11 (4 Jan 2027). The plan above says week 18.5 (26 Feb 2027).
- **Public launch: the browser version, 17 Dec 2026 (0080; 0084 point 4):** done 17 Dec 2026, due 18 Dec 2026: on time.
- **StoryStage 2, version 1.0: the stable release (0111):** forecast week 16.95 (15 Feb 2027), due 15 Feb 2027: 0.05000000000000071 weeks to spare. What sets it: WP18c → GAMES → WP27za → WP27p → WP18d → R03 → WP18e → R10.
- **Pilot ends:** week 36.2 (29 Jun 2027). The plan says week 44.2 (24 Aug 2027).
- **Later strands done:** week 36.2 (29 Jun 2027). The plan says week 44.2 (24 Aug 2027).
- **What now sets the pilot's end:** WP19.

Finished items keep their actual dates; started ones run for their estimate from their start, but end no sooner than half a week after the as-of date; the rest start when what they wait for has finished. The estimates themselves are still the first plan's, apart from items added since (their basis in `tools/plan/schedule.yaml` says whose): they're recalibrated at M1 (WP1.12), and dates the sessions haven't recorded aren't counted.

<!-- /schedule:forecast -->

### The critical path

**WP0 → WP1 spikes → WP5a stage core → WP4.3 Story API procedures → WP7 Production stage and Code editor → WP10.8 storyboard links and rule, together with WP13 storyboard tools and the story coach → WP18 gate tests, alongside the automatic check against the storyboard (11.6) → release candidate → WP19 pilot.**

Anything on this path that slips moves the release. Everything else has slack (the table below), so put the strongest effort and the fastest owner reviews on the critical items.

### Waves

Every item starts as soon as its dependencies are done, so the waves overlap.

| Wave | From (earliest) | Starts | Parallel at peak |
|---|---|---|---|
| **0: Day one** | week 0 | WP0; choose reference devices (1.1); classroom ground truth (1.11); licence audit and joint map (3.1, 3.3); mock-ups (12.1); curriculum mapping (16.1–16.5); CMU/EA letters, rights checks and the commissioning contract (17.x) | 7 |
| **1: Foundations** | week 1.5 | Threat model (0.9); all spikes (1.2–1.9); AST (WP2); Story API spec (4.1, 4.2, 4.7); model pipelines (3.2, 3.5, 3.7); sketch tool (10.5); `.a3p` reader (9.1); design system (12.2–12.5); Prompter spec, fake Claude and evaluation set (13.1, 13.7, 13.8); Tauri targets and policy (15.1, 15.3); test harness and fake stage (18.1, 18.4); website drafts (19.1, 19.2) | 13 |
| **2: Engines** | weeks 3.5–6.5 | Signing and store accounts (15.4–15.6); stage core (5a); runtime (WP6); production format (8.1); MP4 encoder (11.3, 11.5); speech engines (14.1, 14.2); key store and transport (15.2); curriculum templates (16.6); storybook cast commissioned (3.6); Backstage manifest, sections and budgets (3.4, 3.9, 3.10); Storyboard (10.1–10.7); Prompter core (13.2–13.6); teacher's journey and Prompter route decision (24.1–24.3) | 12 |
| **3: Core build** | weeks 5–11.5 | Alice-style tile editor (WP7c, from week 5, in its own lane); projection spike (23.1, 23.2, from week 8.5); class set-up (24.4–24.7, from week 11.5); Story API procedures (4.3, 4.4, 4.10); stage extras (5b); Alice world mapping (9.2, 9.3); scenes and save (8.2–8.5); character actions (4.5, 4.6); Production stage and Code editor (WP7); speak line (14.3); DPIA (17.3, 17.4); Screening room (11.1, 11.2, 11.4) | 10 |
| **4: Joining up** | weeks 14.5–16.5 | Editor switch, parity tests and study build (7.11–7.13); storyboard links and rule (10.8); Prompter panel, storyboard tools and story coach; gate tests and device runs (18.2, 18.3) | 6 |
| **5: Release and pilot** | week 18.5 | Release candidate; pilot and editor study (19.3–19.8); then the later strands: pathway (WP20), AR design mode (WP21), AR for audiences (WP22), projection mapping (WP23.3–23.9) | 6 |

On these estimates:
- **Both code editors** are ready for the release candidate. The tile editor (WP7c) has about 3 weeks of slack, and the editor switch after it (7.11–7.13) only half a week: if they run late, release with Tiles switched on only for study schools, and finish it in release 1.1.
- **Class set-up (WP24)** has about 2 weeks of slack; its decisions (24.2, 24.3) are due at M1, because saving (8.4) depends on them.
- **The later strands** (AR design mode, AR for audiences, projection mapping, pathway) start after the release candidate. Their releases are in 0105, and the forecast above has the date they finish.
- Slack for first-release work is measured to the end of the pilot; slack for the later strands is measured to the end of the whole plan.

### Dependency table

Generated from `tools/plan/schedule.yaml` by `pnpm schedule` (WP0.10); CI fails when this section or a "Schedule items" line in section 6 doesn't match it. Actual is elapsed weeks from an item's first day of work to its last merge. Slack is how many weeks an item can slip without moving the end of the pilot (or, for the later strands, the end of the plan).

<!-- schedule:dependency-table -->

| Item | Work | Lane | Depends on | Weeks (est.) | Planned start | Slack (weeks) | Actual (weeks), or forecast |
|---|---|---|---|---|---|---|---|
| WP3a | Licence audit and joint map (3.1, 3.3) | Backstage | — | 1.5 | wk 0 (19 Oct 2026) | 3 | 1.9 (25 Oct–6 Nov) |
| WP16a | Curriculum mapping, four nations (16.1–16.5) | Curriculum and legal | — | 5 | wk 0 (19 Oct 2026) | 7.5 | 2.1 (25 Oct–8 Nov) |
| WP16e | Story starters in New film, bundled with the app (0081) | Curriculum and legal | — | 0.5 | wk 0 (19 Oct 2026) | 18 | 0.4 (3–5 Dec) |
| WP17a | CMU/EA letters, rights checks, contract (17.1, 17.5–17.9) | Curriculum and legal | — | 3 | wk 0 (19 Oct 2026) | 31.2 | 2.1 (25 Oct–8 Nov) |
| WP0 | Repo, CI, specs, interface contracts (0.1–0.8) | Foundations | — | 1.5 | wk 0 (19 Oct 2026) | **0 (critical)** | 0.3 (20–21 Oct) |
| WP12a | Interface mock-ups (12.1) | Interface | — | 2 | wk 0 (19 Oct 2026) | 3 | 0.4 (23–25 Oct) |
| WP1.1 | Choose reference devices (1.1) | Spikes | — | 1 | wk 0 (19 Oct 2026) | 0.5 | 10.4 (21 Oct–1 Jan) |
| WP1g | Classroom ground truth: TR1 lessons, school IT managers (1.11) | Spikes | — | 2 | wk 0 (19 Oct 2026) | 9.5 | started 21 Oct; ends about 4 Jan |
| WP15a | Tauri targets, policy, release channels (15.1, 15.3, 15.7) | Apps | WP0 | 2 | wk 1.5 (29 Oct 2026) | 2.5 | 1.1 (31 Oct–7 Nov) |
| WP10s | Sketch library tool (10.5) | Backstage | WP0, WP3a | 2 | wk 1.5 (29 Oct 2026) | 7 | 2 (25 Oct–7 Nov) |
| WP3b | Model pipelines: Alice converter, MakeHuman, Kenney, museum (3.2, 3.5, 3.7) | Backstage | WP0, WP3a | 4 | wk 1.5 (29 Oct 2026) | 5 | started 25 Oct; ends about 4 Jan |
| WP0s | Threat model and security spec (0.9) | Foundations | WP0 | 1.5 | wk 1.5 (29 Oct 2026) | 3 | 0.1 (1 Nov) |
| WP18a | Test harness, fake stage, self-test skeleton (18.1, 18.4) | Foundations | WP0 | 2 | wk 1.5 (29 Oct 2026) | 40.7 | 0.1 (21 Oct) |
| WP2 | AST and edit operations | Language | WP0 | 3 | wk 1.5 (29 Oct 2026) | 2 | 0.3 (31 Oct–1 Nov) |
| WP4a | Story API spec, types, crosswalk fields (4.1, 4.2, 4.7) | Language | WP0, WP3a | 2 | wk 1.5 (29 Oct 2026) | 3 | 1 (1–7 Nov) |
| WP13a | Prompter spec, fake Claude, system prompt, eval set (13.1, 13.7, 13.8) | Prompter and speech | WP0 | 3 | wk 1.5 (29 Oct 2026) | 4.5 | 1.3 (31 Oct–8 Nov) |
| WP1 | Spikes 1.2–1.9, go/no-go per spike (1.10) | Spikes | WP0, WP1.1 | 3 | wk 1.5 (29 Oct 2026) | **0 (critical)** | started 21 Oct; ends about 4 Jan |
| WP19a | Website and teacher guide drafts (19.1, 19.2) | Curriculum and legal | WP12a | 3 | wk 2 (2 Nov 2026) | 11.5 | 2.1 (25 Oct–8 Nov) |
| WP12b | Design system and components (12.2–12.5) | Interface | WP0, WP12a | 3 | wk 2 (2 Nov 2026) | 3 | 2.1 (25 Oct–8 Nov) |
| WP9a | .a3p reader (9.1) | Productions | WP0, WP0s | 1 | wk 3 (9 Nov 2026) | 10.5 | 0.1 (8 Nov) |
| WP15b | Signing and stores (15.4, 15.5) | Apps | WP15a | 3 | wk 3.5 (12 Nov 2026) | 10 | started 15 Nov; ends about 4 Jan |
| WP15m | The Mac app: Apple silicon and Intel in one (15.12) | Apps | WP15a | 1 | wk 3.5 (12 Nov 2026) | 39.7 | started 27 Dec; ends about 4 Jan |
| WP15u | Updates people choose, in the Windows app (15.10) | Apps | WP15a | 0.6 | wk 3.5 (12 Nov 2026) | 40.1 | 0.3 (26–27 Dec) |
| WP15w | Browser version at app.storystage.org, open to everyone from 17 Dec (15.6; 0084 point 4) | Apps | WP15a | 1 | wk 3.5 (12 Nov 2026) | 12 | 4.7 (15 Nov–17 Dec) |
| WP4d | Publish Story API open specification (4.8) | Language | WP4a | 1 | wk 3.5 (12 Nov 2026) | 39.7 | 0.1 (8 Nov) |
| WP15k | Key store, transport and policy enforcement point (15.2) | Apps | WP15a, WP1, WP0s | 3 | wk 4.5 (20 Nov 2026) | 1.5 | 1.1 (1–8 Nov) |
| WP6 | Runtime interpreter | Language | WP2, WP4a, WP1 | 4 | wk 4.5 (20 Nov 2026) | 2 | 1.1 (1–8 Nov) |
| WP8f | Production format spec and data model (8.1) | Productions | WP2 | 1.5 | wk 4.5 (20 Nov 2026) | 4.5 | 0.3 (31 Oct–1 Nov) |
| WP14a | Speech engines: whisper WASM, voices (14.1, 14.2) | Prompter and speech | WP1 | 3 | wk 4.5 (20 Nov 2026) | 6 | 3.6 (8 Nov–2 Dec) |
| WP11a | MP4 encoder module (11.3, 11.5) | Screening room | WP1 | 2 | wk 4.5 (20 Nov 2026) | 7 | 0.3 (21–22 Oct) |
| WP5a | Stage core: scene, models, camera, picking, offscreen (5.1–5.5) | Stage | WP0, WP1 | 3 | wk 4.5 (20 Nov 2026) | **0 (critical)** | 1 (1–7 Nov) |
| WP3d | Storybook cast, from open models: nothing commissioned (3.6) | Backstage | WP16a, WP17a | 10 | wk 5 (23 Nov 2026) | 29.2 | 2.4 (14–30 Nov) |
| WP16b | Curriculum templates and use cases (16.6) | Curriculum and legal | WP16a | 3 | wk 5 (23 Nov 2026) | 7.5 | 2.1 (25 Oct–8 Nov) |
| WP19b | Website build, policy pages and mailing list (19.9–19.11) | Curriculum and legal | WP19a | 2 | wk 5 (23 Nov 2026) | 11.5 | started 2 Dec; ends about 4 Jan |
| WP7c | Alice-style tile editor, full (option C) | Tile editor | WP2, WP4a, WP12b | 7 | wk 5 (23 Nov 2026) | 3 | started 8 Nov; ends about 4 Jan |
| WP3c | Manifest, budgets, lazy loading (3.4, 3.9) | Backstage | WP1, WP3b | 2 | wk 5.5 (26 Nov 2026) | 5 | 0.3 (7–8 Nov) |
| WP24a | Teacher journey, Prompter access model, relay spike (24.1–24.3) | Apps | WP1g, WP15a, WP8f | 2 | wk 6 (30 Nov 2026) | 5.5 | started 8 Nov; ends about 4 Jan |
| WP10a | Storyboard: script, arcs, cards, frame canvas, PDF | Interface | WP8f, WP12b, WP10s | 4 | wk 6 (30 Nov 2026) | 4.5 | 1.3 (7–15 Nov) |
| WP15c | The Android app as a Play app bundle, with the Backstage in an install-time pack (15.8) | Apps | WP15a, WP3c | 1.5 | wk 7.5 (10 Dec 2026) | 9.5 | 0.6 (25–28 Nov) |
| WP3s | Models for the objects Alice took from The Sims 2 (3.13) | Backstage | WP3c | 1 | wk 7.5 (10 Dec 2026) | 35.7 | started 24 Dec; ends about 4 Jan |
| WP4b | Story API procedures, new blocks, shot types (4.3, 4.4, 4.10) | Language | WP4a, WP5a | 3 | wk 7.5 (10 Dec 2026) | **0 (critical)** | 1.3 (7–15 Nov) |
| WP9b | Map Alice worlds onto the AST (9.2, 9.3) | Productions | WP9a, WP2, WP4a, WP3c | 2 | wk 7.5 (10 Dec 2026) | 7 | 0.3 (8–9 Nov) |
| WP13b | Prompter core: transport, context, AST tools, modes, plan before change, wizard | Prompter and speech | WP13a, WP2, WP4a, WP15k | 4.5 | wk 7.5 (10 Dec 2026) | 1.5 | 2 (8–21 Nov) |
| WP5b | Stage extras: WebGPU, quality, scene picture, character machinery (5.6–5.8) | Stage | WP5a | 2 | wk 7.5 (10 Dec 2026) | 3 | started 8 Nov; ends about 4 Jan |
| WP16c | KS1–KS2 teacher pack (16.9) | Curriculum and legal | WP16b | 3 | wk 8 (14 Dec 2026) | 7.5 | started 29 Nov; ends about 4 Jan |
| WP8 | Scenes, running order, save and open (8.2–8.5) | Productions | WP8f, WP5a, WP6, WP0s | 3 | wk 8.5 (18 Dec 2026) | 2 | 0.1 (8 Nov) |
| WP23a | Projection spike: surface bake renderer, Pixera build script (23.1, 23.2) | Projection | WP5a, WP6 | 2 | wk 8.5 (18 Dec 2026) | 25.9 | 2 (8–21 Nov) |
| WP7 | Production stage and Code editor, Blockly option B | Interface | WP5a, WP6, WP12b, WP4b | 4 | wk 10.5 (1 Jan 2027) | **0 (critical)** | 1.4 (8–17 Nov) |
| WP23e | MapMap spike: as well as, or instead of, Pixera (23.10) | Projection | WP23a | 1 | wk 10.5 (1 Jan 2027) | 25.9 | 0.1 (2 Dec) |
| WP14b | Speak line and narration (14.3) | Prompter and speech | WP14a, WP4b | 3 | wk 10.5 (1 Jan 2027) | 3 | 3.6 (8 Nov–2 Dec) |
| WP4c | Character actions, animation, faces (4.5, 4.6) | Stage | WP4b, WP5b, WP3c | 4 | wk 10.5 (1 Jan 2027) | 2 | 1 (8–14 Nov) |
| WP16g | A StoryStage textbook: brief, outline and a sample chapter (16.11) | Curriculum and legal | WP16c | 6 | wk 11 (4 Jan 2027) | 27.2 | started 21 Dec; ends about 1 Feb |
| WP11s | Sound: the Backstage shelf and importing sound files (11.7) | Backstage | WP3c, WP8 | 2 | wk 11.5 (7 Jan 2027) | 3 | 1.4 (21–30 Nov) |
| WP3i | Import into Backstage, in-app sketches, licence capture (3.11, 3.12) | Backstage | WP3c, WP10s, WP8 | 3 | wk 11.5 (7 Jan 2027) | 2.5 | started 8 Nov; ends about 4 Jan |
| WP11b | Screening room: rough cut, compare, titles, credits, captions | Screening room | WP8, WP11a, WP12b | 3 | wk 11.5 (7 Jan 2027) | 2 | 0.4 (8–10 Nov) |
| WP24b | Class set-up: pupil folders, class caps, log export, settings card (24.4–24.8) | Apps | WP24a, WP8, WP15k, WP13b | 3 | wk 12 (11 Jan 2027) | 1.5 | started 8 Nov; ends about 4 Jan |
| WP17b | DPIA and privacy notice (17.3, 17.4) | Curriculum and legal | WP13b, WP14a | 3 | wk 12 (11 Jan 2027) | 3.5 | started 8 Nov; ends about 4 Jan |
| WP16d | Story starters by S1: the builder, The Owl and the Key, Granny's Visitor, The Longship Comes Home (16.10) | Curriculum and legal | WP16b, WP11b | 1.5 | wk 14.5 (29 Jan 2027) | 2.5 | 0.4 (2–4 Dec) |
| WP16f | Story starters by S3: Who Took the Apple?, Splashdown, Under the Waves (16.10) | Curriculum and legal | WP16b, WP11b | 1 | wk 14.5 (29 Jan 2027) | 3 | 0.3 (3–4 Dec) |
| WP10b | Frames to code links, storyboard rule | Interface | WP10a, WP7, WP8 | 2 | wk 14.5 (29 Jan 2027) | **0 (critical)** | 0.9 (14–19 Nov) |
| WP10c | Backstage from the Storyboard, set the stage from the storyboard (10.9, 10.10) | Interface | WP10a, WP3i, WP8, WP5b | 1.5 | wk 14.5 (29 Jan 2027) | 2.5 | 0.1 (15 Nov) |
| WP12c | Learn: guided films and first-time tips (12.6) | Interface | WP7, WP10a, WP11b | 2 | wk 14.5 (29 Jan 2027) | 2 | 0.4 (29 Nov–1 Dec) |
| WP7m | Values a learner can work out (7.18) | Interface | WP7, WP7c | 1.5 | wk 14.5 (29 Jan 2027) | 28.2 | 0.3 (2–3 Dec) |
| WP7p | Parameters and a character's own moves (7.14) | Interface | WP7, WP7c, WP6 | 1 | wk 14.5 (29 Jan 2027) | 3 | 0.3 (21–22 Nov) |
| WP7s | Sound in the studio: the Sound view, the trim dialog, choosing a sound (7.17) | Interface | WP11s, WP7, WP7c | 2 | wk 14.5 (29 Jan 2027) | 2 | 1.3 (21–29 Nov) |
| WP7v | Copy and paste of blocks (7.15) | Interface | WP7, WP7c | 0.5 | wk 14.5 (29 Jan 2027) | 3.5 | 0.3 (21–22 Nov) |
| WP9c | Open Alice Player exports, .a3w, with their models (9.4) | Productions | WP9b, WP3i | 0.5 | wk 14.5 (29 Jan 2027) | 28.7 | 0.1 (24 Dec) |
| WP13c | Prompter panel, storyboard tools, story coach, live eval | Prompter and speech | WP13b, WP10a, WP7 | 2 | wk 14.5 (29 Jan 2027) | **0 (critical)** | 2.9 (17 Nov–6 Dec) |
| WP11d | Credits in the Screening room: your own headings and names, saved in the film (11.8) | Screening room | WP11b, WP8 | 0.5 | wk 14.5 (29 Jan 2027) | 29.2 | 0.3 (24–25 Dec) |
| WP11e | A scene that waits for a click ends at its own length in an exported film (11.9) | Screening room | WP11b, WP8 | 0.3 | wk 14.5 (29 Jan 2027) | 26.4 | 0.1 (25 Dec) |
| WP11f | 4K films, from the Windows app (11.10) | Screening room | WP11b, WP15w | 0.2 | wk 14.5 (29 Jan 2027) | 29 | 0.1 (25 Dec) |
| WP11m | Sound: three tracks, playing, and the export's mix (11.7) | Screening room | WP11s, WP11b, WP6 | 2 | wk 14.5 (29 Jan 2027) | 2 | started 27 Nov; ends about 4 Jan |
| WP5d | Drag posing: hand and foot handles, by inverse kinematics (5.9) | Stage | WP4c | 1 | wk 14.5 (29 Jan 2027) | 2.5 | 0.1 (26 Nov) |
| WP7t | Editor switch, parity tests, study build (7.11–7.13) | Tile editor | WP7, WP7c | 1.5 | wk 14.5 (29 Jan 2027) | 0.5 | 0.1 (17 Nov) |
| WP9d | Sims 2 objects become Backstage's closest models (9.5) | Productions | WP9c | 0.5 | wk 15 (1 Feb 2027) | 28.7 | 0.1 (24 Dec) |
| WP7d | The Pose panel's drag (7.16) | Interface | WP5d, WP7 | 0.5 | wk 15.5 (4 Feb 2027) | 2.5 | 0.1 (26 Nov) |
| WP18b | Milestone gate tests and device runs (18.2, 18.3) | Foundations | WP7, WP7t, WP8, WP9b, WP10b, WP11b, WP13c, WP14b, WP4c, WP5b, WP15k, WP15w, WP15b, WP24b | 2 | wk 16.5 (12 Feb 2027) | **0 (critical)** | started 12 Nov; ends about 4 Jan |
| WP10d | Scene lengths: planned and now, in the Storyboard and the Production stage (10.11) | Interface | WP10b, WP11e | 0.5 | wk 16.5 (12 Feb 2027) | 24.7 | 0.1 (25 Dec) |
| WP11c | Automatic check against the storyboard (11.6) | Screening room | WP10b, WP11b | 2 | wk 16.5 (12 Feb 2027) | **0 (critical)** | 1.9 (10–22 Nov) |
| WP10e | Linear film or interactive: a choice next to the Arc (10.12) | Interface | WP10d, WP7t, WP8 | 1.5 | wk 17 (15 Feb 2027) | 24.7 | 0.1 (25 Dec) |
| WP16h | A seventh story starter: a choose-your-path story (16.12) | Curriculum and legal | WP16d, WP16f, WP10e | 0.3 | wk 18.5 (26 Feb 2027) | 25.4 | 0.1 (25 Dec) |
| WP19 | Pilot in schools (19.3, 19.4) | Curriculum and legal | RC, WP16b, WP17b, WP19a, WP16c, WP19b | 25.7 | wk 18.5 (26 Feb 2027) | **0 (critical)** | started 2 Jan; ends about 29 Jun |
| WP10f | Stories to play, easier to find: New film and the starters (10.13) | Interface | WP10e | 0.2 | wk 18.5 (26 Feb 2027) | 25.5 | 0.1 (25 Dec) |
| WP7h | An old problem in a film doesn't lock it, and the report names endless loops (7.20, 9.6) | Interface | WP10e | 0.2 | wk 18.5 (26 Feb 2027) | 25.5 | 0.3 (26–27 Dec) |
| WP7k | Blocks can use a marker (7.21) | Interface | WP10e | 0.4 | wk 18.5 (26 Feb 2027) | 25 | 0.3 (26–27 Dec) |
| WP7n | Small fixes and finished work of the first update (4.11, 5.10, 7.23, 9.7, 11.14, 13.11) | Interface | WP10e | 0.2 | wk 18.5 (26 Feb 2027) | 25.5 | 0.3 (26–27 Dec) |
| WP26a | Stage effects spec 21, and the glow on marked items (26.1, 26.2) | Stage effects | LAUNCH | 1.5 | wk 18.5 (26 Feb 2027) | 13.2 | 0.3 (22–23 Dec) |
| WP16k | Learning to use markers: a part in Learn, and slides (16.13) | Curriculum and legal | WP7k | 0.3 | wk 18.9 (28 Feb 2027) | 25 | 0.1 (28 Dec) |
| WP16n | Two more story starters: a mystery and three trials (16.14) | Curriculum and legal | UPDATE1 | 0.4 | wk 18.9 (28 Feb 2027) | 24.9 | 0.1 (30 Dec) |
| WP11o | Long games, big worlds and hidden exports keep going (11.15) | Games and rides | UPDATE1 | 0.3 | wk 18.9 (28 Feb 2027) | 14.35 | 0.4 (30 Dec–1 Jan) |
| WP13d | The Prompter plans decisions, event values and variables (13.10) | Games and rides | UPDATE1 | 0.5 | wk 18.9 (28 Feb 2027) | 15.1 | 0.3 (28–29 Dec) |
| WP15d | A signed installer, smaller Windows updates, and the MSI’s own folder (15.4, 15.11, 15.13) | Games and rides | UPDATE1, WP15b | 1 | wk 18.9 (28 Feb 2027) | 14.6 | started 28 Dec; ends about 4 Jan |
| WP27a | Tracks: the curve, the set-up and the follow the track block (27.3) | Games and rides | UPDATE1 | 3 | wk 18.9 (28 Feb 2027) | 10.35 | 0.4 (28–30 Dec) |
| WP27b | Variables for the whole film, in the program, the format and playing (27.1) | Games and rides | UPDATE1, WP10e | 1 | wk 18.9 (28 Feb 2027) | 11.15 | 0.1 (29 Dec) |
| WP27d | On-screen and gamepad controls (27.4) | Games and rides | UPDATE1, WP10e | 0.75 | wk 18.9 (28 Feb 2027) | 13.9 | 0.6 (28–31 Dec) |
| WP27h | DPIA, privacy wording and store answers for saved progress (27.2, 17.3) | Games and rides | UPDATE1 | 0.2 | wk 18.9 (28 Feb 2027) | 12.65 | 0.1 (28 Dec) |
| WP3t | A Saturn V for Spaceship, and boards and pieces for the games (3.14) | Games and rides | UPDATE1 | 0.4 | wk 18.9 (28 Feb 2027) | 22.9 | started 30 Dec; ends about 4 Jan |
| WP4e | Joints turn the right way, hands and wings stay put, animals’ feet (4.12, 4.13, 5.10) | Games and rides | UPDATE1 | 1 | wk 18.9 (28 Feb 2027) | 13.7 | 0.6 (27–30 Dec) |
| WP5e | 3D text shows its words; simple shapes and billboards (5.12) | Games and rides | UPDATE1 | 0.25 | wk 18.9 (28 Feb 2027) | 14.1 | 0.1 (30 Dec) |
| WP5f | iPads and iPhones draw with WebGL 2, and make 720p films (5.13) | Games and rides | UPDATE1 | 0.2 | wk 18.9 (28 Feb 2027) | 14.45 | 0.1 (1 Jan) |
| WP8g | A film whose record is damaged is still listed, with its earlier versions (8.6) | Games and rides | UPDATE1 | 0.2 | wk 18.9 (28 Feb 2027) | 15.4 | 0.3 (28–29 Dec) |
| WP9e | An interrupted import keeps its answers, and offers a short wait (9.8) | Games and rides | UPDATE1 | 0.2 | wk 18.9 (28 Feb 2027) | 15.4 | 0.1 (29 Dec) |
| WP9f | A test with many real Alice worlds, and what it found (9.9) | Games and rides | UPDATE1 | 0.5 | wk 18.9 (28 Feb 2027) | 15.1 | started 30 Dec; ends about 4 Jan |
| WP9g | Films from Alice look and move as they did in Alice (9.10, 0109) | Games and rides | UPDATE1 | 0.4 | wk 18.9 (28 Feb 2027) | 14.25 | 0.4 (30 Dec–1 Jan) |
| WP12d | Settings in seven tabs (12.7) | Interface | UPDATE1 | 0.1 | wk 18.9 (28 Feb 2027) | 25.2 | 0.1 (30 Dec) |
| WP7g | Dragging while a film plays, by mouse, touch and keyboard (7.19) | Interface | WP10e, UPDATE1 | 1 | wk 18.9 (28 Feb 2027) | 24.3 | 0.7 (26–30 Dec) |
| WP7i | "Made with AI" is saved with the film; markers and blocks easier to reach (7.22, 7.23) | Interface | UPDATE1 | 0.5 | wk 18.9 (28 Feb 2027) | 24.8 | 0.7 (26–30 Dec) |
| WP11g | Films up to 15 minutes, in the Windows app, Chrome and Edge (11.11) | Screening room | WP11f, UPDATE1 | 0.5 | wk 18.9 (28 Feb 2027) | 24.8 | 1 (26 Dec–1 Jan) |
| WP10i | Pictures on billboards and shapes, and any colour by its code (10.16) | Games and rides | WP5e | 0.3 | wk 19.15 (2 Mar 2027) | 14.1 | 0.4 (30 Dec–1 Jan) |
| WP10h | 3D text and 3D shapes in Backstage, for interactive films (10.15) | Interface | WP5e | 0.25 | wk 19.15 (2 Mar 2027) | 24.8 | 0.3 (30–31 Dec) |
| WP16r | The nine starters speak, with quiet background sounds (16.17) | Games and rides | WP16n | 0.1 | wk 19.3 (3 Mar 2027) | 15.1 | 0.3 (1–2 Jan) |
| WP10g | Choose another model for an object (10.14) | Interface | WP27d | 0.3 | wk 19.65 (6 Mar 2027) | 24.25 | 0.3 (29–30 Dec) |
| WP27c | Progress saved on the device, with a switch for schools (27.2) | Games and rides | WP27b, WP27h | 2 | wk 19.9 (7 Mar 2027) | 11.85 | 0.3 (29–30 Dec) |
| WP27f | The question blocks, built properly (27.6) | Games and rides | WP27b | 1 | wk 19.9 (7 Mar 2027) | 12.85 | 0.1 (29 Dec) |
| WP27v | Film variables in Blocks and the dialogs, and rehearsing with chosen values (27.1) | Games and rides | WP27b | 1.5 | wk 19.9 (7 Mar 2027) | 12.35 | 0.3 (29–30 Dec) |
| WP27w | Story API and Tiles, first release: film variables, questions, chance and words that match (27.1, 27.6, 27.8) | Games and rides | WP27b | 2 | wk 19.9 (7 Mar 2027) | 11.15 | 0.3 (29–30 Dec) |
| WP11h | The check spots characters overlapping, and sound effects (11.12, 11.13) | Screening room | WP4e, UPDATE1 | 0.9 | wk 19.9 (7 Mar 2027) | 23.4 | 0.4 (28–30 Dec) |
| WP26b | Shadows, with a low version (26.3) | Stage effects | WP26a | 2 | wk 20 (8 Mar 2027) | 13.2 | 0.1 (23 Dec) |
| WP27t | Drawing a track in the scene view (27.3) | Games and rides | WP27a | 1.5 | wk 21.9 (21 Mar 2027) | 10.35 | 0.1 (30 Dec) |
| WP27x | Story API and Tiles, second release: tracks, controls and saved progress (27.2–27.4) | Games and rides | WP27w, WP27a | 0.5 | wk 21.9 (21 Mar 2027) | 11.15 | 0.3 (29–30 Dec) |
| WP27y | A list that a scene remembers, in Blocks and Tiles (27.9) | Games and rides | WP27w | 1 | wk 21.9 (21 Mar 2027) | 11.6 | 0.1 (30 Dec) |
| WP26c | Particle effects: smoke, sparkles, snow, rain, embers, splash, bubbles (26.4) | Stage effects | WP26b | 4 | wk 22 (22 Mar 2027) | 13.2 | 0.3 (23–24 Dec) |
| WP18c | Checks for 0.2.0: the paid Prompter run, 19 films compared, the frozen day (18.6) | Games and rides | WP5f, WP9g, WP10i, WP11o, WP27d, WP27x | 0.95 | wk 22.4 (25 Mar 2027) | 11.15 | forecast: 1 Jan to 7 Jan |
| WP27g | Prompter: catalogue, tips and evaluation rows for games and rides (27.7) | Games and rides | WP27t, WP27v, WP27c, WP27d, WP27f, WP27x | 0.75 | wk 23.4 (1 Apr 2027) | 10.35 | started 30 Dec; ends about 6 Jan |
| WP27l | Learn pages and teacher notes for games and rides (27.7) | Games and rides | WP27t, WP27v, WP27c, WP27d, WP27f, WP27x | 0.25 | wk 23.4 (1 Apr 2027) | 10.85 | started 1 Jan; ends about 4 Jan |
| WP21s | AR spike 1.9: the AR contract, ARKit and ARCore prototypes, markers, recording | AR and trails | WP1, WP5a, LAUNCH, GAMES | 1.2 | wk 24.15 (6 Apr 2027) | 11.05 | forecast: 7 Jan to 16 Jan |
| WP22a | AR baker and AR pack export: GLB, USDZ, page, QR (22.1–22.4) | AR and trails | WP6, WP8, WP11a, RC, GAMES | 1.6 | wk 24.15 (6 Apr 2027) | 13.05 | forecast: 7 Jan to 18 Jan |
| WP22d | VR trial: three films on a Quest headset (22.10) | AR and trails | GAMES | 0.4 | wk 24.15 (6 Apr 2027) | 18.45 | forecast: 7 Jan to 10 Jan |
| WP25s | AR trails spike: markers, GPS zones, App Clip (25.1, 25.3) | AR and trails | RC, GAMES | 0.8 | wk 24.15 (6 Apr 2027) | 14.25 | forecast: 7 Jan to 13 Jan |
| WP11p | Big scenes get ready before Play (11.16) | Games and rides | GAMES | 0.5 | wk 24.15 (6 Apr 2027) | 13.05 | forecast: 7 Jan to 11 Jan |
| WP16p | A draughts starter: the board in the woods (16.15) | Games and rides | GAMES, WP16n, WP3t | 2 | wk 24.15 (6 Apr 2027) | 18.05 | forecast: 7 Jan to 21 Jan |
| WP16q | A starter with several games, noughts and crosses among them (16.16) | Games and rides | GAMES, WP27y, WP3t | 1.5 | wk 24.15 (6 Apr 2027) | 18.55 | forecast: 7 Jan to 18 Jan |
| WP27e | Tilt steering trial (27.5) | Games and rides | WP27d, GAMES | 0.4 | wk 24.15 (6 Apr 2027) | 16.45 | forecast: 7 Jan to 10 Jan |
| WP27za | Solid objects, driving and flying (27.10) | Games and rides | GAMES | 1.2 | wk 24.15 (6 Apr 2027) | 10.35 | forecast: 7 Jan to 16 Jan |
| WP4f | Arms that point, a better walk, and parts that move on props (4.14, 4.16, 4.17) | Games and rides | GAMES | 1 | wk 24.15 (6 Apr 2027) | 12.55 | forecast: 7 Jan to 14 Jan |
| WP5g | Speech bubbles for say and think, drawings first (5.14) | Games and rides | GAMES | 1 | wk 24.15 (6 Apr 2027) | 11.95 | forecast: 7 Jan to 14 Jan |
| WP5h | Waves on open water, skylines, and one WebGPU device for all stages (5.11, 5.15) | Games and rides | GAMES | 0.5 | wk 24.15 (6 Apr 2027) | 13.05 | forecast: 7 Jan to 11 Jan |
| WP7w | Methods that can be locked, with Make my own copy (7.24) | Games and rides | GAMES | 1.5 | wk 24.15 (6 Apr 2027) | 18.55 | forecast: 7 Jan to 18 Jan |
| WP7x | Friendly names everywhere, and new blocks from the Alice test (4.18, 7.25) | Games and rides | GAMES | 0.5 | wk 24.15 (6 Apr 2027) | 12.45 | forecast: 7 Jan to 11 Jan |
| WP9h | The last gaps in films from Alice (9.11) | Games and rides | GAMES | 1 | wk 24.15 (6 Apr 2027) | 11.95 | forecast: 7 Jan to 14 Jan |
| WP23f | Export for MapMap, with a first projection stage (23.11) | Projection | WP23e, WP5a, WP11a, GAMES | 1.2 | wk 24.15 (6 Apr 2027) | 13.25 | forecast: 7 Jan to 16 Jan |
| WP25d | Hosting guide (option A), public-trail rules, DPIA (25.10, 25.11) | AR and trails | WP25s | 0.8 | wk 24.95 (12 Apr 2027) | 16.25 | forecast: 13 Jan to 18 Jan |
| WP21 | AR design mode | AR and trails | WP21s, WP8, WP15a, RC | 2.4 | wk 25.35 (14 Apr 2027) | 11.05 | forecast: 16 Jan to 1 Feb |
| WP21a | Android ARCore plugin (21.2) | AR and trails | WP21s | 1.2 | wk 25.35 (14 Apr 2027) | 12.25 | forecast: 16 Jan to 24 Jan |
| WP20 | Pathway: Unreal, Unity, Godot export; guide; MetaHuman trial | Beyond | WP4a, WP8, WP23f | 2.4 | wk 25.35 (14 Apr 2027) | 13.25 | forecast: 16 Jan to 1 Feb |
| WP27p | Physics: a trial first, then things that fall, roll and bounce (27.11) | Games and rides | WP27za | 1.4 | wk 25.35 (14 Apr 2027) | 10.35 | forecast: 16 Jan to 25 Jan |
| WP23b | Projection stage: surfaces, virtual projectors, preview (23.3, 23.4) | Projection | WP23a, WP8, WP12b, WP23f | 1.2 | wk 25.35 (14 Apr 2027) | 13.85 | forecast: 16 Jan to 24 Jan |
| WP25b | Trail editor and trail pack (25.4) | AR and trails | WP25s, WP22a | 1.2 | wk 25.75 (17 Apr 2027) | 13.45 | forecast: 18 Jan to 27 Jan |
| WP26d | Lights you can place (26.5) | Stage effects | WP26c | 3 | wk 26 (19 Apr 2027) | 13.2 | 0.3 (23–24 Dec) |
| WP23c | Classroom projection: full-screen warped output (23.5) | Projection | WP23b, WP15a | 0.6 | wk 26.55 (23 Apr 2027) | 13.85 | forecast: 24 Jan to 28 Jan |
| WP18d | The checks for 0.3 (18.7) | Games and rides | WP5g, WP7x, WP9h, WP27za, WP27p | 0.6 | wk 26.75 (24 Apr 2027) | 10.35 | forecast: 25 Jan to 30 Jan |
| WP18e | Making 1.0 stable: mends only, on every kind of device (18.8) | Games and rides | R03, WP4f, WP5h, WP11p | 2.3 | wk 27.35 (28 Apr 2027) | 10.35 | forecast: 30 Jan to 15 Feb |
| WP22b | AR player, AR staging, Export for AR (22.5–22.7) | AR and trails | WP22a, WP21, WP21a, WP11b, WP10a | 1.2 | wk 27.75 (1 May 2027) | 11.05 | forecast: 1 Feb to 10 Feb |
| WP25a | StoryStage Player for iPhone, iPad and Android, packaging WP22.5's player, with its screen layer (25.2, 25.8) | AR and trails | WP25s, WP22b, WP21a, WP15b | 1.2 | wk 28.95 (10 May 2027) | 11.85 | forecast: 10 Feb to 18 Feb |
| WP25c | Cards, labels, stops, quizzes, the non-AR route (25.5–25.7, 25.9) | AR and trails | WP22b, WP25b | 1.6 | wk 28.95 (10 May 2027) | 11.45 | forecast: 10 Feb to 21 Feb |
| WP26e | Camera looks: focus blur, colour looks, darkened corners, sun flare (26.6, 26.7) | Stage effects | WP26d | 2 | wk 29 (10 May 2027) | 13.2 | started 23 Dec; ends about 7 Jan |
| WP18f | The checks for 1.1 (18.9) | Games and rides | R10, WP22b | 1 | wk 29.65 (15 May 2027) | 10.35 | forecast: 15 Feb to 22 Feb |
| WP18g | The checks for 1.2 (18.9) | Games and rides | R11, WP23f, WP23b, WP23c, WP20, WP27e | 1 | wk 30.65 (22 May 2027) | 10.35 | forecast: 22 Feb to 1 Mar |
| WP18h | The checks for 1.3 (18.9) | Games and rides | R12, WP25a, WP25c, WP25d | 1 | wk 31.65 (29 May 2027) | 10.35 | forecast: 1 Mar to 8 Mar |
| WP22c | Mixed-reality film and safeguards (22.8, 22.9) | AR and trails | WP22b, M13 | 0.8 | wk 32.65 (5 Jun 2027) | 10.75 | forecast: 8 Mar to 13 Mar |
| WP22e | "Watch in VR", then the StoryStage Player on the Meta Store (22.11, 22.12) | AR and trails | WP22d, WP25a, M13 | 1.2 | wk 32.65 (5 Jun 2027) | 10.35 | forecast: 8 Mar to 16 Mar |
| WP25e | Trails directory on storystage.org (25.12–25.15) | AR and trails | M13, WP19b | 1.2 | wk 32.65 (5 Jun 2027) | 10.35 | forecast: 8 Mar to 16 Mar |
| WP23d | Export for projection and Export to Pixera, flash check, guide (23.6–23.9) | Projection | WP23b, WP11a, WP11b, M13 | 1.2 | wk 32.65 (5 Jun 2027) | 10.35 | forecast: 8 Mar to 16 Mar |
| WP23g | Deep Space room: wall and floor video export (23.12) | Projection | WP23f, M13 | 0.6 | wk 32.65 (5 Jun 2027) | 10.95 | forecast: 8 Mar to 12 Mar |

<!-- /schedule:dependency-table -->

### Schedule chart

GitHub renders this chart. Critical items are marked `crit`.

<!-- schedule:chart -->

```mermaid
gantt
    title StoryStage 2: earliest-start schedule (week 0 = 19 Oct 2026; estimates)
    dateFormat YYYY-MM-DD
    axisFormat %d %b
    section Backstage
    WP3a Licence audit and joint map :WP3a, 2026-10-19, 10d
    WP10s Sketch library tool :WP10s, 2026-10-29, 14d
    WP3b Model pipelines - Alice converter, MakeHuman, Kenney, museum :WP3b, 2026-10-29, 28d
    WP3d Storybook cast, from open models - nothing commissioned :WP3d, 2026-11-23, 70d
    WP3c Manifest, budgets, lazy loading :WP3c, 2026-11-26, 14d
    WP3s Models for the objects Alice took from The Sims 2 :WP3s, 2026-12-10, 7d
    WP11s Sound - the Backstage shelf and importing sound files :WP11s, 2027-01-07, 14d
    WP3i Import into Backstage, in-app sketches, licence capture :WP3i, 2027-01-07, 21d
    section Curriculum and legal
    WP16a Curriculum mapping, four nations :WP16a, 2026-10-19, 35d
    WP16e Story starters in New film, bundled with the app :WP16e, 2026-10-19, 4d
    WP17a CMU/EA letters, rights checks, contract :WP17a, 2026-10-19, 21d
    WP19a Website and teacher guide drafts :WP19a, 2026-11-02, 21d
    WP16b Curriculum templates and use cases :WP16b, 2026-11-23, 21d
    WP19b Website build, policy pages and mailing list :WP19b, 2026-11-23, 14d
    WP16c KS1–KS2 teacher pack :WP16c, 2026-12-14, 21d
    WP16g A StoryStage textbook - brief, outline and a sample chapter :WP16g, 2027-01-04, 42d
    WP17b DPIA and privacy notice :WP17b, 2027-01-11, 21d
    WP16d Story starters by S1 - the builder, The Owl and the Key, Granny's Visitor, The Longship Comes Home :WP16d, 2027-01-29, 10d
    WP16f Story starters by S3 - Who Took the Apple?, Splashdown, Under the Waves :WP16f, 2027-01-29, 7d
    WP16h A seventh story starter - a choose-your-path story :WP16h, 2027-02-26, 2d
    WP19 Pilot in schools :crit, WP19, 2027-02-26, 180d
    WP16k Learning to use markers - a part in Learn, and slides :WP16k, 2027-02-28, 2d
    WP16n Two more story starters - a mystery and three trials :WP16n, 2027-02-28, 3d
    section Foundations
    WP0 Repo, CI, specs, interface contracts :crit, WP0, 2026-10-19, 10d
    WP0s Threat model and security spec :WP0s, 2026-10-29, 10d
    WP18a Test harness, fake stage, self-test skeleton :WP18a, 2026-10-29, 14d
    WP18b Milestone gate tests and device runs :crit, WP18b, 2027-02-12, 14d
    Public launch - the browser version, 17 Dec 2026 :milestone, LAUNCH, 2027-02-26, 0d
    Release candidate :milestone, crit, RC, 2027-02-26, 0d
    section Interface
    WP12a Interface mock-ups :WP12a, 2026-10-19, 14d
    WP12b Design system and components :WP12b, 2026-11-02, 21d
    WP10a Storyboard - script, arcs, cards, frame canvas, PDF :WP10a, 2026-11-30, 28d
    WP7 Production stage and Code editor, Blockly option B :crit, WP7, 2027-01-01, 28d
    WP10b Frames to code links, storyboard rule :crit, WP10b, 2027-01-29, 14d
    WP10c Backstage from the Storyboard, set the stage from the storyboard :WP10c, 2027-01-29, 10d
    WP12c Learn - guided films and first-time tips :WP12c, 2027-01-29, 14d
    WP7m Values a learner can work out :WP7m, 2027-01-29, 10d
    WP7p Parameters and a character's own moves :WP7p, 2027-01-29, 7d
    WP7s Sound in the studio - the Sound view, the trim dialog, choosing a sound :WP7s, 2027-01-29, 14d
    WP7v Copy and paste of blocks :WP7v, 2027-01-29, 4d
    WP7d The Pose panel's drag :WP7d, 2027-02-04, 4d
    WP10d Scene lengths - planned and now, in the Storyboard and the Production stage :WP10d, 2027-02-12, 4d
    WP10e Linear film or interactive - a choice next to the Arc :WP10e, 2027-02-15, 10d
    WP10f Stories to play, easier to find - New film and the starters :WP10f, 2027-02-26, 1d
    WP7h An old problem in a film doesn't lock it, and the report names endless loops :WP7h, 2027-02-26, 1d
    WP7k Blocks can use a marker :WP7k, 2027-02-26, 3d
    WP7n Small fixes and finished work of the first update :WP7n, 2027-02-26, 1d
    WP12d Settings in seven tabs :WP12d, 2027-02-28, 1d
    WP7g Dragging while a film plays, by mouse, touch and keyboard :WP7g, 2027-02-28, 7d
    WP7i "Made with AI" is saved with the film; markers and blocks easier to reach :WP7i, 2027-02-28, 4d
    WP10h 3D text and 3D shapes in Backstage, for interactive films :WP10h, 2027-03-02, 2d
    WP10g Choose another model for an object :WP10g, 2027-03-06, 2d
    section Spikes
    WP1.1 Choose reference devices :WP1_1, 2026-10-19, 7d
    WP1g Classroom ground truth - TR1 lessons, school IT managers :WP1g, 2026-10-19, 14d
    WP1 Spikes 1.2–1.9, go/no-go per spike :crit, WP1, 2026-10-29, 21d
    section Apps
    WP15a Tauri targets, policy, release channels :WP15a, 2026-10-29, 14d
    WP15b Signing and stores :WP15b, 2026-11-12, 21d
    WP15m The Mac app - Apple silicon and Intel in one :WP15m, 2026-11-12, 7d
    WP15u Updates people choose, in the Windows app :WP15u, 2026-11-12, 4d
    WP15w Browser version at app.storystage.org, open to everyone from 17 Dec :WP15w, 2026-11-12, 7d
    WP15k Key store, transport and policy enforcement point :WP15k, 2026-11-20, 21d
    WP24a Teacher journey, Prompter access model, relay spike :WP24a, 2026-11-30, 14d
    WP15c The Android app as a Play app bundle, with the Backstage in an install-time pack :WP15c, 2026-12-10, 10d
    WP24b Class set-up - pupil folders, class caps, log export, settings card :WP24b, 2027-01-11, 21d
    section Language
    WP2 AST and edit operations :WP2, 2026-10-29, 21d
    WP4a Story API spec, types, crosswalk fields :WP4a, 2026-10-29, 14d
    WP4d Publish Story API open specification :WP4d, 2026-11-12, 7d
    WP6 Runtime interpreter :WP6, 2026-11-20, 28d
    WP4b Story API procedures, new blocks, shot types :crit, WP4b, 2026-12-10, 21d
    section Prompter and speech
    WP13a Prompter spec, fake Claude, system prompt, eval set :WP13a, 2026-10-29, 21d
    WP14a Speech engines - whisper WASM, voices :WP14a, 2026-11-20, 21d
    WP13b Prompter core - transport, context, AST tools, modes, plan before change, wizard :WP13b, 2026-12-10, 32d
    WP14b Speak line and narration :WP14b, 2027-01-01, 21d
    WP13c Prompter panel, storyboard tools, story coach, live eval :crit, WP13c, 2027-01-29, 14d
    section Productions
    WP9a .a3p reader :WP9a, 2026-11-09, 7d
    WP8f Production format spec and data model :WP8f, 2026-11-20, 10d
    WP9b Map Alice worlds onto the AST :WP9b, 2026-12-10, 14d
    WP8 Scenes, running order, save and open :WP8, 2026-12-18, 21d
    WP9c Open Alice Player exports, .a3w, with their models :WP9c, 2027-01-29, 4d
    WP9d Sims 2 objects become Backstage's closest models :WP9d, 2027-02-01, 4d
    section Screening room
    WP11a MP4 encoder module :WP11a, 2026-11-20, 14d
    WP11b Screening room - rough cut, compare, titles, credits, captions :WP11b, 2027-01-07, 21d
    WP11d Credits in the Screening room - your own headings and names, saved in the film :WP11d, 2027-01-29, 4d
    WP11e A scene that waits for a click ends at its own length in an exported film :WP11e, 2027-01-29, 2d
    WP11f 4K films, from the Windows app :WP11f, 2027-01-29, 1d
    WP11m Sound - three tracks, playing, and the export's mix :WP11m, 2027-01-29, 14d
    WP11c Automatic check against the storyboard :crit, WP11c, 2027-02-12, 14d
    WP11g Films up to 15 minutes, in the Windows app, Chrome and Edge :WP11g, 2027-02-28, 4d
    WP11h The check spots characters overlapping, and sound effects :WP11h, 2027-03-07, 6d
    section Stage
    WP5a Stage core - scene, models, camera, picking, offscreen :crit, WP5a, 2026-11-20, 21d
    WP5b Stage extras - WebGPU, quality, scene picture, character machinery :WP5b, 2026-12-10, 14d
    WP4c Character actions, animation, faces :WP4c, 2027-01-01, 28d
    WP5d Drag posing - hand and foot handles, by inverse kinematics :WP5d, 2027-01-29, 7d
    section Tile editor
    WP7c Alice-style tile editor, full :WP7c, 2026-11-23, 49d
    WP7t Editor switch, parity tests, study build :WP7t, 2027-01-29, 10d
    section Projection
    WP23a Projection spike - surface bake renderer, Pixera build script :WP23a, 2026-12-18, 14d
    WP23e MapMap spike - as well as, or instead of, Pixera :WP23e, 2027-01-01, 7d
    WP23f Export for MapMap, with a first projection stage :WP23f, 2027-04-06, 8d
    WP23b Projection stage - surfaces, virtual projectors, preview :WP23b, 2027-04-14, 8d
    WP23c Classroom projection - full-screen warped output :WP23c, 2027-04-23, 4d
    Release 1.2 - projection, Unreal, Unity and Godot :milestone, R12, 2027-05-29, 0d
    WP23d Export for projection and Export to Pixera, flash check, guide :WP23d, 2027-06-05, 8d
    WP23g Deep Space room - wall and floor video export :WP23g, 2027-06-05, 4d
    section Stage effects
    WP26a Stage effects spec 21, and the glow on marked items :WP26a, 2027-02-26, 10d
    WP26b Shadows, with a low version :WP26b, 2027-03-08, 14d
    WP26c Particle effects - smoke, sparkles, snow, rain, embers, splash, bubbles :WP26c, 2027-03-22, 28d
    WP26d Lights you can place :WP26d, 2027-04-19, 21d
    WP26e Camera looks - focus blur, colour looks, darkened corners, sun flare :WP26e, 2027-05-10, 14d
    section Games and rides
    The first update, 0.1.2 - the web app, Windows and Google Play’s test :milestone, UPDATE1, 2027-02-28, 0d
    WP11o Long games, big worlds and hidden exports keep going :WP11o, 2027-02-28, 2d
    WP13d The Prompter plans decisions, event values and variables :WP13d, 2027-02-28, 4d
    WP15d A signed installer, smaller Windows updates, and the MSI’s own folder :WP15d, 2027-02-28, 7d
    WP27a Tracks - the curve, the set-up and the follow the track block :WP27a, 2027-02-28, 21d
    WP27b Variables for the whole film, in the program, the format and playing :WP27b, 2027-02-28, 7d
    WP27d On-screen and gamepad controls :WP27d, 2027-02-28, 5d
    WP27h DPIA, privacy wording and store answers for saved progress :WP27h, 2027-02-28, 1d
    WP3t A Saturn V for Spaceship, and boards and pieces for the games :WP3t, 2027-02-28, 3d
    WP4e Joints turn the right way, hands and wings stay put, animals’ feet :WP4e, 2027-02-28, 7d
    WP5e 3D text shows its words; simple shapes and billboards :WP5e, 2027-02-28, 2d
    WP5f iPads and iPhones draw with WebGL 2, and make 720p films :WP5f, 2027-02-28, 1d
    WP8g A film whose record is damaged is still listed, with its earlier versions :WP8g, 2027-02-28, 1d
    WP9e An interrupted import keeps its answers, and offers a short wait :WP9e, 2027-02-28, 1d
    WP9f A test with many real Alice worlds, and what it found :WP9f, 2027-02-28, 4d
    WP9g Films from Alice look and move as they did in Alice :WP9g, 2027-02-28, 3d
    WP10i Pictures on billboards and shapes, and any colour by its code :WP10i, 2027-03-02, 2d
    WP16r The nine starters speak, with quiet background sounds :WP16r, 2027-03-03, 1d
    WP27c Progress saved on the device, with a switch for schools :WP27c, 2027-03-07, 14d
    WP27f The question blocks, built properly :WP27f, 2027-03-07, 7d
    WP27v Film variables in Blocks and the dialogs, and rehearsing with chosen values :WP27v, 2027-03-07, 10d
    WP27w Story API and Tiles, first release - film variables, questions, chance and words that match :WP27w, 2027-03-07, 14d
    WP27t Drawing a track in the scene view :WP27t, 2027-03-21, 10d
    WP27x Story API and Tiles, second release - tracks, controls and saved progress :WP27x, 2027-03-21, 4d
    WP27y A list that a scene remembers, in Blocks and Tiles :WP27y, 2027-03-21, 7d
    WP18c Checks for 0.2.0 - the paid Prompter run, 19 films compared, the frozen day :WP18c, 2027-03-25, 7d
    WP27g Prompter - catalogue, tips and evaluation rows for games and rides :WP27g, 2027-04-01, 5d
    WP27l Learn pages and teacher notes for games and rides :WP27l, 2027-04-01, 2d
    The bigger release, 0.2.0, with games and rides (0105) - Thursday 7 January 2027 :milestone, GAMES, 2027-04-06, 0d
    WP11p Big scenes get ready before Play :WP11p, 2027-04-06, 4d
    WP16p A draughts starter - the board in the woods :WP16p, 2027-04-06, 14d
    WP16q A starter with several games, noughts and crosses among them :WP16q, 2027-04-06, 10d
    WP27e Tilt steering trial :WP27e, 2027-04-06, 3d
    WP27za Solid objects, driving and flying :WP27za, 2027-04-06, 8d
    WP4f Arms that point, a better walk, and parts that move on props :WP4f, 2027-04-06, 7d
    WP5g Speech bubbles for say and think, drawings first :WP5g, 2027-04-06, 7d
    WP5h Waves on open water, skylines, and one WebGPU device for all stages :WP5h, 2027-04-06, 4d
    WP7w Methods that can be locked, with Make my own copy :WP7w, 2027-04-06, 10d
    WP7x Friendly names everywhere, and new blocks from the Alice test :WP7x, 2027-04-06, 4d
    WP9h The last gaps in films from Alice :WP9h, 2027-04-06, 7d
    WP27p Physics - a trial first, then things that fall, roll and bounce :WP27p, 2027-04-14, 10d
    WP18d The checks for 0.3 :WP18d, 2027-04-24, 4d
    Release 0.3 - speech bubbles, driving, flying and physics, and the last of Alice :milestone, R03, 2027-04-28, 0d
    WP18e Making 1.0 stable - mends only, on every kind of device :WP18e, 2027-04-28, 16d
    StoryStage 2, version 1.0 - the stable release :milestone, R10, 2027-05-15, 0d
    WP18f The checks for 1.1 :WP18f, 2027-05-15, 7d
    WP18g The checks for 1.2 :WP18g, 2027-05-22, 7d
    WP18h The checks for 1.3 :WP18h, 2027-05-29, 7d
    section AR and trails
    WP21s AR spike 1.9 - the AR contract, ARKit and ARCore prototypes, markers, recording :WP21s, 2027-04-06, 8d
    WP22a AR baker and AR pack export - GLB, USDZ, page, QR :WP22a, 2027-04-06, 11d
    WP22d VR trial - three films on a Quest headset :WP22d, 2027-04-06, 3d
    WP25s AR trails spike - markers, GPS zones, App Clip :WP25s, 2027-04-06, 6d
    WP25d Hosting guide (option A), public-trail rules, DPIA :WP25d, 2027-04-12, 6d
    WP21 AR design mode :WP21, 2027-04-14, 17d
    WP21a Android ARCore plugin :WP21a, 2027-04-14, 8d
    WP25b Trail editor and trail pack :WP25b, 2027-04-17, 8d
    WP22b AR player, AR staging, Export for AR :WP22b, 2027-05-01, 8d
    WP25a StoryStage Player for iPhone, iPad and Android, packaging WP22.5's player, with its screen layer :WP25a, 2027-05-10, 8d
    WP25c Cards, labels, stops, quizzes, the non-AR route :WP25c, 2027-05-10, 11d
    Release 1.1 - the Microsoft Store, the iPad app and AR :milestone, R11, 2027-05-22, 0d
    M13 Trails and the Player :milestone, M13, 2027-06-05, 0d
    WP22c Mixed-reality film and safeguards :WP22c, 2027-06-05, 6d
    WP22e "Watch in VR", then the StoryStage Player on the Meta Store :WP22e, 2027-06-05, 8d
    WP25e Trails directory on storystage.org :WP25e, 2027-06-05, 8d
    M14 Trails directory :milestone, M14, 2027-06-13, 0d
    section Beyond
    The apps in the stores - Google Play, the Microsoft Store and the App Store :milestone, APPS, 2027-04-06, 0d
    WP20 Pathway - Unreal, Unity, Godot export; guide; MetaHuman trial :WP20, 2027-04-14, 17d
```

<!-- /schedule:chart -->

## 6. Work packages

Each WP lists its objective, dependencies, tasks (C or U), deliverables and the check that closes it ("done when").

### WP0: Repository, CI and spec skeleton
**Objective:** a repository ready for systematic, test-first delivery.
**Depends on:** nothing.
<!-- schedule:wp0 -->
**Schedule items** (`tools/plan/schedule.yaml`): WP0 needs nothing first; WP0s after WP0.
<!-- /schedule:wp0 -->
- [x] 0.1 Create `storystage/storystage2`; branch protection on `main`; secret scanning and push protection; labels (`wp-N`, `type:bug`, `type:task`, `needs-owner`, `spike`). (C; U approves the org settings)
- [x] 0.2 pnpm monorepo with the layout in section 4; TypeScript strict; ESLint + Prettier; a shared `tsconfig`. (C)
- [x] 0.3 GitHub Actions jobs:
    - lint, type-check and Vitest on every push;
    - Playwright on Chromium with software rendering;
    - a Tauri desktop build matrix (Windows, macOS) on `main`;
    - Android and iOS build jobs (iOS waits for the Apple account, WP15.5).

    Cache pnpm and Cargo. (C)
- [x] 0.4 `CLAUDE.md` with commands, package boundaries and the rules in section 4. (C)
- [x] 0.5 `docs/spec/` skeleton: one file per spec in section 7. `docs/decisions/` with one short record per fixed decision in section 2. (C)
- [x] 0.6 `NOTICE` and a dependency-licence check in CI that fails on a disallowed licence (GPL or AGPL linked into the app). (C)
- [x] 0.7 Copy the StoryStage 1 artefacts that carry over into `docs/carried-over/`:
    - specs 01 (Prompter protocol), 02 (keys, privacy, switches), 03 (speech), 04 (UX words) and 05 (testing);
    - `docs/eval/requests.jsonl`;
    - the TR1 manual test script.

    Each gets a note on what changes in StoryStage 2. (C)
- [x] 0.8 **Interface contracts**, so lanes can work in parallel (section 5a): TypeScript interfaces and stub packages for the stage (with a fake stage that records calls), runtime messages between worker and main thread, production and storyboard data types, the Backstage manifest schema, the Prompter transport, and the **editor contract** that both code editors implement (WP7, WP7c). Changes to a contract go in their own small pull request, reviewed before the code that uses them. (C)

- [x] 0.9 **Threat model** (`docs/spec/15-security.md`): a STRIDE pass over every trust boundary: the webview and the native layer, imported files (`.storystage`, `.a3p`, glTF, Fountain), learner text sent to the Prompter, sidecars, the browser version, and (if chosen) the classroom relay. Each threat gets a control and a test. Import code (8.4, 9.1, 10.4) and the transport (15.2) start only after it. (C; a human security review is recommended before the pilot)
- [x] 0.10 **One schedule file:** `tools/plan/schedule.yaml` holds every item, its dependencies, its duration, the basis for the estimate and the actual duration. Section 5a's tables and charts are generated from it, section 6's "Depends on" lines cite its item ids, and CI fails when they disagree. Recalibrate at every milestone. (C)

**Done when:** a pull request with a failing test is blocked by CI, and a passing one merges. Both desktop builds produce an empty Tauri window as a workflow artifact. The contract packages (0.8) build, and the fake stage passes its own tests.

### WP1: Spikes on the riskiest parts
**Objective:** prove or disprove the platform choices on real low-end devices before building on them.
**Depends on:** WP0.
<!-- schedule:wp1 -->
**Schedule items** (`tools/plan/schedule.yaml`): WP1.1 needs nothing first; WP1g needs nothing first; WP1 after WP0, WP1.1.
<!-- /schedule:wp1 -->
- [x] 1.1 **Reference devices:** pick one 4 GB school Chromebook and one non-Pro iPad as reference devices. Record their models, OS versions and whether Android apps are allowed. (U) **Chosen:** the Acer Chromebook Spin 314 (N100, 4 GB), with its runs on 23 Dec 2026, and the iPad (9th generation, A2602, 3 GB) on 1 Jan 2027, with six runs that day ([devices.md](spikes/devices.md)).
- [ ] 1.2 **Alice model in Babylon.js:** convert three Alice models (a biped, a quadruped, a prop) to glTF with their joints. Load them in Babylon.js, and animate a turn of the head joint and a walk. Measure frame rate and memory on both reference devices, in Chrome, Safari and the Tauri app. (C; U runs on devices)
- [ ] 1.3 **whisper.cpp in WebAssembly:** the tiny model transcribes a 5-second request on both devices. Measure load time, transcription time and peak memory. (C; U runs on devices)
- [x] 1.4 **Interpreter and scheduler:** a Web Worker runs a small AST containing do in order, do together (nested), count and a timed event. It drives Babylon.js on the main thread with correct timing. A fixed-time-step mode renders 60 frames offscreen identically twice in a row. (C)
- [x] 1.5 **Both code editors:** in each of option B (Blockly with an Alice-style renderer) and option C (a minimal React tile editor), build a typed `move` block with a direction dropdown and an amount, a nested do together, and an object-typed slot. Show that invalid drops are refused, that arguments are asked for on drop, and that keyboard navigation works. Measure drag performance on both reference devices, with touch. (C)
- [x] 1.6 **Tauri key path:** on Windows, store a key in Credential Manager and send a streamed Messages API request from Rust to the fake Claude server. Stream the events to the web UI, and prove the key never appears in the webview: no JS API returns it, and it doesn't appear in devtools. (C)
- [ ] 1.7 **Tauri Android on a Chromebook:** a Babylon.js scene and a Blockly workspace run in the Android build on the reference Chromebook. Record whether the school's device policy allows installing it. (C builds; U installs)
- [x] 1.8 **MP4 export:** WebCodecs plus Mediabunny (MPL-2.0) encode a 10-second, 30 fps, 1280×720 clip from offscreen Babylon.js frames. Test in Chrome, Safari 26 and each Tauri webview. Record where it fails and the fallback (for example, an FFmpeg sidecar on desktop). (C)
- [ ] 1.9 **AR:** prototype a native ARKit plugin for the Tauri iOS app on the reference iPad: place and anchor a glTF set on a real table. Record whether school device policies allow camera use. **Widened by 0092 (13 Dec 2026)** and run after the launch, before WP21, as schedule item WP21s: test spec 11 section 3's AR contract on both platforms (an ARKit prototype by S1, an ARCore prototype by S8 on the reference Android phone), check `'xr' in navigator` in the Tauri Android build, measure the drawing delay (3.2; if the scene swims, Babylon Native is the fallback, and the owner decides before it's tried), check the printed-marker generator and how far away markers are found (3.4), and try recording (3.5). (C; U runs on devices)
- [ ] 1.10 **Spike report** `docs/spikes/REPORT.md`: one table of pass/fail with measured numbers, and plan changes proposed. Record go/no-go **for each spike as it finishes**, so the work that depends on it starts without waiting for the others (for example WP6 on 1.4, WP5 on 1.2, WP14 on 1.3). (C; U decides)
- [ ] 1.11 **Classroom ground truth:** watch two or three TR1 lessons (lesson length, how many lessons a production takes, how pupils find and save work) and talk to two school IT managers (which devices, whether they are shared between classes, whether Android apps are allowed on managed Chromebooks, whether Wi-Fi lets devices see each other). Feeds 24.2, 24.3 and 8.4. (U; C prepares the questions)
- [x] 1.12 **Capacity probe:** in the first two weeks, record actual durations and owner review hours for WP0 and the first spike lanes; recalibrate `schedule.yaml` and section 5a at M1. (C; U records review time) **Done 6 Dec 2026, approved by the owner:** the probe’s first day is in `docs/spikes/capacity.md`. Since then the schedule has been kept from each item’s actual start and finish dates (`tools/plan/schedule.yaml`, as of 5 Dec), and the forecast in section 5a is worked out again from them at each update, which does what the two-week probe was for. Owner review hours weren’t recorded.

**Done when:** the owner has read the report and recorded go/no-go for each spike in `docs/decisions/`.

### WP2: AST and project model
**Objective:** one typed program model that the blocks, the runtime, the Prompter and the storyboard links all share.
**Depends on:** WP0. Can start alongside WP1.
<!-- schedule:wp2 -->
**Schedule items** (`tools/plan/schedule.yaml`): WP2 after WP0.
<!-- /schedule:wp2 -->
- [x] 2.1 Spec `docs/spec/01-ast.md`:
    - node kinds: types, fields, methods, statements (do in order, do together, count, while, for each, each together, if, local, assign, comment, call), expressions and event listeners;
    - JSON schema;
    - id rules: short stable ids; ids survive edits; copy-paste mints new ids and records `copiedFrom`.

    (C)
- [x] 2.2 TypeScript types plus a JSON-schema validator. Every load and every edit is validated. (C)
- [x] 2.3 **Edit operations** as the only way to change a program: insert, remove, move, set-argument, declare, rename. Each is invertible, giving undo/redo with grouping, so a whole Prompter request is one undo step. Each edit has a human label ("Add cat", "Make cat say Hello"). (C)
- [x] 2.4 Project history: the list of edits with labels, as in StoryStage 1. (C)
- [x] 2.5 Text view generator: the AST rendered as read-only Python-like text, with node ids available for highlighting. (C)
- [x] 2.6 Schema version and a migration framework, from version 1. **Versioning promise:** semantic versions for the file format; migrating keeps the original file; an older app opens a newer file read-only, with a plain message; deprecated nodes stay readable for two major versions; a changelog. (C)

**Done when:** property-based tests show that any sequence of edits followed by full undo returns the original program byte-for-byte, and that every valid edit keeps the schema valid.

### WP3: Backstage (the model library)
**Objective:** Backstage, a glTF model library in four sections (Cast, Props, Set, Backdrops) with named joints, every asset licence-checked, that the Story API, the sketch library and the Prompter can rely on. It replaces the Sims 2 cast's job (diverse everyday people) and adds culturally recognisable characters.
**Depends on:** WP0 and 3.1/3.3 for the pipelines (3.2, 3.5, 3.7), which can start before the spikes finish; WP1.2 (go) for the budgets (3.9); WP17.1 and WP17.7 (licence answers) only before *shipping* Alice models or any Sims content, not before converting them for testing.
<!-- schedule:wp3 -->
**Schedule items** (`tools/plan/schedule.yaml`): WP3a needs nothing first; WP3b after WP0, WP3a; WP3d after WP16a, WP17a; WP3c after WP1, WP3b; WP3i after WP3c, WP10s, WP8; WP3s after WP3c; WP3t after UPDATE1.
<!-- /schedule:wp3 -->

**Backstage's sections:**

| Section | What goes in it | Alice classes | Main sources |
|---|---|---|---|
| **Cast** | Anything that can act: people, animals, creatures | Biped, Quadruped, Flyer, Swimmer, Slitherer | MakeHuman people, the storybook cast, Kenney characters, Alice's animals (if CMU agrees) |
| **Props** | Things characters pick up, use or ride: objects, tools, vehicles, signs and text | Prop, Transport, Text, Billboard | Kenney, museum scans, Alice's props |
| **Set** | Scenery that stays in place: buildings, trees, rocks, fixed furniture, rooms | Prop (scenery) | Kenney, museum scans, Alice's scenery |
| **Backdrops** | The scene's surroundings: ground type, sky, lighting, fog, Alice's starting templates | Ground, scene atmosphere | Built in (WP5.2) |

Borderline items get one home section by how they're usually used (a vehicle is a Prop; a statue of a person is Set; a museum sword is a Prop and a museum ship is Set). Search covers all four sections.

**Backstage's sources:**

| Source | Licence | What it gives | Notes |
|---|---|---|---|
| Alice's own models (about 340) | CMU, agreed verbally on 17 Dec 2026, with a credit; the letter is to follow (0096, WP17.1) | Animals, props, scenery, some characters; the joint vocabulary | Converted from `.a3r`/`.a3t`; they ship, except the cola bottle (0102) |
| [MakeHuman](https://static.makehumancommunity.org/oldsite/faq/can_i_sell_models_created_with_makehuman.html) | Exported models CC0 | Diverse, rigged everyday people (ages, body types, skin tones, clothes, hair): the Sims 2 cast's role | Use only CC0 assets inside MakeHuman; some add-ons are CC-BY |
| Commissioned storybook cast | Ours (commissioned, assigned to the project) | Recognisable characters from public-domain stories | Designs drawn from the public-domain text and illustrations only; trade-mark checks (WP17.8) |
| Kenney | CC0 | Rigged stylised characters, props, scenery, in glTF | Flat, blocky style; the Blocky and Mini character packs have no skeleton |
| [KayKit](https://kaylousberg.itch.io/) (Kay Lousberg) | CC0 | Rigged, animated stylised characters in glTF, with a shared rig and a free animation set | Free tier is small (for example five Adventurers); paid extras are also CC0 |
| [100Avatars](https://github.com/toxsam/open-source-avatars) (Polygonal Mind) | CC0 (the 100Avatars series only) | About 167 rigged humanoids in VRM, glTF and FBX | VRM matches the joint map (3.3) directly; other collections in the same registry are CC-BY or NFT-linked and are not used |
| [Poly Pizza](https://poly.pizza) | CC0 or CC-BY, per model | About 10,600 low-poly props and scenery, with an API | Ship CC0 items; CC-BY only with a credit line in the manifest |
| Poly Haven and ambientCG | CC0 | Sky and environment images, ground textures, some models, for Backdrops | High resolution; reduced on import (3.9, 3.11) |
| Quaternius (optional) | Quaternius Asset Licence (check; older packs CC0) | Animated low-poly characters | The current licence forbids redistributing the assets as a pack; ship only if the licence check in 3.1 says Backstage and learner export are allowed |
| Museum scans: Science Museum Group, Scottish Maritime Museum, University of Dundee (on Sketchfab), Smithsonian | CC0 (check each item) | Real historical and scientific objects for history and science scenes | Props and sets, not characters; usually need simplifying |
| [Blender Studio](https://studio.blender.org/remixing/) open-movie characters (optional) | CC-BY (check each asset) | Characters known in animation (for example from Sprite Fright, Spring, Sintel) | Film-quality rigs need simplifying for Chromebooks; credit line required |
| **Not used:** Mixamo, general Sketchfab | Mixamo forbids redistributing raw files and needs an Adobe account; Sketchfab licences vary per model (some non-commercial) | | Learners may bring such files in through 3.11 if their teacher allows it, with the licence recorded |
| The Sims 2 (only with EA's written permission) | Alice 3.0 Art Gallery Licence | The Alice 3 people | The licence allows use only "without modification" and "solely with programs written with Alice 3.0"; StoryStage 2 meets neither (WP17.7) |

- [ ] 3.1 **Licence audit:** list every candidate asset with its source, licence, credit line and ship / don't ship. For Alice's own models (about 340), the Alice 3 EULA, clause 5, says the gallery "is contributed by Electronic Arts Inc. and may be used for personal, non-commercial, and academic use only"; confirm with CMU which models CMU made and on what terms (WP17.1). (C drafts; U confirms with CMU)
- [ ] 3.2 `tools/convert-alice-models`: a Java CLI that reuses StoryStage 1's model-loading code to read `.a3r` and `.a3t` files and write glTF 2.0. It keeps meshes, textures, skeleton and joint names, and the default pose. It runs once, on StoryStage 1's checkout, never ships, and writes a conversion report; the glTF files and report are committed with their provenance to an assets repository and the tool is archived, so StoryStage 1 need not stay buildable. Only models cleared in 3.1 are published; Alice's own are, by 0096 (24 Dec 2026). (C)
- [x] 3.3 **Joint map** (see `docs/spec/10-crosswalk.md`):
    - humanoids use **VRM 1.0 bone names** as internal ids, with an **H-Anim (ISO/IEC 19774)** mapping;
    - Alice's friendly words (for example "mouth", "left elbow") are display names on the blocks;
    - Alice's two-joint wrist/hand and ankle/foot map onto the single standard bone, and a ring finger is added;
    - animals (quadruped, flyer, swimmer, slitherer), which no standard covers, use Alice's joint sets, published as StoryStage's open extension.

    Every model from every source is mapped onto it, including MakeHuman, Kenney and commissioned rigs. (C)
- [x] 3.4 **Manifest** `backstage.json`:
    - per model: id (Alice gallery path where one exists, for example `Quadruped/Cat/AbyssinianCat`; otherwise `source/class/name`), **section** (cast, props, set or backdrops), class, display name, joints, default size, thumbnail, licence, credit line, source;
    - a catalog generator for the Prompter;
    - credits generated from it for the About screen and exported films (WP11.4).
    - **The About screen** (Settings → About StoryStage) lists every shipped model's and shelf sound's credit, with its licence and page (`Backstage.credits()`, `Backstage.soundCredits()`): **S5**, before the pilot or any build leaves the team (owner, 29 Nov 2026), as the CC BY models and music ask for credit where they're shared. Built (S5; 07-ux §9.6a): the card, with the version, and its Credits dialog. Left: the apps opening its links in the system's browser (S8).

    (C)
- [x] 3.5 **Everyday people from MakeHuman:** a pipeline (`tools/makehuman-export`) that generates a set of diverse, rigged people from MakeHuman's CC0 assets, exports them to glTF, maps them to the biped joints, and simplifies them to the device budget (3.9). First set: about 30 people (children, teenagers, adults, older people; a range of body types, skin tones and clothes), checked by the owner for respectful, varied representation. (C; U reviews)
- [x] 3.6 **Storybook cast.** Planned as a commission; **the owner chose no budget and no commission on 14 Nov 2026**, so it came from open models. Finished 30 Nov: 18 characters in Backstage, enough for every arc template and every nation (`docs/legal/storybook-characters.md`, section 4). Alice, the White Rabbit, the Mad Hatter, Grendel and Puck wait for CMU with Alice 3's other models (17.1). As first planned:
    - a shortlist of 12–20 public-domain characters chosen with the curriculum mapping (WP16). Candidates: Alice, the Mad Hatter and the White Rabbit (Carroll and Tenniel); Sherlock Holmes and Dr Watson; Robin Hood; King Arthur and Merlin; characters from Shakespeare; Greek myths; Anansi; Beowulf;
    - a design brief: original 3D designs based only on the public-domain text and illustrations, in one style; rigged to the biped or quadruped joints, with a mouth joint for lip sync;
    - a commissioning budget and a contract that assigns copyright to the project, with the artist credited.

    (C drafts brief and shortlist; U decides budget and commissions)
- [x] 3.7 **CC0 characters, props, sets and backdrops:** add Kenney's and KayKit's rigged characters and props (glTF), a first set of 100Avatars humanoids (VRM), CC0 props and scenery from Poly Pizza, CC0 skies and ground textures from Poly Haven and ambientCG, and a first set of museum CC0 scans for history and science scenes. Record each item's licence and source URL in the manifest. Kenney's rigged characters weren't added: kenney.nl refuses scripts, KayKit's rigged characters cover the need, and Kenney's props came through Poly Pizza (owner, 12 Nov 2026). (C)
- [x] 3.8 **Optional Blender Studio characters:** test whether two or three CC-BY characters can be simplified to the device budget with acceptable quality. Add them only if they pass, with credit lines. (C) Tested 15 Nov 2026 on the owner's choice, Spring and her dog Autumn (`tools/backstage-sources/blender/studio.py`): **Autumn ships**, her fur baked into her picture; **Spring was left out**, as her particle hair becomes a cap when reduced.
- [ ] 3.9 Lazy loading, caching and simplification (target triangle and texture budgets per model, set from WP1.2 measurements); memory budget per scene on the reference devices. Simplification uses **glTF Transform** (MIT) with meshoptimizer: `simplify` for meshes (gentler for skinned characters, keeping joint weights), `resize` and WebP or KTX2 for textures, and `prune`, `dedup` and `weld`. The same code runs in the build pipeline and, in a Web Worker, in the app for imports (3.11). (C)
- [ ] 3.11 **Import into Backstage** (in the app, on the device, no server):
    - **Formats:** glTF, GLB and VRM directly; OBJ through our own reader (decision 0066: obj2gltf runs only in Node). FBX is not converted in the app (the open converter, FBX2glTF, is archived); the teacher guide shows how to convert it first with Blender.
    - **Steps,** run in a Web Worker: validate the file; reduce it to the device budget (3.9); for a character, map its skeleton onto the joint map (3.3) automatically where bone names allow, otherwise mark it **prop only** (it can move but not walk or gesture); make its sketches (10.5); add it to the manifest with its section, licence and source.
    - **The report,** in plain words before saving: "Reduced from 180,000 to 12,000 triangles; textures from 4K to 1K; skeleton mapped (20 of 22 joints); credit: 'Robot by A. Maker, CC BY 4.0'". The learner or teacher can cancel.
    - **Where it goes:** the class's Backstage (or the learner's own, as decided in 24.2), never the shipped catalogue. A teacher can promote an item to the whole class.

    (C)
- [ ] 3.12 **Licence capture and who may import:**
    - on import, the learner or teacher records the source URL and picks the licence from a short list (CC0, CC BY, CC BY-SA, CC BY-NC, made it myself, not sure); "not sure" items stay in the class and are flagged;
    - CC-BY credits are added to the film's credits automatically (WP11.4); non-commercial (NC) and "not sure" items are allowed in class but block the pathway exports (WP20) and Export for distribution beyond the school, with a plain-words reason;
    - policy key `backstage.import`: `off`, `teacher` (the default) or `learners`;
    - no in-app browsing of open galleries (they aren't moderated for children and would add third parties to the DPIA); an optional in-app search of Poly Pizza's CC0 models only, behind a second key `backstage.search` (off by default), decided after the DPIA (WP17).

    Licensing and credits become part of what learners learn, as they are in industry. (C; U decides the default for `backstage.search`)
- [x] 3.10 **Sections:** assign every model a home section (rules in the table above), with the owner reviewing borderline items (the owner approved the placements so far on 12 Nov 2026: the big museum vehicles in Set, ordinary vehicles and small boats in Props). Each section has its own browse view (by class, theme and source) and its own thumbnail style. (C; U reviews) Done 17 Nov 2026: every model placed and approved (nothing but Cast added since 12 Nov); each section's thumbnail view is its own (the owner's choice of 17 Nov: Cast front on, Props and Set from three-quarters and above; spec 17 section 7a). The browse views by class, theme and source are S5's Backstage rail. Checked again 30 Nov 2026 for the 392 models added since 12 Nov: the owner moved 18 borderline ones (the log boat to Props; big rocks, rooted plants and two life-size busts to Set; Poly Haven's rat to Cast), shipped in backstage-assets#46.
- [x] 3.13 **Models for the objects Alice took from The Sims 2** (the owner, 24 Dec 2026; [0095](decisions/0095-alice-player-exports.md)): Backstage's own, for the 30 with nothing close (helicopter, bath, fireplace, easel and others), a dining chair, an armchair and three toddlers, then 42 closer matches (saloon car, taxi, sailing boat, double bed, willow and others). CC0 or CC BY, with nothing from The Sims 2 used, even as a reference. The owner agrees each download and picks from contact sheets. The added size is given for decision 0062. (C; U chooses)
- [ ] 3.14 **Models for the new starters** (the owner, 29 and 30 Dec 2026; [0108](decisions/0108-more-starters-and-locked-methods.md)): **the rocket is NASA's Saturn V,** already in Backstage, in place of the Jupiter-C, which never carried people. It's 110.6 m tall as it comes, so S4 sets its size. Still to find or make: **a draughts board and pieces,** men and kings, and **a noughts and crosses grid with its marks,** told apart by more than colour and big enough to tap. The owner picks from contact sheets. S4. (C; U chooses) **30 Dec 2026:** the Saturn V is in Spaceship. The boards and pieces wait for the draughts and the several-games starters.

**Done when:** every shipped model loads in Babylon.js with its mapped joints, `backstage.json` validates with a section, a licence and a credit for every item, and the owner has signed off the licence audit and the first MakeHuman set; and on a 4 GB Chromebook a 50 MB, 4K-textured glTF character imports in under a minute, fits the budget, animates with its mapped joints, appears in the Storyboard with its sketches, and its CC-BY credit appears in an exported film.

### WP4: Story API
**Objective:** the StoryStage 2 Story API: the procedures, functions, details and events learners use, with Alice's vocabulary.
**Depends on:** WP0.8, WP3.3 for the spec and metadata (4.1, 4.2, 4.7); WP5a for the implementation (4.3, 4.4, 4.10, developed against the fake stage first); WP5b and WP3.9 for the character actions (4.5, 4.6).
<!-- schedule:wp4 -->
**Schedule items** (`tools/plan/schedule.yaml`): WP4a after WP0, WP3a; WP4d after WP4a; WP4b after WP4a, WP5a; WP4c after WP4b, WP5b, WP3c; WP4e after UPDATE1; WP4f after GAMES.
<!-- /schedule:wp4 -->
- [x] 4.1 Spec `docs/spec/02-story-api.md`, generated from Alice's `PRIME_TIME` methods (StoryStage 1's `ApiCatalog` output). It covers:
    - classes (Scene, Camera, Biped, Quadruped, Flyer, Swimmer, Slitherer, Prop, Transport, Ground, Billboard, Text);
    - procedures (move, turn, roll, resize, say, think, moveTo, moveToward, turnToFace, pointAt, orientTo, moveAndOrientTo, setOpacity, setPaint, play audio…);
    - functions (getDistanceTo, isCollidingWith, getWidth…);
    - details (duration, animationStyle, asSeenBy);
    - joints; event kinds.

    Anything dropped or added is listed. (C)
- [x] 4.2 TypeScript definitions with metadata for blocks, catalog and validation: parameter names, types, enums, defaults, display words in English, translatable. (C)
- [x] 4.3 Implement each procedure and function against the stage interface (WP5), with Alice's timing (default duration 1 second) and animation styles. (C)
- [x] 4.4 **New StoryStage blocks:** go to scene, fade to black, crossfade (WP8) and speak line (WP14). The scene changes run in the runtime (#196, #236) and the stage crossfades (#234); `playthrough.test.ts` plays a film through each. The speak line runs on the stage with its caption (#265, #318). All four are in both editors' palettes. (C)
- [x] 4.5 **Character-level actions** (Alice has `walkTo`, `touch` and `reachFor` hidden and unfinished, left over from Looking Glass's Walk and Touch API):
    - walk to and run to, round obstacles, using a navigation mesh (Babylon.js navigation plugin, Recast/Detour);
    - sit on, stand up, lie down, fall;
    - touch, reach for, pick up and put down (attach to the hand), with IK (BoneIKController);
    - enter from and exit to.

    (C)
- [x] 4.6 **Animation and face blocks:**
    - `play animation` for glTF clips, with walking and running blended automatically by speed;
    - `gesture` from a shared library (wave, nod, shrug, clap, point);
    - `show expression` with VRM presets (happy, sad, angry, surprised, relaxed, blink) and visemes for lip sync;
    - `look at` that turns head and eyes while the body does something else (BoneLookController);
    - **retargeting**: every animation is authored once against the VRM humanoid bones and plays on any humanoid (MakeHuman, Kenney, commissioned), as Unity's Mecanim Humanoid does.

    Ticked for the first release (owner, 14 Nov 2026). The visemes for lip sync move to 14.4, after the first release. `look at` turns the eyes of a model that has eye bones, as VRMs made in VRoid do; none of the shipped people has them yet, so it shows on imported avatars. (C)
- [x] 4.7 **Crosswalk fields in the metadata:** each Story API entry records its BML 1.0 equivalent where one exists, and its Unreal concept (for example `walk to` → navigation mesh + AI MoveTo). The text view and teacher notes can then show "under the hood" names. (C)
- [x] 4.8 **Open specification:** publish the Story API as an open specification (JSON Schema plus a readable reference, under an open licence), with the crosswalk as an annex. It states the same versioning promise as 2.6, and a short governance note: who maintains it, how anyone (teachers, the Alice community, other implementers) proposes a change, and how changes are decided. (C drafts; U approves the licence and governance)
- [ ] 4.9 **Later, for older learners** (after the first release): broadcast messages between objects, simple records (own data types), maps, switch, breakpoints and value watching, and an easing-curve editor. These are the concepts a learner meets next in Unreal Blueprints. (C)
- [x] 4.10 **Smart-camera shot types:** camera blocks for shot types (wide, medium, close-up, over-the-shoulder, follow, two-shot) that frame their targets automatically, like Unity's Cinemachine. The same shot types are a field on storyboard frames (WP10.6). (C)
- [x] 4.11 **People stand still** (the owner, 27 Dec 2026: "When a lot of characters are standing on the spot they bob up and down"), **in the first update:** they breathe and shift their weight very slightly over feet that stay put, each at their own time (S3; S4 checks the starters and class films). With it, a four-legged animal's front paws come down under it as it walks. Done on 27 Dec 2026 (#1450, #1454, #1462). (C)
- [x] 4.12 **Joints turn the right way on 284 characters** (issue [1441](https://github.com/storystage/storystage2/issues/1441); 0105, point 4), in the bigger release: 95 of the older-style avatars and Alice's 189, animals, birds and fish among them. The file format gets a step that adjusts films already made, so they look the same. S3 leads, with S6 (the Alice import), S2 and S4. Tried on real saved films first. (C) **Built 27 to 28 Dec 2026** (#1531).
- [x] 4.13 **Hands and wings that stay where they should** (the owner, 27 Dec 2026), in the bigger release: a reaching hand stops at the other person's surface, hugs are as the owner chooses from pictures, and worn wings stay on the wearer's back. S3, after S1 has read the design for the bodies' rods. **Hugs** (the owner, 28 Dec 2026): two people who reach for each other hug now, with written advice on how to make one; a hug block comes later (4.15). Also from that day, in every film: somebody holding something reaches with their free hand, and people sit on top of a seat (issue [1520](https://github.com/storystage/storystage2/issues/1520)). (C) **Built 27 to 28 Dec 2026** (#1486, #1509).
- [ ] 4.14 **A trial of joints that move** (the Alice review, choice G; 0051 has joints turning only), and **more moving parts on Alice's props:** 85 have doors, lids and the like that StoryStage doesn't list, about 45 different things. Treasure chests, the castle gate, the haunted house, wagons and books come first; stairs, track pieces and flames stay unlisted. A prop may not list joints today (spec 17, section 2a), so it needs a small format change. S4 leads, with S6 for the menus and S3 to try the turning. (C) **1 Jan 2027:** joints move in films from Alice, and only there (9.10; 0109). The props’ doors and lids come after 0.2.0.
- [ ] 4.15 **A hug block** (the owner, 28 Dec 2026), in a later release. Today a hug takes three or four steps, which is a lot for a young learner. The block brings the two to the right distance for that pair, puts their arms round each other for as long as it's told, and brings their arms down by itself. S3, with S6 for the block and S7 for the Prompter. **A riding pose,** legs either side of a horse, may go with it. (C)
- [ ] 4.16 **“Point at” with arms and hands** (the owner, 30 Dec 2026), in the release after 0.2.0. Heads point now (#1706). An arm or a hand does it once it looks as a body could. S3. (C; U chooses)
- [ ] 4.17 **A better walk for realistic people** (the owner, 1 Jan 2027), in the release after 0.2.0: S3 and S4 film two walks side by side, and the owner chooses. Carnegie Mellon’s motion capture may guide one, once its terms are read. (C; U chooses)
- [ ] 4.18 **Blocks the Alice test asked for** (the owner, 31 Dec 2026), after 0.2.0: change the ground or a picture as the film plays, ride on a hand or a head, and square root and rounding. S6, with S2, S3 and S5. (C)

**Done when:** a conformance test runs every procedure on every model class and checks the end state against expected transforms.

### WP5: Stage (Babylon.js)
**Objective:** the 3D stage: scene, models, camera, picking and rendering, for both live play and offscreen export.
**Depends on:** WP0.8 (stage interface), WP1.2 (go). Kenney's CC0 models are enough to build against; the rest of WP3 isn't needed to start. Planned in two parts: **5a** core (5.1–5.5), which unblocks WP4.3, WP7, WP8 and WP21; **5b** extras (5.6–5.8), which unblock WP4.5–4.6.
<!-- schedule:wp5 -->
**Schedule items** (`tools/plan/schedule.yaml`): WP5a after WP0, WP1; WP5b after WP5a; WP5e after UPDATE1; WP5d after WP4c; WP5f after UPDATE1; WP5g after GAMES; WP5h after GAMES.
<!-- /schedule:wp5 -->
- [x] 5.1 Stage interface (`packages/stage`), so the runtime and story API never touch Babylon.js directly. (C)
- [x] 5.2 Scene with backdrops (ground types, sky, lighting, fog) matching Alice's starting templates; these are Backstage's **Backdrops** section. (C)
- [x] 5.3 Model placement, transforms, joints, opacity and paint; vehicles (parenting). (C)
- [x] 5.4 Camera, camera markers and camera moves; picking for mouse-click events. (C)
- [x] 5.5 Live mode (real time) and **fixed-time-step offscreen mode** for export (WP11). (C)
- [ ] 5.6 WebGPU when available, WebGL2 otherwise; a performance budget per reference device; a quality setting (low/standard). (C) **1 Jan 2027:** iPads, iPhones and Safari on a Mac use WebGL 2 (5.13). Left: the “low” quality tried on slow devices.
- [x] 5.7 Scene picture capture (for the Screening room compare; no picture goes to the Prompter, by the owner's decision of 31 Oct 2026). (C)
- [ ] 5.8 **Character machinery:**
    - navigation meshes built per scene (Babylon.js navigation plugin; check the licence of the Recast/Detour build used);
    - AnimationGroup blending;
    - bone IK and look-at controllers.

    Performance is checked on the reference devices. (C)
- [x] 5.9 **Drag posing (0073):** a hand and foot handle on `EditableStage`, and a drag that turns the arm's or leg's joints by inverse kinematics (`ik.ts`), so the hand or foot follows the pointer; joints still only turn (0051). S3; the Pose panel's side is 7.16 (S5). (C)
- [x] 5.10 **Animals walk round things in their way,** as people do (the owner, 26 Dec 2026), in the first update; and in the bigger release, birds walk on decks, bridges and roofs, and feet don't slide. One rule for every film. S3. (C) **Built 26 to 28 Dec 2026.**
- [ ] 5.11 **Skylines and distant haze** behind a set, from the film quality study ([spikes/27-film-quality](../spikes/27-film-quality/)), in the bigger release. S3, with S4 for the models. Since #1637 the stage doesn't load a model's bump, shine and hollow pictures, to save memory. To draw them, let them back in at `packages/stage/src/babylon/unseen-pictures.ts` first. (C) **1 Jan 2027: moved to the release after 0.2.0,** as it hasn’t been started.
- [x] 5.12 **3D text shows its words, and simple shapes and plain billboards are drawn** (the owner, 30 Dec 2026, from 9.9), in the bigger release. Until now each was a labelled block. The words turn with the object and change with “set value”; the shapes are a box, a ball, a cylinder, a cone, a disc and a ring. S3, with S4 for the set-up and S6 for the import. **After the release:** pictures on billboards, and a thing that rides on part of somebody. (C) **Built 30 Dec 2026** (#1701, #1718, #1734). Solid letters followed on 1 Jan, 8% as thick as they’re tall (#1791, #1795).
- [x] 5.13 **The iPad’s lost graphics** (found on the reference iPad, 1 Jan 2027): on WebGPU the tenth new stage lost its graphics. So every iPad and iPhone draws with WebGL 2 (#1815), as does Safari on a Mac and the Mac app, as a precaution, not tried on a real Mac (#1825). The picture comes back after a loss (#1817), the test page says why it was lost (#1814), and 20 visits between the two views passed on the iPad (#1824). Films made there are 720p until newer iPads are tried (the owner; #1823). (C; U ran the device)
- [ ] 5.14 **Speech bubbles for “say” and “think”** (the owner, 1 Jan 2027), **the first thing built after 0.2.0,** with drawings for the owner before any code. The words stay as captions too, for those who need them. Until then both show as captions, and the Alice report says so. S3, with S2, S5 and S6. (C; U approves the drawings)
- [ ] 5.15 **Waves on open water, and one WebGPU device for every stage,** after 0.2.0. Alice’s ocean floor comes in as flat blue water until then (#1821). S3, with S4. (C)

**Done when:** the reference scenes in `tests/scenes/` render at 30 fps or better on both reference devices at "low", and the offscreen render is deterministic.

### WP6: Runtime (interpreter)
**Objective:** run learners' programs with Alice's semantics, safely and smoothly.
**Depends on:** WP1.4 (go), WP2, WP4.1–4.2 (metadata). It runs against the fake stage until WP5a is ready.
<!-- schedule:wp6 -->
**Schedule items** (`tools/plan/schedule.yaml`): WP6 after WP2, WP4a, WP1.
<!-- /schedule:wp6 -->
- [ ] 6.1 Interpreter in a Web Worker over the AST. A cooperative scheduler covers do in order, do together, each in together, count, while, for each and if, plus locals, parameters and return values. (C)
- [x] 6.2 **Events:** when the scene starts, mouse click on object or screen, key press, arrow keys, move with arrow keys, timer, proximity, collision and camera view (decision 0051); event handlers with parameters. (C)
- [ ] 6.3 **Safety:** an infinite-loop guard, a recursion limit and a time-slice budget. The stop button always works. Errors are explained in plain words, with the block highlighted. (C)
- [ ] 6.4 Rehearse controls: play, pause, restart, speed, fast-forward to a block, disable a block. (C)
- [x] 6.5 Deterministic mode for export and tests (seeded random, fixed time step). (C)

**Done when:** the semantics test suite passes, including the TR1 evaluation-set programs re-expressed in StoryStage 2 AST.

### WP7: Production stage and Code editor
**Objective:** the second tab: set the scene and code it.
**Depends on:** WP2, WP5, WP6; WP12.1 for the visual design.
<!-- schedule:wp7 -->
**Schedule items** (`tools/plan/schedule.yaml`): WP7c after WP2, WP4a, WP12b; WP7t after WP7, WP7c; WP7 after WP5a, WP6, WP12b, WP4b; WP7p after WP7, WP7c, WP6; WP7v after WP7, WP7c; WP7d after WP5d, WP7; WP7s after WP11s, WP7, WP7c; WP7m after WP7, WP7c; WP7g after WP10e, UPDATE1; WP7h after WP10e; WP7k after WP10e; WP7n after WP10e; WP7i after UPDATE1; WP7w after GAMES; WP7x after GAMES.
<!-- /schedule:wp7 -->
- [x] 7.1 Scene view: the **Backstage** panel with Cast, Props, Set and Backdrops tabs (searchable across all four by class, theme and name; drag onto the stage), add, move, rotate and resize handles, x/y/z entry, joint posing, camera and markers. (C)
- [x] 7.2 Code editor, **option B**: Blockly with typed StoryStage blocks generated from the Story API metadata. One method per tab, procedures and functions, events, the read-only text view beside it, and block highlighting during Rehearse. **New adds a procedure, a function or a listener to the scene (16 Nov); parameters, and adding to a class of the learner's own, are still to come.** (C)
- [x] 7.6 **Option B made Alice-like:**
    - a custom Blockly renderer with text-like statement rows. **Built (16 Nov), keeping Blockly's notch where statements stack (the owner's choice, after Blockly's appearance guide and Blockly Games), with screen 02's colours and Blockly Games' hues as tokens; do in order and do together are labelled boxes.**
    - no loose blocks: a block dropped outside a method goes back where it came from (decision 0064), and no empty slots (default values in every slot);
    - arguments asked for when a block is dropped, as Alice's cascading menus do;
    - "add detail" for optional arguments (duration, animation style, as seen by);
    - switch a statement off and on. **Both are built, in the block's menu, with Ctrl+/ to switch (16 Nov), and "add detail ▾" sits at the end of each row that can take one (17 Nov).**
    - the text view's wording switchable between Python-like and Java-like, following Alice's two formatters. **The text view and both wordings are built (`packages/text-view`, S6); the switch in the Code editor's bar is S5's (16 Nov).**

    (C)
- [x] 7.3 Undo and redo across the scene view and the Code editor, with project history. Project history is the studio's one undo history, shared by the three tabs (owner, 16 Nov). (C)
- [x] 7.4 Rehearse (live play of the current scene) with the controls from WP6.4. **Play and pause, restart, half, normal and double speed, Rehearse to here, Stop, and a switched-off block skipped (17 Nov); the run that reaches a frame marks it Rehearsed.** (C)
- [x] 7.5 Keyboard paths for both views, and accessible names on every control. **Checked 17 Nov: axe finds nothing serious in eleven states of the Production stage at 1366 and 1180; the Blocks editor adds, answers, moves and deletes by keyboard alone, each said aloud, with focus kept.** (C)
- [x] 7.14 **Parameters and a character's own moves (0074):** parameters on a learner's procedures and functions, and procedures and functions on a character's class that every scene can use, in both code editors (S5 and S6, as agreed). The runtime calls a class's procedures and functions with their arguments (S2, with 6.1). Class properties and `.a3c` export are for the next version. (C)
- [x] 7.15 **Copy and paste of blocks (0075)** in both code editors, before the editor study (19.5). S5. **In Blocks (#611, 21 Nov) and in Tiles.** (C)
- [x] 7.16 **The Pose panel's drag (0073):** the hand and foot handles of 5.9 in the scene view's Pose panel; one drag is one undo step. S5. **Built (26 Nov, this PR): Pose on the stage, a drag as one step, Esc, a tap choosing the joint, and Hands and feet by keys.** (C)
- [x] 7.17 **Sound in the studio (0076):** Done 29 Nov, with the shelf looked at with its 211 sounds (#828).
    - **the Sound view:** a scene's music on a timeline: where it starts, its trim, fades, loop and volume, on the Music track; a clip can carry on over a scene cut until another starts (S5). **Built (25 Nov): the volumes (#686), the timeline with Add music… and the cue controls (#688), and dragging on it (#692); the timing from Rehearse (#713, #714, #727); and Rehearse playing the music and sounds (28 Nov, on S3's #728), with the music quieter under speech (28 Nov, on S2's #731 and S3's #740); the playhead following Rehearse (29 Nov).**
    - **the trim dialog on import:** a waveform with start and end handles, set once (S5). **Built (23 Nov), with Sounds in this film to reach it; where the sound came from, asked in it and changed from Sounds in this film (29 Nov, on S4's #751);**
    - **`playAudio`'s choice of sound:** in Blocks (S5), and in Tiles (S6). **Built in both (24 Nov): the studio gives both editors and the shared cascade the film's imported sounds by name; in Blocks a sound is a chip with ▾.**
- [x] 7.18 **Values a learner can work out (the owner's choice of 2 Dec 2026, on S6's cards, from D's use case 9 "A scene that answers back"):** before the pilot, in both code editors. Without them, the curriculum mapping's Strong ratings for working with variables (EN-CO-KS2-2; Scotland TCH 2-14a, 2-15a) would fall to Partial.
    - **Maths and tests, as Alice offers them:** a number value's menu has + − × ÷ and remainder, and a true-or-false value's menu has = ≠ < ≤ > ≥, and, or and not, each then asking for its sides as a dropped block asks for its values. The program, the runtime and the text view already have them (spec 01). S6: the shared menus (`cascadeFor`, `emptySlots`) and Tiles; S5: Blocks.
    - **A scene variable:** "Add a scene variable…" (a name, what it holds, its starting value), kept between runs of a listener; any method or listener reads it and sets it. The program and the runtime already have fields with a starting value (`FieldDecl.initial`). S6: the shared edits and menus; S5: the button and dialog in the studio. **Built (2 Dec): the shared edits (S6, #912), and in the studio New's Scene variable… with its dialog and a Scene variables menu beside New for Change what it starts as, Rename and Remove (S5), in D's words.**
    - **A random whole number:** "random whole number from {a} to {b}", both ends included, from the run's seed (Story API 0.13.0, S6).
    - **Done 2 Dec, in both code editors:** maths and tests in a value's menu (#910, #913, with S5's Blocks side), scene variables (#912, and S5's Scene variable… dialog and menu in #916), and the random whole number (#908). Use case 9 no longer waits on them (#918).

    (C)

- [x] 7.19 **Dragging while a film plays** (the owner, 25 Dec 2026; [0051](decisions/0051-joints-and-optional-events.md), changed), **in the bigger release after the first update** (0105): in an interactive film the viewer can move the objects its maker chooses, by mouse, by touch and **by keyboard**, as Alice's `addDefaultModelManipulation` lets them. The design comes first, agreed by S3, S5, S6, S2 and S7: a sign of what can be moved, not by colour alone; no clash with clicks, Look around, the scene view's handles or Rehearse's controls; what the Alice import does; and what stays safe and easy to undo. It's [spec 23](spec/23-dragging-in-play.md), with "when {this} is dropped on {that}" (the owner, 26 Dec 2026). S3 leads (the stage), with S6 (the Story API and Tiles), S5 (Blocks and the screen), S2 (playing), S4 (the format), S7 (the Prompter) and D (the words, a class activity). (C) **Built 28 to 30 Dec 2026** (#1537, #1549, #1554, #1564, #1575).
- [x] 7.20 **An old problem in a film doesn't stop it being changed** (S1, 25 Dec 2026, on S6's finds from 20 Alice worlds; issues [1394](https://github.com/storystage/storystage2/issues/1394) and [1385](https://github.com/storystage/storystage2/issues/1385)), **in the first update after this release.** An edit is refused only for a problem it adds, so a film with a block that doesn't fit can be mended a block at a time (S2, `validateEdited`). When a change is still refused, the screen says so (S5, words by D), and the message where Blocks can't show a part stops saying that no code can be changed. One fault while drawing no longer blanks a whole stage: a boundary goes round each of the three (S5). And the start of the code stays clear of Blocks' palette after a tablet is turned upright and back (S5, tried on a real tablet). Done on 27 Dec 2026 (#1405, #1423, #1426). Still to try on a real tablet: turned upright and back. (C)
- [x] 7.21 **Blocks can use a marker** (S1, 25 Dec 2026, on S6's finds; issue [1393](https://github.com/storystage/storystage2/issues/1393)), **in the first update after this release.** Markers have been in the scene view since 5.4, but no block can move to one or face it, though spec 02 says so. Each marker becomes a field of the scene, of type `Marker`: S4's format check comes first, then S5 (the studio), S6 (the blocks' menus and the Alice import) and S7 (the Prompter) side by side, with the guide by D. With it come two things the owner asked for on 26 Dec 2026, both S5's: **Put on the ground** for a marker, in one press, and **renaming a marker**. What learners and teachers need to use markers is 16.13. Done on 27 Dec 2026 (#1401, #1407, #1409, #1427); the guide’s words are D’s #1465. (C)
- [x] 7.22 **"Made with AI" is saved with the film** (the owner, 26 Dec 2026), in the bigger release: every block and tile that the Prompter made carries the AI mark, kept in the file, with a small pencil once a learner changes it, in Blocks and in Tiles. S6 leads, with S5, S7, S4 (a format step, after dragging's) and D. (C) **Built 28 to 29 Dec 2026** (#1534, #1556, #1589, #1590, #1645).
- [x] 7.23 **The rest of the finished work, in the first update** (0105): small, distant and level things are easy to move (S3), Backstage's skies and a look's own picture (S5), Blocks' list rolls up (S5), clearer words when the window is too small (S5, D), and finished scenes aren't offered a fresh set-up (S5). In the bigger release: a marker behind something can be chosen, and blocks show without scrolling on more screens. (C) **The last two were built 28 and 30 Dec 2026** (#1507, #1651).
- [ ] 7.24 **Methods that can be locked** (the owner, 29 Dec 2026; [0108](decisions/0108-more-starters-and-locked-methods.md)), after the bigger release, in the first one with room (1.1 as things stand), without holding it up: a locked method shows in Blocks and Tiles with a padlock, in words as well as a picture, and with its notes. It can be read, and followed in Rehearse, but not changed until it's unlocked. **Anybody can lock and unlock one,** learners included, as one undo step each, and **Make my own copy** keeps the original beside an open one. **The design comes first,** agreed by S2, S4, S5, S6, S7 and D:
    - a mark on a `method`, on the pattern of "made with AI" (spec 01, 4.7), with a new format version;
    - what refuses a change, so that both editors, the Prompter, undo and paste all keep to it;
    - what the Prompter does with a locked method: it never unlocks one by itself;
    - whether calls move to the learner's copy, or stay with the locked one;
    - how it reads by keyboard and screen reader.
- [ ] 7.25 **Friendly names first, then the coding word** (the owner, 1 Jan 2027): “Action (procedure)…” and “Question (function)…” on the **+ New** menu in 0.2.0 (#1818), with **New film or experience** (#1811). Everywhere else that learners first meet them comes in the release after it, once the owner has seen the list of old and new words. S5 and D. (C; U approves)

    S6 leads. (C)

**Done when:** milestone M2's gate passes, with a manual test script for M2 in `docs/test/`.

### WP7c: Alice-style tile editor (option C) and the editor switch
**Objective:** a second, complete code editor that rebuilds the behaviour of Alice 3's tile editor in React, so the first release can compare it with option B in real classrooms.
**Depends on:** WP0.8 (editor contract), WP2, WP4.1–4.2, WP12.2–12.3. Runs in its own lane from about week 5. The switch and parity tests (7.11–7.13) need WP7 and 7.7–7.10.
- [x] 7.7 **Tiles:** statement rows that read like code; do in order and do together containers; drag from the method panel; drop targets that refuse the wrong type; arguments asked for on drop through cascading menus; "add detail"; switch a statement off; one method per tab; procedures and functions; events. Everything listed in WP4 and WP8 that option B offers. Built in `packages/tiles` and the shared model (#167 to #344, spec 14 section 3); the object picker's pictures came on 4 Dec 2026, in the studio's "Blocks for", which serves both editors (spec 14 3a.1). (C)
- [ ] 7.8 **Accessibility from the start:** full keyboard editing (move between tiles, insert, change arguments, move statements), screen-reader names and announcements, focus that is always visible, and touch targets for iPad. Checked with axe and a manual screen-reader pass. **Built, and axe-clean at the three sizes; the manual screen-reader pass is still to do, with `docs/test/editors-screen-reader.md`.** (C)
- [x] 7.9 Highlighting during Rehearse, error highlighting, and the Prompter's highlighting, all through the editor contract. Built with the error's words beside its statement (#193, #233). (C)
- [ ] 7.10 Performance: large programs (500 statements) stay responsive on the reference Chromebook. **In Edge on the PC, every keystroke or drop is drawn within 100 ms (#193), timed in CI; the run on the reference Chromebook waits for the device. With the CPU slowed fourfold as a stand-in, a value's change, a move, a drop and a new block took 110–480 ms, and 96–312 ms after S6's first changes; the rest is mostly the shared AST's whole-program work (spec 14, 3h.3).** (C)
- [x] 7.11 **The switch:** a control in the Code editor to swap between "Blocks" (option B) and "Tiles" (option C) at any time. The program, undo history and selection are kept. The teacher sets the default per class through policy (`editor.default`), and can lock it (`editor.locked`). Each editor has its own name and look, so learners and teachers know which one they're using. (C)
- [x] 7.12 **Parity tests through the interfaces:** Playwright drives each editor's own interface, by pointer and by keyboard, through the same set of tasks, and the resulting programs must be identical. A round trip checks that every kind of node made in one editor renders and can be edited in the other. Every block in the Story API exists in both. (Scripted edit operations alone would pass by construction, so they don't count.) (C) **The tests run on every pull request (17 Nov, spec 14 §5); 7.12 is done when the differences and gaps they found are fixed (`docs/lanes.md`).** Done 17 Nov: every way of every task passes, with nothing marked or skipped.
- [x] 7.13 **Study build:** an opt-in study mode, switched on by the teacher through policy (`study.enabled`). It keeps a pseudonymous log on the device, under a random id per session and with no device identifier, (which editor, switches, time per study task, errors, undos, help requests; no names, program content, camera or voice), shows three to five built-in study tasks, and asks two short questions after each task. The teacher exports the logs as a file. Nothing is sent automatically. (C)

**Done when:** both editors pass the same M2 and M4 gate tests and the parity suite, both pass the keyboard and screen-reader checks, and switching mid-task loses nothing.

### WP8: Productions and the `.storystage` file
**Objective:** several scenes in one production, played in the storyboard's order.
**Depends on:** WP2 for the spec and data model (8.1), which unblocks WP10; WP5a, WP6 and the threat model (0.9) for scenes, playback and file handling (8.2–8.5); 24.2 for where saved work lives.
<!-- schedule:wp8 -->
**Schedule items** (`tools/plan/schedule.yaml`): WP8f after WP2; WP8g after UPDATE1; WP8 after WP8f, WP5a, WP6, WP0s.
<!-- /schedule:wp8 -->
- [x] 8.1 Spec `docs/spec/03-production-format.md`:
    - zip layout: `manifest.json`, `program.json`, `scenes/*.json`, `storyboard.json`, `script.fountain`, `frames/*.json`, `audio/` and `models/` (class-imported models, decision 0049);
    - versioning;
    - what is never stored (keys, Prompter conversations).

    (C)
- [x] 8.2 Scenes as separate types, each with its own backdrop, cast, camera, markers and script method. Add, duplicate, rename, reorder and delete scenes. Load only the active scene, preloading the next. (C)
- [x] 8.3 Running order with transitions (cut, fade to black, crossfade) and the go to scene block for branching stories. (C)
- [x] 8.4 Local save and open (File System Access API in Chromium, Tauri file dialogs, download/upload fallback in Safari), autosave and backups, in the place decided in 24.2. **Import hardening** (from 0.9): normalise paths and reject `..` and absolute entries; cap file, entry and texture sizes; validate against the schema before loading. **Browser version:** a note, the first time a folder opens, that films are kept in this browser on this device, with Save a copy to keep one elsewhere (07-ux §9.2; the owner decided on 8 Nov 2026 that no download prompt at the end of a session is needed), and a request for persistent storage, because browsers can clear site data under storage pressure and Safari after a period without use. (C)
- [ ] 8.5 Optional Google Drive and OneDrive save and open, behind a setting that is off by default. Use the narrowest scopes (Drive `drive.file`). (C; U registers the apps in WP15) **Not in the first release (0065):** on the roadmap (section 6b).
- [x] 8.6 **A film whose record can’t be read is still listed** (issue 1496; found by S8, 27 Dec 2026), in the bigger release. My films shows it as damaged and offers its earlier versions, the bin counts it, and Collect says how many films it couldn’t read. A first save that never finished stays unlisted, as there never was a film. S5 (My films), D (words) and S8 (reading the versions without the record). (C) **Built 28 to 29 Dec 2026** (#1515, #1519, #1548, #1593, #1596).

**Done when:** a three-scene production saves, reopens identically (round-trip test) and plays through with each transition type.

### WP9: Alice world import (`.a3p` and `.a3w`)
**Objective:** open existing Alice worlds as one-scene productions, so Alice's lessons and teachers still have a route in.
**Depends on:** WP0 and the threat model (0.9) for the reader (9.1); WP2, WP4.1–4.2 and WP3.4 for the mapping (9.2, 9.3).
<!-- schedule:wp9 -->
**Schedule items** (`tools/plan/schedule.yaml`): WP9a after WP0, WP0s; WP9b after WP9a, WP2, WP4a, WP3c; WP9c after WP9b, WP3i; WP9d after WP9c; WP9e after UPDATE1; WP9f after UPDATE1; WP9g after UPDATE1; WP9h after GAMES.
<!-- /schedule:wp9 -->
- [x] 9.1 Read `.a3p` (zip, `programType.xml`, `type.xml`, `resources.xml`, `version.txt`; XML encoded UTF-8 before 3.7, UTF-16 from 3.7), with the same import hardening as 8.4. (C)
- [x] 9.2 Map Alice types, fields, methods, statements and events onto the StoryStage 2 AST. Map Alice gallery fields onto the converted models in Backstage. Report anything that can't be mapped (for example Sims models) in plain words. (C)
- [x] 9.3 Imported worlds are marked "imported", so the teacher's switch can relax the storyboard rule for them (WP10.8). (C)
- [x] 9.4 **Open Alice Player exports (`.a3w`)** (the owner, 24 Dec 2026; [0095](decisions/0095-alice-player-exports.md)): read the Tweedle code and `manifest.json`, map them as 9.2 does, and bring in the world's own glTF models and sounds through the import's checks, with their licences and credits. S6 led, with S4 for the models and S5 for the picker and report. The release candidate doesn't wait for it. (C) Done 24 Dec: the models (#1264), the import (#1270) and the screens (#1272). A real world hasn't been timed on the Chromebook yet.
- [x] 9.5 **Sims 2 objects become Backstage's closest models** (the owner, 24 Dec 2026; [0095](decisions/0095-alice-player-exports.md), point 3): from the owner's approved table, in `.a3w` and `.a3p` worlds alike, at the size they had in Alice, with a labelled stand-in where nothing is close. People go by age, sex and nearest skin tone. Electronic Arts' files are never unpacked, and the report names every swap. This replaces the refusal. S6 leads, with S5 for the report; new matches join the table as 3.13 delivers them. (C) Done 24 Dec: the swap (#1273), the report's list of swaps (#1281) and children in costume (#1283).
- [x] 9.6 **The import report names a loop that never ends** (S1, 25 Dec 2026, on one of S6's 20 worlds): a loop with nothing in it that takes time stops the film with a message in Rehearse, and the report should say so when the world is opened. S6, in the first update after this release. Done on 27 Dec 2026 (#1404). (C)
- [x] 9.7 **An imported Alice world keeps its ground, sky, lights and sizes** (S6's review, 27 Dec 2026), in the first update: all 30 of Alice's grounds, and exact skies, lights and fog where Backstage has them. S6; S3 reads the test that ties them to the stage's. Done on 27 Dec 2026 (#1459). (C)
- [x] 9.8 **An interrupted import keeps its answers,** and **the loop warning offers to add a short wait,** in the bigger release. S6 and S5, words by D: it must not say that the world is fixed. (C) **Built 29 Dec 2026** (#1626, #1627, #1628).
- [ ] 9.9 **A test with many real Alice worlds** (the owner, 30 Dec 2026), before the bigger release: about 20 or more interactive worlds, imported, played, changed and saved, until new worlds show no new kind of gap. S6 leads. The small mends go in the bigger release, and the larger ones are the owner’s to choose. The worlds have no licence, so they stay on one computer, and nothing in this repository names one or its maker. It’s run again on the frozen day. (C; U chooses the files) **31 Dec 2026 and 1 Jan 2027:** run over more than 70 worlds, and the mends are in (9.10). Left: once more on the frozen day, 6 January.
- [x] 9.10 **Films from Alice look and move as they did in Alice** (the owner’s choices of 30 Dec 2026 to 1 Jan 2027; [0109](decisions/0109-moved-joints-and-clear-grounds.md)), in 0.2.0: poses, joints that start or move out of their place, see-through grounds, pictures, mixed colours, Alice’s Room, solid letters, a blue sea, and a set-up that takes no time. A move follows its own turn in every film (#1767). The report can be saved as a text file. S6, with S3, S4 and S5. (C; U chose) **Built 30 Dec 2026 to 1 Jan 2027** (#1723 to #1822).
- [ ] 9.11 **The last gaps in films from Alice** (the owner, 2 Jan 2027: "any remaining Alice backwards compatibility"; 0111), in 0.3. S6 writes the list first, from the test of 79 worlds (9.9) and from what the Story API leaves out (`dropped.ts`), and the owner sees it. Known already: speech bubbles (5.14), the blocks of 4.18, the wrist and hand as two joints, turning two ways at once, a model stretched one way, a camera riding on a head, pictures on the ground, and the "goes behind" events. Two things stay out: The Sims 2's own models (EA's) and Alice's cola bottle. S6, with S2, S3, S4 and S5. (C; U chooses)

**Done when:** Alice's 34 starter projects import with no errors, or with every gap reported. For 9.4: the same projects, exported from Alice as `.a3w`, import the same way with their models. For 9.5: the ten starters with Sims 2 models open too, with every swap in the report and nothing of Electronic Arts' in the film. (The owner dropped the TR1 evaluation worlds on 9 Nov 2026: no Alice copies of them exist, they are four small worlds the starters already cover, and the evaluation set is now StoryStage 2 productions in `docs/eval/productions/`.)

### WP10: Storyboard
**Objective:** the first tab: plan the film, write the script and draw the frames.
**Depends on:** WP0 and WP3.3 for the sketch tool (10.5), re-run as models arrive (the in-app version is built with 3.11); WP8.1 (data model), WP12.2–12.3 and 10.5 for the Storyboard itself (10.1–10.4, 10.6, 10.7); WP7 and WP8 for the links to code and the storyboard rule (10.8); WP3.11 (import), WP5 and WP8 for Backstage from the Storyboard and setting the stage (10.9, 10.10).
<!-- schedule:wp10 -->
**Schedule items** (`tools/plan/schedule.yaml`): WP10s after WP0, WP3a; WP10h after WP5e; WP10a after WP8f, WP12b, WP10s; WP10b after WP10a, WP7, WP8; WP10c after WP10a, WP3i, WP8, WP5b; WP10d after WP10b, WP11e; WP10e after WP10d, WP7t, WP8; WP10f after WP10e; WP10g after WP27d; WP10i after WP5e.
<!-- /schedule:wp10 -->
- [x] 10.1 Script header: title, **logline** (one sentence) and **synopsis** (a short paragraph). Both are required before scenes can be added. (C)
- [x] 10.2 Arc templates: free, 3-part (beginning, middle, end) and 5-part (setup, conflict, challenge, climax, resolution). The template format allows curriculum templates later (WP16). (C)
- [x] 10.3 Scene cards: heading (place and time), cast, arc part and transition. Cards are reordered by drag and by keyboard. (C)
- [x] 10.4 **Script against scenes:** a script pane beside the boards. Action and dialogue lines sit under each scene heading, and dialogue carries the character's name. Each line can be pinned to a frame. Fountain import and export, with size limits. (C)
- [x] 10.5 **Sketch library:** `tools/make-sketches` renders every shipped model as a black outline on white in four facings (front, three-quarter, side, back) and, for characters, two or three standard poses, grouped in the same Cast, Props, Set and Backdrops sections as Backstage, with backdrop sketches and a small hand-made set of storyboard marks (speech bubble, movement arrow, camera arrow, text). Each sketch carries the model's Backstage id. Include a manual touch-up list for unreadable sketches. The same renderer (a CPU line renderer in TypeScript: outline and edge lines, no colour; it replaced Babylon offscreen by the owner's decision of 25 Oct 2026, `docs/spec/17-backstage.md` section 7) is packaged to run in the app, so models imported through 3.11 get sketches too. Outside drawings are not imported (decided); a missing item comes in as a model through Backstage (10.9) or as a stand-in. (C)
- [x] 10.6 **Frame canvas:** drag sketches onto a frame; move, scale, flip, layer and delete; caption, **shot type** (WP4.10) and rough length in seconds; 3–9 frames per scene suggested. (C)
- [x] 10.7 Storyboard PDF print for display and marking. (C)
- [x] 10.9 **Backstage from the Storyboard:** the sketch library has an "Open Backstage" side panel with the same four sections and search across the whole catalogue (shipped and the class's). Choosing a model adds it to the scene's cast list and its sketches to the library. "Can't find it?" leads to import (3.11) when `backstage.import` allows; otherwise to a **stand-in**: a labelled outline (for example "dragon") that can go on frames and on the stage, keeps its name in code so the real model can replace it without changing any blocks, and is listed for the teacher in the class's Backstage (24.4). (C)
- [x] 10.10 **Set the stage from the storyboard:** the first time a scene is opened in the Production stage, offer "Set up this scene from your storyboard?", listing the cast, props, set and backdrop it found, with **Place everything**, **Choose what to place** and **Not now** (a "Set up from storyboard" button stays in the toolbar).
    - **Placement:** each sketch on the scene's first frame becomes its model; left-to-right position and size on the frame become position and depth on the stage relative to the camera; a flipped sketch sets the facing; cast who appear only in later frames are placed just off stage, ready to enter; stand-ins are placed as outlines.
    - **Backdrop and camera:** from the backdrop sketch, or else the scene heading (for example "Forest, night" gives a forest ground and a night sky); the camera matches the first frame's shot type.
    - **Rules:** deterministic, so it needs no Prompter and works in the browser version; one undo; it sets up the scene, not code; when the storyboard later gains new cast, offer to add them. With the Prompter on, Stage a scene (Build it) can do a richer layout.

    (C)
- [x] 10.8 **The storyboard rule:** a scene's Code editor stays closed until the scene has a heading and at least one frame, and the script has a logline and synopsis. A teacher policy switch relaxes the rule for imported Alice worlds. The rule is explained in plain words when it blocks something. (C)

    Built: the rule and its checklist on the Production stage, and (18 Nov) the teacher's switch for imported Alice worlds.
- [x] 10.11 **Scene lengths, planned and now** (the owner, 24 Dec 2026; [0097](decisions/0097-scene-lengths-and-film-kind.md)): the Storyboard and the Production stage show both figures, such as "planned 3 s, now 7 s", with a button that makes the plan match, and lengths can be changed in either. The film keeps only the learner's plan, and nothing but the learner changes it. S5, with S2. (C)
- [x] 10.12 **Linear film or interactive** (the owner, 24 Dec 2026; [0097](decisions/0097-scene-lengths-and-film-kind.md)): a choice next to the Arc, **Kind of production**. (C)
    - **New films start linear.** Where click events, key events and questions to the viewer would be, the menu says they're for interactive films, with a button to switch (S5, in both editors);
    - **those already made are kept,** but events do nothing in a linear film and questions (once built, 27.6) get an empty answer, and switching to linear warns if a scene can be reached only by a click (S5, S2);
    - **the film's format** records the choice; older films and Alice worlds with any of these blocks open as interactive (S4, S6);
    - **the Prompter** knows which kind the film is (S7);
    - **lessons that use these blocks say to switch first,** in the same release: the class films (S4), the study's task 4 (S5), and the teacher guide and the slides (D, with the words).
- [x] 10.13 **Stories to play, easier to find** (the owner, 25 Dec 2026; [0103](decisions/0103-4k-films-and-stories-to-play.md)): New film offers a blank linear film and a blank interactive one, the second with examples (a choose-your-path story, a click-and-find mystery); the starters' cards say which are interactive, in words; and the Storyboard's Interactive choice names the same examples. S5 builds it, with D's words. In this release, before the Windows installer. (C)
- [x] 10.14 **Choose another model for an object** (the owner, 29 Dec 2026), in the bigger release as long as it doesn't hold up the games. In Objects in this scene, a stand-in or any other object can change its 3D model and keep its name, place, shown size and blocks. For this scene only, as one undo step; the scene's cast and its frames' drawings change with it. Before the learner agrees, it says what will be lost and which blocks the film would stop at. Until now, choosing a model only added a second object, though 10.9 and the teacher guide say a real one can take a stand-in's place. S5, with S4 for `packages/production` and D for the words. (C) **Built 30 Dec 2026** (#1654).
- [x] 10.15 **3D text and 3D shapes in Backstage** (the owner, 30 Dec 2026), in the bigger release, offered in interactive films only: words that stand in the scene, such as a score, a sign or a clue, typed as they’re added and changed on the Production stage; and a box, a ball, a cylinder, a cone, a disc and a ring. They join the scene’s cast as a stand-in does. A linear film keeps any it already has. The Prompter reads a text’s words but doesn’t add text or shapes itself (S7). S5, with S4 for the format, S3 for the drawing (5.12), S6 for the menus, S7 and D for the words. (C) **Built 30 to 31 Dec 2026** (#1720, #1727).
- [x] 10.16 **Pictures on billboards and shapes, and any colour by its code** (the owner, 30 and 31 Dec 2026), in 0.2.0: a learner’s own picture on each side of a billboard, or on a simple shape, as bright as the file or dim at night, with the picture’s source in the credits. A school can switch adding pictures off. The Prompter is told only that a picture is there. S5, with S2, S3, S4, S6, S7 and D. (C) **Built 30 Dec 2026 to 1 Jan 2027** (#1733, #1739, #1750, #1763, #1768, #1803, #1809). A colour picker comes later.

**Done when:** a production can be planned end to end in the Storyboard by keyboard alone, and the M4 manual test passes; a learner can find, import or stand in for a missing character without leaving the Storyboard; and setting the stage from a five-sketch frame places each model on the correct side, facing the right way, with the matching backdrop and shot, in one undo.

### WP11: Screening room and export
**Objective:** the third tab: watch the rough cut and export the finished film.
**Depends on:** WP1.8 (go) for the encoder (11.3, 11.5), tested with synthetic frames first; WP5.5, WP6.5, WP8 and WP12 for the Screening room (11.1, 11.2, 11.4); WP10.8 (frame-to-block links) for the automatic check (11.6).
<!-- schedule:wp11 -->
**Schedule items** (`tools/plan/schedule.yaml`): WP11a after WP1; WP11b after WP8, WP11a, WP12b; WP11c after WP10b, WP11b; WP11s after WP3c, WP8; WP11m after WP11s, WP11b, WP6; WP11d after WP11b, WP8; WP11e after WP11b, WP8; WP11f after WP11b, WP15w; WP11g after WP11f, UPDATE1; WP11h after WP4e, UPDATE1; WP11o after UPDATE1; WP11p after GAMES.
<!-- /schedule:wp11 -->
- [x] 11.1 Rough-cut playback of the whole running order with transitions; jump between scenes; frame strip alongside showing the current frame. (C)
- [x] 11.2 **Compare:** a frame's sketch layout beside a still from the rough cut; notes per scene for retakes. (C)
- [x] 11.3 **Export for distribution:** a frame-by-frame offscreen render at a fixed rate (30 fps, 1280×720 by default), encoded to MP4 with H.264 video and AAC audio. Progress bar and cancel. (C)
- [x] 11.4 Title card from the title and logline. End credits listing the learner's chosen names (optional), music and model credits from the manifest grouped as Cast, Props, Set and Backdrops, and the required notices (for example CMU's acknowledgement for Alice-derived models). Captions file (WebVTT and SRT) from the script's dialogue and say/speak blocks. (C)
- [x] 11.5 Fallback where WebCodecs isn't available, as decided in WP1.8. (C) **After the launch** (the owner's choice of 4 Dec 2026): the launch is iPad only and spike 1.8 found the iPad encodes the film's sound, so this waited for the Chromebook's run; until it's built such a device saves the film silent and says so (#367). **The Chromebook can't encode AAC** (the owner's run, 23 Dec). The owner asked for a plan to ship our own encoder: S1's licence check is `docs/spikes/aac-encoder.md`, and the owner said yes (0094, 23 Dec): S2 builds it for the browser version, and it's released without waiting for an answer on patents. **Built** (S2, 23 Dec; spec 08 section 4): the browser version's own AAC encoder, used only where the browser has none, as a separate, replaceable file with its source published; the apps leave it out. The About line and a still-silent film's words are S5's and D's.
- [x] 11.6 **Automatic check against the storyboard** (from Roblox Studio's automated playtesting; works without the Prompter and without a network):
    - **What it does:** "Check this frame", "Check this scene" and, in the Screening room, "Check the whole production" rehearse the code offscreen in deterministic mode (6.5) and compare what happened with what the storyboard planned.
    - **What it compares**, from scene state rather than pictures: who is on screen at the end of the frame and who should be; left-to-right order and rough position of each character against its sketch; which way each faces; whether the shot type framed its targets; whether each pinned script line was said or spoken; how long the frame lasted against its planned length; and run-time problems (errors, endless loops, characters walking off camera).
    - **The report:** a checklist on the frame card, in plain words: "Owl is on screen", "Owl ends on the left; your sketch has it on the right", "Line 2.3 is never said", "This frame lasts 6 seconds; you planned 3". Each item links to the block and the sketch, and the frame strip shows a tick or a flag.
    - **With the Prompter on:** the learner can ask the Prompter to explain a flag or suggest a fix (Show me how, with a plan, 13.9); without it, the checklist still works.
    - **Before export:** the whole-production check runs before Export for distribution and lists any flags; the learner can export anyway.
    - **For the teacher:** frame status (Planned, Staged, Coded, Rehearsed) gains "Checked", and the checklist is part of the evidence for marking.

    (C)
- [ ] 11.7 **Sound (0076):**
    - **the Backstage sound shelf:** openly licensed effects and music, with their licences and credits (S4, with 3.12). Done 30 Nov: 331 sounds (backstage-assets#42 and #45);
    - **your own sound files:** picked with a plain file input on every host, as model packs and Alice worlds are (S5, with the import button; spec 05 section 6.5, file inputs, sound included: S8's PR), and imported into the film (S4), trimmed once on import in the studio's trim dialog (S5, 7.17); in the DPIA and the licences (D, 17.3);
    - **three tracks,** Speech, Music and Sound FX, each with its own volume;
    - **playing:** `playAudio` in Rehearse and on the stage, and music in Rehearse (S3); the runtime's `playAudio` timing (S2);
    - **the export's mix:** the three tracks, music lowered under speech, and music crossfading at a scene cut (S2; spec 08 section 4).

    (C)
- [x] 11.8 **Credits in the Screening room** (the owner, 24 Dec 2026). A film already credits its models, sounds and voices by itself, but no screen let anyone see those credits or add names, so "Story and code" (11.4) never showed.
    - **Your credits, above and below:** any number of headings, each with its names, to add, reorder and remove (S2);
    - **The mandatory credits between them,** read-only, with a line saying why: the same lines as the export’s, which follow the film (S2);
    - **a reminder always beside the names:** first names only, unless a teacher, parent or carer says full names are fine. It reminds, and blocks nothing (D’s words);
    - **a preview of the roll,** without exporting (S2);
    - **saved in the project file,** so they can be edited at any time and go with the film: a new format version, with today’s names kept as the first heading (S4), and saving and undo in the studio (S5). Nothing fills them in from the class list;
    - the DPIA, the privacy notice and the teacher guide checked for it (D).

    (C) Done 25 Dec: the format (#1288), the panel and the roll (#1284), and the privacy pages and the guide (#1280). Not tried on the Chromebook yet.
- [x] 11.9 **A scene that waits for a click ends at its own length in an exported film** (issue 1293; the owner, 24 Dec 2026; [0097](decisions/0097-scene-lengths-and-film-kind.md)): today a short repeating timer in such a scene stops the export at 10 minutes, with the later scenes missing. The scene ends at its planned length, or when its own blocks finish if that's later. One rule serves the export, the credits' measuring and the check, and the export dialog says so beforehand. S2 builds it and S4 reviews `player.ts`. Before the next release. (C)
- [x] 11.10 **4K films, from the Windows app** (the owner, 25 Dec 2026; [0103](decisions/0103-4k-films-and-stories-to-play.md)): Export film offers 3840 × 2160 beside 720p and 1080p, only in the Windows app and only where the computer can encode it. A film too long for the apps' 512 MB limit is told so before the export starts. Captions, title, credits and film looks are checked at that size. S2 builds it; S1 times it. In this release, before the Windows installer. (C)
- [ ] 11.11 **Films up to 15 minutes, in the Windows app, Chrome and Edge** (the owner, 25 and 26 Dec 2026; [0103](decisions/0103-4k-films-and-stories-to-play.md), point 7), **in the bigger release after the first update** (0105). 4K stays in the Windows app only; Chromebooks have 15 minutes at 720p, and at 1080p only once a real export that long passes on one. Firefox, Safari, Android and the iPad stay at 10 minutes and say so before an export starts; they follow in a later update. The film is written to disk as it's made, not held in memory (S2 leads): in Chrome and Edge, straight into the folder the learner picks. S8 adds the app's part-file, with its own limit, a check for free space, tidying after a crash, and keeping the PC awake; S1 gives its security a second read. S5 moves the save dialog to before the export, in the browser too, and the words are D's. The sound is mixed in pieces, and the device is kept awake while a film is made. Each version is announced only after a real 15-minute export passes on it: at 4K, one to two hours long. (C) **29 Dec 2026:** films are written to the disk as they’re made (#1604). Left: the choice of folder (#1631) and a real 15-minute export. **1 Jan 2027:** the learner chooses where the film goes first (#1631), and the Windows app makes films of up to 15 minutes (#1798), tried on GitHub’s computers, with the window covered and minimised too. Left: a long export on a real PC after the release, and on a Chromebook, which stays at 10 minutes until one passes.
- [x] 11.12 **The automatic check says which frame has two characters overlapping** (the owner, 27 Dec 2026), in the bigger release. S2, on the bodies' rods that S3 builds in `packages/stage` (4.13); it leaves out riders and passengers, and ignores arms, legs and light contact, so a hug isn't noted. (C) **Built 28 Dec 2026** (#1472).
- [x] 11.13 **Better control of sound effects,** from the film quality study (5.11): volume, fades and trimming on the play sound block, and background sounds that loop and drop under speech. In the bigger release. A trimmed sound makes its block shorter, so scene lengths follow it. **The owner's choices for background sounds** (28 Dec 2026): on the Sound view, beside the music; one at a time; and a "Stop here" mark for both background sounds and music. No block for them is planned. S2 leads (the export), with S3 (playing sounds in Rehearse), S6 (both editors), S5, S7 (the Prompter) and S4 (the format). (C) **Built 28 to 30 Dec 2026** (#1543, #1553, #1585, #1587, #1650).
- [x] 11.14 **Full screen in the Android app** (the owner, 27 Dec 2026): the button does nothing there, as the app's web view cancels it. The Screening room fills the window instead (S2), in the first update if it's ready in time; hiding the system's bars is S8's, later. The window fills in 0.1.2 (#1463, #1478); #1491 follows, for a page that’s held up. (C)
- [x] 11.15 **Long games, big worlds and hidden exports keep going,** in 0.2.0: a long game no longer slows down (#1737, #1758), large scenes get ready and play faster (#1751), a big film keeps its opening (#1792, #1793), an export keeps its own film when another is opened (#1753) and goes on while its window is hidden (#1794). S2, with S3, S5 and S8. (C) **Built 30 Dec 2026 to 1 Jan 2027.**
- [ ] 11.16 **Big scenes get ready before Play,** after 0.2.0: later scenes, and Rehearse, can still lose their openings. S2, with S3. (C)

**Done when:** a three-scene production exports to an MP4 that plays in the default player on Windows, macOS, iPad and ChromeOS, with captions and credits; and the automatic check flags each of five planted differences (a missing character, a mirrored position, an unsaid line, a frame twice its planned length, a character off camera) with no false flags on a matching frame.

### WP12: Interface and design system
**Objective:** one designed, accessible interface for all three tabs.
**Depends on:** nothing for the mock-ups (12.1), which start on day one; WP0 and 12.1 for the rest.
<!-- schedule:wp12 -->
**Schedule items** (`tools/plan/schedule.yaml`): WP12a needs nothing first; WP12b after WP0, WP12a; WP12c after WP7, WP10a, WP11b; WP12d after UPDATE1.
<!-- /schedule:wp12 -->
- [x] 12.1 Mock-ups of the three tabs, the Prompter panel, the set-up wizard and the teacher's class set-up, at laptop, Chromebook (1366×768) and iPad sizes. Reviewed against the teacher interviews (16.7) and the first use cases (16.6) before approval. (C drafts; U approves) **Approved by the owner, 25 Oct 2026** ([0044](decisions/0044-mock-ups-approved.md)). Ticked late, on 2 Jan 2027.
- [x] 12.2 Design tokens (colour, type, spacing, sizes for touch and young users), light and dark themes, and an icon set. (C)
- [x] 12.3 Component library on an accessible base (for example React Aria), with each component checked for keyboard access and contrast. (C)
- [x] 12.4 Theatre vocabulary in the UI strings: Backstage (Cast, Props, Set, Backdrops), Rehearse, Storyboard, Production stage, Code editor (Blocks or Tiles), Screening room, Export for distribution, Projection stage. Wording follows StoryStage 1 spec 04 §5. All strings live in translation files. (C)
- [x] 12.5 Automated accessibility checks (axe) in Playwright. (C)
- [x] 12.6 **Learn** (decision 0077, before the release candidate): guided films (Direction A screens 13a–13c), each a short sequence of steps checked against the film's state, with a step card (Check my step, Show me where, Read aloud, Back); first-time tips, each shown once, with Show tips and Read tips aloud; the first four films from the mock-up; no Prompter needed; not offered during a study task. Settings gains **Help and guides**, linking to the teacher guide and the teacher pack (16.9). (C: S5 builds; D writes the steps and tips) Built so far (S5; 07-ux §2.7): Learn's list, the step card, the four films, Show me where, with its ring and its drop target, and the first-time tips with Show tips and Read tips aloud; Read aloud in StoryStage's own voice, with Learn's words recorded ahead (`pnpm learn:voice`; the owner's choices of 30 Nov); and Settings › Help and guides, linking to storystage.org's teacher guide and teacher pack (07-ux §9.6b; 1 Dec). Done 1 Dec; the apps open the two links once S8 allows them (`HELP_PAGES`). A fifth guided film, Make your film interactive, added 25 Dec 2026 (the owner; 0077's amendment).
- [x] 12.7 **Settings in seven tabs** (the owner, 30 Dec 2026), in the bigger release: Class set-up, Checks & updates, Accessibility, Voices, The Prompter, Help & guides, and About ([spec 07](spec/07-ux.md), section 9.3a). S5, with D for the words. (C) **Built 30 Dec 2026** (#1695).

**Done when:** the owner approves the mock-ups, and axe reports no serious issues on any screen.

### WP13: Prompter (port)
**Objective:** the Prompter from StoryStage 1, rebuilt over the StoryStage 2 AST, with the storyboard tools added.
**Depends on:** WP0 for the spec, fake Claude server, system prompt and evaluation set (13.1, 13.7, 13.8), which start early; WP2, WP4.1–4.2 and WP15.2 for the core (13.2–13.6 with the AST tools); WP7, WP10.1–10.6 for the Prompter panel, the storyboard tools and the story coach.
<!-- schedule:wp13 -->
**Schedule items** (`tools/plan/schedule.yaml`): WP13a after WP0; WP13b after WP13a, WP2, WP4a, WP15k; WP13c after WP13b, WP10a, WP7; WP13d after UPDATE1.
<!-- /schedule:wp13 -->
- [x] 13.1 Spec `docs/spec/04-prompter.md`, adapted from StoryStage 1 spec 01. It covers request shape, streaming, strict tools, caching, refusal fallback, error messages and the 25-tool-call limit, with differences listed. (C)
- [x] 13.2 **Transport:** the request body is built in TypeScript without the key. It goes to the native layer through a Tauri command, which **checks it against the policy enforcement point (15.2)**, adds the key and streams events back. Learner text (script, storyboard, captions) goes into the context as clearly delimited data, never as instructions. In the browser version, all Prompter features are switched off. (C)
    - **Built (20 Nov 2026):** the request without the key, with learner text in its own data tags (#133, #158); the Tauri transport (#465) to `prompter_send`, which reads the policy again, checks the request against the gate's pins and caps, and reads the key last (S8's 15.2; the pins #215; wired in #468). The browser version has no Prompter panel.
- [x] 13.3 **Context:**
    - a Story API catalog generated from WP4 metadata;
    - a Backstage catalogue from `backstage.json`, grouped by section;
    - the project as text with node ids;
    - the storyboard and script as text, including which sketches are on which frame;
    - the scene as data. No picture is ever sent (`CLAUDE.md` rule 3; the owner confirmed this on 31 Oct 2026).

    Token budgets as in StoryStage 1. (C)
    - **Built (20 Nov 2026):** the Story API catalog and the shipped Backstage catalogue, by section, in `system` (#93, pinned by `pnpm prompter:pins`); the program as text with node ids, and the storyboard and script with each frame's sketches as `<production_data>` and `<storyboard_data>`, each within its token budget (#212). Nothing sent holds a picture.
- [x] 13.4 **Tools:**
    - the StoryStage 1 tools over the new AST: `add_model`, `set_property`, `insert_statement`, `insert_control`, `declare_procedure` (removed 22 Nov 2026 by spec 04 section 6.9), `add_event_listener`, `explain`, `read_project`;
    - storyboard tools: `stage_scene` (place cast from frames, build backdrop and camera) and `code_frame`;
    - read-only `check_frame` (reads the result of the automatic check, 11.6, and explains it in the learner's words) and `script_check`;
    - `propose_plan` and `revise_plan` for plan before change (13.9).

    Every change goes through WP2 edit operations, and a whole request is one undo step. (C)
    - **Built (20 Nov 2026):** every tool, on the production's undo session, with a whole request one undo step: the runner and the read-only tools, `check_frame` and `script_check` (#161); `add_model` and `set_property` (#239); `stage_scene` and the set-up tools on the production's shared steps (#464, S5's #505); `code_frame` (#477); `propose_plan` and `revise_plan` (#469, #516, #518, #523).
- [x] 13.5 **Modes:** Explain only, Show me how, Build it, and the **story coach**. The coach asks questions about logline, synopsis and scenes, and never writes the learner's story or script lines. (C)
    - **Built (20 Nov 2026):** the modes and the teacher's levels, with Plan only (#133, spec 04 sections 4.1 to 4.3); the story coach's arcs (#483); the panel's logic (#469) and S5's panel (#488). The evaluation set's `story` rows test that the coach writes no story or lines.
- [x] 13.6 Set-up wizard (from StoryStage 1 spec 02): what is sent, cost, the adult-account rule, Console steps, paste and check key, options. A usage meter. Remove key. (C)
    - **Built (20 Nov 2026):** the wizard's logic (#439) and S5's screens 10a to 10d (#530): who it's for, what is sent and its cost, the adult-account tick, the Console steps, Add key through the system dialog, and Remove key. The options are the teacher's level and daily cap in Settings › Class set-up, where S5's usage card shows today's count from S8's `PrompterUsage` (spec 04 section 4.4; the owner's choice of 18 Nov for where Set up… sits).
- [x] 13.7 Fake Claude server and recordings, with the evaluation set re-expressed for StoryStage 2. Add new categories: storyboard, "doesn't write the story", and prompt injection (a script line or a shared production that tells the Prompter to break its rules). Run the set on each model used by the mode routing (24.3). (C)
    - **Built (30 Nov 2026):** the fake Claude server (#95, #158); the evaluation set, now 92 rows in 13 categories, with `storyboard`, `story`, `injection` and `plan` (#95, #153 and later rows); the harness, scorer and live run command (#503, #509). The owner's live runs on Opus 5.5 are kept, from the pilot (#602) and two full runs (#625, #636) to the reruns since; WP13's live bar was met on 22 Nov. **On each routed model:** `--modes` and `--model` (#827) ran the 31 read-only rows on Haiku 5.5 twice (#834 and this item's pull request), and the owner routed Explain and the script check to Haiku on 30 Nov (spec 04 section 1.3). The story coach and the building modes stay on Opus, whose runs cover them.
- [x] 13.8 System prompt for StoryStage 2, carrying over StoryStage 1's audience and safety rules. (C)
- [x] 13.9 **Plan before change** (from Roblox Studio's Planning Mode; used by Show me how and Build it):
    - **What the learner sees:** before anything changes, the Prompter shows a short numbered plan in plain words, made from the frame's sketch, its script lines and its shot type. For example, for frame 2.3: "1. The owl walks to the tree. 2. The owl turns to face the cat. 3. The owl says 'Here is the key.' 4. The cat jumps. 5. Hold for 1 second."
    - **What the learner can do with it:** reorder steps by drag or keyboard, delete a step, change a value (who, where, how long, which line) with the same dropdowns the blocks use, add a step from a short menu, or ask "why this step?". Nothing in the program changes until the learner presses **Build these steps**.
    - **Building:** each step becomes blocks in turn, highlighted as it lands, with the step's words kept as a comment above its blocks; the whole build is one undo step. If a step can't be built (for example, an object not in the cast), the plan says so in plain words before building, not after.
    - **Plan only:** a mode, and a teacher policy key (`prompter.planOnly`), where the Prompter writes and revises the plan but the learner builds every block themselves, ticking steps off as the frame strip checks them (11.6).
    - **Kept with the frame:** the agreed plan is saved with the frame in the storyboard data (not in the program), with a record of the learner's edits, so a teacher can see what the learner changed. Pseudonymous in the study log (7.13).
    - **Plan steps** use a small typed schema (actor, action from the Story API, target, details, linked script line or sketch), so a plan can always be checked against the Story API before it is shown; plans are written by the lower-cost model where 24.3 routing allows.
    - **Tests:** an evaluation category "the build matches the agreed plan", and edits to the plan must be reflected exactly in the built blocks.
    - **Built (20 Nov 2026):** the plan, its edits and its checks (#469, #516, #518, #523); the build held to the agreed step (spec 04, section 6.4); Plan only ticking steps off as the learner builds them (#565, S5's #574); the plan kept with its frame (S4's #517 and #568, outside undo in Plan only, the owner's choice of 20 Nov). Plans stay on the main model, since 24.3 moves only Explain, the story coach and the script check. The evaluation category is in the harness (#503); the owner's live run scores it for WP13's done-when.

    (C)

- [x] 13.10 **The Prompter plans decisions, event values and variables** (the owner's yes, 27 Dec 2026; [spec 04](spec/04-prompter.md)), in the bigger release: an "if" with its "otherwise" steps, "whichever was clicked", and a count or a score kept in a variable, all as steps to read, change and agree. Up to 16 steps in such a plan, 12 in any other. S7 leads, with S5 for the panel, S6 for the words, S4 for the format and D. Showing the score on the screen is 27.8. (C) **Built 28 to 29 Dec 2026** (#1526 to #1555, #1570).
- [x] 13.11 **A plan's settings are checked by the build's own rule** (S7), in the first update: a step with a value the build couldn't use, such as an amount of "score", is refused in the plan, not after the learner has agreed it. Done on 27 Dec 2026 (#1453). (C)

**Done when:** on recorded responses, at least 85% of evaluation checks pass; the owner's live run scores at least 75% with no failures in the refusal, "doesn't write the story" and "build matches the plan" categories; and a learner can edit a plan, build it, and undo the whole build in one step.

### WP14: Speech
**Objective:** voice in and out, on the device.
**Depends on:** WP1.3 (go) for the speech engines (14.1, 14.2), which don't need the Prompter; WP4.3 and the speech engines for the speak line block (14.3); WP13 core only for narration tied to Prompter steps (spec 06, section 3), which isn't the block (8 Nov 2026).
<!-- schedule:wp14 -->
**Schedule items** (`tools/plan/schedule.yaml`): WP14a after WP1; WP14b after WP14a, WP4b.
<!-- /schedule:wp14 -->
- [x] 14.1 whisper.cpp WebAssembly with the tiny model (base optional). The default model is bundled in the apps (decision 0057); the optional, more accurate one downloads on request after consent, with a checksum. Dictation into every text field, with or without the Prompter (decision 0060): a mic beside each field, tap to start and stop; the words go into the field for the learner to edit; audio is discarded after transcription. (C) Done 2 Dec: S7's dictation, whisper worker and bundled model (`@storystage/speech`), S8's checked model loading and download (`speech_model_download`, the `speech-models-v1` release), and the mic beside the logline, synopsis, scene headings, script lines, captions, Prompter requests and inputs; S5's #911 added plan steps' words and #914 Settings › Talk to type's "More accurate" model, downloaded only when asked (the owner's choice of 2 Dec). Still the owner's, by hand: a take with a real microphone (M5's manual script) and the timings on the reference Chromebook and iPad (spec 06 section 1.9).
- [x] 14.2 Speech output with speech synthesis, filtered to voices marked `localService`, preferring en-GB. A narration queue tied to Prompter steps, stop, and captions always shown. (C) Done 1 Dec: S7's voices, sanitiser and `NarrationQueue` (#146); Spoken steps in the Prompter panel (S5; the owner's choice of 1 Dec, the device's own voice; 07-ux §2.4). Settings › Voices › This device's voice chooses it (spec 06 §2.1; S5, 1 Dec).
- [x] 14.3 **Speak line** block: characters speak script dialogue through the same voices, captioned. (C) Done 2 Dec: the speak line (S6's #318), its voices, timing and Kokoro engine (S7's #354, #362; spike #329), bundled in the apps (S8's #426, #433), captioned in Rehearse, the rough cut and the film, and linked to its script line so the check can say "Line 2.3 has changed": built by the Prompter (S7's #907) or from the palette's from the script, said by the line's character (the owner's choices of 2 Dec; S6's #925, #929, S5's #933). Rehearse's captions name the speaker (S5's #909), and the film's credits name the voices (S7's #942, in S2's package; S2 to look after the merge). Still the owner's, by hand: speed and memory on the reference devices (spec 06 section 4.6).
- [ ] 14.4 **Later** (not in the first release): a voice-over recorder per script line, and Rhubarb Lip Sync (MIT) as a desktop sidecar driving the mouth joint. (C)

**Done when:** a spoken request on each reference device is transcribed with no network traffic other than the one-off model download, and narration plays with captions.

### WP15: Desktop and mobile apps, browser version
**Objective:** StoryStage 2 installed on every target, with the key safe and the school lock working.
**Depends on:** WP0.3 for the targets and policy (15.1, 15.3, 15.7); WP1.6 and WP1.7 (go) for the key store and transport (15.2). Signing and store accounts (15.4, 15.5) start early, because purchases and reviews take time; submissions wait for the release candidate.
<!-- schedule:wp15 -->
**Schedule items** (`tools/plan/schedule.yaml`): WP15a after WP0; WP15k after WP15a, WP1, WP0s; WP15w after WP15a; WP15b after WP15a; WP15u after WP15a; WP15d after UPDATE1, WP15b; WP15m after WP15a; WP15c after WP15a, WP3c.
<!-- /schedule:wp15 -->
- [ ] 15.1 Tauri 2 targets: Windows, macOS, iOS and Android, from `apps/desktop`. (C)
- [ ] 15.2 **Key store, Claude transport and the policy enforcement point, in Rust:**
    - storage in Windows Credential Manager, macOS and iOS Keychain, or Android Keystore;
    - **every request is checked against an allowlist** before the key is added: the models allowed for each Prompter mode, an output-token ceiling, the hash of the pinned system prompt, the hashes of the tool schemas, and per-minute and per-day caps (24.5). Anything else is refused with a coded error. Only the Prompter's window may call the command (Tauri capabilities); a strict content security policy; no remote content in the webview;
    - streaming HTTPS to the Anthropic Messages API, with exponential backoff and jitter, at most two retries, and a class-friendly "the Prompter is busy, carry on and try again shortly" message on rate limits or overload;
    - one error code per cause (offline, revoked key, rate-limited, overloaded, refused by policy, refused by the allowlist), specified in `05-keys-privacy-switches.md`;
    - nothing key-related is exposed to the webview;
    - the key is scrubbed from logs and diagnostic bundles;
    - sidecars (FFmpeg, Rhubarb) receive arguments as arrays, never as shell strings.

    Built: the key store, the gate and the transport (#106, #108 to #111), the real pins (#215), and the leak scan on every desktop build. Still open: the sidecars and the diagnostic bundle's scrub, as neither exists yet. (C)
- [x] 15.3 **Policy and the school lock** (from StoryStage 1 spec 02 §4):
    - a policy file on desktop;
    - managed app configuration on iPad and Android, so schools set it through their device management;
    - keys `prompter.enabled`, `prompter.explainOnly`, `prompter.voiceInput`, `speech.dictation` (decision 0060), `storyboard.allowImportedWithoutStoryboard`, `editor.default`, `editor.locked`, `study.enabled`, `prompter.dailyCap`, `prompter.capAction`, `prompter.planOnly`, `backstage.import`, `backstage.search`, `update.channel` and `update.pin`;
    - a malformed policy means the Prompter is off.

    Built: the policy crate (#87) with every key above, the desktop file, and managed configuration on iPad and Android (#98 to #103). The owner's real push through managed Google Play and iPad device management is a device check (spec 05). (C)
- [ ] 15.4 Code signing: Windows (certificate), by the public launch on 18 Dec 2026. The Mac app has its own item, 15.12 (0106). (C sets up CI; U buys certificate) **Route (0085, 4 Dec 2026):** Azure Artifact Signing in Sensonido Limited's name; the owner signs up (a paid Azure subscription, a mailbox on the company's domain; the organisation check takes 1–30 business days), and S8 signs the MSI, the NSIS installer and their executables in CI, as "Sensonido Limited".
- [ ] 15.5 Apple developer account and App Store listing (iPad; the Mac app is a download, 15.12); Google Play listing with managed Play for schools. Live by the public launch on 18 Dec 2026, allowing for store review. (U; C prepares listings and privacy labels) **Drafted** (4 Dec 2026): `docs/store-listings.md`, listed under Education (the owner's choice), with the app changes the stores' rules need first.
- [x] 15.6 **Browser version:** the same `apps/studio` build, hosted as static files at `app.storystage.org` (decision 0046), with the Prompter, key and speech-input features hidden. No server code. Built: the `browser` workflow's zip and its `.htaccess` (#427); waits for the owner to upload it. Live for the public launch on 18 Dec 2026 (0080). **Done 17 Dec 2026:** app.storystage.org is open to everyone, with no demo password (#1133; 0084 point 4), and on main 61f0429f from 18 Dec. (C; U hosts)
- [ ] 15.7 **Updates and rollback:** a pilot channel and a stable channel, chosen by policy (`update.channel`), with version pinning (`update.pin`) so a school can hold a version through a term; staged rollout; desktop auto-update only within the chosen channel; version shown in About. A rollback drill: push a broken build to the pilot channel and roll it back. Built: channels, pins, staged rollout, rollback and the `Release` and `Channel` workflows (#88, #98 to #103); the drill waits for the owner's updater key (0047). (C)
- [x] 15.8 **The Android app as a Play app bundle, with the Backstage in an install-time asset pack** (decision 0062, update of 23 Nov 2026): Play allows 500 MB for an app bundle's base module and 100 MB for a plain APK, and the Backstage alone is 346 MB compressed. An install-time pack is installed with the app, so it still works offline from the first launch. The app finds the Backstage in the pack. CI builds the bundle, and checks each part against Play's limits. S8. (C) **Done 28 Nov (#693, #723): the Backstage is read in place from the pack on an emulator, and the release bundle is 117.4 MB to download for the base module, 231.0 MB for the pack, 348.4 MB together.**
- [ ] 15.9 **The Microsoft Store** (decision 0085), in January 2027, after the launch and before the pilot: a Microsoft-signed MSIX build with Store updates and its own updater off (S8, with Microsoft's `winapp` packaging step); the free company account from storedeveloper.microsoft.com (U); the listing, under Education and UK only, with the IARC rating, the privacy policy URL and the generative-AI declaration (D, in `docs/store-listings.md`). Check first that schools can find a UK-only listing in Intune, and that an MSIX build reads the school lock's policy. (C; U opens the account)
- [x] 15.10 **Updates people choose, in the Windows app** (the owner, 26 Dec 2026, through S8), **before the public Windows installer.** The app updates itself silently today (spec 05, 4.1). The owner's decision: people can check for updates and approve them in the app, so nobody gets one without being asked. The screens, the words, whether there's an automatic choice, and what a school's held version or a withdrawn build shows are the owner's to choose, from S8's proposal. The school lock still comes first, and no lesson is interrupted. S8 leads (the app's commands, spec 05 and the host contract, whose design S1 reads first), with S5 (Settings and the notice) and D (the words, the website and the privacy page). A signed copy updates itself for real before it ships. (C) Done 27 Dec: on GitHub’s Windows computers the public 0.1.1 updated itself to the public 0.1.2, with its films kept.
- [ ] 15.11 **Smaller Windows updates** (S8's option A, 27 Dec 2026): an update that changes only the app sends a small installer, not the whole 600 MB, and only when the Backstage on the computer matches exactly. S8, tried on a real update first. (C) **30 Dec 2026: the app’s half is built** (#1682) and goes in the bigger release. The small installer itself comes after it, and the full installer then also takes away files that a new version has dropped. No small update is public until the app has taken and installed a real one.
- [ ] 15.12 **The Mac app** ([0106](decisions/0106-mac-app.md); the owner, 27 Dec 2026): one universal app for Apple silicon and Intel. A test copy, signed ad hoc, goes to the owner's volunteer tester first. The website offers the app once it's signed with a Developer ID and checked by Apple, and it has passed: films with their sound, Talk to type, the key kept through an update, Cmd+Q, the oldest macOS it's offered for, and both kinds of processor, by hand on the owner's two Macs too. It isn't in 0.1.2. S8, with D's words. (C+U)
- [ ] 15.13 **The school’s MSI never shares a person’s own copy’s folder** (found by S8, 27 Dec 2026), in the next Windows installer. Put on by hand from an account that has, or had, the setup .exe’s copy, the MSI goes into that copy’s folder, so removing one removes both, or nobody else can open it. 0.1.1 and 0.1.2 do the same; films aren’t touched, and the IT page gives the safe way (a management tool) and how to put it right. Tested in S8’s six ways, and from both versions. (C)

**Done when:** signed builds install on each target, the key survives restart, with the policy lock set the Prompter can't be switched on, a request with an unlisted model or system prompt is refused, 30 simulated clients hitting rate limits back off without a retry storm, and the rollback drill passes.

### WP16: UK curriculum mapping
**Objective:** find every touch point with the curricula of all four UK nations, and turn them into arc templates and classroom use cases.
**Depends on:** nothing; runs from the start.
<!-- schedule:wp16 -->
**Schedule items** (`tools/plan/schedule.yaml`): WP16a needs nothing first; WP16b after WP16a; WP16c after WP16b; WP16d after WP16b, WP11b; WP16f after WP16b, WP11b; WP16e needs nothing first; WP16g after WP16c; WP16h after WP16d, WP16f, WP10e; WP16k after WP7k; WP16n after UPDATE1; WP16p after GAMES, WP16n, WP3t; WP16q after GAMES, WP27y, WP3t; WP16r after WP16n.
<!-- /schedule:wp16 -->
- [x] 16.1 **England:** the national curriculum programmes of study for computing (KS1–KS3), English (writing narrative, drafting, spoken language and drama, KS1–KS3), art and design, and other subjects where storytelling or modelling fits (for example history and science explanations). (C)
- [x] 16.2 **Scotland:** Curriculum for Excellence experiences and outcomes and benchmarks, for technologies (computing science), literacy and English, and expressive arts (drama). (C)
- [x] 16.3 **Wales:** Curriculum for Wales areas of learning and experience (science and technology; languages, literacy and communication; expressive arts) and the cross-curricular digital competence framework. (C)
- [x] 16.4 **Northern Ireland:** the Northern Ireland Curriculum, covering language and literacy, the arts, and the cross-curricular skill Using ICT. (C)
- [x] 16.5 **Mapping table:** for each statement, the StoryStage feature, the activity, the arc template and the age range. Highlight the statements with the most touch points. (C)
- [ ] 16.6 Curriculum arc templates and 6–10 classroom use cases with lesson outlines. (C drafts; U reviews with teachers)
- [ ] 16.7 **The teacher's job:** five interviews (computing, English, drama or media teachers, and a club leader) on what a teacher would hire StoryStage to do, in their words and circumstances; written into the doc's purpose section before the mock-ups (12.1) are approved. (U interviews; C prepares questions and writes up)
- [ ] 16.9 **The KS1–KS2 teacher pack** (decision 0077, before the pilot): a progression map for ages 6–11 across the four nations (which use case when, and what each adds in story, film and coding); printable sheets (storyboard frames, block cards for away from the screen, a logline sheet); then, after the use cases' review with teachers (16.6), a ready-made class film for each use case that needs one and lesson slides for each. Published with the teacher guide (19.2). (C drafts; U reviews with teachers)
- [ ] 16.11 **A StoryStage textbook** (the owner, 21 Dec 2026): a course book that teaches storytelling, film and programming through StoryStage. It takes as its models two textbooks written for Alice 3: Joel Adams, *Alice 3 in Action: Computing Through Animation*; and Wanda Dann, Don Slater, Laura Paoletti and Dave Culyba, *Alice 3 to Java: Learning Creative Programming through Storytelling and Gaming* (Pearson). The owner may submit it to Pearson for publication. First, D drafts a brief from the two books' contents pages: who it is for, its format, licence and timing, and its parts and chapters. The owner is asked only what those pages leave open. Then D writes an outline and a sample chapter. The contents pages are copyrighted: they are studied for structure, never copied into the repo. The draft stays out of the public repo until the owner decides how it is published. (C drafts; U decides and submits) Schedule item WP16g.
- [x] 16.10 **Story starters** (0080), for the public launch on 18 Dec 2026, shown on the website's Resources page and offered in New film, bundled with the app (0081). S1 builds the builder and three (WP16d), S3 the other three (WP16f), S5 the list in New film (WP16e); S4 adds a key, kelp, a starfish and a tortoise brooch to Backstage, and checks the Backstage parts. (C builds; U approves) **Done 5 Dec 2026, approved by the owner:** all six built and bundled (S1 #956, #958, #1005; S3 #965 to #967, #987; S4’s models), with captions on the picture (#1026); offered in New film (S5 #953) and checked there, all six, with the real Backstage (S5, 5 Dec; #1046); one opened in the Windows app (S8 #960); the website pack with D (#1009). Opening one on the iPad is in the device tests (`docs/test/M6-distribution.md` section 6, row 4).
    - **The six:** The Owl and the Key (ages 6–8), Who Took the Apple? (6–9), Granny's Visitor (7–10), The Longship Comes Home (8–11), Splashdown (9–13) and Under the Waves (7–11).
    - **Each has:**
        - a short production made from Backstage's models;
        - its storyboard;
        - its code, in blocks the editors have;
        - an exported film, with its credits;
        - a starter file that opens in StoryStage;
        - a blocks picture, and storyboard frames for the website.
    - **The website's descriptions** are checked against what each starter actually uses.
    - **S4's models are in the pinned Backstage** (4 Dec, backstage-assets#47): an old brass key, a Viking tortoise brooch, kelp, and three starfish (the red starfish, the bat star and a cartoon happy starfish). In the same build both Viking longships and the log boat face forward, and the Apollo 11 command module stands level.
- [x] 16.12 **A seventh story starter: a choose-your-path story** (the owner, 25 Dec 2026; [0103](decisions/0103-4k-films-and-stories-to-play.md)): the viewer's click chooses the path, and each path has its own ending and rejoins the others, so the exported film makes sense too. D writes it and S4 builds it. The website and the store listings get “Stories you can play” (D), live with the release and not before. In this release, before the Windows installer. (C)
- [x] 16.13 **Learning to use markers** (the owner, 26 Dec 2026, through S4): a resource for teachers and learners, once markers work in blocks (7.21), with a part in the app's Learn and a set of slides, as PPTX and PDF. D leads and writes it, with the rule for where a marker can go from spec 02; S5 builds the Learn part. It goes out with the first update. (C; U approves) **Built 28 Dec 2026** (#1540).
- [ ] 16.14 **Two more story starters, making nine** (the owner, 29 Dec 2026; [0108](decisions/0108-more-starters-and-locked-methods.md)): The Missing Observatory Lens (ages 8–11) and Spaceship: The Three Trials (ages 9–13; “Starship” until 30 Dec, a name that belongs to a real rocket), in the next release with room: the bigger release if they're ready, without holding it up. Both are built in the owner's review chat, with tests that play their right and wrong paths, but they aren't in the repository yet. Left: played by finger on the iPad and the Chromebook, both films exported and watched, D's words, and "seven" made "nine" in the guides and the store listings, on the day of the release. Backstage's only bell is one of Alice's models, so if the mystery uses it, no picture of the mystery goes on the website or in a store until Carnegie Mellon's agreement is in writing. S4, with D. (C; U tries them) **In the repository since 30 Dec 2026** (#1661). Left: the tries by finger, the films watched, and the words on the day of the release. **1 Jan 2027:** the nine starters speak (16.17).
- [ ] 16.15 **A draughts starter: the board in the woods** (the owner, 29 Dec 2026; [0108](decisions/0108-more-starters-and-locked-methods.md)), the next starter after 16.14, on the same terms as 7.24: a keeper challenges the player to a game against the computer, as one scene of a story. The engine is in StoryStage's own blocks, in short methods with notes that explain it. A trial of it has passed. Left:
    - the board and pieces (3.14), and the pieces moving on the stage;
    - the player's turn, by touch, mouse and keys, with the legal squares shown;
    - a draw when a game goes round in circles, and a level that children can beat, tried with children;
    - the time a move takes on the reference Chromebook;
    - the board's list shown clearly in both editors (27.9);
    - an exported film that makes sense with nobody to play;
    - the engine's methods locked, but for the one that scores a move, once 7.24 is built. The starter doesn't wait for that.

    S4 leads, with D for the words. (C; U tries it)
- [ ] 16.16 **A starter with several games in it** (the owner, 30 Dec 2026; [0108](decisions/0108-more-starters-and-locked-methods.md)), after 27.9: one story whose rooms each hold a game, and noughts and crosses is one of the rooms. It needs a storyboard and a story like any other starter, and an exported film that makes sense with nobody to play. D plans it, with the other rooms, for the owner to agree before anything is built; then S4 builds it. It doesn't hold the bigger release up. (C; U agrees the plan)
- [x] 16.17 **The nine starters speak** (the owner, 1 Jan 2027), in 0.2.0: 96 lines recorded ahead, so they sound at once in a browser too (#1810, #1813), with quiet background sounds in three stretches (#1819) and a half-second pause at “…” (#1826). The characters speak with captions as before. S4 and S7. (C; the owner approved the sounds by ear) Left: seven lines reworded and recorded again (#1827). **Done 2 Jan 2027:** seven lines in clearer words, recorded again (#1827).
- [x] 16.8 **The pathway's first rung:** map the text view to KS3 text programming and GCSE computer science (commonly Python), so the pathway guide (20.4) starts there, before Unreal and Unity. (C)

**Done when:** the mapping is published as a doc, cited to the official curriculum documents, and the owner has chosen the curriculum templates to ship.

### WP17: Legal, privacy and licences
**Objective:** clear, documented rights to everything shipped, and privacy compliance for a children's product.
**Depends on:** nothing; runs from the start.
<!-- schedule:wp17 -->
**Schedule items** (`tools/plan/schedule.yaml`): WP17a needs nothing first; WP17b after WP13b, WP14a.
<!-- /schedule:wp17 -->
- [ ] 17.1 **CMU:** confirm whether Alice's own gallery models (not the Sims models) may be converted to glTF and shipped in StoryStage 2. The Alice 3 EULA, clause 5, describes the gallery as EA-contributed and limited to non-commercial use. Also confirm the credit wording. **24 Dec 2026:** agreed verbally, with credit (the owner; 0096); ticked when the letter is filed. (C drafts; U sends)
- [ ] 17.2 Licence register for every dependency and asset (NOTICE), checked in CI (WP0.6). (C)
- [ ] 17.3 **Data protection impact assessment (DPIA)** and a review against the ICO Children's code's 15 standards. Covers the Prompter's data flow to Anthropic under the user's account, scene pictures, speech (on device), shared devices and the Prompter route (WP24.2, 24.3), the AR camera (WP21.5), AR packs and mixed-reality films (WP22.8, 22.9), the editor study (WP7.13, 19.5–19.6), Drive/OneDrive and app-store privacy labels. (C drafts; U approves)
- [ ] 17.4 Privacy notice and the set-up wizard's consent text, updated from StoryStage 1. (C drafts; U approves)
- [ ] 17.5 Anthropic's terms for products used by under-18s (carried over from StoryStage 1 WP15.3), reflected in the wizard. (C researches; U decides)
- [ ] 17.6 Trade mark clearance for StoryStage (carried over from StoryStage 1 WP15.2), and for the strapline "Picture it. Code it. Screen it." before the website launches (0079). (U)
- [ ] 17.7 **EA and the Sims 2 models:** in the same email to CMU (17.1), ask whether EA's permission for the Sims 2 assets can extend to StoryStage 2. The Alice 3.0 Art Gallery Licence allows redistribution only "without modification" and "solely with programs written with Alice 3.0", for non-commercial use. StoryStage 2 is non-commercial but has no Alice code and would convert the models, so it needs EA's written permission. Plan without the Sims models unless that permission arrives. (C drafts; U sends)
- [ ] 17.8 **Storybook characters:** before commissioning (WP3.6), check each candidate for remaining rights:
    - copyright in later illustrations or adaptations (for example, Winnie-the-Pooh: Milne's text enters the UK public domain on 1 Jan 2027, but Shepard's illustrations are protected until 1 Jan 2047, and Disney holds UK trade marks);
    - registered trade marks in names and drawings (for example, Frederick Warne's marks for Peter Rabbit and other Beatrix Potter characters, even though her books are out of copyright).

    Record the decision for each character. Leave out anything doubtful. (C researches; U decides, with legal advice where needed)
- [ ] 17.9 **Commissioning contract** (not needed for the first release, as nothing is commissioned (3.6); the draft is kept in #55 in case someone makes a model for us): a short contract template for 3D artists that assigns copyright to the project, grants a credit, and confirms the work is original. (C drafts; U approves, with legal advice)

**Done when:** every shipped asset has a recorded licence, CMU's and EA's answers (or no answer) are filed, every commissioned character has a rights decision, and the DPIA is approved.

### WP18: Quality: self-test, end-to-end and performance
**Objective:** confidence at every merge and on every device.
**Depends on:** WP0; grows with each WP. The harness, fake stage and self-test skeleton (18.1, 18.4) start straight after WP0; the gate tests and device runs (18.2, 18.3) close the release candidate.
<!-- schedule:wp18 -->
**Schedule items** (`tools/plan/schedule.yaml`): WP18a after WP0; WP18b after WP7, WP7t, WP8, WP9b, WP10b, WP11b, WP13c, WP14b, WP4c, WP5b, WP15k, WP15w, WP15b, WP24b; WP18c after WP5f, WP9g, WP10i, WP11o, WP27d, WP27x; WP18d after WP5g, WP7x, WP9h, WP27za, WP27p; WP18e after R03, WP4f, WP5h, WP11p; WP18f after R10, WP22b; WP18g after R11, WP23f, WP23b, WP23c, WP20, WP27e; WP18h after R12, WP25a, WP25c, WP25d.
<!-- /schedule:wp18 -->
- [x] 18.1 Built-in **self-test** (as in StoryStage 1): builds a three-scene production, codes it, rehearses it, exports five seconds, and checks undo. Runs from a menu item and in CI. (C)
- [ ] 18.2 Playwright end-to-end tests for each milestone's gate. Determinism is checked on scene state (a hash of every transform per frame), which must match across renderers; pixel comparison only within one renderer, with a tolerance. (C)
- [ ] 18.3 Performance budgets per reference device (start-up, scene load, frame rate, export speed, memory), measured in CI where possible and by the owner on the devices. (C; U runs on devices)
- [ ] 18.4 A manual test script per milestone in `docs/test/`. (C)
- [x] 18.5 **Report a problem:** builds a local diagnostic bundle (scrubbed logs, self-test result, versions, policy in force) for the teacher to attach to the feedback form. Nothing is sent automatically. (C)
- [ ] 18.6 **The checks for 0.2.0** (agreed 1 Jan 2027). **Sun 3 and Tue 5 January, at night:** the same 19 films compared between 0.1.4 and main. **Mon 4:** the Prompter’s free check, then its paid run on the owner’s yes. **Tue 5:** last mends, other merges stop at 16:00, S8’s change to 0.2.0 goes in last, and main is frozen. **Wed 6, the frozen day:** the update test, the key checks, a covered export, memory, film lengths, sound, and every Alice world again. **Thu 7:** the web version, ten minutes on the owner’s iPad, Windows, then the announcement, each public step on the owner’s yes. A mend that’s more than small moves it to Friday 8 January. S1, with S3, S4, S6, S7 and S8. (C; U)
- [ ] 18.7 **The checks for 0.3** (0111): the same as 18.6, with a film of each new kind, and the whole Alice set again. (C; U tries it)
- [ ] 18.8 **Making 1.0 stable** (0111): from 0.3 to mid-February nothing new goes in, only mends. Every kind of device is tried, old films are opened and compared, and the guides, the store words and the privacy documents are read against the app. (C; U tries it and gives the yes)
- [ ] 18.9 **The checks for 1.1, 1.2 and 1.3**: about a week for each, so the releases come out one after another. (C; U)

**Done when:** each milestone gate has an automated end-to-end test, and the self-test passes on every target build.

### WP19: Pilot and website
**Objective:** StoryStage 2 in real classrooms.
**Depends on:** the release candidate, WP16.6, WP16.9 and WP17.3–17.4 for the pilot (19.3, 19.4). The website and teacher guide (19.1, 19.2) start once the mock-ups are approved.
<!-- schedule:wp19 -->
**Schedule items** (`tools/plan/schedule.yaml`): WP19a after WP12a; WP19b after WP19a; WP19 after RC, WP16b, WP17b, WP19a, WP16c, WP19b.
<!-- /schedule:wp19 -->
- [ ] 19.1 Website pages on `storystage.org` (the WordPress site, decision 0046), following the owner's site plan (0079). Drafts in `website/`. (C drafts; U publishes)
    - **Home.**
    - **How it works:** the three stages, the Prompter, devices, and the three ways to premiere, each labelled with the release that brings it.
    - **For schools:** teachers, school leaders, IT and data protection (with the DPIA), the curriculum, and Join the pilot.
    - **For families.**
    - **Screening room** (19.12).
    - **Resources:** lesson plans, tutorials, the FAQ, a fair "StoryStage and other tools" page (dated and sourced), and the teacher guide and teacher pack, which stay top-level pages at their fixed addresses.
    - **About.**
    - **Download:** the visitor's own device first, then every platform, the browser version and managed install. Until the files are out, it shows the release date and a sign-up (19.11).
    - **Elsewhere:** the set-up guide for keys and the school lock, credits, and the footer's policy pages (19.10).
- [ ] 19.2 Teacher guide: the three tabs, the storyboard rule, the Prompter modes, the curriculum use cases. (C)
- [ ] 19.3 Recruit 2–3 schools across at least two UK nations, plus at least one after-school club. Ask each whether it would fund a Prompter key, and which Prompter route (24.3) suits it. (U) **2 Jan 2027, the owner:** the pilot runs from now to the end of June 2027, with schools joining as they’re found, and the upgrades go on beside it. A pilot class stays on one version through a unit of work, unless its teacher chooses to update (15.7). No school is recorded yet.
- [ ] 19.4 Feedback form, issue templates, and triage into the next release. (C)
    - **Children's own voices in Talk to type** (the owner's choice of 24 Dec 2026): checked at the pilot, with real classes under the school's own consent, and nothing recorded or kept before then. The sheet is `docs/test/pilot-talk-to-type.md`. (C drafts; U runs it with the pilot teachers; S7 reads the results)
- [ ] 19.5 **Editor study design**, pre-registered before the pilot starts and co-designed with the pilot teachers: the research questions; the study tasks (WP7.13); measures that don't favour either editor by design: **task success** (the program reaches a checkable end state, checked automatically by the runtime), time to success, help requests, undo rate, switches, preference and teacher views (an "error" means an observably wrong end state, not an invalid edit, since Tiles prevents invalid edits by construction); a default editor set per class and alternated between classes; and the **decision rule**, including the cost of maintaining two editors (for example: keep both only if each clearly suits a different group; otherwise keep the one with higher task success and faster time to success, then preference; an editor that fails the accessibility checks can't be the only one). Ideally reviewed by a university partner. (C drafts; U approves with the teachers)
- [ ] 19.6 **Consent and ethics:** information sheets for learners, parents and teachers; parental consent for under-16s; how to withdraw; data retention. Covered in the DPIA (WP17.3). Consider an academic partner for ethical review. (C drafts; U approves)
- [ ] 19.7 Run the study in the pilot schools, collect the exported logs and the questionnaire answers, and interview the teachers. (U, with C preparing materials)
- [ ] 19.9 **Build the site in Elementor** (0079), by the public launch on 18 Dec 2026 (0080), with the teacher guide and the teacher pack up at their fixed addresses. (C drafts through WPVibe once the site is connected; U approves and publishes)
    - **The build:**
        - Hello Elementor with Flexbox containers.
        - The global kit from the brand pack: colours, buttons, and Poppins and Inter served from the site itself.
        - The header: logo, six links, the Download button and a skip link.
        - The footer: four columns, GitHub, the news sign-up link, and the legal line (0080).
        - **Visit counting:** Koko Analytics, with its cookie switched off (0082).
        - The homepage's sections, each saved as a template.
        - The hero's animated logo, which stops when the visitor asks for reduced motion.
    - **Before launch:**
        - the pre-publish check in `website/README.md` (nothing loaded from third parties, no cookies for visitors);
        - WCAG 2.2 AA;
        - a check at 360 px wide, and on an iPad and a Chromebook;
        - the largest paint under 2.5 s on 4G;
        - every claim matching the release.
    - **Elementor Pro** only if the free header and footer fall short. (U)
- [ ] 19.10 **Policy pages, reviewed before launch** (0079). Children will visit the site, so the ICO's Children's code applies: sign-ups are for adults, and nothing tracks visitors. (C drafts; U approves. The owner reviews the terms without a solicitor for now, 0082)
    - The privacy notice (17.4) and the DPIA (17.3), brought up to date for the mailing-list service, the cookieless analytics and the Screening room playlist.
    - A short cookie statement.
    - An accessibility statement.
    - A safeguarding page.
    - Terms of use.
    - IT requirements.
    - Sensonido Limited's registration with the ICO (the data protection fee), covering StoryStage's processing (0080). (U)
- [ ] 19.11 **Mailing list** (0079): one list, or a group each, for pilot interest, news and the release date. The site links to the service's own sign-up page and never embeds its form. (U chooses the service; C writes the sign-up words and the privacy text)
    - **Mailchimp** (0082). Before the first sign-up, the owner:
        - accepts its data processing terms, and checks the safeguard for UK data (the list is kept in the US);
        - turns on double opt-in;
        - turns off open and click tracking.
    - **The words and the settings checklist** (4 Dec 2026): `website/mailing-list.md`.
- [ ] 19.12 **The Screening room playlist** (0079). (C drafts; U curates)
    - A page for teachers and families: how to publish a film on a school's or a parent's YouTube channel, with the permission of parents or guardians and teachers (YouTube's age rules apply); what to leave out of the film, its title and its description (full names and other personal details); how to send the link; and how to ask for a film to come off the playlist.
    - The project's checklist for adding a film.
    - The playlist, linked from the site, never embedded.
    - **Drafted** (4 Dec 2026): `website/screening-room.md`, with the checklist. The owner makes the playlist and adds its link.
- [ ] 19.8 **Analysis and decision:** a short report against the decision rule, and a decision record in `docs/decisions/`. Plan the removal or the long-term support of the other editor in release 1.1. (C analyses; U decides)

**Done when (M12):** the pilot schools have used StoryStage 2 with a class, their feedback is triaged, and the editor decision is recorded.

### WP20: Pathway to industry tools
**Objective:** make StoryStage 2 a first step towards professional tools, with Unreal Engine as the flagship destination, while keeping the core engine-neutral.
**Depends on:** WP4.7, WP8, the release candidate; starts after the release candidate.
<!-- schedule:wp20 -->
**Schedule items** (`tools/plan/schedule.yaml`): WP20 after WP4a, WP8, WP23f.
<!-- /schedule:wp20 -->
**The website article:** [From StoryStage to Unreal Engine](https://storystage.org/resources/storystage-and-unreal-engine/), the teachers' page on storystage.org (19b; checked against Epic's documentation on 6 Dec 2026), explains what carries over from StoryStage to Unreal. It describes no export yet. WP20 builds on it, and updates it as WP20 completes (20.7) (the owner, 13 Dec 2026).

**Not in scope:** Export to Roblox (decided 18 October 2026). Roblox Studio is in the benchmark (design doc, section 2), and two of its ideas are adapted in 13.9 and 11.6.
- [ ] 20.1 "Under the hood" view: in the text view and teacher notes, each block can show the industry concept it stands for (for example, `walk to` uses a navigation mesh; `play animation` is like an Unreal montage). (C)
- [ ] 20.2 **Export to Unreal:** export a production's models (glTF) and its scene-exchange file (`16-scene-exchange.md`, produced by the baker in 22.2) that an Unreal project can import into a level and a Sequencer sequence. Built as a small open-source Unreal plugin, tested with a free Unreal licence. (C)
- [ ] 20.3 **Export to Godot** (MIT, open source) through the same scene description, so the pathway doesn't depend on one company. (C)
- [ ] 20.4 **Pathway guide:** steps from StoryStage blocks to the text view to Python (KS3 and GCSE, 16.8), then on to Unreal Blueprints and C++ (and Unity C#), matched to the curriculum mapping (WP16) and to UK qualifications and careers in games and screen. (C drafts; U reviews with teachers and industry contacts)
- [ ] 20.5 **MetaHuman trial:** simplify one MetaHuman (lowest built-in level of detail, then meshoptimizer or glTF-Transform), with hair as cards and a reduced face. Measure it on the reference devices. Adopt only if it holds 30 fps and the licence terms suit a children's product. (C; U decides)
- [ ] 20.6 **Export to Unity** through the same scene description, with models through glTF (Unity's glTFast package) and humanoids already in Unity's bone naming via VRM. (C)
- [ ] 20.7 **Update the website article** [From StoryStage to Unreal Engine](https://storystage.org/resources/storystage-and-unreal-engine/) as WP20 completes:
    - add Export to Unreal (20.2) and the Unreal plugin, with how to open a production in a level and Sequencer;
    - add Godot and Unity (20.3, 20.6), which the article doesn't cover yet;
    - link the pathway guide (20.4) and the "Under the hood" view (20.1);
    - add the MetaHuman decision (20.5);
    - check its Unreal facts again (UE6, Blueprints and Verse, and whether the ODYSSEY plugin supports UE6) and its date.

    (C drafts with D; U publishes)

**Done when:** a StoryStage production opens in Unreal and Unity with its models and timing, the pathway guide is published, the MetaHuman trial has a recorded decision, and the website article on Unreal is updated with all of these (20.7).

### WP21: AR design mode
**Objective:** let learners place their set on a real table or floor through a tablet camera, check camera angles by walking round it, and rehearse in the room.
**Depends on:** WP1.9 (go), WP5a, WP8, WP15.1 and the release candidate; starts after the release candidate.
<!-- schedule:wp21 -->
**Schedule items** (`tools/plan/schedule.yaml`): WP21s after WP1, WP5a, LAUNCH, GAMES; WP21 after WP21s, WP8, WP15a, RC; WP21a after WP21s.
<!-- /schedule:wp21 -->
- [ ] 21.1 Spec `docs/spec/11-ar.md`:
    - placement (find a surface, place, scale from toy-size to life-size, anchor);
    - rehearse in AR;
    - viewing a storyboard frame's shot from a real position;
    - device support.

    (C)
- [ ] 21.2 **Android:** a native ARCore plugin for the Tauri Android app (S8, 0092), behind spec 11 section 3's contract: surfaces, hit-test, anchors and printed markers (Augmented Images), with the camera drawn behind the see-through web view. The browser version in Chrome keeps WebXR `immersive-ar` (Babylon.js hit-test, plane detection, anchors and raw camera access for QR markers). The Tauri Android app can't use WebXR: Android's WebView has none. (C)
- [ ] 21.3 **iPad:** Safari has no WebXR, so build a native ARKit plugin for the Tauri iOS app (following the pattern of Unity's AR Foundation), behind the same contract as 21.2 (spec 11 section 3, 0092). Fallback: a view-only "View in AR" through the USDZ export (WP22.3) opened in Apple's Quick Look. (C)
- [ ] 21.4 Chromebooks, Windows, macOS and the browser version: AR is hidden, with a short explanation of which devices support it. (C)
- [ ] 21.5 **Safeguarding:**
    - camera images never leave the device and are never sent to the Prompter;
    - recording AR video is off by default and needs a teacher setting (policy key `ar.recording`);
    - a policy key `ar.enabled` lets a school turn AR off.

    Covered in the DPIA (WP17.3). (C; U approves)
- [ ] 21.6 Performance on the reference iPad and the reference Android phone (0092), and a reference Android tablet if decision 0042 adds one: 30 fps with a three-character set. (C; U runs on devices)

**Done when:** on the reference iPad (and an Android tablet, if decision 0042 adds one), a learner can place a scene on a table, walk round it and rehearse it, with the safeguards on and the DPIA updated.

### WP22: AR for audiences and distribution
**Objective:** let audiences watch a finished production in AR, as a play on a table or life-size, inside StoryStage or with no StoryStage at all, and let learners share it as an AR pack or a mixed-reality film.
**Depends on:** the release candidate; WP6.5, WP8 and WP11.3 for the baker and AR pack (22.1–22.4); WP21.2–21.3, WP10 and WP11.1 for the player's AR mode, AR staging and Export for AR (22.5–22.7). Shares WP21's spike, placement code and safeguards.
<!-- schedule:wp22 -->
**Schedule items** (`tools/plan/schedule.yaml`): WP22a after WP6, WP8, WP11a, RC, GAMES; WP22b after WP22a, WP21, WP21a, WP11b, WP10a; WP22c after WP22b, M13; WP22d after GAMES; WP22e after WP22d, WP25a, M13.
<!-- /schedule:wp22 -->

**The audience experiences:**

| Experience | What the audience does | Where it runs |
|---|---|---|
| **Tabletop theatre** (default) | The production plays on a table as a miniature stage; viewers walk round it; each scene change is a set change | StoryStage AR mode; AR pack |
| **Life-size** | Characters at real size in the room or playground | StoryStage AR mode; AR pack |
| **Interactive AR** | Tap characters to trigger events; choose a branch | StoryStage AR mode only |
| **Mixed-reality film** | The learner records the AR performance, with the real world behind it, as an MP4 | StoryStage apps; plays anywhere |

The audience chooses the viewpoint, so camera shots don't apply in AR. Teaching point: **directing a camera (film) versus staging for an audience (theatre).**

**The distribution formats:**

| Format | Opens on | Keeps | Limits |
|---|---|---|---|
| `.storystage` in StoryStage (play-only) | Android: the Android app (ARCore plugin, WP21.2), or the browser version in Chrome (WebXR); iPad: the iOS app (ARKit plugin, WP21.3). Other devices: on screen only | Everything: interactivity, branching, all scenes, voices, captions | Needs StoryStage, or Chrome on Android |
| **StoryStage Player** (play-only app, WP25, 0088) | iPhone, iPad and Android phones and tablets | Everything, as in StoryStage, from the same player (22.5) | Release 1.3; the app is installed (on iPhone and iPad an App Clip may open it without installing, 25.3) |
| **AR pack** (zip) | Android: one GLB per scene in Google's Scene Viewer; iPad and iPhone: one USDZ per scene in Apple's AR Quick Look; a model-viewer web page (Apache-2.0) linking them; a printable QR sheet | Cast, set, baked animation, sound, credits | Linear only, no taps; each scene a looping clip. Scene Viewer plays only the first animation, needs an HTTPS link, and recommends at most about 10 MB and 100,000 triangles; no morph targets |
| **Mixed-reality film** (MP4) | Anything | A recorded performance | Not 3D; shows the real room and possibly people |
| Headsets (Quest first; Vision Pro perhaps later) | The headset's browser, then the StoryStage Player from the Meta Store (22.10–22.12, [0107](decisions/0107-watching-in-vr.md)) | As for `.storystage`, through WebXR, if the trial shows it can | Release 2, after a trial. Meta's headsets are for ages 10 and up; the film's own camera isn't used |

- [ ] 22.1 Spec `docs/spec/12-ar-distribution.md`: the experiences and formats above, budgets, credits, hosting and safeguards. (C)
- [ ] 22.2 **Baker:** run each scene in deterministic mode (WP6.5) and sample every transform and joint into glTF animation clips, and write the scene-exchange file (`16-scene-exchange.md`) that WP20 and WP23 also consume: one GLB per scene with its audio. Say and think bubbles become textured planes or are dropped, with a note. Branching productions bake the path the learner chooses. A plain-words report lists anything that can't bake (for example, taps and random choices). It bakes an interactive film with no viewer, as the video export does, and says before it starts that clicks and keys aren’t carried over, which binds the Unreal, Unity and Godot exports too ([0097](decisions/0097-scene-lengths-and-film-kind.md), “Films that leave StoryStage”). (C)
- [ ] 22.3 **USDZ spike, then export:** compare three.js's USDZExporter (MIT), any Babylon.js USDZ export, and an offline route, for skinned animation and embedded audio. Test in AR Quick Look on the reference iPad. Adopt the route that passes; if none does, iPad AR stays in the StoryStage app only. (C; U runs on the iPad)
- [ ] 22.4 **AR pack export:**
    - one GLB and one USDZ per scene, checked against the budgets (warn above 10 MB or 100,000 triangles; faces baked to bones or dropped, since there are no morph targets);
    - a model-viewer page with `ar-modes="webxr scene-viewer quick-look"`, the scene list in running order, captions and credits;
    - a QR sheet (PDF) for displays and programmes;
    - zipped, for the school to host or share. No StoryStage server.

    (C)
- [ ] 22.5 **Player AR mode:** "Watch in AR" for a whole production in the StoryStage apps and the browser version on Android. Tabletop by default, life-size as an option, scene changes as set changes, taps and branching working, captions on. Reuses WP21's placement. It is built as one shared player, which the StoryStage Player (25.2) packages too, rather than a second player for trails (13 Dec 2026). Taps do nothing in a linear film, and an interactive film waits for its viewer; a scene that waits only for a key needs a way on where there’s no keyboard ([0097](decisions/0097-scene-lengths-and-film-kind.md), “Films that leave StoryStage”). (C)
- [ ] 22.6 **AR staging:** a per-scene AR setting in the Storyboard and the Production stage (stage size, audience front, tabletop or life-size), and a "theatre view" preview from audience positions next to the camera's shots. (C)
- [ ] 22.7 **Export for distribution** in the Screening room offers MP4, AR pack and, when allowed, mixed-reality film, with a size check against the budgets before export. (C)
- [ ] 22.8 **Mixed-reality film:** record the AR performance with the camera background to MP4 on the device. Off by default; a teacher setting (`ar.recording`) turns it on; a reminder about filming people appears before recording. Never sent to the Prompter. (C)
- [ ] 22.9 **Safeguards, credits and hosting:**
    - AR packs default to first names only or anonymous credits (teacher setting);
    - no location data is stored;
    - hosting guidance for schools: the school website, or Drive and OneDrive links (Scene Viewer needs an HTTPS link; USDZ files also open from Files, AirDrop, Teams or Google Classroom);
    - the DPIA is updated (WP17.3).

    (C drafts; U approves)
- [ ] 22.10 **VR trial** (0107), once the bigger release with games is out: three real films on a Quest 3 or 3S, in its browser. Speed, memory and comfort; opening a film; working without the internet; taps, choices, questions and captions with a controller and with hands. The viewer sits in the audience or walks round a small stage, and is never moved. A short report says whether to go on. (C; U borrows or buys a headset and runs it)
- [ ] 22.11 **"Watch in VR"** (0107), if 22.10 passes: the shared player (22.5) in the headset's browser, with the picture quality the trial found. Where the head and hands are is never kept or sent; the DPIA is updated first (17.3). (C)
- [ ] 22.12 **The StoryStage Player for Quest, on the Meta Store** (0107), after 22.11 and 25.2: the Player, packaged for the headset, for watching only. (C; U opens the developer account and publishes)

**Done when:** a three-scene production exports an AR pack within budget that plays on an Android phone through Scene Viewer and on an iPad through AR Quick Look; the same production plays interactively in AR in the Android and iPad apps; a mixed-reality film exports only with the teacher setting on; and the DPIA covers all of it.

### WP23: Projection mapping and Export to Pixera
**Objective:** a projection mapping pathway: learners stage their production on a real object (a model, a wall, a building front), preview it with virtual projectors, project it in the classroom, and export it for professional software, with Pixera as the flagship destination.
**Depends on:** WP5a and WP6.5 for the spikes (23.1, 23.2), and spike 23.1 for the MapMap spike (23.10), which may run before the release candidate; spikes 23.1 and 23.10, WP5a and WP11.3 for Export for MapMap (23.11), in release 1.2 (0078, 0105); 23.11 for the Deep Space room (23.12, 0086); the release candidate, WP8 and WP12 for the Projection stage (23.3, 23.4); WP15.1 for classroom output (23.5); WP11.3 and WP11.1 for the exports (23.6–23.9).
<!-- schedule:wp23 -->
**Schedule items** (`tools/plan/schedule.yaml`): WP23a after WP5a, WP6; WP23b after WP23a, WP8, WP12b, WP23f; WP23c after WP23b, WP15a; WP23d after WP23b, WP11a, WP11b, M13; WP23e after WP23a; WP23f after WP23e, WP5a, WP11a, GAMES; WP23g after WP23f, M13.
<!-- /schedule:wp23 -->

**What Pixera needs** (from its documentation, October 2026):

| Area | Requirement |
|---|---|
| Surfaces | OBJ, FBX or glTF. A separate material for each surface to be projected on. For projection surfaces: triangles only, evenly spread vertices, texture coordinates (UVs) in 0–1, sized in proportion to the real surfaces. Units in metres; models often need scaling on import |
| Video | HAP, NotchLC and VP9 play best; ProRes and uncompressed AVI supported; H.264 and H.265 work but play poorly |
| Images | PNG, DDS, TGA, TIFF, DPX and EXR image sequences; JPEG sequences not recommended |
| Audio | WAV, FLAC, MP3, OGG, AAC, WMA |
| API | JSON-RPC 2.0 over TCP (recommended), UDP or OSC. Documented commands add media files, create layers, create clips at a time with a resource, create cues, set positions and save the project. No documented commands to create a timeline, import a surface model or assign a layer to a surface |
| Project file | Format not published, so StoryStage can't write a Pixera project directly |
| Computer | Windows 10 Pro, NVIDIA graphics card (minimum GTX 980 with 4 GB; 8 GB or more recommended), 8–16 GB RAM or more |
| Licences | **Creator** is a free download with 4 outputs, but watermarked and without networked multi-machine setups. Player, Director and Server need a USB dongle; prices from distributors. An education version with two outputs exists for schools and universities |

**The pathway:**
1. **Projection stage** (StoryStage, any device): choose or build a surface, place virtual projectors, preview.
2. **Classroom projection** (StoryStage desktop app plus one projector): full-screen output warped onto a cardboard model or the classroom wall.
3. **Export for projection**: open the package in Pixera Creator (free, watermarked) to plan the show, or in MapMap (GPL-3, free, Windows, macOS and Linux; 1.0.0-beta.1 on 23 Nov 2026) for simple jobs, as spike 23.10 finds. Splash (GPL, Linux and macOS) handles multi-projector 3D surfaces.
4. **Real show**: a school media department, college, venue or events company with licensed Pixera runs and calibrates it; the learners make the content and plan the show.

- [x] 23.1 **Spike: surface bake renderer.** For each frame, render the scene from the audience's sweet-spot camera, project that image onto the surface model, and unroll it into the surface's UV layout, giving one UV-space frame per surface. Prove it on a box and on a simple building front, and check the illusion from the sweet spot in a projector preview. (C)
- [x] 23.2 **Spike: Pixera build script.** A small script that talks to Pixera's API over TCP: add the exported media, create layers, create clips at the right times, create cues, save the project. Record which steps the API can't do. Test with Pixera Creator on a Windows PC with an NVIDIA graphics card. (C; U provides the PC or a partner)
- [ ] 23.3 **Projection stage: surfaces.** Surface templates (box, wall, three-sided set, simple building front, dome later), or a surface built from Backstage's Set models. Checks before export: triangles only, even vertices, one material per projectable surface, UVs in 0–1 and proportional, metres. Plain-words explanations when a check fails. (C)
- [ ] 23.4 **Virtual projectors and preview:** projector position, aim, throw ratio and resolution, a small projector list, and a live preview of the projected production on the surface (Babylon.js projection textures on spotlights), including shadows where objects block the beam. A "sweet spot" marker for the audience. (C)
- [ ] 23.5 **Classroom projection:** in the desktop app, full-screen output to a second display (the projector) with corner-pin and mesh warping, saved per room. No other software needed. Someone at the computer can click, so an interactive film waits for them, and clicks do nothing in a linear one ([0097](decisions/0097-scene-lengths-and-film-kind.md), “Films that leave StoryStage”). (C)
- [ ] 23.6 **Export for projection:**
    - the surface model as glTF and OBJ, checked against 23.3;
    - media per surface: a PNG image sequence (all versions) or VP9 video in WebM, at a constant frame rate equal to the show's and exactly its length (23.2: Pixera imports and plays it unattended; a PNG sequence needs the operator to answer Pixera's frame-rate question); HAP in the desktop app only, through an FFmpeg sidecar, if a check passes and its licence is recorded;
    - the soundtrack as WAV;
    - the scene-exchange file (`16-scene-exchange.md`), with the projection additions: surfaces, projectors and cues;
    - credits and a captions file.
    - An interactive film has no viewer here, so it plays as in the video export, and its maker is told beforehand that clicks and keys won’t work ([0097](decisions/0097-scene-lengths-and-film-kind.md), “Films that leave StoryStage”). The same goes for 23.7, which uses this media.

    (C)
- [ ] 23.7 **Export to Pixera** (0072): in the Windows desktop app, a guided Build in Pixera step that talks to Pixera's API (23.2): it checks that each surface has a screen of the same name and that the timeline runs at the show's frame rate, adds the package's media from 23.6 (VP9 at a constant frame rate where it can), builds the layers, clips and cues, waits while Pixera asks a PNG sequence's frame rate, saves the project and reports. A one-page operator guide for the steps done in Pixera: import each surface as a screen, place projectors, set the timeline's frame rate, answer the sequence question, map outputs and calibrate. The browser and Chromebook versions point to the Windows version. (C)
- [ ] 23.8 **Flashing check:** before any export (projection, MP4 or AR), warn when content flashes more than three times a second (WCAG 2.3), and suggest how to fix it. (C)
- [ ] 23.9 **Safety and the pathway guide:** projector safety (never look into the beam; risk assessment for outdoor shows); a pathway guide from StoryStage to Pixera and other industry tools (disguise, Resolume, MadMapper, TouchDesigner, Notch), with links to art and design, design and technology, drama and expressive arts, and careers in live events, theatre and museums. (C drafts; U reviews with a venue or college partner)
- [ ] 23.10 **Spike: MapMap as well as, or instead of, Pixera** (the owner, 2 Dec 2026). A close look at [MapMap 1.0.0-beta.1](https://github.com/mapmapteam/mapmap/releases/tag/1.0.0-beta.1) (GPL-3.0; developed again since 23 Nov 2026 with Art Plus Code's support) as a destination for learners' projection exports: free, on Windows, macOS and Linux, with no licence dongle or NVIDIA card, where Pixera needs Windows and an NVIDIA card and its free Creator is watermarked. On the owner's PC with a second display or projector, and on a Mac if one is to hand, it answers:
    - **Installing:** whether a school can install and open it on Windows (a zip) and macOS (a signed, notarised dmg?) without an administrator, on the reference machines; that no iPad or Chromebook version exists, so those versions point elsewhere, as they do for Pixera.
    - **Mapping:** MapMap warps flat sources onto triangles, quads, meshes and ellipses on one output screen; it has no surface model, projectors or calibration from a model. Which of 23.6's media suit it: each surface's UV frames from 23.1 on a layer of its own, or one picture for each projector as 23.4's virtual projector sees it, warped by hand. How many outputs (projectors) one copy drives.
    - **Media and timing:** which of 23.6's formats it plays on each system since its move to Qt 6 (VP9 in WebM, PNG sequences, H.264 MP4, HAP); whether several surfaces' sources start together and stay together over the show's length, and loop; whether it plays the soundtrack, or the WAV needs another player.
    - **Building a project:** whether StoryStage can write MapMap's JSON project (a layer for each surface, named as the surface, with its source), and how stable that format is before 1.0, so every version, the browser's included, could export a project that opens ready, with no API and no Windows-only step. Otherwise its OSC messages (from the same computer only, unless the operator allows the network) from the desktop app, as Build in Pixera uses Pixera's API. Its MCP server, off by default, is not used.
    - **Against 23.5:** whether MapMap makes classroom projection's corner-pin and mesh warping smaller, or is the step after it.
    - **Learners:** whether 11 to 18 year olds (0030) can use it, by keyboard too, and in which languages; how alive the project is (releases, the open issues, who maintains it).
    - **Licence:** StoryStage ships none of MapMap's code and links none, and writes only a project file and media; D checks that position, and the licence audit records it.

    The report goes in `docs/decisions/spike-23.10-mapmap.md`, with a box from 23.1's renderer mapped and played from MapMap on a second display, each finding against Pixera's, and a recommendation for the owner's decision record: Export for MapMap in 23.6, 23.7 and 23.9, MapMap instead of Pixera for some versions, or MapMap only in the pathway guide. (C; U provides the PC, a second display or projector, and a Mac if one is to hand)
- [ ] 23.11 **Export for MapMap** (0078; S2 since 2 Jan 2027, first of the projection work in release 1.2, 0105; S3 reviews the stage parts), with the first projection stage it needs:
    - surfaces: a box and a wall, in metres, with the texture layout of 23.1 (the rest of 23.3 waits);
    - one virtual projector: position, aim, throw ratio and a 16:9 resolution, and which faces it lights (the rest of 23.4 waits);
    - the bake from 23.1, frame by frame as the film plays, into one video per projector holding every face it lights, with the soundtrack, at the film's frame rate (H.264 in MP4);
    - a MapMap project beside it: a layer for each face, mapped from its place in the video to where the virtual projector sees it, named as the face, with paths relative to the project, in MapMap's documented format (1.0's, or beta.2's until 1.0 is out);
    - a one-page guide: open the project in MapMap, put the output on the projector, press Play, and nudge each face's corners to fit.
    - An interactive film has no viewer here, so it plays as in the video export, and its maker is told beforehand that clicks and keys won’t work ([0097](decisions/0097-scene-lengths-and-film-kind.md), “Films that leave StoryStage”).

    Every version writes it. Tested with MapMap on the reference Windows PC. (C)
- [ ] 23.12 **Deep Space room** (0086; S2 since 2 Jan 2027, after 23.11; S3 reviews the stage parts): a surface template for Ars Electronica’s Deep Space, a projected wall and floor, with a video export first:
    - **the room:** a wall and a floor meeting at the foot of the wall, and the audience’s eye, from a venue profile, since Ars Electronica’s sources differ (0086 lists them). Until Ars Electronica confirms the room’s current figures, the profile is the UE-DeepSpace-Starter’s nDisplay set-up (v3.2.5, MIT): wall and floor each 15.00 × 8.45 m, the eye 1.80 m above the floor, centred, 0.925 m in from the floor’s back edge (7.525 m from the wall), with the pixel sizes calibrated in the Deep Space Development Kit guidelines (1.4.1, 2020): wall 6467 × 3830, floor 6467 × 3595. The floor shows where the floor tracking reaches (15 × 8.3 m);
    - **staging guides,** in plain words: characters life-size, and the action on the floor near the wall. A camera move becomes a move of the whole room, along the floor and turning, never tilting or rolling; cuts come between scenes;
    - **the export:** 23.11’s bake, from the audience’s eye onto each surface, as one video for the wall and one for the floor, exactly the same length, with the soundtrack, in the format Ars Electronica confirms for Deep Space’s player (until then each surface at its calibrated pixel size, 60 frames a second, as the room runs mono content at 60 Hz, in a codec that decodes at that size, and a stereo soundtrack), and a one-page guide for the venue. There’s no virtual projector: Deep Space has its own projectors and calibration;
    - **an interactive film:** it has no viewer in this export, so it plays as in the video export, and its maker is told beforehand that clicks and keys won’t work ([0097](decisions/0097-scene-lengths-and-film-kind.md), “Films that leave StoryStage”);
    - **before a film goes to a venue:** a public showing is distribution beyond the school, so WP20’s licence rule applies (non-commercial and “not sure” items block it, with a plain-words reason), credits are on screen, the flashing check (23.8) passes, and the school has consent to show the pupils’ work.

    Mono first. Stereo (two eye views 6.4 cm apart, as the starter’s cameras, which the room alternates at 120 Hz) and the Unreal route (20.2’s plugin into the starter’s Deep Space level, then floor tracking) come later. (C; U asks Ars Electronica for the video format and a test slot)
- [ ] 23.13 **An interactive film in Deep Space** (the owner, 26 Dec 2026: Deep Space is for linear and interactive films; 0086): visitors in the room set off what happens, by where they stand on the floor. **The design comes first,** agreed by the owner, and answers three things. How the film's events run in the room: 20.2 brings a scene into Unreal as recorded movement, without its events, so either they're rebuilt there, or StoryStage itself plays on the wall and the floor. What a visitor standing or walking does in the blocks, which needs its own decision (0097). And how several visitors at once, and none, are handled. Nothing says who a visitor is, and nothing about them is kept. After 23.12 and 20.2, with a test slot in the room; it has no dates until the design is agreed. (C; U agrees the design and asks Ars Electronica)

**Done when:** a three-scene production is projected onto a model box in a classroom from the desktop app; Export to Pixera from the Windows app, with the guide, builds a working timeline in Pixera Creator; and the flashing check catches a test clip that flashes at 5 Hz.

### WP24: The teacher's journey and class set-up
**Objective:** a teacher can set up a class, pupils can find their own work next lesson on a shared device, and the Prompter can be offered to a group without putting the school's key on every device by hand.
**Depends on:** WP1.11 (classroom ground truth), WP15.1, WP8.1 for the journey and the decisions (24.1 to 24.3); WP8, WP15.2 and WP13 core for the build (24.4 to 24.7).
<!-- schedule:wp24 -->
**Schedule items** (`tools/plan/schedule.yaml`): WP24a after WP1g, WP15a, WP8f; WP24b after WP24a, WP8, WP15k, WP13b.
<!-- /schedule:wp24 -->
- [ ] 24.1 **The teacher's journey**, written into `docs/spec/07-ux.md` and the doc: install through device management → set the school lock → start a class → pupils return to their work next lesson → collect films → export study logs → mark. Each step has an owner task. Drafted in spec 07 section 8 (#241); waits for the owner's walk-through with a pilot teacher. (C drafts; U reviews with a pilot teacher)
- [x] 24.2 **Where a pupil's work lives between lessons** (decide before WP8.4 is built). Options: in-app class and pupil folders on a shared device, a device-management profile per class, or school Google or Microsoft accounts. Record the choice in the DPIA. (C proposes; U decides) **Decided 8 Nov 2026 (0065):** pupil folders in the app, with Collect and Hand back through files; to be confirmed after 1.11.
- [ ] 24.3 **How the Prompter reaches a group** (decide at M1, after 1.11):
    - **A. Clubs, small groups and home:** the Prompter runs where an adult (club leader, teacher with a small group, or parent) owns the key. This fits the adult-account rule, and is the default for the pilot.
    - **B. Classroom relay:** the teacher's StoryStage app holds the one key; pupils' devices connect to it over the school network with a class code. Caps and monitoring sit on the teacher's device. No StoryStage server. Needs a spike: many school Wi-Fi networks isolate devices from each other.
    - **C. Key on each device by device management:** simplest to build, but conflicts with the decision never to store the key in a settings file.

    Whichever is chosen, route requests by mode: a lower-cost model (Haiku class) for Explain only, the story coach and the script check; a stronger model only for Build it and Show me how. Re-run the evaluation set (13.7) on each model before switching. (C prototypes A and B; U decides)

    **Decided 4 Dec 2026 (0083):** A for the launch and the pilot. B is decided after 1.11's school visits, where the relay probe (`docs/spikes/24.3-classroom-relay.md`) runs on the school's Wi-Fi; an iPad can't host the relay, so B needs the teacher on a laptop. C stays ruled out. The routing is built: Explain and the script check on Haiku (#842), the rest on Opus. This item stays open until B is decided.
- [x] 24.4 Build the chosen model for work between lessons (24.2): class and pupil separation, so pupils can't see each other's productions. Built: pupil folders on every host (#179, #191, #194, #204, #205), the file pickers with Collect and Hand back (#211, #218, #281, #283), the device's own folder (#248, #259), removal that can be undone (#262) and kept storage in the browser (#272). Collect on iPad waits for the Files export (owner, 17 Nov). (C)
- [x] 24.5 **Class usage and graduated limits**, enforced in the native layer (15.2): a usage view per class and per device, then policy keys `prompter.dailyCap` and `prompter.capAction` (`explainOnly`, then `off`). Built: the cap counted per pupil, or per device, in the native layer, with each pupil's count and level for the teacher (#224). Class totals across devices wait for the Prompter's route (24.3). (C)
- [x] 24.6 Study log export for the teacher (7.13), with the pseudonymous session ids. (C)
- [ ] 24.7 A teacher's guide page for each step of 24.1, published with the website (19.1). (C drafts; U approves)
- [x] 24.8 **Settings says when a school's settings aren't all in force** ([spec 05](spec/05-keys-privacy-switches.md), section 3.9), in the bigger release: a card for a file that can't be read, one that an administrator didn't make, or a setting StoryStage doesn't know. S8's rules, D's words, S5's card. (C) **Built 29 Dec 2026** (#1625, #1629).

**Done when:** in a test with 30 devices, a teacher sets up a class in under 15 minutes, every pupil reopens their own production next lesson and no one else's, the chosen Prompter route works within its caps, and the study logs export.

### WP25: Trails and the Player (release 1.3)
**Objective:** productions pinned to places, watched by learners and the public, with the information and interaction a trail needs, and a simple, private way to publish them.
**Depends on:** WP22 (player AR mode, AR pack, safeguards), WP21 (placement, and the ARCore plugin 21.2 for Android, 0092), WP15 (apps, stores, policy), WP17.3 (DPIA); the AR trails spike (section 6b). Scheduled in section 5a in the AR and trails lane; planned for release 1.3, with the directory (25.12–25.15) in release 2 (0087–0091, 0105). S1 leads (13 Dec 2026) and builds the Player with its screen layer (25.2, 25.8) and the directory (25.12–25.15); S8 runs the trails spike (25.1, 25.3) and the store listings; S5 builds the trail editor (25.4); S6 the cards, labels, stops, quizzes and the non-AR route (25.5–25.7, 25.9); D writes the hosting guide, the public-trail rules and the DPIA update (25.10, 25.11). **Run in parallel** (the owner's card, 13 Dec 2026): the spike starts after the release candidate, alongside WP21 and WP22, as a throwaway spike in `spikes/`; the blocks (WP25c) wait for the shared player (WP22b) and the trail editor, not the Player app; the rules and DPIA follow the spike; M13 waits for the Player, the blocks and the rules.
<!-- schedule:wp25 -->
**Schedule items** (`tools/plan/schedule.yaml`): WP25s after RC, GAMES; WP25a after WP25s, WP22b, WP21a, WP15b; WP25b after WP25s, WP22a; WP25c after WP22b, WP25b; WP25d after WP25s; WP25e after M13, WP19b.
<!-- /schedule:wp25 -->
- [ ] 25.1 Spec `docs/spec/20-trails.md`: stops, pinning (markers, GPS zones, visual positioning if approved), the trail pack format, cards, labels, quizzes, the screen layer, publishing and safeguards. (C)
- [ ] 25.2 **StoryStage Player** (0088): a play-only app for iPhone, iPad and Android, built from the same code with all creation features, the Prompter and the key store left out. It packages WP22.5's AR player (one shared player, 13 Dec 2026) and adds what trails need: it downloads a trail pack, recognises markers, triggers GPS zones, plays scenes with taps, choices, captions and audio, and works offline. App Store and Google Play privacy labels aim for "no data collected". (C; U publishes to the stores)
- [ ] 25.3 **App Clip spike (iPhone and iPad):** open the Player from a stop's QR or App Clip code without installing it. Physical codes have a small size limit (reported at about 15 MB), so the clip downloads each scene after it opens. Android has no equivalent (Google Play Instant closed in December 2025): Android visitors install the Player or use the AR pack fallback. (C)
- [ ] 25.4 **Trail editor** (in StoryStage, desktop and tablet; 0090): a list of stops; for each stop, its scene, its pin (printed marker, generated with a QR code, or a GPS zone with a radius on a map) and its card or quiz; a printable marker sheet; a size check against the download budget (about 10 MB per scene); export as a trail pack. (C)
- [ ] 25.5 **Spatial cards:** a card (title, text, image, read aloud) placed in the scene or at a stop, and a `show card` block. Text sizes follow the accessibility settings. (C)
- [ ] 25.6 **World-locked labels:** a label attached to a model or point, facing the viewer and readable at any distance, with a `label` block. (C)
- [ ] 25.7 **Stops, events and quizzes:** events "when the visitor arrives at this stop" and "when this is tapped"; an `ask question` block (multiple choice, branching on the answer). Answers and scores may be saved on the visitor's own device with their finished stops (27.2, [0099](decisions/0099-saved-progress.md)), and are never sent. “When this is tapped” and `ask question` join the list of interactive blocks, so they do nothing in a linear film; whether “when the visitor arrives at this stop” does too is for this work package to decide ([0097](decisions/0097-scene-lengths-and-film-kind.md), “Films that leave StoryStage”). (C)
- [ ] 25.8 **The screen layer** (non-diegetic, Player only): an arrow to the next stop, trail progress, the stop list, captions and an accessibility menu. Diegetic signs in the world use existing props, text and billboards, and are taught rather than built. (C)
- [ ] 25.9 **Accessibility:** cards read aloud, text size settings, and a non-AR route through every trail (each stop as a card and a video) for visitors who can't hold up a phone or move round the site. (C)
- [ ] 25.10 **Publishing (option A, agreed 13 Dec 2026; 0089):** the venue or school hosts its trail pack on its own website, and each stop's QR code points there. No StoryStage server. The curated directory on storystage.org (option B) follows as an upgrade (M14, 25.12–25.15); hosting packs on storystage.org (option C) is not planned. (C drafts the hosting guide)
- [ ] 25.11 **Rules for public trails** (0089):
    - only at public places or partner venues, never on school grounds;
    - children's work published only with parental consent, with first-name or anonymous credits;
    - each venue signs a short agreement covering hosting, takedown and safeguarding;
    - location is checked on the device only and never stored or shared; no live tracking;
    - the DPIA is updated (WP17.3).

    (C drafts; U approves)

**Done when (M13):** a five-stop trail with two marker stops, two GPS stops and one quiz, built in the trail editor and hosted on a test website, plays offline in the Player on an iPhone, an iPad and an Android phone; opens from a QR code through the App Clip (if 25.3 passes); every stop has a non-AR route; and the DPIA covers public trails.

**Upgrade: the trails directory on storystage.org (option B, agreed 13 Dec 2026; milestone M14, after M13; 0091):**
- [ ] 25.12 **Directory pages** on storystage.org (the WordPress site): one page per approved trail with its venue, place, description, age guidance, accessibility notes, a link to the venue-hosted pack, and its QR codes; a listing by place and theme. The packs stay on the venues' websites. No accounts, uploads, comments, ratings or analytics. (C drafts; U publishes)
- [ ] 25.13 **Editorial process:** a venue submits a trail by email or form with its signed agreement (25.11); the StoryStage team checks the content, the credits and the consent record (the venue or school keeps the consent forms; the directory records only that consent exists), plays it end to end, and publishes. The editorial owner is Andrew Dakers (agreed 13 Dec 2026). (C drafts; U owns)
- [ ] 25.14 **Takedown and upkeep:** a "report a problem" contact on every trail page, removal within **5 working days** of a credible concern (agreed 13 Dec 2026), stated on the directory's pages, a yearly check that each listed pack still loads, and delisting when a venue's link breaks. (C drafts; U owns)
- [ ] 25.15 **Finding trails in the Player:** a "Trails near you" list read from a static file the directory publishes (names, places and pack links only), filtered on the device by the visitor's location, which is never sent. (C)

**Done when (M14):** three partner trails are listed on storystage.org, each found and played from the directory and from the Player's list; a test takedown completes within 5 working days; and the DPIA covers the directory.

### WP26: Stage effects
**Objective:** the stage's lights and pictures as rich as a film needs: a glow on items that light themselves, shadows, particle effects, lights you can place and camera looks, each the same in an exported film on every device (0093).
**Depends on:** WP5 (the stage, its quality setting 5.6 and fixed-time-step export 5.5), WP4 (the story API's blocks), WP7 and WP7c (Blocks and Tiles), WP3 (Backstage items for the glow and the lights). Scheduled in section 5a in the Stage effects lane, after the launch, one effect after another (the owner, 22 Dec 2026). S3 builds the stage side; S6 the story API and Tiles; S5 Blocks; S4 the `glows` mark, the lights' Backstage items and the particle textures; D Learn's words; S7 the Prompter's catalogue.
<!-- schedule:wp26 -->
**Schedule items** (`tools/plan/schedule.yaml`): WP26a after LAUNCH; WP26b after WP26a; WP26c after WP26b; WP26d after WP26c; WP26e after WP26d.
<!-- /schedule:wp26 -->
- [x] 26.1 Spec `docs/spec/21-stage-effects.md` (S4 with S3 and S6): what each effect does on the stage, its blocks and words, its `standard` and `low` versions and their cost on the reference Chromebook, and how export draws it. (C)
- [x] 26.2 **Glow** (storystage/storystage2#1154): `glows: true` on a Backstage item (S4: the Sun, the Dragonflame, the fireball, the glowing flame); one glow layer for the marked items only, made only while one is in the scene, drawn alike live, in `picture()` and in export (S3). (C)
- [x] 26.3 **Shadows:** every model casts a shadow from the backdrop's light onto the ground and other models; `low` draws a soft dark patch under each object; a scene setting may turn them off. No new blocks. (C)
- [x] 26.4 **Particle effects:** smoke, sparkles, snow, rain, embers, a splash and bubbles, as a puff, a stream on an object for a time, or weather across the scene; blocks in both editors; seeded and stepped on export's fixed time step; CC0 textures. (C)
- [x] 26.5 **Lights you can place:** point lights and spotlights as objects from Backstage, unseen in the film, which can ride on a lantern or torch; brightness, colour and reach over a time; at most three in a scene (0093). (C)
- [x] 26.6 **Camera looks:** focus blur on an object, colour looks (black and white, sepia, night, warm, cool), darkened corners and a sun flare, over a time; blocks on the camera. (C)
- [ ] 26.7 Learn tips and words for each effect (D), the Prompter's catalogue and an evaluation scene each (S7), and a test that exports a scene with every effect on two devices and compares the frames. (C) **24 Dec 2026:** the two-device test passed (`docs/test/results/effects-2026-12-24.md`), and S7's rows ran live, 21 of 23, with the other two reworded and not run again yet. D's tips and words are left.

**Done when:** each effect works in Rehearse, the Screening room and export; the reference scenes with all the effects on stay at 30 fps or better at `low` on the reference Chromebook; and a film exported on the Chromebook matches one exported on the desktop.

### WP27: Games and rides
**Objective:** treasure hunts, escape rooms, quizzes, train sets and simple rides: scores and items that last from scene to scene, progress that carries on next time, tracks to follow, and controls that work on every device (0098).
**Depends on:** the first update, 0.1.2, being out (0105; until 27 Dec 2026 it was the start of the pilot, 0098), and 10.12 (linear or interactive), as games are interactive films. 27.1 also follows 10.12 because both change the format. 27.2 needs 27.1 and the owner's approval of the updated DPIA (17.3); 27.5 needs 27.4. Tracks (27.3) need none of the others.
<!-- schedule:wp27 -->
**Schedule items** (`tools/plan/schedule.yaml`): WP27a after UPDATE1; WP27t after WP27a; WP27b after UPDATE1, WP10e; WP27v after WP27b; WP27h after UPDATE1; WP27c after WP27b, WP27h; WP27d after UPDATE1, WP10e; WP27e after WP27d, GAMES; WP27f after WP27b; WP27w after WP27b; WP27x after WP27w, WP27a; WP27y after WP27w; WP27g after WP27t, WP27v, WP27c, WP27d, WP27f, WP27x; WP27l after WP27t, WP27v, WP27c, WP27d, WP27f, WP27x; WP27za after GAMES; WP27p after WP27za.
<!-- /schedule:wp27 -->
- [x] 27.1 **Variables for the whole film:** a score, an item or a choice lasts from scene to scene, starts afresh each time the film is played from the beginning, and is always at its start value in an export and in the automatic check. Rehearse can try a scene with chosen values. A new format version and a migration. S2 leads, with S4, S5 and S6. (C) **Built 29 to 30 Dec 2026** (#1572, #1594, #1615).
- [x] 27.2 **Progress saved on the device** ([0099](decisions/0099-saved-progress.md)): the scene reached, numbers, yes or no, choices from a list, and a trail's finished stops, quiz answers and scores; never words someone typed. "Carry on" or "Start again" when the film opens. Kept in the pupil's folder, apart from the `.storystage` file, until it's cleared; never sent, exported or shown to the Prompter; a school can switch it off. **Not built until the owner has approved the updated DPIA.** S8 leads, with S4, S5 and D. (C+U) **Built 28 to 30 Dec 2026** (#1611, #1621, #1624), after the owner approved the DPIA on 28 Dec (#1605).
- [x] 27.3 **Tracks:** a line through several points, open or looped, drawn in the scene view by pointer and by keyboard, and a "follow the track" block for anything that moves, the camera included, at a steady speed. S3 leads, with S4, S5 and S6. (C) **Built 30 Dec 2026:** the curve, the block, and drawing one in the scene view (#1561, #1573, #1646, #1678). The box waits for WP27x. **The box ticked 1 Jan 2027,** as WP27x is done.
- [x] 27.4 **Controls:** an on-screen joystick and up to two buttons, shown only when a scene uses them, and gamepads, through the same events as the keyboard; and a way to play without holding or dragging. S5 leads, with S2 and S6. (C) **30 Dec 2026:** the buttons for keys, the joystick with its two buttons, and gamepads are built (#1617, #1623, #1642, #1680), and the Prompter plans them (#1688). Left: the menus offer them, and a real gamepad is tried. The owner chose that day that **a held arrow key goes on at 2.5 metres a second,** after a single step as before, and that **each object answers its own clicks,** in every film (S2). **Finished 31 Dec 2026:** the menus offer them, the owner’s gamepad passed, held arrows and clicks for each object are in (#1713), two keys held at once both go on (#1754), and a keyboard lets go as the browser’s menu opens (#1762).
- [ ] 27.5 **Tilt steering trial,** after 27.4, in release 1.2 (0105): an iPad, an iPhone and an Android phone, in the browser and in the apps. Never the only way to play; readings never stored or sent. S8. (C+U)
- [x] 27.6 **The question blocks, built properly** ([0100](decisions/0100-question-blocks-hidden.md)): yes or no, words, a number and a whole number, by keyboard, touch and screen reader. S2 leads, with S5 and S6. Until then the menus don't offer them: S6 hides them before the next release. With them, the warning before a switch to linear (10.12) must count a scene that only one answer reaches, as a linear film always gets the empty one (S5; S2's find). (C) **Built 29 Dec 2026** (#1571, #1592, #1610).
- [ ] 27.7 **Learn, the Prompter and the teacher's notes** for all of it (D, S5, S7), with the check against the Children's code ([0101](decisions/0101-safety-in-games.md)). (C) **1 Jan 2027:** a first-time tip on showing a score is in (#1764). Left: the paid Prompter run on Monday 4 January, and D’s pages on the day of the release.
- [x] 27.8 **Five things from the review of what we left out of Alice** (the owner's yes, 27 Dec 2026; [0105](decisions/0105-release-plan-of-27-december.md), point 5): one question box, with a choice from a list, for all of 27.6; a score shown on the screen; "is the same word as"; chance for any value, and one of a list; and on-screen buttons for the keys a scene uses, with 27.4. One version of the file format for them all. S6 leads, with S2, S5, S7 and S4. An interactive film gets new chances each time it's played from the beginning (0105, point 9). (C) **Built 29 to 30 Dec 2026** (#1562, #1571, #1592, #1615, #1617).
- [x] 27.9 **A list that a scene remembers** (the owner, 30 Dec 2026; [0108](decisions/0108-more-starters-and-locked-methods.md); choice H of the Alice review), in the bigger release: a learner makes a scene variable that holds a list of numbers, words, or yes or no, changes one item of it, reads one, counts them, and goes through them in a loop, in Blocks and in Tiles. The program could already hold such a list, and play it; what's missing is making and changing one. Asking for an item that isn't there gives a clear message, not a stopped film. A list belongs to its scene: a film variable still holds no list, and progress saves none (spec 22). The Prompter reads a list, and learns to plan with one later. S6 leads and writes the design first, with S2, S4, S5, S7 and D. (C) **Built 30 Dec 2026** (#1657, #1659, #1660, #1662, #1664).
- [ ] 27.10 **Solid objects, driving and flying** (the owner, 2 Jan 2027; [0111](decisions/0111-0-3-and-1-0.md)), in 0.3: objects can block the way, and a viewer drives or flies something with a camera that follows it, by keyboard, touch and gamepad. Nothing in a film already made changes until its maker asks for it. S2 leads, with S3, S5, S6 and S7. (C; U tries it)
- [ ] 27.11 **Physics** (0111), in 0.3: things fall, roll, bounce and push each other. **A trial comes first** (S1, with S3): Havok is used only if its licence, its size and its speed on a Chromebook and the reference iPad pass, and if a film comes out the same every time, as exports and the automatic check need. If it doesn't pass, StoryStage's own simple falling and bouncing goes in instead, and the owner is told. (C; U tries it)

**Adopted on 2 January 2027** ([0111](decisions/0111-0-3-and-1-0.md)): solid objects, driving, flying and physics, in 0.3 (27.10, 27.11). They no longer wait for the pilot.

**Done when:** a three-scene treasure hunt keeps its score and items between scenes, and carries on after the app is closed and reopened; "Start again" clears it, a second pupil's folder doesn't show it, and the shared file doesn't hold it; a train goes round a looped track at a steady speed with a passenger and a camera on board, and exports the same way twice; both can be built in Blocks and in Tiles by keyboard alone; the scene holds 30 fps at `low` on the reference Chromebook; and the owner has approved the updated DPIA.

---

## 6b. Roadmap beyond the first release

| Item | What it adds | Builds on | Earliest |
|---|---|---|---|
| AR design mode and AR for audiences | A production staged and watched in AR; filming it (22.8, 22.9) comes later | WP21, WP22 | Release 1.1; filming in release 2 |
| Pathway to industry tools | Export to Unreal, Unity and Godot; pathway guide | WP20 | Release 1.2 |
| Projection mapping | Export for MapMap first, then classroom projection and the projection stage; Export to Pixera and the Deep Space room later | WP23 | Release 1.2; Pixera and Deep Space in release 2 |
| The chosen code editor | Remove or keep supporting the other editor, after the study | WP19.8 | After the pilot |
| Welsh | The first language after English (0040) | The translation file | Release 1.2 |
| Linux desktop app | Dropped from the first release | WP15.1 | If schools ask for it |
| Classroom relay for the Prompter | If option A or C is chosen first (24.3) | WP24.3 | Release 1.1 |
| Signed-in cloud saving | Google Drive and OneDrive save and open, signed in from StoryStage (8.5) | 0065; files in the school's own storage already reach both | If schools ask, and the DPIA can carry it |
| Multi-projector projection | Several projectors with blending, run from StoryStage rather than Pixera | WP23 | Release 2, if schools ask for it |
| **AR trails** | Productions pinned to places: a history trail round the school grounds, a museum or heritage-site trail, a literacy trail for an open evening. Visitors find a printed marker (poster, plaque or QR code) or reach a location, and the scene plays there in AR. A trail editor maps scenes to markers or places; trails download as offline packs. Markers first, then GPS zones; visual positioning only if the DPIA accepts it. Watched in the StoryStage apps on phones and tablets | WP25 (Player, trail editor, cards, quizzes); WP22 player and AR pack; museum scans (WP3.7); curriculum use cases (WP16) | Release 1.3; the directory in release 2 |
| **Games and rides** | Scores and items that last between scenes, progress saved on the device, tracks for trains and rides, and on-screen and gamepad controls ([0098](decisions/0098-games-and-rides.md)) | WP27, after the first update | 0.2.0, the bigger release after 0.1.2: Thursday 7 January 2027 |
| **Speech bubbles** | “Say” and “think” in a bubble that is part of the picture, as in Alice, with the captions kept for those who need them. In the same release: friendly names everywhere, arms that point, a better walk for realistic people, waves, and blocks the Alice test asked for | 5.14; 4.14 to 4.18, 5.11, 5.15, 7.25, 11.16 | The release after 0.2.0; drawings first |
| 8K films, a trial | Whether the Windows app can make a 7680 × 4320 film, as HEVC or a folder of still frames: the encoder, its licence, the time, the file's size, and what it adds on a big screen ([0103](decisions/0103-4k-films-and-stories-to-play.md)) | 11.10 (4K); useful to 23.12 (Deep Space), whose surfaces are about 6,500 pixels wide | Release 1.1 |
| Web page pack | A folder that a school puts on its own website, so an interactive production opens in any browser with nothing to install; perhaps a button to watch in a VR headset ([0103](decisions/0103-4k-films-and-stories-to-play.md)). To settle: its size, the licence rule for a film that leaves the school, what the page may hold about the makers, and older browsers | 22.5 (one shared player); headset viewing, for VR | Release 1.2, once designed |
| Solid objects, driving, flying and physics | Objects that block the way; arcade driving and flying with a chase camera; things that fall, roll and bounce, after a trial (Havok, if its licence, size and repeatability pass) | 27.10, 27.11 ([0111](decisions/0111-0-3-and-1-0.md)) | 0.3, late January 2027 |
| **Version 1.0, stable** | 0.3 with its faults mended and nothing new, tried on every kind of device | 18.8 (0111) | Mid-February 2027 |
| Films to DaVinci Resolve, to explore | Whether a linear film should also export for post-production in DaVinci Resolve (editing, colour, sound), beside the finished MP4: for example each scene as a video, the music, voices and sound effects as separate sounds, the captions, and a timeline file that puts them in order. The case first: who would use it (older learners, clubs, media courses), and what it teaches that the Screening room doesn’t. Then a small trial in the current free version: which timeline file it opens best (its manuals list EDL, AAF, Final Cut XML and OpenTimelineIO), what a school computer needs, and how credits and licences travel with the pieces. Interactive films stay out | 11.10 and 11.11 (films), 11.7 (the three tracks); it fits the pathway to industry tools (WP20) | To explore (the owner, 27 Dec 2026); no release yet |
| **Watching in VR** | A trial on a Quest headset first. If it passes, "Watch in VR" in the headset's browser, then the StoryStage Player on the Meta Store ([0107](decisions/0107-watching-in-vr.md)). Vision Pro only if schools ask | WP22.5, WP25.2; 22.10–22.12 | The trial once the bigger release is out; the rest in release 2 |
| Making music | A simple loop maker, music from free tools such as Chrome Music Lab or BandLab, or AI-generated music; music shown in captions. To settle: commercial music (school licences may cover class use but not films shared beyond the school), AI music licences and safeguarding. The Backstage sound shelf, your own sound files and the three tracks are in this version (0076, 11.7) | 11.7 | Release 2 |
| Voice-over and lip sync | Recorded voice per script line; Rhubarb Lip Sync | WP14.4 | Release 1.3; simple moving mouths in 1.1 |
| Concepts for older learners | Broadcast messages, records, maps, switch, breakpoints, easing curves | WP4.9 | Release 2 |
| BML-style sync points | Actions timed to words | WP4, WP14 | Release 2 |
| Public showcase | Sharing productions beyond the school | — | Not planned: it needs a server, moderation and heavier Children's code duties. Public trails at partner venues are the exception (WP25), hosted by the venue |

**AR trails: what to settle first** (a spike before release 1.3; agreed 13 Dec 2026: markers first, then GPS zones, and visual positioning only if the DPIA accepts it; 0087):

| How a stop is pinned | Precision | Where it works | Fit with StoryStage's rules | Order |
|---|---|---|---|---|
| **Printed marker** (poster, plaque or QR code) | On the marker | Anywhere a marker can go, indoors or out; offline | Good: no location is used at all | 1. Build first |
| **GPS zone** (the scene plays on arrival in a circle round a point) | Several metres outdoors; worse among tall buildings, poor indoors | Outdoors; needs a device with GPS | Good: the location is checked on the device and never stored or shared | 2. Add for outdoor routes |
| **Visual positioning** (ARCore Geospatial API; Apple's location anchors) | Often under a metre, pinned to a building or street feature | Google: wherever Street View has coverage. Apple: only listed cities | Conflicts with two rules: what the camera sees is sent to Google (or Apple) to be matched, and it needs a cloud key and a network | 3. Only if the DPIA accepts it |

- **How large a trail can be:** there is no technical limit, because each stop is pinned on its own; a trail can cover a school site, a park, a town centre, a borough or a longer route. The practical limits are: walking distance and supervision (trails stay on school grounds or at partner venues unless the teacher's risk assessment covers more); the download, since trails work offline and each scene is budgeted at about 10 MB (a 20-stop trail is about 200 MB); and, for visual positioning, coverage. Each stop still plays at table size or life size at its spot: pinning doesn't make a scene larger than its set.
- **Where trails are watched:**
    - **StoryStage apps on phones and tablets:** Android devices that support ARCore, and iPhones and iPads with ARKit. For visitors' own phones the apps must be in Google Play and the App Store, and the iOS app must run on iPhone as well as iPad.
    - **GPS zones need GPS:** phones and cellular tablets. Wi-Fi-only iPads, common in schools, have no GPS, so school iPads run marker trails only.
    - **No-app fallback:** each stop's printed QR code opens that scene from the AR pack in Scene Viewer (Android) or AR Quick Look (iPhone, iPad). The scene plays on a nearby surface but is not pinned to the spot, and has no taps or branching.
    - **Not supported:** Chromebooks, laptops and the browser version (WebXR image tracking isn't generally available in browsers), and headsets (unsuitable for walking routes).
    - **Offline:** the trail pack downloads before the visit (for example on school Wi-Fi), then plays without a signal.
- **Platform:** image tracking is native in ARKit and ARCore, so trails start in the StoryStage apps and the StoryStage Player (WP25).
- **Safeguarding:** location is checked on the device only and never stored or shared; no live tracking of children; the teacher does a risk assessment for outdoor trails; trail content and credits follow the AR pack rules (22.9).
- **Partners:** museums and heritage sites (for example, those whose CC0 scans are in Backstage) could host trails, under a written agreement.

---

## 7. Specs to write (in `docs/spec/`)

| File | Covers | WP |
|---|---|---|
| 00-architecture.md | Packages, boundaries, threads (UI, worker, native), data flow, where the key lives | WP0.5 |
| 01-ast.md | Node kinds, JSON schema, ids, edit operations, undo, text view | WP2.1 |
| 02-story-api.md | Classes, procedures, functions, details, joints, events, new StoryStage blocks | WP4.1 |
| 03-production-format.md | `.storystage` zip, scenes, running order, storyboard, script, frames, links | WP8.1 |
| 04-prompter.md | Protocol, context, tools, modes, story coach, plan before change, errors (from StoryStage 1 spec 01) | WP13.1 |
| 05-keys-privacy-switches.md | Wizard, key store per platform, policy and managed configuration (from StoryStage 1 spec 02) | WP15.3 |
| 06-speech.md | whisper WASM, voices, narration, speak line (from StoryStage 1 spec 03) | WP14 |
| 07-ux.md | The three tabs, states, words, accessibility (from StoryStage 1 spec 04) | WP12 |
| 08-export.md | Offscreen rendering, encoding, captions, titles, credits | WP11 |
| 09-testing.md | Levels, fake Claude, evaluation set, self-test, device budgets (from StoryStage 1 spec 05) | WP18 |
| 10-crosswalk.md | Joint and behaviour crosswalk: Alice, Looking Glass, VRM, H-Anim, BML, X3D, Unreal, Unity (from StoryStage2-crosswalk.md) | WP3.3, WP4 |
| 11-ar.md | AR design mode: placement, rehearsal, devices, safeguards | WP21 |
| 13-projection.md | Projection stage, surface rules, virtual projectors, bake renderer, classroom output, Export for projection and to Pixera, flash check | WP23 |
| 14-editors.md | The editor contract, options B and C, the switch, parity through the interfaces, study mode and its pseudonymous data | WP7, WP7c |
| 17-backstage.md | Manifest, sections, sources and licences, budgets, the import pipeline, licence capture, in-app sketches | WP3 |
| 19-alice-import.md | Reading Alice 3 worlds and turning them into one-scene productions: classes, objects and set-up, code, events, the report | WP9 |
| 15-security.md | Threat model (STRIDE) for every trust boundary, with a control and a test for each threat | WP0.9 |
| 16-scene-exchange.md | Versioned JSON Schema for scenes, keyframed transforms, cameras, audio cues and timing (metres, glTF Y-up), produced by the baker and consumed by the Unreal, Unity and Godot exports and Export for projection | WP22.2, WP20, WP23 |
| 12-ar-distribution.md | AR for audiences: experiences, the player's AR mode, the baker, AR pack (GLB, USDZ, page, QR), mixed-reality film, budgets, hosting, safeguards | WP22 |
| 20-trails.md | Trails and the Player: stops, pinning, trail pack, cards, labels, quizzes, screen layer, publishing, public-trail rules | WP25 |
| 21-stage-effects.md | Glow, shadows, particle effects, lights you can place, camera looks: on the stage, blocks, `low` versions, export | WP26 |
| 22-games-and-rides.md | Film variables, saved progress, tracks, controls, the tilt trial, question blocks, safety | WP27 |
| 23-dragging-in-play.md | Moving objects while a film plays, by mouse, touch and keyboard | WP7g |
| 24-tracks.md | Tracks for trains, rides and cameras | WP27a, WP27t, WP27x |

## 8. Where the owner is needed

| When | What | Why only the owner |
|---|---|---|
| M0 | Approve the new repository and organisation settings; send the CMU email, including the EA question (WP17.1, 17.7) | Accounts; correspondence in the owner's name |
| M1 | Choose reference devices; run spikes on them; go/no-go decisions | Devices; product decisions |
| M2–M4 | Approve the interface mock-ups (WP12.1); review the curriculum mapping with teachers (WP16.6); review the MakeHuman people (WP3.5); choose the storybook cast (WP3.6, 17.8), done in November with nothing to commission | Product and teaching judgement |
| M5 | Live Prompter runs with the owner's key | Costs and key stay with the owner |
| M6 | Code-signing certificate; Apple developer account; Google Play account; hosting the browser version | Purchases and accounts |
| M7 | Approve the DPIA and privacy notice; recruit pilot schools | Legal responsibility and relationships |
| M2–M7 | Agree the editor study design and decision rule; arrange consent and, ideally, an academic partner for ethical review (WP19.5, 19.6) | Research ethics; relationships with schools |
| M10 | Test AR packs on an Android phone and an iPad; decide the default credit setting for AR packs; agree hosting guidance for schools; approve the mixed-reality film safeguards | Devices; safeguarding judgement |
| M11 | Ideally a venue or college partner with licensed Pixera and real projectors, to try Export to Pixera's operator guide (the owner's PC tests Build in Pixera: spike 23.2, 21 Nov 2026); try a classroom projection | Hardware and partners |
| After the pilot starts | Approve the updated DPIA before saved progress is built (27.2); try tilt steering on an iPad, an iPhone and an Android phone (27.5); decide on rides in AR (0101). Solid objects, driving, flying and physics are decided (0111) | Legal responsibility; devices; product and safety judgement |
| M0–M1 | Classroom ground truth (1.11); teacher interviews (16.7); decide how the Prompter reaches a group (24.3) and where pupils' work lives (24.2); record your review hours for the capacity probe (1.12) | Relationships with schools; product decisions |
| Before the pilot | Decide who runs StoryStage after the pilot (maintainer, funding, support), for example a university partner, an education charity, or a relationship with CMU's Alice team | Long-term ownership |
| Throughout | Review pull requests from up to about eight parallel lanes (section 5a); answer `needs-owner` questions within a day or two, because the critical path waits on them | Review capacity sets the pace |

## 9. Risks

| Risk | Effect | Response |
|---|---|---|
| CMU's letter turns out narrower than its verbal agreement (0096) | Alice's models come out of Backstage; copies already made can't be called back | MakeHuman people, the commissioned storybook cast, Kenney and museum scans (WP3.5–3.7); keep the converter for users' own Alice worlds only if allowed |
| No Sims 2 models (EA permission unlikely) | Loss of the familiar Alice 3 people | MakeHuman for everyday people (WP3.5); the storybook cast as the recognisable hook (WP3.6) |
| A storybook character still has trade-mark or illustration rights | Character dropped or renamed | Rights check before commissioning (WP17.8); designs from public-domain sources only |
| Low-end Chromebooks or iPads too slow for Babylon.js or whisper | Poor experience on the devices schools have most | WP1 measures first; quality settings; smaller models; desktop-only voice input if needed |
| Android apps blocked on school Chromebooks | No Prompter on those Chromebooks | Browser version still works; ask schools to allow the app through managed Play |
| WebCodecs missing in a target webview | No MP4 export there | FFmpeg sidecar on desktop (WP11.5); export on another device |
| Too few rigged characters with mouths and hands | Weaker stories, lip sync limited | MakeHuman rigs and the commissioned cast both include mouth joints (WP3.5, 3.6); map CC0 rigs to the joint vocabulary |
| Building two products at once | StoryStage 1 pilot stalls | StoryStage 1 is limited to finishing TR1 and fixing pilot bugs |
| Prompter writes the learner's story | Defeats the storyboard's purpose | Story-coach rules, "doesn't write the story" eval category, teacher's Explain-only lock |
| App-store review delays | Late iPad release | Submit early test builds through TestFlight |
| AR viewers' limits (Scene Viewer plays only the first animation, about 10 MB, no morph targets) | AR packs simpler than the production | One GLB per scene; bake faces to bones or drop them; size check before export (WP22.4); the full production plays in StoryStage's AR mode |
| No reliable USDZ exporter for skinned animation from the web stack | No AR pack for iPads | Spike first (WP22.3); fall back to iPad AR in the StoryStage app only |
| Building two code editors takes longer than planned | Release slips, or the study has one editor | Separate lane from week 5 with 3 weeks of slack; fall back to option C for study schools only, finished in release 1.1 |
| Learners stay with whichever editor is the default, so preference data is weak | Study can't decide | Alternate the default between classes; the study tasks measure performance, not just preference; a decision rule agreed in advance |
| Two editors confuse learners or teachers | Poor first impressions | The teacher can lock one editor; clear names and looks; the teacher guide explains both |
| Pixera's API can't import surfaces, create projectors or calibrate, and its project format isn't published | Export to Pixera needs manual steps | A guided Build in Pixera step in the Windows app plus a one-page operator guide (0072); MapMap as a free alternative |
| The Prompter costs too much for whole classes, or the key can't reach a class set | Prompter limited to small groups | Prompter routes A to C (24.3) with mode routing to a lower-cost model; whole classes use StoryStage without the Prompter |
| School Wi-Fi isolates devices, so the classroom relay can't work | Option B fails in some schools | Spike in 24.3; fall back to option A |
| A shared production or script line tries to make the Prompter break its rules | Story-coach rule undermined | Learner text as delimited data (13.2); prompt-injection evaluation category (13.7) |
| Owner review becomes the bottleneck with many parallel lanes | The critical path slips | Cap at the number of lanes the owner can review; batch reviews; small pull requests; contracts reviewed first (section 5a) |

## 10. Ways of working (for Claude Code sessions)

- Start each session by reading `CLAUDE.md`, the session's brief in `handover/`, this workplan and the spec for the WP in hand.
- One WP task per pull request where practical. The pull request description names the WP task and the spec section, and ticks the box in this file.
- Tests first for `ast`, `runtime`, `production` and `prompter`. Every bug fix comes with a test that failed before it.
- Never put an API key in code, tests, fixtures or chat. Use the fake Claude server.
- Keep UI words in the learner's language (no "AST", "node" or "token" on screen).
- Check every new dependency's licence and add it to `NOTICE` in the same pull request.
- Anything needing the owner gets the `needs-owner` label and a one-line summary of the decision needed.
- **Parallel lanes:** one Claude Code session per lane (section 5a), each in its own git worktree and branch, keeping to its own packages. Code against the contracts from WP0.8; never change another lane's package without a contract pull request. Rebase on `main` daily. Critical-path items (section 5a) get reviewed first.

## 11. First session for Claude Code

> Read `docs/WORKPLAN.md`. Do WP0.1 to WP0.7 in order. For 0.1, list the GitHub settings you need the owner to change. Then open WP1 issues, one per spike task. Start with WP1.4 (interpreter and scheduler) and WP1.5 (typed Blockly), which need no devices. Report what you built, what passed, and what needs the owner. Then do WP0.8 (interface contracts) and WP0.9 (threat model), so the lanes in section 5a can start in parallel sessions, and start the capacity probe (1.12).
