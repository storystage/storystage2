# 0109 Joints that move, and see-through grounds, in films from Alice

- **Status:** settled
- **Decided:** 31 Dec 2026, by the owner
- **Source:** the owner's review chat in Claude (S6), 31 December 2026
- **Changes:** 0051, "Joints: turn only", for films from Alice; everything else in 0051 stands

## Decision

S6 asked: "Are you happy to leave both the see-through ground setting and moving joints until after this release?" The owner answered: "Not really - please fix."

1. **An Alice world's ground comes in as see-through as it was in Alice when the scene starts.** A change to it as the film plays still leaves a note.
2. **In a film from Alice, a joint can start out of its usual place, and can move as the film plays.** Until now, a pose lost its moved joints, and a note took the place of each move.
3. **Both go in the bigger release (0.2),** which waits for them.

## Where 0051 no longer holds

0051 says a joint can turn but not move. That's still so for everything StoryStage offers. No palette, menu, tip or plan from Claude has a block that moves a joint. A film from Alice may hold one, and there it plays, and can be read, changed, copied and deleted like any block.

0051 also said that adding `move` later breaks nothing. That's why this can be done now without changing older films.

## What follows

- **How it works** is in [spec 25](../spec/25-moved-joints-and-clear-grounds.md).
- **It changes 12 of the 79 worlds** of the saturation test: 4 have a changed ground, 9 have a joint that moved, and one has both.
- **Older films don't change.** Without the new fields, a film looks exactly as it did.
- **A slider for the ground** comes when S5 has room.
- **Offering it to everybody** would be a new decision.
