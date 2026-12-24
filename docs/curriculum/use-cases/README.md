# Classroom use cases (WP16.6, part 2)

Nine lesson sequences built on the curriculum mapping ([../mapping.md](../mapping.md), section 6) and the curriculum arc templates ([../arc-templates.md](../arc-templates.md)). Between them they cover all four UK nations and ages 6 to 13.

- **Workplan:** 16.6, "6–10 classroom use cases with lesson outlines (C drafts; U reviews with teachers)". They feed the teacher guide (19.2) and the pilot (WP19).
- **Status:** draft, for the owner to review with teachers. The timings are estimates, to be tested in the pilot. Brought up to date on 29 Nov 2026 with sound (decision 0076) and the bundled voices (0068): each use case now says where voices, music and sound effects help. Use case 9 was added on 2 Dec 2026 to fill the progression map's gaps (variables, and events as input), with the maths and tests, scene variables and random whole number built for it (7.18).
- **Licence:** CC BY 4.0 (decision 0041). Teachers may copy and adapt them.

## The nine

| No. | Use case | Ages | Template | Main curriculum fit | Lessons |
|---|---|---|---|---|---|
| 1 | [A traditional tale in scenes](01-tale-in-scenes.md) | 6–8 | `tale` | Retelling tales; first programs | 4 |
| 2 | [Make it match the storyboard](02-match-the-storyboard.md) | 7–9 | 3-part | Algorithms, prediction, debugging | 3 |
| 3 | [Myths and legends](03-myths-and-legends.md) | 8–11 | `myth` | Myths and legends; settings, characters, plot | 5 |
| 4 | [Dialogue that moves the action on](04-dialogue-moves-action.md) | 9–11 | 5-part | Dialogue, performance, review | 4 |
| 5 | [Day and night](05-day-and-night.md) | 9–13 | `explain` | Earth and space; models; explanation | 3 |
| 6 | [Step into the past](06-historical-setting.md) | 6–9 | 3-part | Recreating a historical setting | 3 |
| 7 | [The same scene, staged two ways](07-two-stagings.md) | 11–13 | `scene` | Shakespeare; staging and interpretation; media | 4 |
| 8 | [Credit where it's due](08-credits-and-copyright.md) | 8–13 | any | Digital rights, licensing and ownership | 2 |
| 9 | [A scene that answers back](09-scene-answers-back.md) | 9–11 | 3-part | Events as input, selection, variables, testing | 3 |

## Where each one fits

| No. | England | Scotland | Wales | Northern Ireland |
|---|---|---|---|---|
| 1 | Years 1–3: English (fairy stories, traditional tales); computing KS1 | First level: `ENG 1-31a`, `TCH 1-15a` | Steps 1–2: literature; computation | KS1: talking and listening, reading; Using ICT |
| 2 | Computing KS1–KS2 | First and Second level: `TCH 1-14a`, `2-14a`, `2-15a` | Steps 2–3: computation; DCF problem-solving | KS1–2: Using ICT (Explore); maths |
| 3 | Years 3–6: English (myths, legends); history KS2 | Second level: `ENG 2-31a`, `ENG 2-19a` | Steps 2–3: literature | KS2: talking and listening, reading |
| 4 | Years 5–6: English (dialogue, performance) | Second level: `ENG 2-03a`, `EXA 2-14a` | Step 3: expressing ourselves | KS2: writing, drama |
| 5 | Year 5 and KS3: science (Earth and space) | First and Second level: `SCN 1-06a`, `SCN 2-06a` | Step 3: forces and energy | KS2: the world around us |
| 6 | KS1–KS2: history | First level: `SOC 1-03a`, `SOC 1-04a` | Steps 2–3: humanities | KS1–2: the world around us |
| 7 | KS3: English (Shakespeare) | Third level: `EXA 3-14a`, `ENG 3-31a` | Step 4: literature; expressive arts | KS3: English with Media Education; drama |
| 8 | Computing KS2–KS3 (respectful use) | `TCH 2-02a`, `3-02a` | DCF: digital rights, licensing and ownership | Using ICT (e-safety) |
| 9 | Years 5–6: computing KS2 | Second level: `TCH 2-14a`, `TCH 2-15a` | Step 3: computation; DCF problem-solving | KS2: Using ICT (Explore, Evaluate) |

Each use case gives the full list of ids, which link back to the nation pages.

## Sound in each one

| No. | What sound adds |
|---|---|
| 1 | Characters speak their lines; one sound effect at the right moment; music to open and close the tale |
| 2 | A sound that plays at the wrong moment is a sequencing bug to find |
| 3 | Music that changes with each part of the quest, and carries on into the next scene |
| 4 | Choosing each character's voice; pauses and timing heard, not just seen |
| 5 | A clear narration over quiet music: checking that the sound helps the explanation |
| 6 | The sounds of the place, chosen from evidence, and honesty about music that isn't from the period |
| 7 | Two pieces of music under the same words: how sound changes the meaning |
| 8 | Sounds have makers and licences too; the credits name them |
| 9 | Sounds as feedback: a chime for a right guess, a buzz for a wrong one |

## Common to all nine

- **Devices and groups:** one device per pair or three works best: one learner "drives" and the others direct, swapping each lesson. StoryStage runs in the apps or the browser version.
- **Storyboard first:** a scene's code editor opens only once the scene has a heading and a frame (decision 0012). That is the point, not an obstacle: every lesson plans before it builds.
- **Sketches, not drawings:** frames are built from the sketch library, which mirrors Backstage (decision 0014). If a character isn't in Backstage, learners place a labelled **stand-in** ("dragon") that keeps its code when the real model arrives.
- **The Prompter is optional.** Every use case works with the Prompter **Off**, and the browser version has none. Where a teacher has a key, each use case suggests a level (decision 0034: Off, Explain only, Plan only, Full); for now the school lock sets it, so agree it with the IT manager. The story coach asks questions; it never writes the learner's story or lines.
- **Voices:** the **speak line** block has a character say its script line aloud, in StoryStage's own voices (decision 0068), with captions always on. Each character keeps one voice for the film; learners can change it and hear it in **Settings › Voices** (Woman, Man, Girl, Boy or Animal; British or American English). **Say** shows a speech bubble without a voice. Speaking lines in the learners' own voices comes in a later release (WP14.4).
- **Music and sound effects:** Backstage's **sound shelf** has openly licensed music and effects. A **play** block plays a sound effect where the code puts it; music goes on each scene's **music timeline** (the Production stage's **Sound** view, **Add music…**), with fades, loops and music that carries on into the next scene. A film has three volumes (Speech, Music, Sound FX), and music is quieter under speech. Learners can **import a sound** of their own (MP3, WAV or M4A, up to 10 minutes), choosing its licence as for a model. The teacher guide's page 11 has the detail.
- **Sound in class:** headphones, or one group at a time on sound, keep a room of films bearable. A recording of a learner's voice is personal data: use one only as the school's policy allows, and keep it out of films shared outside school unless consent covers it.
- **Talk to type in class:** the microphone picks up everyone nearby, so another child's words can end up in the box. Learners talk close to the device, in a quieter corner if there is one, and read the words before they use them or press **Send**.
- **The check:** the "check against the storyboard" (WP11.6) works without the Prompter or the internet. Use it at the end of every coding lesson.
- **Personal information:** learners don't type real full names, addresses or other personal details into stories, scripts or the Prompter. Film credits use first names or initials, as the school's policy allows; sharing a film outside the school follows the school's consent arrangements.
- **Block names** follow Alice's vocabulary (move, turn, turn to face, say, speak line, play, wait, count up to, do together), as the Story API keeps it (`docs/spec/02-story-api.md`).
- **Accessibility:** both code editors work by keyboard; text size can be increased (decision 0035); captions are always on; **talk to type** (in Settings) can stand in for typing for learners who find typing hard.
