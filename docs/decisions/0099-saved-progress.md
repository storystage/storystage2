# 0099 Progress saved on the device

- **Status:** settled
- **Decided:** 25 Dec 2026, by the owner
- **Source:** the owner's answers to S1's nine cards on 25 Dec 2026, on the planning note `games-rides-WP27-handover.md` (in the owner's working folder, not the repository)
- **Changes:** [0090](0090-trail-building-blocks.md), point 4. It said that no quiz answers or scores are stored or sent. They may now be **stored on the visitor's own device**. They are still **never sent**

## Decision

The owner, 25 Dec 2026: "For games and AR experiences should be okay to save on device between sessions."

1. **What is saved:** the scene the player had reached, numbers, yes or no, and choices from a list that the maker wrote.
2. **Words that someone types are never saved,** because a child may type their name. They work while the game is open, and are forgotten when it closes.
3. **A trail also saves** which stops are finished, and its quiz answers and scores. The owner: "quiz answers and scores can now be stored but not sent". Trail quizzes are multiple choice, so point 2 still holds.
4. **It's kept until someone clears it** with "Start again", or until the film or trail is removed. There is no time limit.
   - **Cleared sooner in a film, 28 Dec 2026 (S8 and S5; S1 agrees, and is telling the owner):** the place is also cleared when the film gets to its end, and when the film has changed since, so that the place no longer fits it. This keeps less, never more. What happens at the end of a trail is decided with the trails.
5. **A school can switch saving off** in its device settings. Saving is on by default. With it off, a game still plays, starts from the beginning each time, and says so.

**Made narrower, 27 Dec 2026 (S8 and S6, in [spec 22](../spec/22-games-and-rides.md)'s draft):** a **number** that someone types, such as an age, isn't saved either. Choices still are, and so are scores and tries, unless the film uses a typed answer for more than checking it or saying it: then none of its numbers are saved, and the maker is told why. A maker who sets out to copy a typed number could still get round it, and the DPIA will say so.

**Approved, 28 Dec 2026, by the owner, on S1's card:** the data protection section for this decision ([dpia.md](../dpia.md): F23, R21 to R24, Q14), so it can be built. Two risks stay at medium: someone else can see saved progress on a shared device (R21), and a film can ask the player about themselves (R22).

**Added the same day, by the owner:** when a school switches saving off, **what's already saved is deleted too,** and StoryStage says so. That needs a setting from the school that plainly says off. If the settings can't be read, or a word in them is misspelt, saving stops and nothing is deleted.

**Also deleted (S4 and S8, in the approved section):** a film's progress, when the film moves to a different folder or comes back from the bin into a different one, as it may be somebody else's. StoryStage says so first.

## What never changes

- Progress stays on the device. It's never sent anywhere, never shown to the Prompter, and never in a diagnostic bundle.
- It's kept apart from the `.storystage` file. A shared copy or an export never holds anyone's progress.
- In the apps, each pupil's folder keeps its own (0065).

## The risks

- **Shared devices.** With no time limit, one person's progress waits for the next. A 90-day limit was offered and not chosen. So "Carry on" or "Start again" is asked every time, and "Start again" must be easy to find, above all on a venue's shared tablets.
- **The browser version** has no pupil folders and no school settings, so the switch doesn't reach it. Anyone using the same browser sees the same progress, and the browser may clear it.
- **A shared desktop login:** pupil folders stop slips and casual looking, not a determined pupil (`wp24.2-work-between-lessons.md`, section 4).

## What follows

- **The DPIA is updated and approved by the owner before this is built** (D, 17.3): what is saved, shared devices, no time limit, and the change to 0090. The store privacy labels and the rules on storing things on a device (PECR) are checked at the same time.
- **S8** proposes the setting's name, `progress.save`, and the threats to meet, in spec 22, section 3. They go into specs 05 and 15 before this is built.
- **The teacher's guide** says that progress stays on one device: "Collect" and "Hand back" move the film, not the progress.
