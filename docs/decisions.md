# Decisions

What is settled, and what the owner still has to decide. Settled decisions change only by the owner, recorded here with a date. If code or a spec needs a settled decision changed, open an issue labelled `needs-owner`; don't work around it.

## Settled

| Area | Decision | Date |
|---|---|---|
| Product | StoryStage 2: a rewrite on web technology, keeping the ideas, the Prompter design and (subject to licence) Alice's own models | 17 Oct 2026 |
| Start | Immediately | 17 Oct 2026 |
| Delivery | Tauri 2 apps on Windows, macOS, iPad (iOS) and Chromebook (Android, where allowed), all with the Prompter. A browser version on any device, with the Prompter switched off. Linux is not in the first release (decided 18 Oct 2026) | 17 Oct 2026; Linux dropped 18 Oct 2026 |
| Not before the release candidate | WP20 (pathway), WP21 (AR design mode), WP22 (AR for audiences) and WP23 (projection mapping) start only after the release candidate. Their spikes (1.9, 23.1, 23.2, 23.10) may run earlier, and Export for MapMap (23.11) comes in the first release's first update after the release candidate (0078) | 18 Oct 2026 |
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
| Prompter: plan before change | Show me how and Build it first show a numbered plan in plain words that the learner can reorder, edit, add to or delete; nothing changes until they press Build these steps. Plan only mode (`prompter.planOnly`) makes the learner build every block. From Roblox Studio's Planning Mode (WP13.9) | 18 Oct 2026 |
| Automatic check against the storyboard | StoryStage rehearses a frame offscreen and reports, in plain words, where the result differs from the storyboard (who is on screen, position, facing, framing, lines said, length, errors). Needs no Prompter or network; runs before export. From Roblox Studio's automated playtesting (WP11.6) | 18 Oct 2026 |
| Roblox | Roblox Studio is in the benchmark (design doc section 2). **No Export to Roblox** | 18 Oct 2026 |
| Backstage sources | Add KayKit, the 100Avatars series (CC0, VRM), Poly Pizza (CC0; CC-BY only with credit), Poly Haven and ambientCG for backdrops. Quaternius only if its licence allows. Not Mixamo or general Sketchfab in the shipped catalogue (WP3) | 18 Oct 2026 |
| Import into Backstage | On the device, no server: reduce to the device budget with glTF Transform, map the skeleton or mark "prop only", draw sketches, record licence and source. CC-BY credits go into film credits; non-commercial or "not sure" items stay in class and block the pathway and public distribution. `backstage.import` = off, teacher (default) or learners. No in-app browsing of open galleries; a Poly Pizza CC0-only search (`backstage.search`) is off until the DPIA decides (WP3.11, 3.12) | 18 Oct 2026 |
| Storyboard sketches | Generated from the 3D models (four facings, standard poses), at build time and in the app for imports. Outside drawings are still not imported (WP10.5) | 18 Oct 2026 |
| Backstage from the Storyboard | Backstage opens in a side panel from the sketch library; missing items are imported there, or placed as a labelled **stand-in** that keeps its code when the real model replaces it (WP10.9) | 18 Oct 2026 |
| Set the stage from the storyboard | The first time a scene opens, offer to place cast, props, set, backdrop and camera from the storyboard; one undo; no Prompter needed (WP10.10) | 18 Oct 2026 |
| Prompter models by mode | A lower-cost model for Explain, the story coach and the script check; a stronger model for Build it and Show me how; re-run the evaluation set before switching (WP24.3) | 18 Oct 2026 |
| Delivery | Eight Claude Code sessions plus a documents session, each owning its own packages (`handover/README.md`) | 20 Oct 2026 |
| Licence | StoryStage 2 is published under the **Apache License 2.0** (`LICENSE`). Permissive, with an explicit patent grant, so schools, partners and a future maintainer can reuse it; it matches the dependency policy. Documentation and curriculum material may take their own licence later (session D, WP17). | 21 Oct 2026 |
| App identifier | The apps keep the identifier `org.storystage.storystage2` (bundle id on iPad and macOS, application id on Android). It can't change after the first store release. It assumes StoryStage controls the `storystage.org` domain; if not, change it before WP15.4–15.6, the first signed store builds. | 21 Oct 2026 |
| Threat model owner | The threat model (WP0.9, `docs/spec/15-security.md`) is written by **S8**, as the session roster says, not by the first session as workplan section 11 suggested. Import code (8.4, 9.1, 10.4) and the transport (15.2) start only after it. | 21 Oct 2026 |
| Host interface | The studio is handed a **host interface** by the build it runs in (files, the Prompter transport or none, the policy in force), rather than detecting whether it is in Tauri or a browser (`docs/spec/00-architecture.md`, sections 1 and 6). S8 and S5 define it together when the studio first needs files or policy; it is a contract like the WP0.8 ones. | 21 Oct 2026 |
| Main branch bypass and merging | The owner, as organisation admin, may bypass the `main` ruleset in an emergency; nobody else can, and sessions acting through the owner's account never use it. S1 squash-merges its own WP0 contract and WP1 spike pull requests once the required checks pass, in stack order, and the owner reviews afterwards; other pull requests wait for the owner unless they say otherwise. | 21 Oct 2026 |
| Age range | Learners aged **6 to 13**, confirmed after the curriculum mapping (WP16a) found strong touch points in all four nations from age 5–6 to 14; replaces the provisional 0030 (0039) | 25 Oct 2026 |
| Fonts | Bricolage Grotesque and Atkinson Hyperlegible under OFL-1.1, Material Symbols Rounded (Apache-2.0). OFL-1.1 is allowed for font packages only; fonts are bundled, never loaded from Google Fonts (0031) | 25 Oct 2026 |
| Light theme | A light theme as well as the dark one in the first release; drawn as mock-ups and approved before any light-theme code is built (0032) | 25 Oct 2026 |
| Narrow windows | Designed for windows 1024 px wide and up; below that, a note asks to turn the iPad sideways or widen the window. No portrait layout in the first release (0033) | 25 Oct 2026 |
| Teacher Prompter levels | Four levels per class, as on screen 11: Off, Explain only, Plan only, Full. Full allows Show me how and Build it; the story coach is on at every level except Off. Expressed with the existing policy keys (0034) | 25 Oct 2026 |
| Zoom and text size | The three working tabs show 0033's note below 1024 px (two-dimensional layout, WCAG 1.4.10); Settings, Learn, set-up and dialogs reflow to 320 px; a Text size setting (100–150%) enlarges type (0035) | 25 Oct 2026 |
| Languages | English (UK) only in the first release; all strings in translation files so Welsh, Scottish Gaelic or Irish can follow (0036) | 25 Oct 2026 |
| Theme setting | Once light is approved: Dark (default), Light, or Match this device (0037) | 25 Oct 2026 |
| Light theme approved | The light theme as drawn (#62), with ok `#1C7431` and stop `#B0412A` (#71); light-theme code may be built (0038) | 25 Oct 2026 |
| AR is iPad-first | Spike 1.9 and AR design mode (WP21) are built and measured on the reference iPad (native ARKit in the Tauri iOS app). Android tablet AR works where supported, untested; no reference Android tablet unless the school IT managers (1.11) show schools have them. Revisit after M1 (0042) | 25 Oct 2026 |
| Update hosting and the updater key | Updates are static files on GitHub Releases, named in the DPIA. The owner generates the updater key and keeps an offline copy (0047) | 1 Nov 2026 |
| S8 merges its own pull requests | As S1 does under 0029, for #86, #87, #88, #98, #99, #100, #106 and #108 to #111; `contract` pull requests wait for S5's review (0048) | 1 Nov 2026 |
| Imported models in the file | A `.storystage` file holds a copy of every class-imported model the production uses, with its Backstage record. Shipped models stay out (0049) | 1 Nov 2026 |
| S2 merging | S2 squash-merges #90, #92, #94, #96, #97 and #101 in stack order once checks pass; the owner reviews afterwards. These six only (0050) | 1 Nov 2026 |
| Joints and optional events | Joints turn only. `viewEnter` and `viewExit` are added to 6.2. Occlusion waits for S3's measurement. Point-of-view and drag-while-playing events are left out (0051) | 1 Nov 2026 |
| S6 merging | S6 squash-merges its WP4 pull requests once checks pass; those changing the contract files wait for the other owner (0052) | 1 Nov 2026 |
| S3 merging | S3 squash-merges #114, #115, #117 and #118 in stack order once checks pass; the owner reviews afterwards. These four only (0053) | 1 Nov 2026 |
| Storyboard print | The Storyboard PDF (10.7) comes from a print layout and the device's print dialog (Save as PDF); no PDF library (0054) | 7 Nov 2026 |
| Story API open specification | Text CC BY 4.0, JSON files Apache-2.0; published as 0.9, a draft, with 1.0 at the release candidate; the owner decides changes, with no fixed comment period; in the repository with a GitHub release per version, and storystage.org ids (0055) | 8 Nov 2026 |
| Key entry | The Claude key is typed into a system dialog, never into the studio. Screen 10c's field becomes an Add key button. The iPad's dialog waits for the Apple developer account (0056) | 1 Nov 2026 |
| The speech model is bundled | The Tauri apps bundle the 32 MB default whisper model, so speech works offline from the first launch; the optional 78 MB model downloads on request, checked by the native layer (0057) | 8 Nov 2026 |
| Dictation in every field | Learners can dictate (on the device) into every field they type in, as Direction A draws, whether or not the Prompter is on; dictation gets its own policy key (S8) and spec 06 widens (S7) (0060) | 8 Nov 2026 |
| Welsh first | English (UK) only in the first release and the pilot (0036); Welsh is the first language added, in release 1.1; Scottish Gaelic and Irish later if schools ask (0040) | 25 Oct 2026 |
| Curriculum material licence | `docs/curriculum/` is published under CC BY 4.0; the code stays Apache-2.0 (0041) | 25 Oct 2026 |
| App store regions | The apps go into the UK and US app stores; the DPIA adds a US section (COPPA), the store builds follow Apple's Kids category and Google Play's Families rules, and the trade mark brief adds the US (0043) | 25 Oct 2026 |
| Mock-ups approved | The Direction A mock-ups, the three window sizes, screen 02c and the light theme are approved (12.1); 11b and the Tiles artwork stay open as the handoff says (0044) | 25 Oct 2026 |
| Website and guide licence | The website and teacher guide text (`website/`) are published under CC BY 4.0, like the curriculum material; the StoryStage name and logo are not covered (0045) | 25 Oct 2026 |
| Website and browser version | The website is **storystage.org**, on the existing Bluehost WordPress site (Elementor), updated through WPVibe; the browser version is static files at **app.storystage.org**, a separate origin. storystage.org.uk is not used (0046) | 25 Oct 2026 |
| Backstage search | Poly Pizza CC0 search is on for teachers by default, hidden from learners; models with "gun" as a word or compound in their name, tags or category are screened out; a school can switch it off (`backstage.search=false`) (0058) | 8 Nov 2026 |
| The optional speech model's host | The 78 MB model downloads from the speech-models-v1 GitHub release, the update host (0047); S8 merges #151, #152 and #155 when green (0061) | 8 Nov 2026 |
| Feedback by email | Teachers, parents and schools send feedback and Report a problem files to a StoryStage email address; the triager files anonymised GitHub issues with the templates; no form, no server; emails kept until the issue closes plus 12 months (0063) | 8 Nov 2026 |
| Where a pupil's work lives between lessons | Pupil folders in the app by default, inside the device user's data; Collect and Hand back through files to move work between devices; no signed-in cloud saving in the first release; to be confirmed after 1.11 (0065) | 8 Nov 2026 |
| Playback and Screening room packages | `packages/playback` (the driver that plays a production: runtime worker, stage and the production's player; used by Rehearse, the Screening room and export) and `packages/screening` (the Screening room's screen, mounted by the studio), both S2's (0067) | 8 Nov 2026 |
| The automatic check's package | `packages/check` (the automatic check against the storyboard: the comparison, its words and the runner; no React), S2's; each frame's latest result and kept flags saved in the film (0071) | 10 Nov 2026 |
| The shipped Backstage is bundled | The apps carry the whole shipped Backstage folder (624 MB on disk on 23 Nov 2026; the avatars' textures go to WebP, and on Android it ships in a Play install-time asset pack), so it works offline from the first launch; the browser version serves it from its own origin; `backstage.lock.json` pins the catalogue a release ships (0062) | 8 Nov 2026 |
| Where imported models live, and OBJ | A class Backstage on each device beside the pupil folders (a learner's import is theirs until the teacher promotes it); a model pack file between devices; productions still carry the models they use (0049); OBJ read in the app by a reader of our own (0066) | 8 Nov 2026 |
| Bundled voices | Speak line uses an open-source speech engine bundled with StoryStage, on every platform including the browser, with voices for adults and children, men and women, and animals; engine chosen by a spike after a licence and size check (0068). The spike chose Kokoro-82M, British English by default with an American English switch in Settings (spike 14.3, 10 Nov 2026) | 8 Nov 2026 |
| Collect on iPad and Android | On iPad and Android, which can't pick a folder, Collect saves one zip file with a folder per pupil inside, and Hand back opens one; desktop and Chromebooks keep folders ([0070](decisions/0070-collect-as-a-zip-on-ipad-and-android.md)) | 9 Nov 2026 |
| Export to Pixera | A guided Build in Pixera step in the Windows desktop app: it checks Pixera's screens and frame rate through the API, builds the timeline (media, layers, clips, cues) and saves; a one-page operator guide for the steps done in Pixera (screens, projectors, calibration). The browser and Chromebook versions point to the Windows version ([0072](decisions/0072-export-to-pixera-from-the-windows-app.md)) | 21 Nov 2026 |
| Drag posing | In the scene view's Pose panel, a learner drags a hand or foot and the arm or leg follows, by inverse kinematics, as one undo step; joints still only turn (0051) ([0073](decisions/0073-drag-posing-by-inverse-kinematics.md)) | 21 Nov 2026 |
| Parameters and a character's own moves | Parameters on a learner's procedures and functions, and procedures and functions on a character's class that every scene can use, in this version; class properties and `.a3c` export in the next; Alice's `isLetter`, `isDigit` and shape radii stay out ([0074](decisions/0074-parameters-and-character-moves.md)) | 21 Nov 2026 |
| Copy and paste of blocks | In both code editors, now, so they match before the editor study ([0075](decisions/0075-copy-and-paste-blocks.md)) | 21 Nov 2026 |
| Sound | This version: a Backstage shelf of openly licensed effects and music; your own sound files, trimmed once on import; Speech, Music and Sound FX tracks, each with its own volume, with music lowered under speech in the export; speech and effects placed by their blocks, music on a scene's Sound view timeline (start, trim, fade, loop, volume), carrying on over a cut until another clip starts, crossfading at the cut ([0076](decisions/0076-sound-library-imports-and-tracks.md)) | 21 Nov 2026 |
| Export for MapMap | Every version exports a MapMap project and one video per projector, with each face already mapped from the virtual projector, as well as Export to Pixera. In the first release's first update after the release candidate, with a first projection stage (a box, a wall, one virtual projector, the bake); built by S1 against MapMap's documented format and tested on Windows. Classroom projection (23.5) stays as planned ([0078](decisions/0078-export-for-mapmap.md)) | 2 Dec 2026 |
| Website site plan | storystage.org follows the owner's site plan: six menu items (How it works, For schools, For families, Screening room, Resources, About) and a Download button. The teacher guide and teacher pack stay top-level pages at their fixed addresses. Sign-ups go through a mailing-list service, linked, not embedded. Visitors are counted by cookieless analytics hosted on the site. The Screening room is a curated YouTube playlist of films that schools and families publish themselves with permission, linked, not embedded ([0079](decisions/0079-website-site-plan.md)) | 2 Dec 2026 |
| Public launch, starters, iPad, provider | StoryStage launches to the public on 18 Dec 2026: the apps for Windows, iPad and Android, and the browser version. Six story starters are built (16.10). On Apple devices it's released for iPad only, with a Mac app only if schools ask. StoryStage is a not-for-profit initiative of Sensonido Ltd (company 03929456), named wherever a provider or controller is needed ([0080](decisions/0080-public-launch-starters-ipad-provider.md)) | 2 Dec 2026 |

## Still to decide (owner)

| Decision | Needed by | Where |
|---|---|---|
| Approve or rewrite the purpose and vision statements (the age range is settled: 0039) | M0 | Design doc section 1 |
| Choose the reference Chromebook and iPad | Week 1.5, before the spikes (slack 0.5 weeks) | WP1.1 |
| Watch two or three TR1 lessons; talk to two school IT managers | M1 | WP1.11 |
| Interview five teachers on the job they'd hire StoryStage for | M1 | WP16.7 |
| How the Prompter reaches a group: A clubs and home (pilot default), B classroom relay, C keys by device management | M1 | WP24.3 |
| Where a pupil's work lives between lessons on shared devices | M1, before saving (8.4) is built | WP24.2 |
| Send the CMU and EA letters | Day one | WP17.1, 17.7 |
| Whether Quaternius's current licence allows shipping in Backstage | With the licence audit | WP3.1 |
| Budget for the storybook cast commission | M2 | WP3.6 |
| Record review hours for two weeks; confirm how many parallel sessions you can review | End of week 2 | WP1.12 |
| Approve the editor study design, co-designed with pilot teachers; look for a university partner | M2–M7 | WP19.5, 19.6 |
| Arrange a human security review of the key handling | Before the pilot | WP15.2 |
| Buy code-signing certificates; open Apple and Google developer accounts | M6 | WP15.4, 15.5 |
| Choose the pilot window around the Easter holidays | M7 | WP19 |
| Who runs StoryStage after the pilot (maintainer, funding, support) | Before the pilot | Design doc section 10 |
| Find a venue partner with real projectors to try Export to Pixera's operator guide (screens, projectors, calibration). Build in Pixera is tested on the owner's PC (RTX 2060, Pixera Creator 26.1; spike 23.2, 21 Nov) | M11 | WP23 |
| Which code editor continues, from the study | M12 | WP19.8 |
