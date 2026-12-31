# Compare films

Plays the same saved films in two versions of StoryStage, and says what's different (S8; asked for by S1 for the bigger release, 28 Dec 2026). A film somebody made last month should look the same after an update, unless we meant to change it.

For each film it compares:

- whether it opens, and anything it can't find;
- how long the film and each scene last, and when each block starts;
- where everything is, thirty times a second: its place, its turn, its size and whether it shows. The camera too, with its zoom;
- who says what and when, which lines get a caption, and whether a scene stops with an error;
- which sounds play, when and for how long;
- the automatic check's flags and notes on each storyboard frame;
- the pictures, ten a second, at 720p: every pixel, then what an eye could see.

It says **what** changed, never whether it should have. Somebody looks at each difference.

**It doesn't compare** how anything sounds (only which sounds play, when and for how long), how captions look, the title and credits, the video file, or the graphics of a real card: it draws in software, so that one version gives the same pixels every time. A change that lasts under a tenth of a second, in a pose alone, could be missed. A story to play goes on by itself after five seconds, as an export does, so what a click or a key starts isn't compared.

**Not a fault, if a report says it:**

- A film that reaches the longest a film can be lasts 15 minutes. In 0.1.4 it was 10.
- A film with a sound or a picture that somebody answered "not sure" for may be refused, as an export refuses it. It comes out as "The film couldn't be drawn".

**When films with variables of their own are compared,** give `traceScene` each scene's values, `timeline.scenes[i].variables`: it starts every scene with the film's first values. No film from 0.1.4 has any.

## On GitHub

Run **Compare films** from the Actions tab, with the two commits. Each film has its own job, and its report is on the run's page. Reports have words and numbers only: pictures aren't kept there. **A job fails only when its film couldn't be compared:** nothing was drawn, or something went wrong as it played, in either version. A green one can still have differences to look at.

## `films/moves-0.1.4.storystage`

Twenty seconds of the moves that the release after 0.1.4 changed on purpose: two people sit on different seats; a bird is moved up, goes across in the air and is moved down; heads are turned and rolled; a chair points at two heads and somebody looks at two, all on people who bend forward. One of the two is an avatar that StoryStage turns round, and one isn't. Both start in a pose. It was made with 0.1.4's own code, so never save it again with a later version.

## On your own computer, for pictures

Each version needs a checkout with `pnpm install` and `pnpm backstage:fetch` done.

```
node tools/compare-films/src/cli.ts --before <checkout> --after <checkout> --out <folder> --pictures <film>…
```

Add `--times 6.5,21.1` to draw only those moments, which takes seconds: use the times in a report. It compares nothing, and only shows the pictures.

`<film>` is a `.storystage` file or a film's folder. Then open `<film>.html` in the folder: the earlier version is on the left. Keep the folder out of the repository. `COMPARE_CHANNEL=msedge` uses Edge. The page is built inside each checkout, in `apps/studio/.compare-films`, and taken out again.
