# 0090 What StoryStage gains for building trails

- **Status:** settled
- **Decided:** 13 Dec 2026, by the owner
- **Changed:** 25 Dec 2026, by [0099](0099-saved-progress.md): quiz answers and scores may be saved on the visitor's own device. They are still never sent
- **Source:** the owner's planning chat in Claude, 13 Dec 2026, handed to S1 as a change set (`trails-WP25-handover.md`, in the owner's working folder, not the repository)

## Decision

New in StoryStage and the Player for trails (WP25.4–25.9):

1. **A trail editor** in StoryStage (desktop and tablet): the stops in order; for each, its scene, its pin (a printed marker generated with a QR code, or a GPS zone with a radius on a map) and its card or quiz; a printable marker sheet; a size check against the download budget (about 10 MB a scene); export as a trail pack.
2. **Spatial cards:** a card (title, text, image, read aloud) placed in the scene or at a stop, with a `show card` block; text sizes follow the accessibility settings.
3. **World-locked labels:** a label attached to a model or point, facing the viewer and readable at any distance, with a `label` block.
4. **Arrival and tap events, and quizzes:** "when the visitor arrives at this stop" and "when this is tapped"; an `ask question` block (multiple choice, branching on the answer). **No answers or scores are stored or sent** (changed: see above).
5. **A screen layer in the Player only:** an arrow to the next stop, trail progress, the stop list, captions and an accessibility menu. Signs in the world use existing props, text and billboards, and are taught rather than built.
6. **A non-AR route through every trail:** each stop as a card and a video, for visitors who can't hold up a phone or move round the site.

The blocks' words follow rule 9 (plain words) and spec 04 section 5; spec 20 (`docs/spec/20-trails.md`, WP25.1) sets them out before they're built.
