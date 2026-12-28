# 0100 The question blocks are hidden until they work

- **Status:** settled
- **Decided:** 25 Dec 2026, by the owner
- **Source:** the owner's answers to S1's nine cards on 25 Dec 2026, on the planning note `games-rides-WP27-handover.md` (in the owner's working folder, not the repository)

## Decision

The owner: "Hide now, build later, unless any of the Alice files need them built now for fully functional imports."

1. **Before the next release, the menus stop offering** the four blocks that ask the viewer a question: `getBooleanFromUser`, `getStringFromUser`, `getDoubleFromUser` and `getIntegerFromUser`.
2. **A film or Alice world that already has one still opens.** It stops with a plain message when it reaches the question.
3. **They're built properly with games and rides** (27.6), for quizzes and escape rooms, and come back to the menus then.

## Why

Both code editors offer them, but nothing runs them: `packages/runtime/src/interpreter.ts` raises "Nothing runs … yet". The fault is in the live browser version. S1 found it by reading the code, while checking the planning note.

**No Alice file needs them now.** S1 searched the 121 Alice worlds on the owner's PC, Alice's own 34 starters among them, and none uses one.

**Since then (27 Dec 2026):** two of the 20 worlds that S6 tried in December are quizzes and do need them (`docs/reviews/alice-api-review.md`). They're built in the bigger release after the first update, with a choice from a list beside the four ([0105](0105-release-plan-of-27-december.md)).

## What follows

- **S6** makes the change, with S2 for the message, and S7 for the Prompter's catalogue.
- **Spec 02** says that an export gives a question the answer false, empty text or 0. That was never built. S6 corrects it.
