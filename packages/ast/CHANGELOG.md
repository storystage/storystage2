# Program format changelog

The versions of `program.json`, newest first. The promise behind them is in `docs/spec/01-ast.md`, section 7. Every change here comes with a migration in `src/versions.ts` where one is needed, and a test holding an example of the older format.

## 1.1.0

Not released yet, and `SCHEMA_VERSION` is still 1.0.0: it's raised once, for everything here, before the release. Until then the production format's own version (1.21.0) keeps an older StoryStage from changing a film that has any of it.

- **A comparison, `sameWord`:** "=, ignoring capitals", for words on both sides (spec 22, section 7.2).
- **Chance, on no object:** `randomNumber`, whole or with decimals, and `randomItem`, one thing from a list (spec 22, section 7.3).

## 1.0.0

The first version.
