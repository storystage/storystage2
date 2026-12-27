# @storystage/diagnostics

Report a problem (WP18.5). Owner: S1.

- `startProblemLog()` keeps the studio's recent problems from start-up, in memory only, the newest 200.
- `logProblem('The scene view could not make its stage.', error)` is how our own code says something went wrong. The sentence is written out in full there, never put together from values: ESLint refuses that, and `console.error` and `console.warn` in our code. The console still shows the error whole.
- **No line quotes an error's own words,** which may hold a film's names or lines. Of an error, the log keeps its kind and up to four places in the app (file, line and column), and the same for its causes. What a library writes is "A library's error" or "A library's warning", with the same two things if it gave an error.
- `problemReport(input)` makes the plain-text report a teacher reads before attaching it to the feedback email (`website/feedback.md`): versions, what the device can do, the settings in force, the self-test's report and the recent problems.
- `scrub(text, names)` takes out Claude keys and other key-shaped strings, email addresses, user names in file paths, web addresses' queries, and pupils' names.

Nothing here sends anything anywhere.
