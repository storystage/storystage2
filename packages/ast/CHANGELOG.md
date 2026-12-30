# Program format changelog

The versions of `program.json`, newest first. The promise behind them is in `docs/spec/01-ast.md`, section 7. Every change here comes with a migration in `src/versions.ts` where one is needed, and a test holding an example of the older format.

## 1.1.0

Not released yet: one version for everything the next release adds. No migration, as an older program simply has none of it. An older StoryStage opens a program of this version to read, not to change. It may not open one that has a comparison or a value it doesn't know.

**A build that knows only 1.0.0 (0.1.4 and before) can't play one with anything new in it,** the mark "made with AI" included. `openProgram` reads a newer program leniently, but the runtime's `load` checks it strictly (tried in 0.1.4 on 30 December). **Promise "opens to watch" only where skipping the new thing does no harm:** a mark can be skipped, but a new field that changes what a block does can't.

**A build that knows 1.1.0 plays a newer program** as far as it can. It passes over a field it doesn't know. At a kind of block, value or event it doesn't know, or an unknown choice, it stops and says to update StoryStage (`docs/spec/18-runtime.md`, section 2). A linear film plays on without an unknown event. So a new field that changes what a block does still needs care: these builds play the block without it, and say nothing.

- **The mark "made with AI":** `ai`, `made` or `changed`, optional on a statement, a `method`, a `listener` and a `field` that has a starting value (`docs/spec/01-ast.md`, section 4.7).
- **The film's own variables:** `variables`, a list of `field` that the program holds, left out when there are none, and `filmRef`, the value that reads one and the target that sets one (`docs/spec/01-ast.md`, section 1.1).
- **A comparison, `sameWord`:** "=, ignoring capitals", for words on both sides (spec 22, section 7.2).
- **Chance, on no object:** `randomNumber`, whole or with decimals, and `randomItem`, one thing from a list (spec 22, section 7.3).
- **A variable the viewer sees:** `shown`, optional on a `field` that has a starting value: the words beside its value (spec 22, section 2.1).

## 1.0.0

The first version.
