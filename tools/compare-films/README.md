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

## On GitHub

Run **Compare films** from the Actions tab, with the two commits. Each film has its own job, and its report is on the run's page. Reports have words and numbers only: pictures aren't kept there.

## On your own computer, for pictures

Each version needs a checkout with `pnpm install` and `pnpm backstage:fetch` done.

```
node tools/compare-films/src/cli.ts --before <checkout> --after <checkout> --out <folder> --pictures <film>…
```

Add `--times 6.5,21.1` to draw only those moments, which takes seconds: use the times in a report. It compares nothing, and only shows the pictures.

`<film>` is a `.storystage` file or a film's folder. Then open `<film>.html` in the folder: the earlier version is on the left. Keep the folder out of the repository. `COMPARE_CHANNEL=msedge` uses Edge. The page is built inside each checkout, in `apps/studio/.compare-films`, and taken out again.
