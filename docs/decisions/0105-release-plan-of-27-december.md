# 0105 The release plan of 27 December 2026: what goes in each release

- **Status:** settled
- **Decided:** 27 Dec 2026, by the owner
- **Source:** the owner's review of S1's release plan (a page in the owner's working folder), and their answers to S1's cards the same day
- **Changes:** when things ship in 0040, 0051, 0078, 0083, 0084, 0087, 0088, 0098, 0100 and 0103; which look Backstage's Add gives (24 Dec, after 0096)

## Decision

The owner, on the order: "Three quick fixes plus improvements already finished and waiting to be merged, then move onto bigger build/ release including games code".

| Release | What goes in |
|---|---|
| **The first update, 0.1.2** (web app, Windows and Google Play's test) | Three quick fixes (Backstage's skies, a look's own picture, Rabbit in the balloon's basket), and everything already built: markers in blocks (7.21), films with an old problem can be mended (7.20), animals walk round things, small and distant things are easier to move, long titles fit, frames stay Checked, fewer false alarms, Blocks' list rolls up, people stand still, Alice worlds keep their ground and sky, and the Prompter finds a setting it can't build before the learner agrees the plan |
| **The bigger release, with games** | Games and rides (WP27, but the tilt trial), the Prompter plans decisions and scores, five things from the Alice review, viewers can move things (7.19), "Made with AI" is saved, films up to 15 minutes (11.11), joints turn the right way on 284 characters, the lesson on markers (16.13), sound effects, skylines, the check for overlapping characters, reaching hands and worn wings, a signed Windows installer, smaller Windows updates, and the Android app for everyone on Google Play |
| **1.1** | The Microsoft Store, the iPad app, AR design mode, watching in AR, the 8K trial, a flashing check on the finished film, the classroom relay for the Prompter if it's chosen, easier model imports, mouths, hands that grip |
| **1.2** | Export for MapMap first, then classroom projection and the projection stage; Welsh; the web page pack; Unreal, Unity and Godot; the tilt trial; 15-minute films on more devices; light, camera moves; solid objects, driving, flying and physics, and "goes behind" events, if the owner adopts them |
| **1.3** | The StoryStage Player, the trail editor, its cards and quizzes, and the rules for public trails; recording your own voices |
| **2** | Filming in AR, Export to Pixera, the Deep Space room, the trails directory, headsets (after a trial: [0107](0107-watching-in-vr.md)), several projectors, a timeline, making music, reusing a character, ideas for older learners |

1. **Games no longer wait for the pilot.** They start as soon as the first update is out, and no games code is merged before that.
2. **Export for MapMap moves to 1.2,** beside the rest of the projection work. It isn't in the first update after all.
3. **Films up to 15 minutes, and dragging, move from the first update to the bigger release.** Each version's length is still announced only after a real 15-minute export passes on it.
4. **Joints:** "turn forward" bent a head or an arm backward on 284 characters (issue [1441](https://github.com/storystage/storystage2/issues/1441)), 189 of them Alice's. All are put right. Films already made, imported Alice worlds included, are adjusted as they open, so they look the same. To get Alice's own movement, a learner imports the world again.
5. **From the review of what we left out of Alice** (`docs/reviews/alice-api-review.md`), the owner agreed to all eight choices:
   - **in the bigger release:** one question box, with a choice from a list (A); a score shown on the screen (B); "is the same word as", whatever the capitals (C); chance for any value, and one of a list (D); on-screen buttons for the keys a scene uses (E);
   - **later:** any colour for the sky and the lights (F); a trial of joints that move, by S3 (G); lists that a scene keeps (H), not yet (since 30 December 2026: in the bigger release, [0108](0108-more-starters-and-locked-methods.md)).
6. **The Prompter may plan a decision** (spec 04): up to 16 steps in a plan with an "if", 12 in any other. It may suggest a variable the learner didn't name, as a step for them to agree.
7. **Backstage's Add gives the look in the picture:** the one the learner picked in Looks. This replaces the choice of 24 Dec. Blocks' list of blocks can roll up, in the first update.
8. **StoryStage's asset kit 0.4.0 comes out on its own,** not in a release, once 0.1.2 is on the web app: its films need this version.
9. **Chance in games is "New each time"** (the owner, on S6's card the same day): an interactive film gets new chances each time it's played from the beginning, in the Screening room or the Player. Rehearse, the automatic check, exports and linear films stay the same every time. Spec 22 will say how.
10. **In the bigger release, three things change in every film, those already made included** (the owner, on S1’s cards the same day): a bird up in the air beats its wings on every move block (issue [1485](https://github.com/storystage/storystage2/issues/1485)); “place” no longer puts things into each other; and a block aimed at a head or a hand goes to where it really is, raised arms and seated people included (issue [1488](https://github.com/storystage/storystage2/issues/1488)). A film says so once, as it opens.

11. **Nothing goes out between 0.1.3 and the bigger release, and the bigger release waits for games** (the owner, 28 December 2026: "Wait for the bigger release which I hope we can do in next few days", then "Wait for games", when S1 asked whether to release sooner and add games next). So points 4, 5 and 10 and everything in the table's second row go out together. A fault in 0.1.3 still gets a quick mend, from a branch off ae34c946.
12. **Windows, if Microsoft's company check isn't finished by then:** unsigned again, on the same day as the browser version (the owner, 28 December 2026).
13. **More that changes in every film** (the owner, 28 December 2026): people sit on top of a seat, not in it (issue [1520](https://github.com/storystage/storystage2/issues/1520)), and somebody holding something reaches with their free hand. "Walk to" somebody lying down stays as it is.
14. **The pilot runs from now to the end of June 2027, and the upgrades don’t wait for it** (the owner, 2 January 2027: "All the upgrades that are planned can then move at a faster pace over next two months and not wait for pilot"). The order of the releases stays as above. Solid objects, driving, flying and physics leave 1.2 for 0.3, and a stable 1.0 comes before 1.1 ([0111](0111-0-3-and-1-0.md)).

## What follows

- **No class film or starter goes from main to schools or the website before the release** (28 December 2026). Since #1536, main saves films as format 1.21.0, and 0.1.2 and 0.1.3 would open them only to look at.
- **0.1.2 came out on 27 December 2026** (commit 3e3deab7): the browser version that evening, and Windows, offered to everyone from 21:35 UTC. So games code may be merged (point 1). Google Play’s test copy waits for the owner’s yes.

- **The first update can't be undone by going back to 0.1.1.** It raises the file format (1.20.0, for markers), and 0.1.1 opens such a film to look at only, or not at all once a block uses a marker. A fault in it means a quick 0.1.3. For the same reason, the web app and the Windows app change on the same day.
- **Each public step still needs the owner's own yes:** the web upload, the Windows version, Google Play's build, and the Download page.
- **Saved progress** ([0099](0099-saved-progress.md)) still waits for the owner's approval of the updated DPIA.
- **Question blocks** ([0100](0100-question-blocks-hidden.md)): "no Alice file needs them" was true of the 121 worlds searched then. Two of the 20 worlds that S6 tried in December do: both are quizzes. They come with the bigger release.
- **The stores:** Google Play opens to everyone with the bigger release. The Microsoft Store and the iPad app come in 1.1. They have no dates yet, so the schedule's milestone for the store apps no longer has one.
- **The website** says "next" and "later", with no release numbers.
- **The Mac app** comes once Apple has checked it, with a test copy for one tester first ([0106](0106-mac-app.md), the same day).
- **Not planned:** a Linux app, unless schools ask; playing together online; a public gallery.

## Options set aside

- **Games in the first update:** the fixes and finished work would have waited for them.
- **The three quick fixes alone, at once:** the finished work would have needed another update days later.
- **Leaving the joints as they are, or fixing new films only by a setting:** the same block would have turned different characters different ways.
