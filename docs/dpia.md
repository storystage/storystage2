# Data protection impact assessment (WP17.3)

- **Status:** **draft for the owner's approval** (17.3 is "C drafts; U approves"). Not legal advice: section 8 lists the questions for a solicitor or data protection officer before the pilot.
- **Approved so far:** the parts on saved progress in games (F23, R21–R24, Q14), by the owner on 28 December 2026, and the parts on pictures on billboards (F24, R25–R27, Q15), by the owner on 30 December 2026. The rest is still a draft.
- **Written:** 8 November 2026, by session D, from the specs and decisions as they stand that day. Sections marked **To verify** describe things specified but not yet built; they are checked against the build before the pilot (WP19), and this document is updated then.
- **Covers:** StoryStage 2 as the first release will ship it (the apps for Windows, iPad and Android, and the browser version; a Mac app follows once Apple has checked it (0106)), the website `storystage.org`, updates, and the features planned for after the release candidate that the workplan says the DPIA must cover (AR, 21.5 and 22.8–22.9). Workplan 17.3 lists them; section 2.4 maps each one.
- **Follows** the structure of the ICO's DPIA template: the need (1), the processing (2), consultation (3), necessity and proportionality (4), risks (5), measures (6), sign-off (7). Annex A reviews the ICO Children's code's 15 standards. Annex B covers the US, because the apps are offered in US stores (decision 0043).
- **Ids:** F1–F24 are the data flows (section 2.1), R1–R27 the risks (section 5), Q1–Q15 the legal questions (section 8). Ids such as W8, L5, B2 or U6 are threats in the threat model (`docs/spec/15-security.md`). "The Anthropic note" is `docs/legal/anthropic-terms-under-18s.md` (#52), whose own requirements are also numbered R1–R10; they are always called "requirement Rn in the Anthropic note" here.
- **Feeds:** the privacy notice and the set-up wizard's consent text (17.4, `docs/privacy.md`), the app-store privacy labels (15.5), the teacher guide (19.2), and the pilot's consent and information sheets (19.6).

## 1. Why a DPIA is needed

StoryStage is used by children aged 6 to 13 (decision 0039), in schools and at home. The ICO lists processing children's personal data, and offering online services to children, among the cases where a DPIA is expected, and the Children's code (standard 2) asks for one. The design also involves:

- an AI service (Anthropic's Claude) receiving children's free text, in the United States;
- optional research use (the editor study, 7.13 and 19.5);
- camera use, in the AR features after the release candidate.

So a DPIA is required, and it is written before the features are built rather than after.

## 2. The processing

### 2.1 Nature: what StoryStage does with data

StoryStage is designed to process almost everything **on the device**. There are no accounts, no StoryStage server, no analytics and no advertising (CLAUDE.md rule 2). The only data that leaves a device does so in the flows marked **leaves the device** in the table below, and none of it goes to the StoryStage project.

| No. | Flow | Data | Where it goes | When | Status |
|---|---|---|---|---|---|
| F1 | **Productions** | The learner's own words (title, logline, synopsis, script, captions, names they type, and the headings and names they add to the credits in the Screening room, 11.8), the program, frame layouts, any imported models with their licence and source | The pupil's own **folder in the app**, inside the device user's app data (decision 0065), autosaved; or a `.storystage` file where the learner or teacher saves it. Work moves between devices only as files: the teacher **Collects** a class's work into, and **Hands it back** from, the school's own storage (a drive, OneDrive or Google Drive) through the system's file picker. StoryStage has no sign-in, so no new third party | Always | Specified (spec 03; 0065); building |
| F2 | **The Prompter** | The learner's request as text; the production, storyboard and program as text (spec 04 §2), including the scene as it's set up (its backdrop, camera and markers, and what's in it, with the names learners give things, or that the maker of an Alice world gave them, where they stand, and the first 200 characters of any 3D text, which may come from an Alice world the learner opened), and each model imported into the film, whether or not it's in a scene (its name, kind, joints, and description if it has one), and, in versions before 0.2, any retake notes written in the Screening room (up to 200 characters a scene); but never the headings and names in the film's credits, retake notes from version 0.2 on, or who made an imported model (spec 04 §2.6, with a test); the conversation so far | **Leaves the device:** to Anthropic's API (`api.anthropic.com`), under the Claude account of the adult who added the key | Only in the apps, only after an adult completes set-up, only at a level the teacher allows, only when the learner asks | The gate, key store and transport are built (#108, #109, #110, the leak scan #111), and building a request (#133); **to verify:** the Prompter panel and modes (WP13b) |
| F3 | **The Claude key** | The adult's API key, typed into the system's own dialog, never the studio (decision 0056) | The device's secure store; sent only to Anthropic with each request | When the Prompter is set up | Built (#109, #110), with the leak scan in CI (#111) |
| F4 | **Voice input** | Microphone audio between the learner tapping a microphone button and tapping it again, at most 30 seconds. It can include other people talking nearby | Turned into text on the device by whisper.cpp, in memory only, then zeroed and discarded. The text goes into the field for the learner to check (spec 06 §1.5–1.7) | In the apps, beside every text field except the key, with or without the Prompter (decision 0060); a school can turn it off with `speech.dictation` (spec 05 §5.5). Not in the browser version (15.6) | Specified (spec 06); **to verify** in the build |
| F5 | **The speech model** | None about the learner. Only the optional download reveals the device's IP address, to GitHub | The default model is built into the app (decision 0057), so voice input needs no download. **Leaves the device only on request:** if someone chooses the larger, more accurate model (78 MB) in Settings, the native layer downloads it once from a GitHub release on the update host (decisions 0047, 0061), to a temporary file, and keeps it only if its size and SHA-256 match the pin (spec 05 §5.3; threats M1–M3) | The default: never. The larger model: once, when asked for | Decided (0057); download **to verify** (S8) |
| F6 | **Speech output** | Text to be read aloud | The device's own voices only (voices marked `localService`) | When text is read aloud | Specified (14.2) |
| F7 | **Recorded lines** | The learner's recorded voice, for lines they choose to record | Inside the production file (spec 03 §1) | Release 1.3 (14.4, decision 0105), not the first release | Later |
| F8 | **Study logs** | A random id per session; which editor, switches, time per study task, errors, undos, help requests, and answers to two short questions per task. No names, program content, camera or voice | On the device until the teacher exports them as a file, then to the study team | Pilot schools only, when a school switches the study on (`study.enabled`) | Specified (7.13); spec 14 §5 not yet written |
| F9 | **Report a problem**, and **Report this reply** (spec 04 §4.6) | The versions, what the device can do, the policy in force, the self-test result, and the recent problems: for each, only the kind of error, where in StoryStage it happened, and a fixed sentence of ours, then scrubbed. **Until #1411, a report also kept the error's own words,** up to 500 characters each, which could hold a name from a film. **Settings › Self-test** makes a report of its own, to copy into a message: a check that failed on the open film could give that film's title, or an error's own words. It now says "the open film" or "the sample film", the kind of error and where it happened. **Every build made before #1411 has both gaps,** including the web app live on 26 December 2026 and those made from commit 9de85cd6; the person sees the whole report before sending it. A reported Prompter reply: the reason, the reply's words, the version, the mode and model, and the date | A file on the device that the teacher may attach to an email to the feedback address; the triager files an anonymised GitHub issue (decision 0063, `docs/feedback.md`). A reported reply is hidden on the device and goes only if an adult sends the email the app drafts; a worrying one is a safeguarding concern (`docs/feedback.md` §7) | When a teacher asks, or a learner reports a reply | Specified (18.5). **The address is live** (owner, 28 Nov 2026): `feedback@storystage.org`, forwarded by Bluehost to the project's Microsoft 365 mailbox; replies are sent as that address |
| F10 | **Settings, policy and counters** | The class's settings, the policy in force, the day's Prompter count, the update rollout bucket | The device only | Always | Specified (spec 05) |
| F11 | **Update checks** | None about the learner. The request reveals the device's IP address, the time, and the channel or held version in the file's address. Nothing else: no name for the app or updater, no installed version, no cookies and no number for the device. Checked on version 0.1.1 (S8, 27 Dec 2026): 122 requests recorded from an installed app to a stand-in for GitHub, 52 of them for installers. On the real GitHub, github.com redirects once, to release-assets.githubusercontent.com, as the stand-in did. The app's own requests to the real GitHub haven't been recorded | **Leaves the device:** GitHub Releases (decision 0047), at start-up, once a day at most, and also at the first start after the version changes, at each start of a version withdrawn for a fault, at each start while a downloaded update waits to be installed (in case that one has been withdrawn), if the school's policy now names another file, and on **Check for updates**. At any other start it shows what the last check found, with no request. The update itself is downloaded only when someone chooses it, or with Update automatically on, or where the school's policy says so (decision 0104) | The Windows app from the setup .exe, unless the school sets `update.channel=off`. A copy from the MSI never looks | Specified (spec 05 §4) |
| F12 | **App stores** | What Apple and Google collect as stores | Apple and Google, under their own terms | When the app is installed or updated | Outside StoryStage's control |
| F13 | **The website** | Visitors' IP addresses and requests, in the host's server logs | **Leaves the device:** Bluehost (Newfold Digital), which hosts `storystage.org` and `app.storystage.org` (0046) | When anyone visits | Live host; pages not yet published |
| F14 | **Backstage search** | A teacher's search words | **Leaves the device:** Poly Pizza's API | Teachers only, on unless the school sets `backstage.search=false`; models about guns screened out (decision 0058) | Specified; not built |
| F15 | **AR camera** | Camera images, used to place the set on a table | The device only; never to the Prompter | After the release candidate (21.5); `ar.enabled` | Later |
| F16 | **Mixed-reality films** | Video from the camera, with the performance on top | An MP4 on the device | After the release candidate (22.8); off unless the teacher sets `ar.recording` | Later |
| F18 | **The class list** | Pupils' first names, or a word and a picture, that open their folders | The device only, in the app's data. **Never** in a production, an export or a study log (threat PS3) | When a teacher sets up a class (screen 11) | Decided (0065); building (24.4) |
| F17 | **AR packs** | 3D files of the production, with credits | Shared as the school chooses (a website, Drive or OneDrive links) | After the release candidate (22.9) | Later |
| F19 | **The mailing list** | An adult's email address (and a name if they give it), which lists they joined (pilot interest, news, the release date), and when they agreed | **Leaves the device:** Mailchimp (Intuit, United States), as processor (0082). Signing up happens on Mailchimp's own page, linked from storystage.org, never embedded (0079). Double opt-in on; open and click tracking off | When an adult signs up | Planned (19.11); Mailchimp chosen (0082) |
| F20 | **Site statistics** | Counts of page views, with the page, the referring site and the kind of device; no cookies, no identifier across visits, IP addresses not stored | On `storystage.org` itself: Koko Analytics, a WordPress plugin keeping its counts in the site's database, with its cookie off; nothing sent to a third party (0079, 0082) | When anyone visits | Planned (19.9); Koko Analytics chosen (0082) |
| F21 | **The Screening room playlist** | A link to a film a school or family has published on YouTube, in an email to the feedback address; the film's public title, description and pictures | The feedback mailbox (as F9); the link added to a StoryStage playlist on YouTube, under Google's terms. The project never holds the film (0079) | When someone sends a link | Planned (19.12) |
| F22 | **The asset kit** (a Claude plugin for teachers, `tools/asset-kit`) | What a teacher shares with Claude to get it ready: scripts, photos of children's drawings, models, sounds, and what they type. A drawing or script can carry a child's name | **Leaves the device:** to Anthropic, under the teacher's own Claude account, which may be on the school's own plan (such as Team or Enterprise) or personal. Claude may also search the web for models and sounds. The kit's own tools work on local files and send none of them anywhere. From 0.4.0, making a film fetches StoryStage's public models and drawings from GitHub, and making a review video opens `app.storystage.org` in a browser on the same computer and fetches its voices: those hosts see the IP address and which files were fetched, never the script or film. The kit is downloaded from GitHub, which sees the device's IP address | Only when a teacher installs the kit and uses it. Never by learners, and never from inside StoryStage | First published 23 Dec 2026. The version out since 27 Dec 2026 is 0.4.0 |
| F23 | **Saved progress** (0099; spec 22, section 3) | For each film: the scene reached; numbers, and yes or no; choices from a list the maker wrote, saved as a place in that list; a fingerprint of the film, to tell whether it has changed; and the version number of the file itself. **No text at all,** and nothing about who is playing. What the film did because of an answer or a click can be saved, and that can show what somebody typed or meant | **The device only.** In the apps, a small file beside the film in the pupil's own folder; in the browser version, that browser's own storage. **Never** in the `.storystage` file, an export, "Collect", a report, a study log or a request to the Prompter. **A device's own backup** isn't StoryStage's doing, but may copy it: on Android, not from the build that turns backup off (S8), and it isn't released there before that; on iPad, iCloud may (to settle before that app is out); on Windows, a school's or family's own backup may | In a real play of an interactive film, at a change of scene. Never in Rehearse. On, unless a school sets `progress.save` to off | Decided (0099); approved by the owner, 28 Dec 2026; not built |
| F24 | **Pictures on billboards** (the owner, 30 Dec 2026) | A picture that somebody chooses from their device, or that comes in with an Alice world, for the front or back of a billboard. A box, ball or cylinder that wears a picture in an Alice world keeps it too (the owner, 30 Dec 2026): learners can't add one to a shape themselves, but can take it off and say where it's from. Everything said here of a billboard's picture is true of those. It can be a photo of a person, a child included, or a drawing with a name on it. Also a short description that somebody can type for screen readers, and where the picture came from | **Inside the film,** in the same place as the rest of it (F1). It goes wherever the film goes: collected work, a copy that's shared, and any exported video that shows the billboard or shape. **Never to Anthropic:** not the picture, its file's name or its description. Claude is told only that a billboard or shape has a picture | Only when somebody chooses a picture, or opens an Alice world that has one; not in an app where a school has switched it off (`pictures.add`). Pictures also arrive in a film that somebody else made, when a shared copy is opened or a teacher collects work: a school's switch stops adding, not films that already have pictures | Approved before it's built, for the bigger release |

**Never collected or sent anywhere:** location; contacts; device identifiers; advertising identifiers; usage analytics; crash reports sent automatically; camera images or audio to the Prompter (rule 3); anything to a StoryStage server (there is none). The asset kit (F22) is outside the app: there, a teacher can choose to share pictures with Claude.

### 2.2 Scope

- **Who:** learners aged 6 to 13; their teachers and club leaders; parents; the adult who holds the Claude key.
- **Personal data:**
  - **Ordinary:** whatever learners type into their productions (often first names in credits, sometimes more), the Prompter requests, pseudonymous study logs, IP addresses seen by hosts.
  - **Saved progress (F23)** isn't meant to hold personal data, and holds no names or typed words. In a pupil's own folder it's still about that pupil: how far they got, and what they chose or scored. If a film asks about the player, a saved choice could be sensitive, such as one about health.
  - **Special category:** not sought. But free text can contain anything a child chooses to type (health, family, beliefs), and voice is processed transiently (F4). The design keeps both on the device, except free text the learner chooses to send to the Prompter (F2): risk R1.
  - **Pictures (F24)** are the first way a photo can get into a film. A photo of a child is that child's personal data, and may show their school, home or friends. It can also show something sensitive, such as a disability or a faith. We don't seek any of this.
  - **Biometric data:** none. StoryStage doesn't look for faces in pictures or try to recognise anybody. Voice audio is turned into text and discarded; it isn't used to identify anyone. Camera images in AR (F15) aren't used for recognition.
- **Volume:** the pilot is 2 to 3 schools and a club (WP19.3); the first release could reach many schools in the UK and US.
- **Retention:** section 4.4.

### 2.3 Context

- **Children** are the main users, so the Children's code applies to the service as a matter of good practice at least; whether it applies in law to the parts that never leave the device is question Q1 (section 8).
- **Schools** decide whether and how StoryStage is used, on their own devices, under their own data protection policies. They are most likely the **controllers** of pupils' data processed in class (section 2.5).
- **AI:** children, and many adults, don't know how an AI reaches its answers, or that it can be wrong. The Prompter is optional and off by default (decision 0022). The four class levels (decision 0034) let a teacher choose how much of it pupils get.
- **Shared devices** are common in schools: risks R4 and R10.
- **Public concern:** AI tools for children and data leaving schools draw scrutiny. StoryStage's no-server design is an answer to that, and should be said plainly.
- **Codes and standards:** UK GDPR and the Data Protection Act 2018, as amended by the Data (Use and Access) Act 2025; the ICO's Children's code; the Department for Education's data protection guidance for schools; WCAG 2.2 AA; Anthropic's terms for products used by minors (`docs/legal/anthropic-terms-under-18s.md`); in the US, COPPA and state laws (Annex B).

### 2.4 The items workplan 17.3 lists

| Item in 17.3 | Where it is covered |
|---|---|
| The Prompter's data flow to Anthropic under the user's account | F2, F3; risks R1–R3, R9 |
| Scene pictures | **None are sent.** StoryStage 1 had an option to send a small picture of the scene; StoryStage 2 doesn't (rule 3; spec 04 §2.1; the gate refuses image content, spec 05 §2.3) |
| Speech, on the device | F4, F5, F6, F7; risk R11 |
| Shared devices (24.2, decided in 0065) and the Prompter route (24.3) | F1, F18; R4, R16, R10; Q6 |
| The AR camera (21.5) | F15; R8 |
| AR packs and mixed-reality films (22.8, 22.9) | F16, F17; R8 |
| The editor study (7.13, 19.5–19.6) | F8; R6 |
| Drive and OneDrive | F1; R13 |
| App-store privacy labels | Section 6.3 |
| The US (decision 0043) | Annex B |
| The website and update host (0046, 0047) | F11, F13; R12 |
| Backstage search (3.12, deferred to the DPIA) | F14; R14; decided in 0058 |
| Progress saved in games (27.2; decision 0099) | F23; R21, R22, R23, R24; Q14 |

### 2.5 Who is responsible for what (proposed; question Q2)

| Party | Role | For |
|---|---|---|
| **A school** (or club) using StoryStage | Controller | Pupils' data processed on its devices for its teaching: productions, study logs it exports, Prompter use under a key it holds, AR recordings |
| **The adult who holds the Claude key** (a teacher, club leader or, if Anthropic confirms, a parent) | Anthropic's customer; for a school's key, acting for the school | The Prompter requests sent under their key (F2) |
| **Anthropic** | Processor for the key holder's organisation, under Anthropic's Commercial Terms and data processing addendum | F2 |
| **Anthropic**, for the asset kit | Depends on the teacher's account (question Q13): the school's processor on the school's own plan, under the Commercial Terms; likely an independent controller on a personal account under the Consumer Terms | F22 |
| **A parent** using StoryStage at home | Likely within the household exemption | Their own family's use |
| **The StoryStage project:** Sensonido Limited, a company registered in England (03929456), whose not-for-profit initiative StoryStage is (decision 0080) | Controller | The website (F13), update checks (F11), the feedback mailbox (F9), and the editor study's data once received (F8) |
| **The StoryStage project** | Designer and provider | The design of everything else. It receives none of that data, but it decides what the app does with it, so it carries the duty to build privacy in: this DPIA |
| **Mailchimp (Intuit Inc.)**, the mailing-list service (0082) | Processor | F19 |
| **Google (YouTube)** | Independent controller of the films published on its service, and of the playlist page | F21 |
| **Bluehost (Newfold Digital), GitHub (Microsoft)** | Processors or independent controllers of their own logs, per their terms | GitHub: F5 (the optional model) and F11; Bluehost: F13, and forwarding the project's email (F9) |
| **Microsoft (Microsoft 365)** | The project's processor, under Microsoft's Products and Services Data Protection Addendum | F9: the mailbox that holds feedback emails, and the code of conduct's reports |
| **Apple, Google** | Independent controllers | F12 |
| **Google, Microsoft** (Drive, OneDrive) | The school's processors, under the school's existing agreements; StoryStage only saves files there through the system's file picker, with no sign-in of its own (0065) | F1, when a teacher chooses them |

## 3. Consultation

| Who | How | When | Status |
|---|---|---|---|
| Teachers | The five interviews (16.7) and the pilot teachers' review of the use cases (16.6) | Before the pilot | Planned |
| School IT managers | Classroom ground truth (1.11): devices, filters, device management, where work is kept | M1 | Planned |
| A school data protection officer | Review of this DPIA and the privacy notice, ideally a pilot school's DPO | Before the pilot | **To arrange** (owner) |
| Children | Through the pilot: whether they understand the Prompter's "AI" label and the privacy information written for them (section 6.2) | Pilot | Planned |
| Parents | The information sheets and consent for the editor study (19.6) | Before the pilot | Drafting (19.6) |
| A solicitor or privacy specialist | Section 8's questions | Before the pilot | **To arrange** (owner) |
| A US privacy specialist | Annex B | Before the US store listings | **To arrange** (owner) |
| An academic partner | Ethical review of the editor study (19.5–19.6) | Before the pilot | Being sought (owner) |

## 4. Necessity and proportionality

### 4.1 Lawful basis (proposed; question Q3)

| Processing | Who is controller | Proposed basis |
|---|---|---|
| Productions and settings, in class | The school | Public task (state schools), or legitimate interests (independent schools and clubs): teaching the curriculum (`docs/curriculum/`) |
| The Prompter, in class or a club | The school or club | As above. **Not consent:** a pupil can't freely refuse a classroom tool, and children can't agree to Anthropic's terms. The adult who sets up the Prompter agrees as Anthropic's customer, which is a contract matter, not the pupil's lawful basis |
| The editor study | The study team (the StoryStage project, with any university partner) | Public task (if a university leads) or legitimate interests, with the research safeguards of UK GDPR Article 89. **Research consent** (19.6) is still asked, as an ethical requirement, separate from the lawful basis |
| The asset kit, for class work | The school or club | As productions, above. The school decides whether staff may use Claude for pupils' work, and on which account |
| Website and update logs | The StoryStage project | Legitimate interests: delivering and securing the site and the apps |
| The mailing list | The StoryStage project | **Consent**, given by an adult on the service's sign-up page, with double opt-in; withdrawn by leaving the list at any time |
| Site statistics | The StoryStage project | Legitimate interests: knowing which pages help. Nothing is stored on or read from the visitor's device, so PECR's cookie rule doesn't apply |
| The Screening room playlist | The StoryStage project | Legitimate interests: showing films that their publishers asked to have shown, removed on request |
| At home | The parent | Household use; outside UK GDPR for the parent |
| Saved progress, in class | The school | As productions, above. At home, household use. **Rules on storing things on a device (PECR):** we think no consent is needed, because saving is part of the game the player opened, and it's used for nothing else. **To check** (Q14), as it's on by default |
| Pictures on billboards | The school, in class | As productions, above. At home, household use. A school's own rules on pupils' photos apply, and its permission to photograph a pupil may not cover putting the photo in a film or publishing it |

### 4.2 Data minimisation

- **Nothing is collected** that the feature doesn't need: no accounts, names, emails, ages, device identifiers or analytics.
- **The Prompter gets text, not pictures** (rule 3), and only what it needs: the current scene in full, other scenes summarised over budget (spec 04 §2.3).
- **Conversations aren't kept:** a conversation lives in memory and ends when the production closes (spec 04 §1, "never stored in a production").
- **Voice audio is discarded** after transcription (14.1).
- **Study logs** carry no names, program content, camera or voice (7.13), and use a fresh random id per session.
- **The update check** sends only a channel or a held version (spec 05 §4.1). The installed version isn't sent, nor the name of the app or updater, though on a device whose school holds a version (`update.pin`) the held one is normally the one installed. Downloading an update shows GitHub which version it is. The rollout bucket stays on the device.
- **Saved progress holds as little as a game needs to carry on.** Words that a player types are never saved: the file has no place for them. If a film keeps typed words in a variable, that variable starts again at its first value when someone carries on. StoryStage is built not to save numbers that a player types, such as an age or a phone number, but somebody who set out to make a film that kept one could find a way round this. For example, they could make a keypad out of objects to click, which StoryStage can't tell from a score.
- **Pictures on billboards (F24) are made afresh as they're added,** at most 2,048 pixels on the longer side. StoryStage keeps only what can be seen: the place and date a photo was taken, the camera, and any small copy hidden in the file are left behind. The file's name isn't kept either, as it can hold a child's name.

### 4.3 Accuracy

The Prompter can be wrong. It never decides anything about a learner: no marks, grades or assessments (requirement R9 in the Anthropic note), so its errors affect a production, not a person's record. Its changes are labelled undo steps (L8), and learners are taught to check them (teacher guide, page 5).

**Scores in games:** a pupil can change their own saved score, and teachers can't see scores in the app. So a score is never evidence for marking (R23).

### 4.4 Retention

| Data | Kept for |
|---|---|
| Prompter conversations | The open production only; never saved |
| Voice audio | Seconds; discarded after transcription |
| Productions | As long as the learner, school or parent keeps the file. The school's retention policy applies to school devices |
| Daily Prompter counts | The current day, on the device |
| Study logs on the device | Until exported. **Proposed:** the app deletes them from the device when the teacher confirms the export, and offers to delete unexported logs at the end of the study (to add to 7.13) |
| Study logs with the study team | **Open:** set by the study protocol (19.6). Proposed: pseudonymous logs kept until the editor decision (19.8) plus 12 months, then deleted |
| Diagnostic bundles | Until the teacher deletes the file. Feedback emails: until the issue is closed, plus 12 months (decision 0063) |
| Data sent to Anthropic | Anthropic's retention under the key holder's terms. **To check** (Q7) |
| What a teacher shares through the asset kit | Anthropic's retention under the teacher's account. On a personal account (checked 23 Dec 2026): a deleted chat leaves Anthropic's storage within 30 days; with Model Improvement on, chats may be kept de-identified for up to 5 years for training. On the school's own plan: the school's agreement |
| Website and update-check logs | The host's own retention. **To check** with Bluehost and GitHub (Q8) |
| The mailing list | Until the person leaves the list; the service deletes them under its terms. **Proposed:** a list unused for 2 years is deleted |
| Site statistics | Aggregated counts only. **Proposed:** kept 25 months, then deleted |
| Screening room links | The email, as feedback emails (decision 0063). A film stays on the playlist until its publisher or the project removes it |
| Saved progress | Until the player gets to the end of the film or chooses "Start again", or until the film is deleted for good. Stopping part-way, closing the app or a scene that fails doesn't clear it. Nor does a last scene that waits for the player, if no block in it ends it. If the film is in the bin, its progress is there with it. If a film moves to a different folder, or is brought back from the bin into a different one, its progress is deleted, as it may be somebody else's (S4 and S8 agree; new since 0099). If the film's scenes or blocks have changed since, its progress is deleted the next time somebody plays it, and they're told once that it starts from the beginning. If the file is of another kind, such as one from an older version, play starts again, and the next save replaces it. *Clearing at the end of a film, and when it has changed, was added on 28 Dec 2026 (S8 and S5; S1 agrees). It keeps less than the owner approved, never more. The end of a trail is decided with the trails.* If a school switches saving off, what's saved is deleted too, and StoryStage says so (owner, 28 Dec 2026). That needs a setting from the school that plainly says off. If the settings can't be read, or a word in them is misspelt, saving stops and nothing is deleted. No time limit (0099). A 90-day limit was offered, and the owner didn't choose it. A browser may clear its own storage sooner |
| Pictures on billboards | As long as the film. When a picture is removed or changed, the old one leaves the film the next time it's saved, though Undo can bring it back until the film is closed. In the apps, and in the browser version's own storage, the device also keeps up to five earlier versions of each film (spec 03, section 1.4), and the picture stays in those until newer versions replace them, or the film is deleted and the bin emptied. A new earlier version is kept only at the first save after a film is opened, and whenever somebody saves it themselves, so this can take several lessons. If nobody works on the film, they stay. When a later StoryStage changes a film to a new format, it also keeps the untouched original until the film is deleted and the bin emptied, and that can hold a picture removed since (not in this release, as older films have no pictures). It may be in collected work, shared copies and exported videos too, until those are deleted |

### 4.5 People's rights

Because StoryStage holds nothing centrally, most rights are exercised **on the device or with the school**:

- **Access, erasure, rectification:** the learner, teacher or parent opens, edits or deletes the production file. Requests about pupils' data go to the school as controller.
- **Prompter requests:** the key holder deals with Anthropic, under their account.
- **Study logs:** they are pseudonymous, and the study team can't link a log to a child without the session id. The information sheet (19.6) says how to withdraw: the teacher can delete a pupil's sessions before export, and, if the school keeps a key between session ids and pupils, the study team deletes on request.
- **Saved progress:** "Start again" deletes it at once, and is offered each time the film opens and while it plays. For a pupil's folder on a school device, requests go to the school.
- **Website and feedback:** `feedback@storystage.org`.
- **Complaints:** the ICO.

### 4.6 Transfers outside the UK

- **Anthropic** (US): a restricted transfer, made by the key holder's organisation. It relies on Anthropic's terms and data processing addendum. **To check** (Q7): the transfer mechanism (the UK Extension to the EU–US Data Privacy Framework, or the IDTA or UK Addendum in Anthropic's DPA), and say which in the privacy notice.
- **Anthropic, through the asset kit (F22):** a transfer made by the teacher or their school, under their own account's terms (Q13).
- **GitHub** (US) for update checks, the asset kit's download, and the models and drawings it fetches to make a film: IP addresses, and which files were fetched.
- **Bluehost:** **to check** where it hosts `storystage.org` (Q8).
- **Microsoft 365:** **to check** where the project's mailbox is stored (the tenant's data location, Q8).
- **Mailchimp (F19):** keeps the list in the United States. **To check** before the first sign-up (0082): Mailchimp's data processing terms, and the safeguard they rely on for UK data (the UK Extension to the EU–US Data Privacy Framework, or the UK's transfer addendum). The owner accepts the terms.

### 4.7 Processors and suppliers

Each must be named in the privacy notice: Mailchimp (F19), YouTube (F21), Anthropic (F2, F22), Bluehost (F13, and forwarding email), Microsoft 365 (the feedback mailbox, F9), GitHub (F11), Poly Pizza only if search is switched on (F14), and Google or Microsoft only as the school's own storage, when a teacher collects work there (F1).

## 5. Risks

Likelihood and severity before the measures in section 6: **remote**, **possible** or **probable**; **minimal**, **significant** or **severe**.

| No. | Risk to individuals | Likelihood | Severity | Before |
|---|---|---|---|---|
| R1 | A child types personal details (their name, school, address, worries) into the Prompter, and they go to Anthropic in the US (threat L5) | Probable | Significant | **High** |
| R2 | The Prompter shows a child something inappropriate, frightening or misleading, or a crafted production steers it (L2, L6) | Possible | Significant | Medium |
| R3 | The adult's key leaks or is misused (for example on a shared Windows login, W10), running up cost or exposing other data in that account | Possible | Significant | Medium |
| R4 | On a shared device, a pupil opens another pupil's work, or finds it in browser storage (B5) | Probable | Minimal to significant | Medium |
| R5 | A film shared publicly carries a child's full name, voice, face (in AR films, or a photo on a billboard or shape: R25) or school | Possible | Significant | Medium |
| R6 | Study logs are linked back to a child, or used beyond the study | Remote | Significant | Low |
| R7 | A diagnostic bundle carries personal data or the key to whoever receives it | Possible | Significant | Medium |
| R8 | AR camera images or mixed-reality films capture bystanders, a child's home, or children who didn't agree | Possible | Significant | Medium |
| R9 | Data sent to Anthropic is kept, used or disclosed beyond what the school expects | Remote | Significant | Low |
| R10 | Children or parents don't understand what the Prompter is or what it sees (transparency), or a child uses it without an adult's agreement | Possible | Significant | Medium |
| R11 | The microphone picks up more than the child meant, such as another child talking nearby, or audio leaves the device | Remote | Significant | Low |
| R12 | The website or update host tracks visitors (for example through WordPress plugins, Elementor's Google Fonts, or analytics) | Probable without checks | Minimal | Medium |
| R13 | A collected folder on the school's drive, OneDrive or Google Drive is readable by people who shouldn't see it (threat PS6) | Possible | Significant | Medium |
| R14 | Backstage search sends search words to a third party, and shows models that aren't moderated for children | Possible | Significant | Medium |
| R15 | The Prompter writes the child's story, or the child relies on it, against the child's best interests (standard 1) | Possible | Minimal | Low |
| R16 | Pupils' work is lost between lessons, for example a device is reset or a pupil gets a different device (threat PS4) | Possible | Significant | Medium |
| R17 | On a shared desktop login, a pupil reads another pupil's files on disk, outside the app (threat PS2) | Possible | Minimal to significant | Medium |
| R18 | A child signs up to the mailing list, or the list is exposed by the service | Possible | Minimal | Low |
| R19 | A film on the playlist identifies a child (a full name in the credits, title or description), or was published without the permission the school or family needs | Possible | Significant | Medium |
| R20 | A teacher shares a pupil's personal details with Claude through the asset kit (a name on a drawing, a face or a voice), or uses a personal account that allows training on it | Possible | Significant | Medium |
| R21 | On a shared device, someone sees another person's choices or scores. In the browser version, and on a shared desktop login, nothing keeps them apart | Probable | Minimal to significant | Medium |
| R22 | A film asks about the player, and what's saved shows something personal: their age, health or name | Possible | Significant | Medium |
| R23 | A score is used to judge a child, though it can be wrong, changed, or somebody else's | Possible | Minimal | Low |
| R24 | A device's own backup copies saved progress, films or the class list to somebody's personal cloud account, and nobody realises | Possible | Significant | Medium |
| R25 | A photo of a child is in a film that's shared or published, without that child's or their family's agreement (F24) | Possible | Significant | Medium |
| R26 | A picture carries something nobody can see, such as where a photo was taken, or somebody thinks they've removed it and it's still there | Possible | Significant | Medium |
| R27 | Somebody adds a picture to upset or embarrass another child, or one that isn't suitable for children | Possible | Significant | Medium |

## 6. Measures

### 6.1 Measures for each risk

| Risk | Measures | Who | Residual |
|---|---|---|---|
| R1 | Prompter off by default; a teacher chooses its level, or off (0034); plain words on the panel: "Don't type your name, address or other personal details" (requirement for S5); the system prompt tells it never to ask for personal details (13.8); text only, never pictures or audio (gate, spec 05 §2.3); conversations never saved; the adult's set-up says what is sent; teacher guide and lesson rules (use cases' common rules) | S5, S7, S8, D | **Medium.** Free text can't be filtered reliably, so this can be reduced, not removed. Accepted with the measures, because the Prompter is optional and the curriculum value doesn't depend on it (`docs/curriculum/mapping.md` §4). **Proposed extra** for S7: a local check that warns before sending text that looks like a phone number, email or postcode |
| R2 | Anthropic's child-safety measures and the guidelines for organisations serving minors (R1–R10 in the Anthropic note); the system prompt's safety rules; learner text passed as delimited data (spec 04 §2.4); no tool can write the story (L2); replies shown as plain text with no links (L6); the evaluation set's safety and injection categories (13.7); Stop and Undo; safeguarding guidance for teachers (teacher guide, page 5) | S7, D | Low |
| R3 | Key in the OS secure store, never in a file, never shown again (spec 05 §2); the gate (2.3); caps (2.4); the wizard asks for a spend-limited workspace and says the key belongs on the adult's own login (W10); Remove key | S8 | Low |
| R4 | **Decided (0065):** pupil folders in the app; each opens only by choosing that pupil's name, and nothing lists other pupils' productions; deleting asks first and goes to a bin the teacher empties (PS1); in the browser version, a banner while work isn't saved to a file, and a prompt to download (B5, 8.4) | S4, S5, S8 | Low |
| R5 | The Credits section (11.8), where learners add names to a film, always shows a reminder beside them: "Use first names only, unless your teacher, parent or carer says you can use full names." It reminds and doesn't block, so the teacher guide asks schools to agree full names with parents first. Nothing fills names in from the class list, and a film with no names exports as usual. An Alice Player file (`.a3w`) can name the pupil who made a model: the name goes in the credits only if someone chooses to use it, in a box they can change first, with a first-name reminder beside it (0095); licences block public export where they must (3.12); teacher guide and use cases on school consent arrangements; key-shaped text is scanned before save and export (threat F11 in `docs/spec/15-security.md`) | S1, S2, D | Low |
| R6 | Pseudonymous logs with a fresh id per session, no names, content, camera or voice (7.13); on the device until a teacher exports; the study's information sheets and consent (19.6); ethical review; deletion on the device after export (proposed, 4.4) | S5, S6, D, owner | Low |
| R7 | Logs scrubbed, key never formatted (W8); a problem keeps its kind and place, never the error's own words (F9 says which builds came before this); the bundle is a file the teacher sees before sending; nothing sent automatically (18.5). **Proposed:** the bundle lists its contents in plain text, and leaves out production content unless the teacher adds it | S1 | Low |
| R8 | Camera images never leave the device and never go to the Prompter (21.5); recording off by default, teacher setting (`ar.recording`); a reminder about filming people before recording (22.8); no location data stored (22.9); `ar.enabled` lets a school turn AR off. **To revisit** when WP21–22 are specified | S2, S3, owner | Low (to revisit) |
| R9 | Anthropic's Commercial Terms: no training on customer content; the DPA; the key holder is the customer and can delete their workspace; the privacy notice names Anthropic and links its terms | Owner (Q7) | Low |
| R10 | An adult must complete set-up; the "AI" badge always shown, and its colour used for nothing else; "a computer program, not a person" (10b); privacy information written for children (6.2); the teacher guide; Learn's guided films | S5, S8, D | Low |
| R11 | The microphone is used only between tapping the button and tapping it again, for at most 30 seconds, and its tracks stop at the second tap, on Esc, on blur and when the page is hidden, so the system's microphone light goes off; audio stays in memory, is never written, logged or sent, and is zeroed after transcription; the text goes into the field for the learner to check, and nothing is sent to the Prompter until they press Send; the teacher guide tells classes that nearby voices can be typed, and to read the words first; the system's own microphone permission is asked the first time; the default model is in the app (0057), and the larger one downloads only on request, from the update host (GitHub, 0061); a school can turn voice input off; no microphone on the key field (spec 06; decisions 0057, 0060) | S7, S8 | Low (**to verify**, WP14a) |
| R12 | `website/README.md`'s pre-publish check (no statistics plugins but the self-hosted, cookieless counter of 0079, no Google Fonts or Font Awesome from a CDN, no visitor cookies, nothing from third parties); the browser version on its own origin with no third-party requests (B2); the update check holds nothing about the device (U6); `update.channel=off` | Owner, S8 | Low once the check is done |
| R13 | StoryStage never signs in to Google or Microsoft (8.5 is off the first release, 0065); files go there only through the system's file picker, under the school's own sharing settings; the teacher guide (24.7) says to collect into a staff-only folder (PS6) | S8, D | Low |
| R14 | **Decided (0058):** search is for teachers only, never learners, so no child's search words leave the device; models about guns are screened out by whole-word and compound match; every import still shows its report before reaching a class (3.11); a school can switch search off. The owner chose "on for teachers by default" over the recommended "off by default". The screen is a keyword filter, not moderation | S4, S8 | Low |
| R15 | No tool can write the logline, synopsis or script (spec 04 §3.4); the story coach only asks; plan before change; the teacher levels | S7 | Low |
| R16 | Autosave and backups (8.4); Collect and Hand back; Settings shows when work was last collected (PS4) | S4, S8 | Low |
| R17 | **Accepted** (0065, PS2), and said plainly to schools: folders stop slips and casual looking, not a determined pupil reading files on a shared desktop login. Per-pupil sign-in on the device removes it; the teacher guide recommends it where the school has it | Owner, D | Medium (accepted) |
| R18 | Sign-ups say they are for adults; double opt-in; open and click tracking off (0082); Mailchimp's page is linked, not embedded, so nothing loads on the site; the privacy notice names the service; a processor agreement with it (19.11) | Owner | Low |
| R19 | The Screening room page asks for permission from parents or guardians and teachers, and for no full names or other personal details in the film, its title or description; the project checks each film against a checklist before adding it (19.12), and removes it on request; the site links to the playlist and never embeds it | Owner, D | Low |
| R20 | The kit is for adults, optional and separate from the app; its rules and README, the website and the teacher guide tell teachers to follow the school's policy and leave out pupils' names, faces and voices; **decided (owner, 23 Dec 2026):** teachers are told to use the school's own Claude plan, and a personal account only when the school doesn't have one, with Model Improvement turned off first (the guide, the privacy notice and Resources); the guide says to delete the chat afterwards; class work is credited "made by our class". These are instructions, not controls: nothing in the kit can stop a teacher sharing a name or a face | S4, D | Medium (Q13) |
| R21 | Each pupil's folder keeps its own; "Carry on" or "Start again" is asked before any progress shows, with neither pushed; "Start again" is easy to find while playing; a school can switch saving off, which also deletes what's saved (only a setting from the school does this, so that a file made by a learner can't wipe everyone's progress); the teacher guide tells schools that share devices about both. **Limits:** the browser version has no folders and no school setting, and R17's accepted risk applies on a shared login | S8, S5, S2, D | **Medium** (approved by the owner, 28 Dec 2026). Low where each pupil has a folder or their own sign-in |
| R22 | No place in the file for text, tested on writing and on reading; the rule in spec 22, section 3.1, keeps typed numbers out, and if it can't tell, the value isn't saved; a line beside the question blocks and in the teacher guide: "Ask about the story, not the player"; everything stays on the device. **These are partly instructions:** nothing stops a maker writing a personal question with a list of answers, and keeping text out doesn't help there | S6, S2, S8, D | **Medium** (approved by the owner, 28 Dec 2026) |
| R23 | Teachers can't see scores in the app; the teacher guide says not to use them for marking; no leaderboards or streaks (0101) | D, S5 | Low |
| R24 | **Android:** backup turned off in the app, for the cloud and for moving to a new device, on Android 7 and later. Tried on an Android 14 emulator only, and some makers' devices may still copy when moving to a new device. **iPad:** to settle before that app is out: whether the class list can be left out, and what the privacy notice says. **Everywhere:** families and schools are told to save their own copies | S8, D | Low on Android with the fix. Not yet judged for the iPad |
| R25 | One plain sentence wherever a picture is added: "Ask a teacher, parent or carer before you add a photo of a person. Anyone who watches your film will see it." It reminds and doesn't block. A school can switch adding pictures off in the apps (`pictures.add`), but not in the browser version, which reads no school settings. The teacher guide says what to agree before pupils use photos. The website's page on sharing a film says to check for photos of children, and our playlist takes no film that shows one. **These are partly instructions,** and a published film is hard to call back | S5, S8, D | Medium |
| R26 | Each picture is made afresh as it's added, tested with photos that carry a place, a date and a hidden small copy. A save leaves out any picture that no billboard or shape uses, tested by reading the saved film. A picture already inside a film that somebody opens is checked but not made afresh. StoryStage never writes hidden details into one, but a film changed with another program could have them. The file's name isn't kept, and the credits show a picture's credit and licence but never its description. No small picture in the film list, the bin or the storyboard shows it. The privacy notice says that earlier versions can still have it | S4, S5 | Low |
| R27 | Pictures stay on the device. There's no search for pictures and no gallery, and StoryStage doesn't send films from one pupil to another. A teacher sees the film when they collect it. A school can switch adding off in the apps, but not in the browser version. The teacher guide says to deal with an unkind picture as the school would on paper | S5, S8, D | Low |

### 6.2 Transparency (Children's code standard 4)

- **For adults:** the full privacy notice (`docs/privacy.md`), the website's privacy summary, the set-up wizard (10b), and the teacher guide.
- **For learners:** short, plain statements where the data is used, not just in a notice. For example:
  - on the Prompter panel: "The Prompter is a computer program. Your words go to a company called Anthropic to get an answer. Don't type your name or where you live";
  - by the microphone, the first time: "Your voice is turned into words on this device. The recording isn't kept";
  - in study mode: "Your teacher is helping with a study about the two code editors. It records which editor you use and how long tasks take, not your name or your film";
  - in games, for saved progress (F23), in the app's own words (S5 to place):
    - the first time a place is saved in a film, under the picture: "This device remembers your place in this story. Choose Start again to clear it." In the browser version: "This browser remembers your place in this story, but the browser may clear it. Anyone who uses this browser can see it. Choose Start again to clear it."
    - when a film with saved progress opens, before any of it shows: "Somebody has played this before on this device. Carry on from their place, or start again? Starting again clears it." It comes with the buttons "Carry on" and "Start again"
    - before a film moves to a different folder: "This also clears the saved place in this film, whoever it belongs to." For several films: "This also clears the saved places in these films, whoever they belong to."
    - when saving is off: "Your school has turned off saving, so this story starts from the beginning each time."
- A learner version of the privacy notice, for ages 6 to 9 and 10 to 13, is in `docs/privacy.md`.

### 6.3 App-store privacy labels (15.5)

The full store answers, checked against both stores' rules on 4 Dec 2026, are in [store-listings.md](store-listings.md).

**Proposed, for the owner and S8, to confirm with each store's current rules:**

- **Apple (App Privacy):** declare **"User Content: Other User Content"**, used for **App Functionality**, **not linked** to the user's identity, **not used for tracking**. The Prompter sends the learner's text to Anthropic, a third party that keeps it for a time, so it counts as collected even though StoryStage never sees it. Nothing else is collected. Being open here is safer than "Data Not Collected".
- **Google Play (Data safety):** declare **"App activity: other user-generated content"**, shared with Anthropic for app functionality, encrypted in transit, **optional** (the Prompter can be off), and say users can delete it (the key holder, through Anthropic).
- **Both:** no analytics SDKs, no advertising identifiers. If the apps join Apple's **Kids category** or Google's **Families** programme (Annex B), a parental gate guards the set-up wizard and every link that leaves the app.
- **Saved progress (F23):** no change expected. It stays on the device, and both stores' labels ask about data sent off it. **To confirm** against each store's current rules. Google's data safety form is answered only from a build that turns Android's backup off (R24).
- **Pictures on billboards (F24):** no change expected. They stay on the device, and are chosen with the device's own picker. **To confirm** on a real build for Android and iPad that the app asks for no permission to see photos.

## 7. Sign-off

| Item | Name and date | Notes |
|---|---|---|
| Measures approved by | **[owner]** | Integrate them into the work packages named in section 6 |
| Residual risks approved by | **[owner]** | R1, R17 (accepted, 0065), R20, R21, R22 and R25 stay **medium** with the measures. **R21 and R22: approved by the owner, 28 Dec 2026. R25: approved by the owner, 30 Dec 2026.** R24 isn't judged for the iPad yet; no residual risk is high, so prior consultation with the ICO isn't expected (to confirm, Q10) |
| Saved progress in games (F23) | The owner, 28 Dec 2026 | The parts on it were approved before it was built, as 0099 asks. Reviewed again before trails and the Player, which save quiz answers and finished stops on venues' shared tablets |
| Pictures on billboards (F24) | The owner, 30 Dec 2026 | The parts on it were approved before it was built. R25 stays **medium** with the measures, approved with them. Adding pictures starts switched on, also the owner's choice. The owner added pictures on shapes from Alice worlds the same day; what is kept, sent and shown is the same. If what is kept, sent or shown changes, it goes back to the owner |
| DPO or specialist advice | **[to arrange]** | Section 8 |
| Summary of advice | | |
| Advice accepted or overruled by | | If overruled, record why |
| Consultation responses reviewed by | | Section 3 |
| Kept under review by | Session D, then the owner | Reviewed: before the pilot (verifying "To verify" items); at each release; when WP21–22 (AR) are specified; when 24.3 is decided, and when 0065 is confirmed after 1.11; and when any new third party is proposed |

## 8. Questions for legal advice (before the pilot)

| No. | Question |
|---|---|
| Q1 | Does the Children's code apply in law to the parts of StoryStage that run only on the device and send the StoryStage project nothing? (This DPIA follows it throughout either way.) |
| Q2 | Are the roles in section 2.5 right, especially: the school as controller of Prompter use under its own key; the StoryStage project's position as a provider that receives no learner data; and a parent at home? |
| Q3 | Are the lawful bases in 4.1 right, especially for the Prompter in class, and for the editor study? |
| Q4 | What should the StoryStage project offer schools so they can do their own DPIAs: this document, a summary, a data processing statement? |
| Q5 | *Decided by the owner (0065): pupil folders on the device, and files through the school's own storage.* For advice: does accepting PS2 (R17) on shared desktop logins need anything more from schools than the teacher guide's recommendation of per-pupil sign-in? |
| Q6 | How the Prompter reaches a group (24.3): what changes for the DPIA under option B (the classroom relay) or C (keys on devices)? |
| Q7 | Anthropic: how long it keeps API inputs and outputs under the current Commercial Terms, and which UK transfer mechanism its DPA uses. |
| Q8 | Bluehost, GitHub and Microsoft 365: where the logs and the feedback mailbox are held, for how long, and under which terms. |
| Q9 | *Answered:* the default speech model ships inside the app (decision 0057); the optional larger model downloads on request from a GitHub release on the update host (decision 0061, spec 05 §5.3), so no new third party is added. |
| Q10 | With R1 at medium after measures, is prior consultation with the ICO needed? |
| Q11 | The Data (Use and Access) Act 2025's changes for services likely to be used by children: has anything commenced that changes this assessment? |
| Q12 | The US: Annex B. |
| Q13 | The asset kit (F22): are the roles in 2.5 right when a teacher uses the school's own Claude plan, and when they use a personal account? *Decided by the owner (23 Dec 2026): a personal account is only a fallback, when the school has no Claude plan.* For advice: is that enough for photos of children's drawings? |
| Q14 | Saved progress (F23) is on by default, has no time limit, and may be used by children on shared devices. Is it exempt from asking for consent under PECR, as part of what the player asked for? Does the Children's code expect it to be off by default, or to have a time limit? |
| Q15 | Pictures on billboards (F24): are a reminder, and a school's off switch in the apps only, enough for photos of children? The browser version reads no school settings, so a school can't switch adding off there. If it started switched off, the browser version would never have it, as only a school's settings can switch it on |

## Annex A: the ICO Children's code, standard by standard

| No. | Standard (paraphrased) | How StoryStage meets it | Gap or action |
|---|---|---|---|
| 1 | **Best interests of the child** come first in design | Storyboard first; the story stays the learner's; no ads, no engagement loops; a free tool for learning; accessibility to WCAG 2.2 AA. Games add no leaderboards, streaks, reminders to come back or rewards for time spent: a fixed rule (0101) | None |
| 2 | **Do a DPIA** | This document | Approve, then keep it under review (section 7) |
| 3 | **Age-appropriate application:** fit the protections to the ages using it | One design protects the youngest (6), with no age checks on children needed: the only adult gate is for the Claude key (17.5, R1) | None |
| 4 | **Transparency:** clear, prominent, age-appropriate privacy information, with "bite-sized" explanations at the point of use | Section 6.2; the learner version of the notice; the AI label. Players are told that something is saved, and how to clear it, the first time a place is saved and each time the film opens again | S5 to place the point-of-use explanations; test with children in the pilot |
| 5 | **Detrimental use of data:** no uses shown to be harmful to children's wellbeing | No profiling, ads, rankings or streaks; the Prompter doesn't grade (R9 in the Anthropic note). Learners can still put scores in their own games | None |
| 6 | **Policies and community standards:** uphold your own published terms | The privacy notice describes only what the app does; tests check the claims (for example that the browser build makes no third-party request, B2) | Publish terms of use with the release (owner) |
| 7 | **Default settings:** high privacy by default | Prompter off; voice input off until the learner turns it on, and then only between two taps of a button, on the device, with nothing sent; study off; search for teachers only (0058); no sign-in to Drive or OneDrive (0065); each pupil sees only their own folder; AR recording off; no names in a film's credits unless a learner types them, with a first-names reminder beside them (11.8) | **To weigh:** saved progress (F23) is **on** by default (0099). Reasons: StoryStage sends nothing, no typed words are kept, and "Start again" is asked every time. For advice: Q14. **Also to weigh:** adding pictures (F24) is **on** by default (the owner, 30 Dec 2026), as drawings and paintings are the likeliest use, a school can switch it off in the apps (not in the browser version), nothing is sent, and a reminder sits beside the button (Q15) |
| 8 | **Data minimisation** | Section 4.2 | None |
| 9 | **Data sharing:** don't disclose children's data unless there's a compelling reason | In the app: only to Anthropic, only when the learner asks the Prompter, only at a level the teacher allows, under the adult's agreement. Outside it, a teacher can choose to share class work with Claude through the asset kit (F22) | Q13 |
| 10 | **Geolocation:** off by default, obvious when on | No location is collected, including in AR (22.9) | None |
| 11 | **Parental controls:** tell the child when they're being monitored | The teacher levels, the school lock and study mode are controls. The learner is told when the study is on (6.2), and that a teacher can see Prompter plans saved with a frame (spec 04 §6.7) | S5: the learner-facing study notice and the plan-visibility note |
| 12 | **Profiling:** off by default | None at all | None |
| 13 | **Nudge techniques:** don't nudge children to give more data or weaken protections | No dark patterns; "Skip" is always offered in set-up; nothing rewards using the Prompter. "Carry on" and "Start again" look alike, and neither is pushed | S5 to keep the set-up's Skip as visible as Continue |
| 14 | **Connected toys and devices** | Not applicable | None |
| 15 | **Online tools:** help children exercise their rights and report concerns | Report a problem (18.5); the project's safeguarding steps (`docs/feedback.md` §7) and the teacher guide's; `feedback@storystage.org` (live, 28 Nov 2026). "Start again" deletes saved progress at once | Done: the owner approved the safeguarding steps (29 Nov 2026, #750). Before the pilot: a safeguarding adviser checks them; a deputy lead and training |

## Annex B: the United States (decision 0043)

**For review by a US privacy specialist before the US store listings.**

| Law or rule | What it asks | StoryStage's position | Question |
|---|---|---|---|
| **COPPA** (with the FTC's 2025 amendments) | An "operator" of an online service directed to children under 13 that collects their personal information needs verifiable parental consent, a notice, and security and retention rules | StoryStage collects nothing itself. The Prompter sends a child's text to Anthropic under an adult's key | Is StoryStage, the school, the adult key holder or Anthropic the operator for the Prompter flow? Does the adult's set-up count as consent, or does the school-authorisation route apply for schools? |
| **FERPA** | Schools' control of education records | Productions and study logs stay with the school | Are study logs education records once a school exports them? |
| **State student privacy laws** (for example California's SOPIPA) | No targeted ads, no selling or profiling of students' data by school services | StoryStage does none of these | Any state needing a signed data privacy agreement with schools (for example through the Student Data Privacy Consortium)? |
| **State children's design codes** | Vary by state, some under legal challenge | Annex A goes further than most | Which apply? |
| **Apple's Kids category** | No third-party analytics or ads; a parental gate before links leave the app or purchases | No analytics or ads; parental gate needed on set-up and links | Whether to join the Kids category (owner, with S8) |
| **Google Play's Families policy** | Similar, plus the Teacher Approved programme | As above | As above |

## Annex C: what changed from StoryStage 1

- **No scene pictures** go to the Prompter (StoryStage 1 had an opt-in picture).
- **No Linux,** so no Secret Service key store; no DPAPI fallback file (spec 05 §2.1).
- **New flows:** update checks (GitHub), the browser version on its own origin, study logs, pupil folders and the class list on the device (0065), Backstage import and search, and later AR.
- **Speech:** StoryStage 1 downloaded its model from Hugging Face; StoryStage 2 ships the default model in the app (0057), and the optional larger one comes from the update host on GitHub (0061). Voice input now works in every text field, not only for the Prompter (0060).
- **Problem reports:** StoryStage 1 opened a GitHub issue in the browser; StoryStage 2 builds a local file a teacher may attach to an email (18.5, decision 0063); issues are filed anonymised.
