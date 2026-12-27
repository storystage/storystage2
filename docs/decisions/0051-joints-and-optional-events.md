# 0051 Joint moves and Alice's optional events

- **Status:** settled (occlusion events on 23 Dec 2026, and dragging on 25 and 26 Dec 2026, below)
- **Decided:** 1 Nov 2026, by the owner
- **Source:** the owner's review of five choices in spec 02, on cards in the S6 session, after #105

## Decision

| Choice | Decision | Why |
|---|---|---|
| Joints | **Turn only.** `Joint` extends `Turnable`, so a joint can't `move` | Shared animations, gestures and the stage's `joint` command all work by rotation. Adding `move` later breaks nothing; removing it after the open specification (4.8) would |
| View events | **Added to the first release:** `viewEnter`, `viewExit`, in workplan 6.2 | They're the most film-like of the optional events, and the owner chose to keep them |
| Occlusion events | **Measure first.** Out of the catalog for now. S3 measures their per-frame cost on the reference devices once the stage exists (WP5a), and the owner then decides | Each pair of objects is tested from the camera on every frame, and nobody has measured that |
| Point-of-view event | **Left out** | It fires on every frame while an object moves, which is hard for a young programmer to reason about. Other events and the `follow` shot cover most uses |
| Drag while playing (`addDefaultModelManipulation`) | **Left out** | It would share the screen with the scene view's drag handles (7.1) and the Rehearse controls, and it's pointer-only, so it needs a keyboard equivalent (rule 7). Arrow-key movement covers play |

## Changed on 23 Dec 2026: occlusion events are left out until after the pilot

Occlusion events ("when the cat goes behind the tree") stay out of the Story API for the first release and the pilot. The owner decides again after it.

- **They were measured, as asked, and cost next to nothing:** 2.4 µs a frame for 30 objects and their 435 pairs on the reference Chromebook ([results](https://github.com/storystage/storystage2/pull/1201)). The reference iPad isn't chosen yet (#6).
- **What they'd need is the reason:** new blocks, and wording for "behind", as the camera sees it, that a young programmer wouldn't take for "at the back of".
- **There is little sign they are needed:** none of Alice's 34 starter worlds uses one.

Adding them later breaks nothing.

## Changed on 25 Dec 2026: dragging while a film plays comes in the first update after this release

The owner asked D to have dragging added back in, "with a keyboard way to do the same thing", and chose the first update after this release for it. It's workplan item 7.19. This release and its Windows installer don't wait for it.

- **Changed on 27 Dec 2026:** it comes in the bigger release after that update ([0105](0105-release-plan-of-27-december.md)).
- **What Alice does,** from its published code (D): the viewer drags objects along the ground, up or down with Shift, and turns them with Ctrl. The maker can name the objects; if not, every object can be dragged. Nothing runs after a drag, and Alice doesn't show what can be dragged.
- **The two reasons for leaving it out become rules for the design:** a keyboard way to do the same thing, and no clash with the scene view's handles or Rehearse's controls.
- **It's for interactive films only** ([0097](0097-scene-lengths-and-film-kind.md)). Nothing has to be won or finished by dragging alone (spec 22, rule 4).

**On 26 Dec 2026** the owner chose, on a card in the S3 session, to have "when {this} is dropped on {that}" in the same update. It runs when the viewer lets go of one object on another. "When {this} touches {that}" runs as soon as they touch, even in passing. The design is [spec 23](../spec/23-dragging-in-play.md).

## What the owner was told

- None of the 34 starter worlds or the 47 TR1 evaluation requests uses any of these. That's weak evidence: the starter worlds are templates that use no event except the scene starting, and none of their 17,086 calls targets a joint.
- Spec 02's first reasons for joints and dragging were weak, and are replaced above. That a moved bone distorts a skinned character is general knowledge, not tested here. Alice's scene editor can save a moved joint, so a teacher's own world might use one, and the `.a3p` import (WP9.2) reports it.
- View events' cost isn't measured either, so rule 6 applies to them too.
