# Program format changelog

The versions of `program.json`, newest first. The promise behind them is in `docs/spec/01-ast.md`, section 7. Every change here comes with a migration in `src/versions.ts` where one is needed, and a test holding an example of the older format.

## 1.1.0

The mark "made with AI": `ai`, `made` or `changed`, optional on a statement, a `method`, a `listener` and a `field` that has a starting value (`docs/spec/01-ast.md`, section 4.7). No migration: an older program simply has no marks. An older StoryStage opens a program of this version to watch and read, not to change.

## 1.0.0

The first version.
