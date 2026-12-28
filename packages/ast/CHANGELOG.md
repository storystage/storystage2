# Program format changelog

The versions of `program.json`, newest first. The promise behind them is in `docs/spec/01-ast.md`, section 7. Every change here comes with a migration in `src/versions.ts` where one is needed, and a test holding an example of the older format.

## 1.1.0

Not released yet: one version for everything the next release adds. No migration, as an older program simply has none of it. An older StoryStage opens a program of this version to watch and read, not to change. It may not open one that has a comparison or a value it doesn't know.

- **The mark "made with AI":** `ai`, `made` or `changed`, optional on a statement, a `method`, a `listener` and a `field` that has a starting value (`docs/spec/01-ast.md`, section 4.7).
- **A comparison, `sameWord`:** "=, ignoring capitals", for words on both sides (spec 22, section 7.2).
- **Chance, on no object:** `randomNumber`, whole or with decimals, and `randomItem`, one thing from a list (spec 22, section 7.3).
- **A variable the viewer sees:** `shown`, optional on a `field` that has a starting value: the words beside its value (spec 22, section 2.1).

The film's own variables (`docs/spec/01-ast.md`, section 1.1): `variables`, a list of `field` that the program holds, left out when there are none, and `filmRef`, the value that reads one and the target that sets one. No migration: an older program has none.

## 1.0.0

The first version.
