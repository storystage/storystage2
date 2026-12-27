# 0083 How the Prompter reaches a group for the launch, and the voices' training credits

- **Status:** settled
- **Decided:** 4 Dec 2026, by the owner
- **Source:** S7's two cards after 14.1 and 14.3 were ticked: WP24.3 (`docs/spikes/24.3-classroom-relay.md`) and the credit for Kokoro's training recordings (spike finding 6, `docs/spikes/REPORT.md`). The owner chose by card.

## Decision

1. **The Prompter reaches a group by option A for the launch and the pilot** (WP24.3).
   - **What A is:** the Prompter runs where an adult owns the key: a club leader, a teacher with a small group, or a parent. It is already built, and it keeps the adult-account rule.
   - **Why not B yet:** the launch on 18 Dec is iPad only (0080), and an iPad can't host the classroom relay, because iPadOS suspends an app in the background. B also needs the teacher on a laptop, a school network that lets devices reach each other, and about three weeks' work.
   - **B is decided after the school visits (1.11):** the relay probe (`relay-probe`) runs on a school's own Wi-Fi then, with the IT managers' questions (`docs/spikes/classroom-questions.md`, question 6).
   - **C stays ruled out:** it would store the key in a settings file.
   - **The routing is unchanged:** Explain and the script check run on Haiku, and the other modes on Opus (#842, spec 04 section 1.3).
2. **The voices' training recordings are credited in every voiced film, as well as in `NOTICE` and the About screen.**
   - **Why:** Kokoro-82M was trained in part on two sets of recordings under CC BY licences (its model card).
   - **The lines:** under **Voices** in the film's credits, after "Kokoro-82M by hexgrad", each with its licence's address:
     - "Trained in part on readings by TV Nishi-Nippon’s announcers, from Koniwa", under CC BY 3.0 (Koniwa's `tnc` series);
     - "Trained in part on the SIWIS French Speech Synthesis Database by Junichi Yamagishi, Pierre-Edouard Honnet, Philip Garner and Alexandros Lazaridis", under CC BY 4.0 (University of Edinburgh, https://doi.org/10.7488/ds/1705).

## Consequences

- **WP24.3:**
  - It stays open until B is decided after 1.11.
  - **If B goes ahead:** it is built as the spike's section 6 says, for laptops as the teacher's device.
  - **Otherwise:** the classroom relay stays on the roadmap for release 1.1 (still so in [0105](0105-release-plan-of-27-december.md)).
- **Credits:**
  - S7 adds the two lines to `@storystage/export`'s credits (`VOICE_TRAINING_CREDITS`, `VOICES_CREDITS`), and S2 reviews them.
  - `NOTICE` names each recording's source, creators and licence.
  - S5 adds the same lines to Settings › About StoryStage › Credits…, from `VOICES_CREDITS`.
- **Spec 08 section 7** item 5 lists the three lines.
- **Where it came from (the owner's card, later on 4 Dec):** in About, each training recording also gets a **Where it came from** link, as every model and shelf sound has: Koniwa's https://github.com/koniwa/koniwa and SIWIS's https://doi.org/10.7488/ds/1705. CC BY 4.0 asks for a link to the material where reasonably practicable. The steps:
  - S7 gives each voice line a `source`;
  - S8 adds the two addresses to the links the apps may open (`credit_links.rs`);
  - S5 shows them.

  A film's roll stays as it is.
- **Still open:** spike finding 6's other question is for D. Kokoro was also trained in part on audio made by closed commercial speech services, and whether those services' terms allow that is not yet checked.
