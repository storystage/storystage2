# Wales: Curriculum for Wales (WP16.3)

- **Workplan:** 16.3, "Curriculum for Wales areas of learning and experience (science and technology; languages, literacy and communication; expressive arts) and the cross-curricular digital competence framework".
- **Checked:** 25 October 2026, against the Curriculum for Wales guidance on Hwb (below). Method, fit levels and ids: [README.md](README.md). Features, activities and arc templates: [features.md](features.md).
- **In force:** Curriculum for Wales, from 2022 and in every year group by 2026; no replacement planned.
- **How Wales is written:** each area of learning and experience has a few **statements of what matters**, which are mandatory, and **descriptions of learning** at five progression steps, which are guidance written as "I can …" statements. The rows below cite the statement of what matters and the progression step, and paraphrase the description. Schools design their own curriculum from these, so a mapping like this one helps teachers plan rather than ticking off fixed content.

## Progression steps and ages

Progression steps are reference points, not year groups: roughly ages 5 (step 1), 8 (step 2), 11 (step 3), 14 (step 4) and 16 (step 5). A learner aged 6 to 13 is working from step 1 towards step 4, so the rows below cover steps 1 to 4.

## Sources

| Short name | Document | Link |
|---|---|---|
| Science and technology | Curriculum for Wales: Science and Technology, statements of what matters and descriptions of learning | [hwb.gov.wales](https://hwb.gov.wales/curriculum-for-wales/science-and-technology/descriptions-of-learning/) |
| Languages | Curriculum for Wales: Languages, Literacy and Communication, descriptions of learning | [hwb.gov.wales](https://hwb.gov.wales/curriculum-for-wales/languages-literacy-and-communication/descriptions-of-learning/) |
| Expressive arts | Curriculum for Wales: Expressive Arts, introduction and descriptions of learning | [introduction](https://hwb.gov.wales/curriculum-for-wales/expressive-arts/), [descriptions](https://hwb.gov.wales/curriculum-for-wales/expressive-arts/descriptions-of-learning/) |
| Humanities | Curriculum for Wales: Humanities, descriptions of learning | [hwb.gov.wales](https://hwb.gov.wales/curriculum-for-wales/humanities/descriptions-of-learning/) |
| DCF | Curriculum for Wales: Digital Competence Framework (a mandatory cross-curricular skill) | [hwb.gov.wales](https://hwb.gov.wales/curriculum-for-wales/cross-curricular-skills-frameworks/digital-competence-framework-dcf/) |

**Film is a discipline here.** Wales's Expressive Arts area spans five disciplines: art, dance, drama, **film and digital media**, and music. No other nation names film-making as part of its curriculum at these ages, so this is StoryStage's most direct curriculum home.

**Welsh.** Welsh is compulsory in the Curriculum for Wales, and many learners are taught through Welsh. The languages descriptions are written for Welsh and English together. A StoryStage interface in English only would limit its use in Welsh-medium schools (see `mapping.md`, the questions for the owner).

## Science and technology: "Computation is the foundation for our digital world"

| Id | Step | Description of learning (paraphrased) | Features | Activity | Arc | Ages | Fit |
|---|---|---|---|---|---|---|---|
| `WA-ST-CO-1` | 1 | Spot, follow and begin to make sequences and patterns in everyday activities; begin to follow a sequence of instructions | `F-CODE`, `F-RUN` | `A-CODE` | `ARC-3` | 5–6 | Strong, with the teacher |
| `WA-ST-CO-2` | 2 | Create simple algorithms and begin to explain errors; follow algorithms to work out their purpose and predict what they will do | `F-CODE`, `F-RUN`, `F-CHK` | `A-CODE`, `A-DEBUG` | `ARC-3`, `ARC-TALE` | 6–8 | Strong |
| `WA-ST-CO-3` | 3 | Add conditions for control and decisions; use loops to make algorithms shorter; explain and debug algorithms | `F-CODE` (if, count, while, for each), `F-CHK`, `F-TXT` | `A-CODE`, `A-DEBUG` | `ARC-5` | 8–11 | Strong |
| `WA-ST-CO-3b` | 3 | Identify design choices that help or hinder the people using a system | `F-CODE` (events: when an object is clicked, when a key is pressed), `F-SCRN` | `A-SCREEN` | — | 8–11 | Partial |
| `WA-ST-CO-4` | 4 | Break problems down and choose suitable constructs to express solutions in different environments; plan and carry out tests to find errors | `F-CODE` (procedures, do together), `F-TXT` (a second environment), `F-CHK` (the storyboard as the test plan) | `A-CODE`, `A-DEBUG`, `A-TEXT` | `ARC-5` | 11–13 | Strong |
| `WA-ST-FE-3` | 3 | Explore how forces change the motion of objects; use simple models to describe the forces on an object (from "Forces and energy provide a foundation for understanding our universe") | `F-SET`, `F-CODE` | `A-EXPLAIN` | `ARC-EXPLAIN` | 8–11 | Partial: StoryStage animates, it doesn't simulate physics |

## Languages, literacy and communication

| Id | Statement and step | Description of learning (paraphrased) | Features | Activity | Arc | Ages | Fit |
|---|---|---|---|---|---|---|---|
| `WA-LLC-EX-1` | Expressing ourselves, step 1 | Begin to communicate using text, image, sound, **animation and video**; contribute to shared writing for different audiences and purposes | `F-SCN`, `F-FRM`, `F-SET`, `F-VOX`, `F-SND` | `A-RETELL`, `A-BOARD` | `ARC-3` | 5–6 | Strong |
| `WA-LLC-EX-2` | Expressing ourselves, step 2 | Speak clearly with varied expression and gesture; talk to plan writing; order writing logically; review work and explain changes | `F-VOX`, `F-LOG`, `F-SCN`, `F-SCRN` | `A-PLAN`, `A-PERFORM`, `A-SCREEN` | `ARC-3`, `ARC-5` | 6–8 | Strong |
| `WA-LLC-EX-3` | Expressing ourselves, step 3 | Vary expression, vocabulary and tone to engage an audience; reflect on and improve the clarity of spoken, written and **visual** communication | `F-SCR`, `F-VOX`, `F-FRM`, `F-SCRN` | `A-SCRIPT`, `A-PERFORM`, `A-SCREEN` | `ARC-5` | 8–11 | Strong |
| `WA-LLC-EX-4` | Expressing ourselves, step 4 | Choose and adapt language for a range of audiences and purposes; reflect on how to improve spoken, written and visual communication | `F-SCR`, `F-SCRN`, `F-EXP` | `A-SCRIPT`, `A-PUBLISH` | `ARC-5`, `ARC-SCENE` | 11–13 | Strong |
| `WA-LLC-LI-1` | Literature, step 1 | Retell stories; respond creatively to literature they hear, read or view | `F-BKS`, `F-SCN` | `A-RETELL` | `ARC-TALE` | 5–6 | Strong |
| `WA-LLC-LI-2` | Literature, step 2 | Retell stories creatively; adapt literature to create their own work; create their own literature | `F-LOG`, `F-SCN`, `F-SCR`, `F-BKS` | `A-RETELL`, `A-PLAN` | `ARC-TALE`, `ARC-MYTH` | 6–8 | Strong |
| `WA-LLC-LI-3` | Literature, step 3 | Use what they know of writing styles and genres to create their own work; consider plot, character, theme and context | `F-LOG`, `F-ARC`, `F-SCR` | `A-PLAN`, `A-SCRIPT` | `ARC-5`, `ARC-MYTH` | 8–11 | Strong |
| `WA-LLC-LI-4` | Literature, step 4 | Explore many genres, experimenting with creative forms and techniques; understand that literature can be interpreted in different ways | `F-SCR`, `F-SET`, `F-FRM`, `F-SCRN` | `A-SHAKES` (the same scene, staged two ways) | `ARC-SCENE` | 11–13 | Strong |

## Expressive arts (art, dance, drama, film and digital media, music)

| Id | Statement and step | Description of learning (paraphrased) | Features | Activity | Arc | Ages | Fit |
|---|---|---|---|---|---|---|---|
| `WA-EA-EX-1` | Exploring, steps 1–2 | Explore and experiment with creative techniques, tools and technologies, then choose suitable ones; ask how creative work is made | `F-SET`, `F-FRM`, `F-CODE` | `A-STAGE`, `A-BOARD` | — | 5–8 | Strong |
| `WA-EA-EX-3` | Exploring, step 3 | Experiment independently with technical control; explore how creative work communicates mood, feelings and ideas, and its effect on an audience | `F-SET` (lighting, fog, sky), `F-FRM` (camera), `F-SND` (music for mood), `F-SCRN` | `A-STAGE`, `A-SOUND`, `A-SCREEN` | `ARC-5` | 8–11 | Strong |
| `WA-EA-RE-2` | Responding and reflecting, steps 2–3 | Give and accept feedback as artist and audience; reflect and make improvements | `F-SCRN` (notes), `F-CHK` | `A-SCREEN` | — | 6–11 | Strong |
| `WA-EA-RE-4` | Responding and reflecting, step 4 | Evaluate their own and others' work with confidence, and how techniques make meaning | `F-SCRN` | `A-SCREEN` | — | 11–13 | Strong |
| `WA-EA-CR-2` | Creating, step 2 | Communicate ideas, feelings and memories for an audience; create designs and develop ideas with others; perform, produce, design, exhibit and share work for different audiences | The whole journey, `F-EXP` | `A-PLAN` to `A-PUBLISH` | `ARC-5` | 6–8 | Strong |
| `WA-EA-CR-3` | Creating, step 3 | Plan and communicate creative work for different audiences and purposes; share it, considering its impact on the audience | The whole journey | `A-PLAN` to `A-PUBLISH` | `ARC-5` | 8–11 | Strong |
| `WA-EA-CR-4` | Creating, step 4 | Show awareness of artistic intent and audience; consider themselves, others, the audience and **intellectual property** when creating work | `F-LIC`, `F-EXP` (credits) | `A-PUBLISH` | — | 11–13 | Strong |

**Music.** The Expressive Arts descriptions of learning are written for the whole area, not discipline by discipline, so music sits inside the rows above: choosing music and sound effects for a scene's mood and its effect on the audience is `WA-EA-EX-3`, and communicating with sound in a film is `WA-LLC-EX-1` (both checked again 29 November 2026, with the sound features). What StoryStage doesn't touch is making music.

## Humanities

| Id | Statement and step | Description of learning (paraphrased) | Features | Activity | Arc | Ages | Fit |
|---|---|---|---|---|---|---|---|
| `WA-HU-EV-3` | Events and human experiences, step 3 | Use evidence to explain how the past has been represented and interpreted in different ways | `F-BKS`, `F-SET`, `F-SCR` | `A-HISTORY` (making a representation, then discussing its choices) | `ARC-RECOUNT` | 8–11 | Partial |
| `WA-HU-EV-4` | Events and human experiences, step 4 | Explain why people interpret the past differently, from a range of evidence | `F-SCR`, `F-SCRN` | `A-HISTORY` | `ARC-RECOUNT` | 11–13 | Partial |

## Digital Competence Framework

| Id | Strand: element | Steps 1–4 (paraphrased) | Features | Activity | Arc | Ages | Fit |
|---|---|---|---|---|---|---|---|
| `WA-DCF-RIGHTS` | Citizenship: digital rights, licensing and ownership | Add their name to their work; know that work belongs to others; know when it's acceptable to use others' work and that credit is respect; avoid plagiarism and cite sources; understand copyright and act responsibly as a creator | `F-LIC` (the licence chosen on import, credits generated into the film), `F-EXP` (the learner's name in the credits) | `A-PUBLISH` | — | 5–13 | Strong |
| `WA-DCF-PLAN` | Producing: sourcing, searching and planning | Identify the steps to success; plan a digital task with success criteria; plan independently before starting | `F-LOG`, `F-SCN`, `F-FRM` (storyboard first), `F-CHK` (the storyboard as the success criteria) | `A-PLAN`, `A-BOARD` | `ARC-3`, `ARC-5` | 5–13 | Strong |
| `WA-DCF-CREATE` | Producing: creating digital content | Explore animation and video (step 1); create, edit and organise multimedia including animation and video (step 2); trim clips, use transitions (step 3); use animation with key frames and frame rate for audiences and purposes (step 4) | `F-SET`, `F-CODE`, `F-SCRN` (running order, transitions), `F-EXP` | `A-STAGE`, `A-CODE`, `A-PUBLISH` | `ARC-5` | 5–13 | Strong |
| `WA-DCF-EVAL` | Producing: evaluating and improving | Comment against success criteria; suggest improvements; invite feedback; improve for audience and purpose | `F-SCRN`, `F-CHK` | `A-SCREEN`, `A-DEBUG` | — | 5–13 | Strong |
| `WA-DCF-PSM` | Data and computational thinking: problem-solving and modelling | Follow and give instructions in order; spot errors (step 1); break problems down to predict outcomes, debug, change instructions for a different outcome, find loops (step 2); refine algorithms with loops and Boolean values, knowing order matters (step 3); create a simple model (step 4) | `F-CODE`, `F-RUN`, `F-CHK`, `F-PLAN` | `A-CODE`, `A-DEBUG`, `A-EXPLAIN` | `ARC-5` | 5–13 | Strong |
| `WA-DCF-COLLAB` | Interacting and collaborating: collaboration; storing and sharing | Work together on digital tasks; store and share work | `.storystage` files (a group shares one production on one device or by file) | `A-SCREEN` | — | 5–13 | Partial: StoryStage has no shared online space by design |
| `WA-DCF-SAFE` | Citizenship: health and well-being; online behaviour | Use technology safely and kindly | The Prompter's safeguards (17.5) | — | — | 5–13 | Partial |

## No touch point

Science and technology's sensors and actuators, networks, data storage and data-set descriptions (computation, steps 3–4); the living things and matter statements; the DCF's data and information literacy element and identity, image and reputation element; the languages descriptions on handwriting and spelling; dance, and making music (singing, playing and composing), in expressive arts.

## What Wales shows

- **Wales is StoryStage's most natural home.** Film and digital media is a discipline of Expressive Arts; the languages descriptions name animation from step 1; and the Digital Competence Framework asks for animation, key frames and transitions (creating), planning against success criteria (planning), and credit and copyright (digital rights, licensing and ownership).
- **StoryStage's design choices are curriculum requirements here.** Storyboard first (decision 0012) is the DCF's "plan before starting"; the storyboard check is "evaluate against success criteria"; licence capture and film credits (WP3.12, 11.4) are "digital rights, licensing and ownership".
- **Computation fits strongly from step 2 to step 4** (algorithms, prediction, conditions, loops, debugging, test plans).
- **The Welsh-language question matters more than anywhere else** (see `mapping.md`).
- **For the age decision (0030):** the descriptions fit from step 1 (about age 5) to step 4 (about 14), so 6–13 holds.
