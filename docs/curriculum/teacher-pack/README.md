# The KS1–KS2 teacher pack (16.9)

The materials for teaching StoryStage to ages 6 to 11 (decision 0077). The use cases ([../use-cases/](../use-cases/)) are the lessons; this pack holds what helps teachers run them. It is published with the teacher guide (19.2) before the pilot, on its own page: [`website/teacher-pack/`](../../../website/teacher-pack/index.md), at `https://storystage.org/teacher-pack/`, which Settings › Help and guides links to.

- **Licence:** CC BY 4.0 (decision 0041).
- **Status:** being drafted by D from 29 Nov 2026.

| Part | What it is | Status |
|---|---|---|
| [progression-map.md](progression-map.md) | The use cases in order for ages 6–11, with what each adds in story, film, coding and sound, and the gaps by age 11. Its website version is [`website/teacher-pack/progression-map.md`](../../../website/teacher-pack/progression-map.md), with plain curriculum references for teachers: change both together | Draft, 29 Nov 2026 |
| [sheets/](sheets/) | Printable sheets, each an HTML source with its PDF: [the storyboard sheet](sheets/storyboard-sheet.pdf) (A4 landscape, six frames, with shot and length), [the story plan](sheets/story-plan-sheet.pdf) (title, logline as who, wants and but, synopsis and characters, then the traditional tale's five parts) and [the block cards](sheets/block-cards.pdf) (33 cards to cut out, worded as the Blocks editor shows them) | Draft, 29 Nov 2026 |
| [class-films.md](class-films.md) | The class films: a ready-made `.storystage` film for each use case that needs one (use case 1's model production; use case 2's storyboard with no code, its answer and two versions with a bug; use case 9's demonstration, its game with the count as a local, and the finished game). D specifies them; S4 builds them with the starter builder, into `class-films/` | Built by S4 (#1081) and checked in the browser build, 5 Dec 2026; linked on storystage.org's teacher-pack page, 6 Dec 2026; the Windows app's check to do. Made ahead of the review with teachers (16.6) at the owner's request, and changed with the use cases |
| [slides/](slides/) | Lesson slides for each of the nine use cases, and an extra lesson on markers (16.13): PowerPoint, to adapt, and PDF, each made from a Markdown source by `tools/teacher-slides` (see [slides/README.md](slides/README.md)) | Draft, 5 Dec 2026. Made ahead of the review with teachers, and changed with the use cases |

**Making the PDFs:** open each HTML file in Edge or Chrome and print it to PDF with headers and footers off, or run `msedge --headless --no-pdf-header-footer --print-to-pdf=<file>.pdf <file>.html`. Change the HTML, then make the PDF again.
