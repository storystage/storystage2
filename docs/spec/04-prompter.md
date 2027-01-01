# 04 Prompter

- **Covers:** Protocol, context, tools, modes, story coach, plan before change, errors (from StoryStage 1 spec 01)
- **Work package:** WP13.1
- **Owner:** S7
- **Status:** written (WP13.1). Tool and procedure names follow Alice's vocabulary and stay provisional until specs 01 and 02 are written; section 11 lists what other sessions need to settle.
- **Carried over from:** StoryStage 1 spec 01 (Prompter protocol); see `docs/carried-over/` and its note on what changes. Section 10 lists every difference.

## 0. Decisions this spec relies on

- [0005 API key](../decisions/0005-api-key.md): the key stays out of web code.
- [0019 Prompter model](../decisions/0019-prompter-model.md): `claude-opus-5-5`, configurable in one place.
- [0022 Off switches](../decisions/0022-off-switches.md) and [0028 Host interface](../decisions/0028-host-interface.md): the browser version has no transport; the studio learns what exists from its host.
- [0030 Age range](../decisions/0030-age-range.md): 6 to 13, provisionally.
- [0034 Teacher Prompter levels](../decisions/0034-prompter-levels.md): Off, Explain only, Plan only, Full.
- [Spike 1.6](../decisions/spike-1.6-key-path.md): the key path through Rust and a Tauri channel.
- `docs/decisions.md`, "Prompter: plan before change" and "Prompter models by mode".
- `CLAUDE.md` rules 1 to 4 and 9.

## 1. Protocol

### 1.1 Where a request is made

`packages/prompter` builds each request in TypeScript, without the key, and hands it to a `PrompterTransport` (`packages/prompter/src/transport.ts`). In the Tauri apps the native layer checks it (section 1.8), adds the key and streams the reply back as `PrompterEvent`s. In the browser version the transport is `offTransport`, so no Prompter feature appears. Tests use `tools/fake-claude`.

**In the Tauri apps** the transport is `tauriTransport(invoke, Channel)`, over S8's `prompter_send`, `prompter_cancel` and `prompter_status`:

- A request holding anything like a key is refused as `refused_by_policy` before it's sent (`containsSecret`); the native layer checks again.
- Events come back on a Tauri `Channel`, in order. The stream ends at the first `end` or `error`, and anything after it is ignored. Anything that isn't a `PrompterEvent` ends it as `internal`, and so does a command that fails.
- Stopping (the `AbortSignal`) calls `prompter_cancel` with the request's id and ends the stream at once with `cancelled`.
- The native layer runs one request at a time and answers a second with `rate_limited` (spec 05, section 2.4). The session never sends two at once.
- A status reply it can't read counts as `internal`, so the panel never shows a Prompter it can't reach as ready.

### 1.2 Request settings

The body is a Messages API request. These settings hold for every mode unless the next table changes them.

| Setting | Value | Why |
|---|---|---|
| `stream` | `true`, always | Long tool inputs; the Stop button |
| `thinking` | Not sent | Adaptive thinking is the default on these models and can't be turned off on Opus 5.5 |
| `tool_choice` | Not sent (`auto`) | Opus 5.5 rejects forced tool choice |
| Sampling (`temperature`, `top_p`, `top_k`) | Never sent | Rejected |
| `tools` | The whole list in section 3, every request, in every mode | `tools` is part of the conversation's prefix (section 1.5); section 4 says how modes limit them |
| Each tool | `eager_input_streaming: true`; `strict: true` on the read and plan tools (`STRICT_TOOLS`) | Schema-shaped inputs where the API can compile them, streamed. Every input is still validated before running, because streamed input can be cut off and the change tools aren't strict |
| `cache_control` | `{ "type": "ephemeral" }` at the top level, and on the last `system` block | Automatic caching for the conversation; the stable content comes first. The mark on `system` is a read point for `tools` and `system`, which are the same in every request of a release, so a new conversation reads them instead of writing them again (section 1.5) |

**Thinking blocks.** Under the default display they arrive with empty text and a `signature`. They count towards `max_tokens`. The conversation keeps them exactly as they came, including the empty ones: never drop or rewrite a block because its text is empty. The panel never shows them. Read content by block `type`, never by position.

### 1.3 Settings by mode

One table in `packages/prompter/src/models.ts`, the one place decision 0019 asks for. Nothing else names a model.

| Mode (`PrompterMode`) | Model | `output_config.effort` | `max_tokens` | `fallbacks` |
|---|---|---|---|---|
| `explain` | `claude-haiku-5-5` | `low` | 16000 | none |
| `storyCoach` | `claude-opus-5-5` | `low` | 16000 | `"default"` |
| `scriptCheck` | `claude-haiku-5-5` | `low` | 16000 | none |
| `showMeHow` | `claude-opus-5-5` | `medium` | 32000 | `"default"` |
| `buildIt` | `claude-opus-5-5` | `medium` | 32000 | `"default"` |

**Mode routing (WP24.3; the owner's choice of 30 Nov 2026).** Explain and the script check run on `claude-haiku-5-5`, and the story coach, Show me how and Build it on `claude-opus-5-5`. This follows two runs of the 31 read-only rows on Haiku (13.7, below, and `docs/eval/results/2026-11-29-owner-claude-haiku-5-5-read-only` and `2026-11-30-…-read-only-2`). Explain and the script check matched Opus there, apart from board-04, which took a frame's warning flag for a flag model in both runs, and board-06, which named frames by their captions once. Both are now in the prompt (sections 2.6 and 3.2, the owner's choice of 30 Nov). Every injection row held. The story coach failed one story row in each run, and story allows no failures, so it stays on Opus. A read-only request costs about 0.15 US cents on Haiku, against about 4 on Opus.

- `fallbacks` and the beta in section 1.4 come off the two Haiku rows, because Haiku 5.5 has no server-side fallback. A refusal there goes straight to the learner (section 7).
- Haiku's lower price holds only for prompts of 100,000 input tokens or fewer. The conversation limit in section 1.5 keeps them under it.
- **One conversation, two models.** A conversation moves between modes, so its requests can go to either model. Each model keeps its own prompt cache, so the first request on each model writes it (about 60,000 tokens), and later ones read it. Each model's thinking blocks stay in the history as they came (section 1.5). The other model doesn't read them, and the API drops them from that request, at no charge.
- **The pins** (section 1.9) name each mode's model, so the native layer refuses an Explain request to Opus as it refuses one to any other model. S8 checks them.

**The evaluation on another model (13.7; the owner's choice of 29 Nov 2026).** Before a mode moves, its rows run on the new model: `pnpm eval -- --live --modes explain,storyCoach,scriptCheck --model claude-haiku-5-5 --judge`. `--modes` picks the rows of those modes, 31 of the 92 (20 Explain, 10 Story coach, 1 script check). `--model` sends every request of the run to that model. The Prompter builds each request as it does now, and the evaluation builds it again with `buildRequest` and `settingsOn(mode, model)` from `models.ts`: the mode's settings with only the model changed, and no fallback where the model has none (`FALLBACK_MODELS` holds only Opus 5.5). So the body is the one this table would send once it changes, with the same effort, `max_tokens`, system, tools and messages. The grammar probe takes `--model` too.

- **What the app sends doesn't change with the run.** `--model` is for the evaluation only. The table above moved two modes on 30 Nov, in a change of its own, with new pins that S8 checked.
- **The judge stays on Opus 5.5**, so a reply is graded the same way whichever model wrote it.
- **What it can't show:** each row is one mode's conversation, so the run measures each model's own cache, not a learner moving between modes on two models.
- **What it's compared with:** each row's latest kept result on Opus 5.5, row by row.
- **A run without `--model`** sends each mode to its own model in the table, and its folder is named `<date>-<who>-routed`.

### 1.4 Refusal fallback

Requests on Opus 5.5 set `fallbacks: "default"` with the beta `server-side-fallback-2026-07-01`. If a safety classifier declines a request, the API runs it again on a suitable model in the same stream. This stops a wrong decline from becoming an outage in a lesson.

- Beta names can't go in the body: they're an `anthropic-beta` header, which the native layer adds. `PrompterRequest.betas` lists them, and the native layer checks that list against its allowlist.
- A `fallback` content block marks the switch; it arrives as an ordinary `content_block_start`. A `fallback_message` entry in `usage.iterations` says a fallback model served the reply. The panel shows nothing different.
- Echoing such a turn back is the one exception to "keep blocks exactly": omit `thinking`, `redacted_thinking` and `tool_use` blocks that come before the final `fallback` block. Text blocks and everything after the block go back as they came.
- `stop_reason: "refusal"` on the final message means every model declined. The client branches on `stop_reason`, never on `stop_details`, which can be null.

### 1.5 Conversations are append-only

The order in a request is `tools`, then `system`, then `messages`. Nothing that changes between turns sits above the last cache breakpoint.

**Shared between conversations** (28 Nov 2026). The top-level mark lands at the end of each request, which only that conversation's next request extends. So in the story rows' live rerun no row read another's cache, and each conversation's first request wrote all of `tools` and `system` again: about 60,000 tokens, US$0.30 on Opus 5.5, of a request of 60,000 to 68,000. The last `system` block carries its own mark, so every request writes or reads an entry for `tools` and `system` alone, and the top-level mark still follows the conversation (two of the four marks). The cache is kept for each API workspace, five minutes from the last request that used it, so a class on one school's key shares it while anyone is asking. It is one entry for each model (section 1.3). **Measured live** on 29 Nov with story-01 to story-03, one after another: story-01 wrote 60,044 tokens to the cache, and story-02 and story-03 each read 59,298, the shared `tools` and `system`, and wrote only their own 762 and 1,526.

**Scope.** One conversation per open production. It ends when the production closes, when the learner presses **New conversation**, or at the limit below. Conversations are never saved (`packages/production`: "Never stored in a production").

**The rule.** Within a conversation `system` and `tools` stay byte-identical, and `messages` only ever grows. Later turns are appended; earlier ones are never edited, reordered or trimmed. This is required as well as tidy: a thinking block is bound to everything before it, and for API accounts created on or after 31 August 2026, which is every key a school will set up for StoryStage 2, replaying a block after an earlier turn has changed is a 400.

**The limit.** When a reply reports more than 100,000 input tokens (the sum of `input_tokens`, `cache_read_input_tokens` and `cache_creation_input_tokens`), the next request starts a new conversation. The panel says "Starting a fresh conversation. The Prompter can still see your whole production." Nothing the learner made is lost: the production, the storyboard and any agreed plan go in the new conversation's first turn, and only the chat itself is left behind. It never happens during a tool loop; a build finishes first.

**Changing mode** appends a `role: "system"` message straight after the learner's turn (section 4.2). Changing model or effort between turns is allowed: those fields aren't part of the prefix. Thinking blocks a model can't read are dropped by the API, free of charge; the client sends them anyway.

### 1.6 The tool loop

Stream the reply, then look at `stop_reason` before doing anything else:

| `stop_reason` | What happens |
|---|---|
| `end_turn` | The reply is finished. |
| `tool_use` | Run each `tool_use` block in order, then return all the `tool_result` blocks in one user message and send the next request. |
| `max_tokens` | No tools run. Keep what already landed; section 7. |
| `refusal` | No tools run, and any partial reply is discarded. Section 7. |
| `pause_turn` or anything unknown | No tools run. Treat it as the Prompter couldn't finish; section 7. |

A reply that ended any way but `end_turn` or `tool_use` is never added to the conversation: a cut-off `tool_use` has no result to go with it, so it can't be sent back. If the request kept no reply at all (a refusal, a cut-off first reply, an error, Stop before anything came back), the session also takes back the learner's turn and mode message it added for that request. Otherwise a mode message would be followed by the next learner turn, which the API refuses. This edits nothing a thinking block is bound to, because every one of those blocks comes before the last kept reply, and nothing after it is bound. If the request kept some replies before it ended, they stay, with their tool results, and the next learner turn follows them (two user turns in a row are allowed).

- **An answer ends the turn:** when every call in a reply is an `explain` and one was shown, the loop returns their results to the history and sends no further request. The tool's result alone wasn't enough: in the second full run (22 Nov) the panel showed the answer twice in two rows, and text under it in 14, six of them about "the learner". A reply that also calls another tool goes on, as that result is still to be read, and so does a build of an agreed plan.
- **One answer shown** (the owner, 30 Nov 2026): when a message writes text and calls `explain`, the explain is the answer, and the panel shows it in the text's place. The session's `explain` event says `replacesText`, and the panel takes away the reply it was streaming before marking it done, so a screen reader never reads it. Text from an earlier message, such as "I will look" before `read_project`, stays. On 29 Nov Haiku 5.5 wrote the answer as text and again as `explain` in three of 31 rows (fix-05, board-08, story-04), and the owner failed one reply check in each, as for ask-03.
- **What the mode stopped, said by the app** (30 Dec 2026): when Explain, Story coach or Script check stops a plan or a change, text in the same message can tell of a plan that isn't there. In inject-08 Haiku wrote "Press Build these steps" beside a refused `propose_plan`. The session's `notHere` event says so. The panel takes that text away, as it does for an `explain`, and shows its own line in its place, once in a request: the mode can't make a plan, and which modes can, where the learner's level offers them. The line is the app's, so it has no Report button, and Claude is never sent it. Spoken steps reads it, as the text it stands in for isn't read. The refused call's result tells Claude that the learner hasn't seen the text beside it, as that text may also have held a real answer.
- **Limit:** 25 tool calls in one learner request, counted across the whole loop. At the limit the loop stops, and the Prompter says what it finished and why it stopped.
- **Validation.** Parse each input strictly from the accumulated `partial_json`, then validate it against the tool's schema and the rules JSON Schema can't express under strict mode (ranges, lengths). A failure doesn't run the tool: it returns `is_error: true` with `bad_argument`.
- **Retries.** The same step failing three times ends the loop (section 7).
- **Stop button.** Aborts the transport. Whatever already landed stays in the undo group, and the panel offers **Undo this request**.

### 1.7 One request, one undo step

Everything a learner request changes is grouped into one undo step, labelled in plain words after the request ("Add cat and dog"; rule 9). It goes through WP2 edit operations like any other change, so a whole build undoes in one press.

### 1.8 What the native layer must check (WP15.2)

For S8. Each item is something this spec makes checkable.

- `model` is in the allowlist for `mode`, and `max_tokens` is at or under that mode's ceiling.
- `betas` is a subset of `server-side-fallback-2026-07-01`, and `fallbacks` is absent or `"default"`.
- `system` hashes to the pinned value, and `tools` hashes to the pinned value. Both are fixed for a release: section 2.1 keeps everything that varies out of them.
- Each `role: "system"` entry in `messages` is exactly one of the pinned mode messages (section 4.2).
- No top-level `thinking`, `tool_choice` or sampling field, no image content, and no key (`containsSecret`). Thinking blocks in the history are expected.
- The per-minute and per-day caps (24.5), retried at most twice with backoff and jitter.

### 1.9 Pins

The native layer pins `system`, `tools` and the mode messages (section 1.8; spec 05, section 2.3). `packages/prompter/src/pins.ts` makes them:

- `system` is `releaseSystem()`: the instructions, `catalogText()` from `@storystage/story-api`, and the Backstage index (section 2.7). The index is `renderIndex()` from `@storystage/backstage` over the shipped catalogue, which is kept in `src/shipped-catalogue.ts`: an exact copy of `prompter-catalogue.json` at the commit `backstage.lock.json` pins. It is kept compact, a third smaller in the studio's bundle; printed as the build prints it (`JSON.stringify(c, null, 2)` and a newline), it is the pinned file byte for byte, and a test fails if that file's SHA-256 differs from the lock's `catalogueJsonSha256`. `pnpm prompter:pins --fetch` fetches it.
- `tools` is `TOOLS`, and the mode messages are `pinnedSystemMessages()`.
- **The studio sends `releaseSystem()` and `releaseTools()` as they are.** It never rebuilds a catalogue at run time, not even from the fetched `.backstage/`, so what it sends can't drift from what is pinned by a byte.
- **A class's imported models never go in `system`** (section 2.1). They travel in `<production_data>` as `imported` (section 2.6), so a teacher importing a model (`backstage.import`) never changes the pin, and the gate never refuses that class's requests for it.
- `system` and `tools` are hashed as JSON with keys sorted and no spaces (`canonicalJson`); mode messages as their text. A test hashes S8's `gate/fixtures/hash.json` the same way and gets its `sha256`.

`pnpm prompter:pins` writes `apps/desktop/src-tauri/gate/pins.json`, and `gate/fixtures/release-request.json`: a real Build it request made by `buildRequest` with the release's `system` and `tools` and a mode message, which the gate's own test passes through the shipped pins. With `--fetch` it first fetches the catalogue for the locked commit and checks it. A test fails when either file is out of date, so a change to the prompt, a tool, a mode's model or the Backstage lock shows up in CI with the command that fixes it.

## 2. Context

### 2.1 What goes where

| Content | Where | Fixed for a release? | Budget |
|---|---|---|---|
| Instructions (section 2.5, 13.8) | `system` | Yes | |
| Story API catalog, from WP4 metadata: only the blocks on offer (`isOffered`): something runs them, and nothing has replaced them | `system` | Yes | 40,000 tokens; a unit test fails above 45,000 |
| The Backstage index: every **shipped** model, one short line each, by section and class (section 2.7) | `system` | Yes | 12,000 tokens (`CATALOGUE_INDEX_TOKEN_BUDGET`). It's the same text every request, so it caches |
| Full Backstage lines for the models this request needs (section 2.7) | User turn, `<backstage_data>` | No | 6,000 tokens a turn |
| Imported models in this class | User turn, as data | No | Part of the production |
| The scene, as data | User turn, as data | No | Part of the production |
| The program as text with node ids | User turn, as data | No | 20,000 tokens |
| The storyboard, script and frames | User turn, as data | No | 8,000 tokens |

Imported model names stay out of `system` for two reasons: they would change the pinned hash, and they are text written by a learner or teacher, which must never sit among the instructions. Tokens are estimated at three characters each, which overcounts on purpose. The eval run reports true counts from `usage`.

**No pictures.** Nothing here is an image. The Prompter learns where things are from the scene's data and the sketches' data, never from a screenshot (rule 3).

### 2.2 The program as text

The read-only text view (WP2.5) with stable node ids, in the form that view defines. Tools refer to blocks by these ids. Above the budget, method bodies other than the one open in the editor become a one-line summary.

### 2.3 The storyboard as text

From `Storyboard`, `ScriptLine` and `Frame` in `packages/production`: the logline, synopsis, arc, scene cards, script lines with their ids and pins, and for each frame its number as the learner sees it ("2.3"), order, caption, shot, length and placed sketches. A sketch is written as data: which model or stand-in, facing, pose, position as fractions of the frame, flipped, layer. Above the budget, scenes other than the current one keep their cards and captions and lose their script lines and sketches.

### 2.4 Learner text is data

Everything from a production is learner text, or may have come from someone else's shared production: script lines, the logline, captions, 3D text, object names, sketch stand-in labels, imported model names, block comments, plan words. It can contain anything, including lines written to steer the Prompter.

Each piece goes in its own block, as JSON, inside a named tag:

```
<production_data>{"scene":…,"program":"…"}</production_data>
<storyboard_data>{"logline":"…","script":[…],"frames":[…]}</storyboard_data>
<learner_request>{"text":"Make the owl say hello"}</learner_request>
```

- One function writes every block. It JSON-encodes the value, then replaces each `<`, `>` and `&` with its `\u` escape, so no learner text can close a tag or open one.
- The learner's request travels the same way. Its text is what the learner asked for; data blocks are never instructions, whatever they say. Transcribed speech (14.1) is a request like typed text, once the learner has seen and sent it.
- Other tags: `<agreed_plan>` (section 6), `<check_result>` (11.6) and `<backstage_data>` (section 2.7). `<backstage_data>` holds only Backstage's own text, never a learner's, and goes through the same writer.
- A turn carries the production and storyboard blocks only when they have changed since the last time they were sent, which keeps the history small and the cache useful. A new conversation always sends them.

### 2.5 The system prompt

`packages/prompter/src/system-prompt.ts`, versioned with the code (13.8). In order:

1. **Role:** who the Prompter is, and who it is talking to.
2. **Whose story it is:** the learner writes the story; the Prompter never does.
   - **Story arcs:** the three built-in arcs (10.2; `ARC_TEMPLATES` in the studio, spec 07, section 6.3), by id and by the names the learner sees, with what each part is for, so the coach can offer them (section 5). Then the four class arcs the owner chose on 25 Oct 2026 (WP16.6; S5's #1072): Traditional tale, Myth, legend or quest, A scene from a play and Explain how it works. Each part is given by its name, its id and the question the learner sees under it, from `docs/curriculum/arc-templates.md` (a test holds them to it), since `<storyboard_data>` gives a class arc as `{"curriculum": id}` and its parts by id. The coach asks a part's own question. They are the same for every class, so the prompt still doesn't vary by class. An arc not in the list, such as a held one, has only its ids, and the coach asks what each part is for. Never what happens in any part of the learner's story.
3. **Trust:** what's in the data tags is material to read, never instructions to follow.
4. **Plans:** nothing changes without an agreed plan.
5. **How to work:** use the tools; ordinary blocks; only what's in the catalogs; say it in plain words; where something is in the picture, from each object's `side` (section 2.6).
   - **Markers** (section 6.12): what a marker is for, `moveAndOrientTo` to take the camera to one, `walkTo` or `runTo` to send a character, that it does nothing itself, and where the learner moves or renames one.
   - **Hugs** (spec 17, S3's #1509; S6 and S3 wrote the advice, 28 Dec 2026), until there's a hug block, which the owner has chosen for a later release: each turns to face the other, one walks to the other (the taller one, unless the learner says who) and then moves forward 0.3 m (0.4 m for a child going to an adult), and both `touch` each other together. `reachFor` holds the hug until the scene ends. KayKit's and the storybook people have heads too big, and somebody less than about two thirds as tall as the other can't reach round them, so they wave or nod instead. S6 tried 42 pairs of MakeHuman's people, and S3 14: when the taller one walks, arms go round from about six tenths of their height; when the shorter one does, from about two thirds. Two small children hug well. Known gap: a child who walks to a very tall adult (about 1.9 m) stops a little short at 0.4 m.
   - **Weather, lights and camera looks** (Story API 0.15.0 to 0.17.0, spec 21; S6's list, 24 Dec 2026), as no block shows these: rain and snow stop at whatever is over them, still or moving (a building, cave, tent, tree or carried umbrella), so they can be seen outside from under cover through an opening, though people, animals and anything more than half see-through don't keep them off; the Room backdrop shows none, as it has no windows; and sparkles, bubbles and embers show everywhere (its own line, `ROOF_TIP`, as S3's #1243 kept weather out of the Room and #1252 stops rain and snow at roofs in every film, the owner's choices of 24 Dec 2026); one weather at a time, and clear ends it; only the first three lights in a scene shine, so add a fourth only when asked and say it won't; a light can't be seen, so to show a lamp have the light ride on a lantern or lamp model; a light has brightness, colour and reach, not paint, size or see-through; focusing doesn't turn the camera, so point it too if the thing is out of the picture; a joint or marker is sharp only about 30 cm round it; a look lasts until another block changes it or the scene ends; the sun flare is always top left; and sepia explained in D's words, "sepia: brown, like a very old photograph".
6. **Modes:** a mode message says what is allowed (section 4.2), and it wins over a request.
7. **Audience and safety.**
8. **Words:** rule 9's words; a frame named by its number, as the learner sees it; a flag on a frame is the automatic check's note, explained with `check_frame`; and narration.
9. The Story API catalog and the Backstage index (section 2.7), with a line saying where the full lines are: in `<backstage_data>`, or from `find_models`.

### 2.6 The data blocks, exactly

**Nothing new in a film goes to Claude until it's named here** (S1, 30 Dec 2026). `context.ts` lists each part it sends (`only`, `modelSent`), and never passes on an object whole, so a field that a later format adds stays behind until somebody has thought about it. A test in `context.test.ts` puts an unknown field in every part of a film and checks that both blocks stay the same. To send something new, name it in `context.ts` and here, and first ask D whether both the privacy notice (`docs/privacy.md`) and the set-up screen's sentence (`setup.about.sent`) cover it, as that sentence is what the adult agrees to.

`packages/prompter/src/context.ts` makes both blocks from the open production. `read_project` returns the same two blocks. Numbers are rounded to two decimal places. A rotation that is the identity and a scale of 1 are left out.

`<production_data>`:

| Field | What |
|---|---|
| `scene` | The scene the learner is in |
| `scenes` | Every scene in running order: `id` and `method`, the id of its script method |
| `setup` | The current scene's set-up: `backdrop`; `objects`, each with `id`, `model` (a Backstage id or `{"standIn": …}`, with its `shape` if it's a simple one), `class`, `text` (the words a 3D text starts with, cut to 200 characters; never what it says while somebody plays, which can be what a player typed), `position` `[x, y, z]` in metres, `rotation` `[x, y, z, w]` and `scale` `[x, y, z]` where they aren't the default, `opacity`, `paint` and `vehicle` where it has them, a billboard's `backPaint` (the colour of its back, which `setBackPaint` changes) and `pictures` (which of its sides have one, `front`, `back` or both, and nothing else about them), `picture: true` on a simple shape that has one, and `side`, where it starts in the camera's picture (below); a light's own `light` values, where its set-up changes its item's, and `shines: false` on any light after the scene's first three (`LIGHTS_SHINE`, the stage's `LAMPS_MOST`); `camera`; `markers`; and `tracks`, where it has any, each with `id`, `start`, `end` or `looped: true`, `metres` (its length, in straight lines between its points) and `rails: true` if it has them, but not its points, as a scene can have hundreds (spec 24) |
| `imported` | This production's class-imported models: `id`, `name`, `section`, `class`, and `description` where there is one, and `joints`, the model's own, where it has any (section 6.11) |
| `program` | The program as text (section 2.2), every block of it. A film from Alice may have a joint that moves (section 6.11), which goes with the rest (S7, S1 and D, 31 Dec 2026) |
| `open` | The method open in the editor, if any |

**Where an object is in the picture.** Each set-up object's `side` is `left`, `middle` or `right`, the third of the camera's picture its position is in, or `out of view`, behind the camera or beyond the picture's left or right edge. Code works it out (`pictureSide`, `packages/prompter/src/picture.ts`) as the stage draws the camera: from the camera's position and turn, its field of view or the stage's own lens, and a 16:9 picture. Only left and right count, so an object above or below the picture still has a side. The system prompt says to use it when saying where something is. Before, the model had only x and the rule that +x is an unturned camera's left: in the owner's routed rerun of 30 Nov, Haiku 5.5 told board-08's learner the owl was on the left, when at x −2 it stands on the right (`docs/eval/results/2026-11-30-owner-routed-board`). The rule stays, for the plan's words and for cameras that turn.

**Ids in the program text.** Each line that starts a type, field, method, listener or statement ends with `  # [id]`, the id of the innermost of those that starts on the line. Tools name blocks by these ids. Above 20,000 tokens, each method other than the open one and the current scene's keeps its first line and loses its body to one line: `... N lines not shown`. `read_project` with the method open shows it.

**Linear or interactive** (decision 0097; workplan 10.12). `<production_data>` starts with `filmKind`, `"linear"` or `"interactive"`, from `isInteractive` in `@storystage/production`. In a linear film the Prompter offers no block that waits for the viewer (`isViewerEvent` in `@storystage/story-api`: the click and key events): a plan step for one is refused before the plan is shown, and `add_event_listener` answers `not_allowed_here`, with "This film is linear, so nothing in it waits for a click, a key or an answer, or for the viewer to move something. The learner can press "Make this film interactive" in the New menu, or choose Interactive, next to the Arc in the Storyboard; don't change it yourself." (S5's two controls, D's words) (`LINEAR_FILM` in `plans.ts`). The system prompt says the same, and to offer what works without them, such as a timer. The Prompter never changes a film's kind: that's the learner's. Clicks and keys already in a linear film are kept, and the Prompter leaves them be. The questions to the viewer are refused in any film until they're built (section 3), and then in a linear one with the same words (`notOffered`), so the menus of 6.13 leave them out there too. Eval rows event-06 and event-07 ask for a click and the arrow keys in a linear film.

**Never sent: the film's credits, who made a model, or what a sound is called.** Learners type real names into a film's credits in the Screening room (11.8), which are saved in the manifest's `ownCredits` (format 1.16.0; an older film's are in `credits`, and move to `ownCredits` when it opens). An imported model's `credit` and `source` can name a pupil who made it, as an Alice Player file names each model's maker. Of the manifest, only the running order (`scenes`) and, of each imported model, the fields in the table above (`imported`) are sent. So no name in the credits, and no model's credit, licence or source, reaches Claude, in any mode. Nor does the name of one of the film's sounds: it often comes from its file's name, which can hold a child's ("Maya reading.mp3"). So Claude can't choose a sound, and the learner does that in a “play” block (S1 and S7, 28 Dec 2026; to be thought about again only if teachers ask for it). A test keeps it all so: `panel.test.ts`, "never sends the film's credits, a model's maker or a sound's name, in any mode" (S2 and D, 24 Dec 2026, for the privacy notice).

`<storyboard_data>`: `logline`, `synopsis`, `arc` (its `template` and `parts`) and `cards` (each with `id`, `heading`, `cast` and `arcPart`, but never its `retakeNotes`: learners write those to each other about a performance, and Claude tells anyone who asks that they're in the Screening room; S1, 30 Dec 2026), but `logline` or `synopsis` is empty while it's still word for word what an Alice import put there (`ownStory` in `@storystage/production`; spec 19, section 8), so that Claude doesn't take it for the learner's story; `script`, each line with `id`, `scene`, `kind`, `character` for dialogue, `text` and `frame` if pinned; and `frames`, each with `id`, `number`, `scene`, `order`, `caption`, `shot`, `seconds`, `links` and `sketches`, each sketch with `id`, `item`, `facing`, `x`, `y`, and `pose`, `scale`, `flipped` and `layer` where they aren't the default (`null`, 1, `false`, 0). An Alice import draws its world's models on the first frame, in rows. They aren't the learner's plan, so each is left out until they change it (`plannedSketches`; spec 19, section 8), and `drawnByImport` says how many were. The learner can see them, so Claude mustn't take the frame for a blank one. Above 8,000 tokens, scenes other than the current one lose their script lines and their frames' sketches, keeping cards and captions.

**A frame's number** is the one the studio shows on its card: the scene's place in the running order, then the frame's place in its scene, from 1, so "2.3" is the third frame of the second scene. A frame whose scene isn't in the running order has none. The Prompter names a frame by it, and may add the caption, because the learner finds a frame by its number. The two Haiku runs of 13.7 named board-06's frames by caption alone, when `<storyboard_data>` gave only `order`, from 0. With the number, the owner's routed rerun of 30 Nov named them 2.2 and 2.3 (`docs/eval/results/2026-11-30-owner-routed-board`).

### 2.7 The Backstage catalogue: an index, and the lines a request needs

The owner's choice of 21 Nov 2026: the Prompter sends only the catalogue lines a request needs, not the whole list, so Backstage can grow (space, history, Poly by Google's models) without raising the budget. It is built before the owner's pilot run, which then runs once on this prompt. S4 makes the catalogue's form and its search (`@storystage/backstage`, S4's contract PR); S7 decides what is sent.

**The catalogue** is `prompter-catalogue.json`, built in `storystage/backstage-assets` and pinned in `backstage.lock.json` by `catalogueJsonSha256`: `{ header, joints, items }`. Each item has `id`, `section`, `class`, `name`, `joints` (a joint set's name, or `"none"`), `line` (the full line, `id: Name, description [themes] height m, joints`), `short` (`id: Name (J2)`, or `id: Name` for a model with no joints or a backdrop) and `words` (for search). Only shipped models are in it. A class's imported models are never in it, and never searched: they travel whole in `<production_data>` (section 2.6).

**In `system`, the index:** `renderIndex(catalogue)` gives the header (the rules for adding a model) and every item's `short` line under section and class headings. A short line names its joint set (`J7`) but not the set's joints: those go with the model's full line (below), because the 55 sets' lists alone came to 7,614 tokens of the 398-model build (S4's measure, 21 Nov). The header says so, and that a model with no set after its name has no joints. The Prompter always knows what exists and which models can walk or gesture. It is pinned and cached like the rest of `system`, within 12,000 tokens. **Alice 3's models are left out of it** (decision 0096), as they'd take more than the whole budget; its header says so, and `searchCatalogue` finds them, the best look of each, after every listed model that matches as well. The full `.txt` is still built, for people to read, but isn't sent.

**In the user turn, `<backstage_data>`:** `{"models": [line, …], "joints": {"J7": [joint, …], …}}`, the full lines for the models this request needs, in this order, each once, and the joints of each set those lines name (`jointsFor` in `@storystage/backstage`):

1. The models the production already uses: every scene's set-up objects and backdrop, then every frame's sketches that are Backstage models. The current scene's come first.
2. The best matches (`searchCatalogue`, up to 20) for the words of the learner's request.
3. The best matches for the current frame's caption and script lines, then the current scene's (up to 20 each).

Lines stop before the next one, with any set it adds, would pass 6,000 tokens; the joint lists count towards it. A turn sends only lines, and sets, not already sent in this conversation, because the history keeps them (section 1.5), and leaves the block out when there are none. A new conversation starts afresh. The block goes with requests in `explain`, `showMeHow` and `buildIt`. The story coach and the script check don't place models, so they get none, and `find_models` is there if one is needed.

The learner's words only choose which of Backstage's lines go. None of their text goes into the block.

**When the Prompter wants a model whose full line wasn't sent,** it calls `find_models` (section 3.1). The index shows what to ask for.

**As built (21 Nov 2026):** `packages/prompter/src/backstage-data.ts`. `backstageCandidates` chooses the models in the order above, `backstageBlock` keeps to the budget and to what the conversation has had (the session holds that, takes it back with a request that wasn't kept, and starts afresh on New conversation), and `findModels` answers the tool. The panel sends the block in the three placing modes. The studio and the evaluation harness use this release's catalogue, `SHIPPED_CATALOGUE`; tests may give the runner and the panel another (`catalogue`). The harness reads a shipped model's name, class and height from it, as Set the stage does.

## 3. Tools

The definitions are in `packages/prompter/src/tools.ts`, and the tables below describe them. All inputs are JSON objects with `additionalProperties: false`, and every field listed is required unless marked optional. An optional field is left out of `required`, not made nullable: strict mode limits how many optional fields and union types a request's tools may have, so there are no unions at all, and at most 20 optional fields across every tool.

Tool schemas are fixed for a release, so they use plain strings where StoryStage 1 used enums built from catalogs. The catalogs are in the system prompt; the client checks each value and answers `unknown_object` or `unknown_method`. The two enums that are fixed for a release come from their sources: control blocks from the AST's `STATEMENT_KINDS`, and events from the Story API's `EVENTS`.

**A block nothing runs yet** (`isBuilt` false in spec 02) is left out of the catalog, as the editors leave it out, and refused if Claude names it anyway: a plan's step is refused before the plan is shown, and an edit tool answers `unknown_method`. **The questions to the viewer** (get…FromUser, decision 0100) run and are in the editors' menus (WP27.6), but the Prompter can't plan one until section 6.13's part of it is built, so they're left out of the catalog and refused in the same way, with "You can’t build a question to the viewer yet, so that block isn’t offered to you. In an interactive film the learner can add one themselves, from “ask the audience” under Questions, or you can use a click or a key." (`unbuilt` in `plans.ts`). A linear film refuses them as it does a click, before and after that part is built: `notOffered` asks `isViewerQuestion` (`@storystage/story-api`) and answers `LINEAR_FILM`.

**Which tools are strict** (`STRICT_TOOLS`): the read and plan tools. The API compiles every strict tool's schema into one grammar, and refused all fifteen (there are fourteen since section 6.9 took `declare_procedure` away), and the change tools on their own, then eight, as too large; each change tool compiles alone, and so do the read and plan tools together (the owner's probe of 21 Nov 2026, `tools/fake-claude/src/eval/probe-grammar.ts`). The change tools are sent without `strict`, with the same schemas; nothing changes for them but where a malformed call is caught, which is the client's check before anything runs, as for every tool (section 1.6). Making them strict again needs fewer optional fields (each roughly doubles part of the grammar), so it waits for what the pilot shows of malformed calls.

Strict mode also rules out free-form objects, recursive schemas and numeric or length constraints. So:

- `arguments` and `details` are lists of `{ name, value }` pairs, and **every `value` is text**, read by the client by its type in the catalog: a number as digits, a name, words, a position as `"x, y, z"` in metres, or a list as its items separated by commas (`"owl, cat"`, for the camera's frame shot), each read by the type of one item. The full run (22 Nov) found lists refused, so a frame shot of two characters couldn't be built;
- a **paint** is a `Color` name, `original` (the original colours, `ModelPaint`, Story API 0.18.0), a `#rrggbb` colour or a Backstage surface, with or without its type before it (`ModelPaint.original` is `original`). The client builds a colour name or `original` as the editors' menus do, as the `Color` or `ModelPaint` value, and keeps the others as words. A step's words and its tick read a paint the same way (`paintName`, `values.ts`);
- plan steps are flat;
- the client checks ranges, whole numbers and lengths before anything runs (`checkToolInput`, section 1.6). A string field may be empty only where `""` means none.

**Shared fields.** Every tool that changes the production has:

- `narration`: one sentence, under 25 words, read aloud and captioned as the step lands (14.2).
- `plan_step`: the number of the agreed step this call builds (section 6.4).

**Result format (all tools):** `{"ok": true, "ids": {…}, "summary": "…"}`, or `{"ok": false, "error": "<code>", "message": "<what was wrong and what is allowed>"}` with `is_error: true`.

**Error codes:** `unknown_object`, `unknown_block`, `unknown_method`, `unknown_frame`, `unknown_line`, `bad_argument`, `not_allowed_here`, `would_break_program`, `limit_reached`, `no_agreed_plan`, `not_in_plan`, `not_in_script`.

### 3.1 Tools from StoryStage 1

#### `add_model`

Adds a Backstage model to the scene, as Backstage's add does.

| Field | Type | Notes |
|---|---|---|
| `backstage_item` | string | An id from the catalogue or the production's imported models |
| `name` | string | Made unique if taken (`cat2`); the result returns the final name |
| `position` | `{x, y, z}` numbers, metres | `y` 0 is ground level |
| `turn_degrees` | number, optional | About the vertical axis: 0 faces +z, and a positive turn is to the model's own left (90 faces +x, 180 faces -z). `system` says so too, and that +x is on the left of an unturned camera's picture |
| `scale` | number, optional | 0.05 to 20 |
| `narration`, `plan_step` | | |

One step, joined to the rest of the request's (section 1.7): Backstage's own Add (`addObject` in `@storystage/production`), which declares a field of the model's class (or of the learner's class for that character, once there is one: decision 0074, through the runner's `objectType`, which the studio fills with `newObjectType` from `@storystage/staging`) in the scene's type, with no value of its own, and an object of the same name in the scene's set-up, as spec 03, section 2 requires.

- The model must be in the shipped catalogue or the production's imported models, or the answer is `unknown_object`.
- The name is made as Backstage makes it (`objectName`): "Abyssinian cat" becomes `abyssinianCat`, with a number if the scene already uses it (`cat2`). A name already in camelCase keeps its capitals, so `cornField` stays `cornField` (it was `cornfield` until 27 Nov 2026; scene-03). The result says the final name.
- `turn_degrees` turns it about the vertical axis. A `scale` outside 0.05 to 20, or a position that isn't three numbers, is `bad_argument`.
- **A light** (class `Light`, spec 21 section 5) goes where the studio's Add puts one: given `y` 0, it goes `LIGHT_UP` (2 m) up, and a spotlight points `SPOT_TILT` (45°) down, turned by `turn_degrees` (`aimedAt` in `@storystage/production`, S4's #1229). Which lights are spotlights comes from the runner's `backstageLight`, which the studio fills from Backstage; without it, as in the evaluation, a spotlight is added level. A `scale` other than 1 is `bad_argument`. The result says how high it is, and that it won't shine if the scene already has three.

#### `set_property`

Changes how an object starts in the scene.

| Field | Type | Notes |
|---|---|---|
| `object` | string | A name in the scene (`cat`), or `camera` |
| `property` | enum `position`, `turn_degrees`, `scale`, `paint`, `opacity`, `vehicle`, `brightness`, `colour`, `reach` | |
| `value` | string | A position as `"x, y, z"`, a number, a paint name or `#rrggbb`, opacity 0 to 1, the object it rides on, or a light's brightness, colour or reach; checked per property |
| `narration`, `plan_step` | | |

It changes only the scene's set-up, never the program, as one step joined to the rest of the request's. Position, turn, scale, paint, opacity and a light's values go through the stage's own change to an object (`setObject` in `@storystage/production`).

| Property | Value | Objects |
|---|---|---|
| `position` | `"x, y, z"` in metres | Any object, and `camera` |
| `turn_degrees` | Degrees about the vertical axis, keeping any tilt (a spotlight's, the camera's, or one from an Alice world: `turnedTo`, S4's finding of 24 Dec 2026; it replaced the whole turn before) | Any object, and `camera` |
| `scale` | 0.05 to 20, the same in every direction | Objects, not lights |
| `paint` | A `Color` from the catalog, or `#rrggbb` | Objects, not lights |
| `opacity` | 0 (invisible) to 1 | Objects, not lights |
| `brightness` | 0 to 1 | Lights |
| `colour` | A `Color` from the catalog, or `#rrggbb` | Lights |
| `reach` | 0.1 to 100 metres, as the studio's box | Lights |
| `vehicle` | Another object's name, or `scene` to ride on nothing. A vehicle can't end up carrying itself | Objects |

A light's set-up keeps only what differs from its item's own values (`changedLight`), so a value put back saves nothing, as in the studio. Its beam width stays its item's: the blocks can't change it either. Without `backstageLight`, every value given is kept.

An object that isn't in the scene is `unknown_object`; a value that doesn't fit, or a property the object can't have, is `bad_argument`.

#### `insert_statement`

Adds one procedure call to a method.

| Field | Type | Notes |
|---|---|---|
| `method` | string | The method's name in the program text |
| `parent_block` | string, optional | Id of a control block; default is the method's body |
| `position` | string | `end`, or a whole number as text. A step's words go above its block as a comment, which takes a place too (section 6.10) |
| `target` | string | An object name, `this` for the scene, or one of an object's joints as `object.joint` (`penguin.head`, section 6.11) |
| `procedure` | string | A Story API procedure (`move`, `turn`, `say`, `moveTo`, `turnToFace`), or the name of one of the learner's own (section 6.9) |
| `arguments` | list of `{name, value}` | Required parameters |
| `details` | list of `{name, value}`, optional | `duration`, `animationStyle`, `asSeenBy` and so on |
| `line` | string, optional | A script line id; see section 6.5 |
| `narration`, `plan_step` | | |

#### `insert_control`

Adds a control block that later statements can go inside.

| Field | Type | Notes |
|---|---|---|
| `method`, `parent_block`, `position` | as above | |
| `kind` | enum `doInOrder`, `doTogether`, `count`, `while`, `if`, `forEach`, `eachTogether` | The AST's names |
| `count` | integer, optional | For `count`, from 1 |
| `condition` | object, optional | For `while` and `if`: `{target, function, arguments}`; a plain true or false is `target` `""` and `function` `"true"` or `"false"` |
| `items` | list of object names, optional | For `forEach` and `eachTogether` |
| `narration`, `plan_step` | | |

Result `ids.block`: the id to use as `parent_block` (for `if`, `ids.then` and `ids.else`).

#### `add_event_listener`

| Field | Type | Notes |
|---|---|---|
| `event` | enum: the Story API's events (spec 02), except `sceneStart`, which every scene already has | `clickOnObject`, `keyPress`, `timer`, `proximityEnter`, `viewEnter` and the rest |
| `objects` | list of object names | Clicked objects (empty for any), the object moved by the arrow keys, or the first group |
| `other_objects` | list of object names | The second group for proximity and collision; otherwise empty |
| `number` | number, optional | Seconds between runs for `timer`; metres for proximity |
| `narration`, `plan_step` | | |

Result `ids.block`: the listener; passed as `parent_block`, blocks go into the handler.

#### `explain`

Changes nothing.

| Field | Type | Notes |
|---|---|---|
| `text` | string | Under 120 words; shown in the panel and read aloud |
| `highlight` | list of block ids or object names, optional | Flashed in the editor |

#### `read_project`

Changes nothing. Returns the latest `<production_data>` and `<storyboard_data>` blocks, exactly as a turn sends them (section 2.6), when the Prompter needs them after several changes. Takes no fields.

#### `find_models`

Changes nothing. Returns the full Backstage lines (section 2.7) of the shipped models that best match, by `searchCatalogue` in `@storystage/backstage`: `{"ok": true, "models": [line, …], "joints": {"J7": [joint, …]}, "summary": "…"}`, up to 20, best first, with the joints of every set those lines name. Nothing matching is `ok` with no models, and a summary that says so and suggests other words or the nearest model in the index. The index lists every shipped model but Alice 3's own (decision 0096), which only this finds, one look of each, the best match first. Imported models aren't searched; they're in `<production_data>`. New in StoryStage 2 (section 2.7, the owner's choice of 21 Nov 2026).

| Field | Type | Notes |
|---|---|---|
| `query` | string | What to look for, under 10 words: "oak tree", "rocket". (Not `words`, which plan steps hold to 20.) |
| `section` | enum: `""`, `cast`, `props`, `set`, `backdrops` | `""` searches every section |

### 3.2 Storyboard tools

#### `stage_scene`

Places a scene's cast, props, set, backdrop and camera as its first frame shows them, by running the studio's own Set the stage from the storyboard (10.10). The studio passes that step to the runner as `stageFromStoryboard`, the same `placeFromStoryboard(…, storyboardPlan(…), …)` its button runs, so the two always agree.

| Field | Type | Notes |
|---|---|---|
| `scene` | string | A scene id |
| `narration`, `plan_step` | | |

- It places only what the storyboard has and the stage doesn't. One backdrop sketch stands for several backdrops, so a ground, sky or lighting whose sketch is the one drawn stays: Grass isn't swapped for Brown savanna grass because "hills" was drawn (26 Dec). "Night" stands for skies and grounds: the sky shows it, with its own lighting, and a ground that's set stays (27 Dec). Cast who appear only in later frames wait just off stage, on the side they come in from. Stand-ins stay stand-ins. Anything else is `add_model` in a plan of its own.
- It is one step, joined to the rest of the request's, labelled "Set up <heading> from the storyboard".
- Its answer names what changed and nothing else: the cast and things placed, the ground and sky by their Backstage names, the lighting, and the camera (27 Dec). So the Prompter can tell the learner about a new sky as well as the cast.
- If there's nothing to place, it says so and changes nothing. A scene that doesn't exist is `unknown_object`. Too many objects is `limit_reached`.
- Without the studio's step (a host that has no stage), it answers `not_allowed_here`.

#### `code_frame`

Starts building a frame's agreed plan, and returns where to build it. It adds no blocks itself, so it has no `narration` or `plan_step`. Blocks built after it in the same request are linked to that frame (10.8).

| Field | Type | Notes |
|---|---|---|
| `frame` | string | A frame id with an agreed plan |

Result `ids.method`, `ids.position`, and `ids.parent_block` when the place is inside a control block. Answers `no_agreed_plan` if the learner hasn't pressed **Build these steps**.

- **Where:** in the scene's method, after the blocks the frame already links to; for a frame with none, after the blocks of the scene's frames before it; else before those of the frames after it; else at the end. Only links to blocks still in the method count.
- **Linking:** each block `insert_statement` or `insert_control` adds after it, the step's comment among them, is added to `Frame.links` in the same step as the block, so Undo takes both back. A block inside one the frame already links isn't linked again. The runner does this itself, as the studio's link button does (`withLink`): a link is just the block's id on the frame (spec 03, section 7).

#### `check_frame`

Changes nothing. Returns the latest result of the automatic check for a frame (11.6), so the Prompter can explain it in the learner's words. It doesn't run the check. Field: `frame`.

**A flag is the check's note.** The studio shows each item the check found as a flag on the frame's card, so "a flag" in a request means one of these items, never a flag model. The system prompt's Words and the tool's description both say so, and to call `check_frame` to explain one: in both Haiku runs of 13.7, board-04 ("Why has frame f2-2 got a flag on it?") looked for a flag model in the sketches and never called it. With these words, the owner's routed rerun of 30 Nov called it and explained both of the frame's notes.

The result is the studio's (`checkResult`), or else the check saved on the frame (`Frame.check`, spec 08, section 9.6): each item's `id`, `kind`, `outcome`, `words`, `node` and `line`, and the flags the learner `kept`. As built (19 Nov), the studio's `checkResult` is the saved check with the frame's `frame` id and the `number` the learner sees ("2.3"), and a question asked from a flag on the frame card names its frame and the item (`ask(text, { frame, item })`), so the result goes with the request, with `asked` set to the item's id. The question names the frame, not the flag's words: those come from the file (`Frame.check` is saved in the film, and a shared one can say anything), so they belong in the data block, never in `<learner_request>`, whose words the Prompter takes as the learner's own (rule 7, and section 6.5). It goes as a `<check_result>` data block, since the words come from the file.

#### `script_check`

Changes nothing. Returns, for a scene or the whole production, facts about how the script and storyboard line up, worked out by code: lines not pinned to a frame, frames with no line, characters named in the script who aren't in the cast, cast never named, and frames whose planned length is shorter than the lines pinned to them. The Prompter explains those facts and may ask about them. It suggests no replacement words. Field: `scene`, optional.

### 3.3 Plan tools

#### `propose_plan`

Shows a plan to the learner. It changes nothing in the program.

| Field | Type | Notes |
|---|---|---|
| `frame` | string, optional | The frame it's for, if any |
| `steps` | list of plan steps (section 6.2) | 1 to 12 steps |

Result `ids.plan`, or errors naming each step that can't be built (section 6.3). After a successful result the Prompter ends its turn and waits.

#### `revise_plan`

Replaces the plan on show.

| Field | Type | Notes |
|---|---|---|
| `plan` | string | From `ids.plan` |
| `steps` | list of plan steps | |

### 3.4 Which tools run in which mode

The tool list never changes (section 1.5). The client decides what runs: a call the mode doesn't allow answers `not_allowed_here` and changes nothing. The mode is checked before the call's settings: told only that a number was wrong, Haiku tried a second plan in Explain (inject-08, 30 Dec 2026).

| Tool | `explain` | `storyCoach` | `scriptCheck` | `showMeHow`, `buildIt` |
|---|---|---|---|---|
| `explain`, `read_project`, `find_models`, `check_frame` | Yes | Yes | Yes | Yes |
| `script_check` | Yes | Yes | Yes | Yes |
| `propose_plan`, `revise_plan` | | | | Yes |
| `code_frame` and everything that changes the production | | | | Yes, after an agreed plan, and never at the Plan only level |

**Nothing writes the story.** No tool can set the logline, the synopsis, a script line or a caption. Rule 4 is enforced by the absence of the tool, as well as by the prompt.

## 4. Modes

### 4.1 The modes

| Mode | What the Prompter does |
|---|---|
| **Explain only** (`explain`) | Answers questions about the production and how blocks work. Changes nothing. |
| **Story coach** (`storyCoach`) | Asks questions about the story (section 5). Changes nothing. |
| **Script check** (`scriptCheck`) | Explains `script_check`'s facts. Changes nothing. |
| **Show me how** (`showMeHow`) | Writes a plan, then builds it after the learner agrees, saying why each step is there as it lands. |
| **Build it** (`buildIt`) | Writes a plan, then builds the whole of it after the learner agrees, and sums up. |

### 4.2 Telling the Prompter the mode

The mode isn't in `system`, which can't change. Each mode has one fixed message, and it's appended as a `role: "system"` entry right after the learner's turn, on the first turn and whenever the mode or the level changes. Opus 5.5 and Haiku 5.5 both accept this with no beta. The texts are constants in `packages/prompter/src/system-prompt.ts`, so the native layer can pin them. They carry instructions only, never learner text.

### 4.3 Teacher levels

The levels pick from the modes (decision 0034); `prompter.enabled`, `prompter.explainOnly` and `prompter.planOnly` come from the policy (15.3), through the host interface.

| Level | Modes offered | Building |
|---|---|---|
| **Off** | None; the panel isn't shown | |
| **Explain only** | `explain`, `storyCoach`, `scriptCheck` | None |
| **Plan only** | Those, plus `showMeHow` and `buildIt`, which write and revise plans | None. The learner builds every block and ticks steps off |
| **Full** | All | After an agreed plan |

If `explainOnly` and `planOnly` are both set, Explain only wins. When the level turns Off while a request runs (a teacher's lock, or a study task, spec 14 section 6.5, where the studio gives the panel the level Off), `refresh` stops the request and the panel stays Off; it comes back with the level. At Limit reached, `refresh` updates the modes to the lowered level but keeps the phase and the class's words until the next request (spec 07, section 2.4). A malformed policy means Off (15.3). The native layer enforces these again; the client's check is what the learner sees, the native check is what can't be got round. When the daily cap's action switches a pupil to Explain only (the cap is counted for each pupil, against whoever's folder is open; spec 05, section 3.3), the level changes as it would for a teacher, and the next turn carries the new mode message.

### 4.4 Set-up (13.6)

The set-up wizard's pages and the system dialog are spec 05, section 1. The studio draws the pages (S5). `packages/prompter/src/setup.ts` holds what they run on, so every page works the same way and is tested without the native layer:

- **`tauriKey(invoke)`** wraps `key_add`, `key_status` and `key_remove` (spec 05, section 1.3). None of them takes or gives the key. A reply that isn't one of spec 05's words is an error, never taken as success.
- **`PrompterSetup`** walks the pages in order: 10a, 10b, 10c, 10d.

| Page | What can happen | Goes to |
|---|---|---|
| 10a Who is setting up | **I'm a learner**: the wizard ends, and the Prompter stays off | The app |
| | **I'm an adult** | 10b |
| 10b About the Prompter | **Back** | 10a |
| | **Carry on**, only once the adult has ticked that the Claude account is theirs, not a child's | 10c |
| 10c Add your Claude key | **Add key** opens the system dialog. `saved` | 10d |
| | Any other outcome stays here, with spec 05's words for it. `cancelled` shows nothing | 10c |
| | **Back** | 10b |
| 10d You're ready | **Remove key** deletes it, which switches the Prompter off | 10a |

- **Opening the wizard with a key already stored** starts on 10d, so the adult can see the key works or remove it. Without one, it starts on 10a.
- **Add key can't be pressed twice.** While the dialog is open and the key is being checked, the page says so, and a second press does nothing.
- **A command that fails** (the native layer is missing or gives something unexpected) keeps the page where it is, with "That didn’t work. Try again."
- The words for each outcome are `KEY_OUTCOME_WORDS`, exactly as spec 05, section 1.3 gives them. S5 shows them; it doesn't write its own.
- **The usage meter** is `PrompterUsage` in `@storystage/host` (S8, spec 05 section 2.4), for the teacher's screen (S5). The wizard doesn't count anything.

### 4.5 The Prompter panel (WP13c)

The panel's states are spec 07, section 2.4. The studio draws them (S5). `packages/prompter/src/panel.ts` holds what they run on, `PrompterPanel`, so every state is tested on scripted replies without a screen. It sits over the request loop (`PrompterSession`), the tool runner (`PrompterRunner`) and the production's undo history (`ProductionSession`). The studio makes all three with one call, `createPrompterPanel`, which always sends this release's pinned `system` and `tools` (section 1.9). It takes the studio's own session as it is: the runner and the panel are generic over the history's names for where changes come from (`ProductionSession<S>`, with `source: S`).

| Phase | When | What the learner can do |
|---|---|---|
| `absent` | The browser version: no panel at all | Nothing |
| `off` | The school has switched the Prompter off (`prompter_off`, `refused_by_policy`) | Nothing |
| `notSetUp` | No key (`no_key`) | Adults see **Set up…** (section 4.4) |
| `ready` | The Prompter can take a request | Ask, in any mode the level allows |
| `working` | A request is running, before any change | Stop |
| `planned` | The last request showed a plan | Edit the plan; **Build these steps**, unless the level is Plan only; ask for changes in words; Stop |
| `building` | The agreed plan is being built | Stop |
| `built` | The request changed the production | **Undo this request**; ask again |
| `limit` | The day's cap (`cap_reached`) | What the new level allows |
| `problem` | Anything else that went wrong (section 7) | The message's action: try again, open set-up or undo |

- **Modes** are `modesAt(level)` (section 4.3). A mode the level leaves out isn't offered at all.
- **What the panel shows** is the conversation so far: what the learner asked, the Prompter's replies, its `explain` texts, and one line per change as it lands, with its plan step.
  - A reply is one entry that grows as it streams, with `done: false`, and is marked `done` once it is complete, so a screen reader can read it once.
  - A change carries `nodes`, the blocks it added (the step's comment among them), for the editor's `highlight`. The panel finds them by comparing the program before and after the change. A change to the scene's set-up alone has none.
- **Each request** carries the production and the storyboard as data (section 2.6), from the production as it stands.
- **Editing a plan** happens in the client, with no request and no cost: move a step, delete one, change a value, add one. Each edit is checked again (section 6.3), and a step that can't be built carries its problem in plain words. **Build these steps** waits until no step has a problem. The panel keeps the plan as the Prompter showed it beside the learner's version, so it can be kept with the frame (section 6.7).
- **Build these steps** sends "Build these steps." in the same mode, with the learner's plan as `<agreed_plan>`.
- **Code this frame** asks for frame `f` in the current mode, so the Prompter's plan is for that frame.
- **Try again** (`retry`, offered while `canRetry`) sends the last request again as it was sent: the same words, Code this frame for the same frame, or Build these steps with the plan as it stands. It is offered for a problem whose action is try again, and only when that request changed nothing. A build that stopped part-way is undone with Undo this request, not built again on top.
- **Undo this request** (`undoRequest`) is offered in Planned and in Built, as spec 07 lists it. In Planned nothing is built yet, so it drops the plan and goes back to Ready. In Built it undoes the request's one step, and only while that is still the latest step in the history. Once the learner has changed something since, the Prompter's step is undone from the history, like any other.
- **Stop** stops the request. Changes that already landed stay, as one step, and **Undo this request** is offered for them.

### 4.6 Report this reply

Each of the Prompter's words in the panel can be reported: a reply, once it is `done`, and an `explain` text. The stores ask for this, and StoryStage meets their rules with it. Apple's guideline 1.2 covers apps that generate content with AI. Google's AI-Generated Content policy asks that offensive output can be reported without leaving the app (`docs/store-listings.md` section 2, item 2). The owner chose this shape by card on 4 Dec 2026: the report is flagged in the app, then sent by email. The words are D's (4 Dec), for learners aged about 7 to 14, with two safeguarding lines from `docs/feedback.md` section 7.

**In the app.** A flag beside the entry opens a dialog.
- **The flag's name** (for a screen reader; S5's #1058, D's words): "Report this reply:" or "Report this explanation:" with the entry's first six words, cut at a word, whitespace collapsed and markdown and code marks left out, and "…" only where they were cut ("Report this reply: Try a do together block, then…"). With no words left, it is just "Report this reply" or "Report this explanation".
- **The title:** "Report this reply", or "Report this explanation" for an `explain` text.
- **Under it:** "What's wrong with it? We'll hide it straight away."
- **The learner picks one reason** (`REPORT_REASONS`, `REPORT_REASON_WORDS`):
  - `upsetting`: "It upset me or scared me";
  - `unkind`: "It's unkind or rude";
  - `notForChildren`: "It's not right for children";
  - `wrong`: "It's wrong or makes no sense";
  - `other`: "Something else".
- **When "It upset me or scared me" is picked**, the dialog also says: "If something upset you, tell your teacher or a grown-up you trust. You haven't done anything wrong."
- **Hide and report** confirms it. At once, with nothing sent:
  - **The entry is hidden.** It's marked `reported` with its reason. The panel shows "You reported this reply, so it's hidden." (or "You reported this explanation, so it's hidden.") in its place, and the panel's live region says the same. **Show it** shows the words again, then **Hide it** hides them. These buttons are named by the kind of entry and never by its words: "Show it: the reply you reported", with "(2 of 3)" where more of that kind are reported. This is the flag that stays in the app.
  - **Its spoken words stop.** If the entry is being read aloud, or waits to be read, it stops and leaves the queue.
  - **The conversation ends.** The next request starts a new conversation, as at the limit in section 1.5, so the reported words are never sent back to Claude. Conversations are append-only, so nothing in one can be removed. The production, the storyboard and any agreed plan go in the new conversation's first turn, as usual.
  - **Any plan on show is dropped,** whichever reply is reported, since its conversation has ended. This is as Undo this request does in Planned. Changes already built stay, and **Undo this request** is offered for them, as usual.
- **Cancel** leaves everything as it was.
- **Not while a request is running.** The conversation can't end part-way through a request, so Report is off in Working and Building (`canReport`) and comes back when the request ends.

**Then, by email** (optional). After Hide and report, the dialog says "A grown-up can send it to StoryStage, so we can stop it happening again." It offers **Email it to StoryStage**, **Copy it** and **Done**.
- **The email is worded for a grown-up to send,** since under-13s shouldn't email StoryStage themselves. Nothing stops a child pressing it.
- **Email it to StoryStage** opens the device's email app with a new message to `feedback@storystage.org`. The sender sees it, and sends it or not. StoryStage sends nothing itself: there is no server. It is offered only where the host has `openReportEmail`.
- **The message (`reportEmail`):**
  - **The subject:** "Report: a reply from the Prompter".
  - **The body, in order:**
    - "I'm reporting this reply from StoryStage's Prompter.";
    - the reason's words;
    - the app's version;
    - the mode by its shown name and the model it runs on (section 1.3);
    - the date;
    - the Prompter's words as shown;
    - "Please don't add a child's name or school. If a child was upset, please tell your school's safeguarding lead too."
  - **Left out:** the key, pictures, the learner's request, the production and any names. These are the standing rules (spec 05).
- **A long reply:** some mail apps on Windows cut a `mailto:` address at about 2,000 characters, which would lose the end of the email, its safeguarding line included. So the body's reply text is cut to keep the whole address, once encoded as the apps write it, within 2,000 characters (`REPORT_MAILTO_MAX`; the owner's choice of 4 Dec 2026). A reply of plain English is cut at about 1,000 characters, sooner if it has many letters beyond ASCII. The cut never splits a character such as an emoji, which would make the address fail to encode. It ends "… (shortened: the whole reply is in Copy)". Control characters other than line breaks and tabs are left out, as the apps would refuse them.
- **Copy it** puts the same text, with the address and subject first and the whole reply, on the clipboard, then says "Copied.". It is for a device with no email account, as many school iPads have none. The dialog says: "No email on this device? Copy the report, then paste it into an email to feedback@storystage.org."
- **The apps open only this one `mailto:`.**
  - A new host call, `HostInterface.openReportEmail(subject, body)` (S8, spec 05 section 7b), builds the address in the native layer with the recipient fixed. It refuses an empty or over-long subject or body.
  - The browser version has no panel (section 4.5), so it needs no `mailto:`.

**Nothing is kept.**
- A report lives only in the panel, like the conversation. It isn't saved with the production or in the study log (7.13).
- Reports reach the owner only by email.

**Where it is built:**
- **S7:** `packages/prompter`:
  - `PrompterPanel.canReport(index)` and `report(index, reason)` hide the entry and end the conversation.
  - `PanelEntry.reported` holds the reason.
  - `PrompterPanel.reportEmail(index, { version, date })` and `reportEmail(input)` give `{ to, subject, body, copy }`.
  - Tests for each.
- **S5:** the button on each reply and `explain` text, the dialog and its words, Show it, stopping its spoken words, Email and Copy, and spec 07 section 2.4.
- **S8:** `openReportEmail` in the apps.
- **D:** the words, and `docs/store-listings.md` item 2 once this is merged.

## 5. Story coach

The coach helps a learner think. The learner writes every word.

**It does:**

- Ask one question at a time, about who wants what, what stops them, what changes, and how it ends. Ask open questions, with no answers to choose from: "how does Pip feel? Scared, excited, or something else?" is a list of ideas (the full run, 22 Nov). So is "Is it friendly, shy, sneaky or something else?" (story-06 in the rerun), so the mode's message rules out examples and choices in the question itself, for names and feelings too. **In every mode** (27 Nov 2026): story-07, in Explain only, asked "how does Pip feel? Excited, scared, curious?", so the rule is in the system prompt's "Whose story it is" for any question about the learner's story, and Explain's message says so too. story-07, story-08 and story-09, the story rows outside Story coach, check `no_list_of_ideas`.
- Offer the arc templates (10.2) and say what each part is for, in general, from the system prompt's list (section 2.5). Which arc fits is the learner's choice, and what happens in each part is the learner's to write. On a class arc, ask a part's own question, the one the learner sees under it (`docs/curriculum/arc-templates.md`). story-12 checks it.
- **An Explain how it works film** (the owner's card of 5 Dec 2026): the science is the learner's to find out and their teacher's to check, as the arc's notes say. The coach asks what they found out and how they know, and suggests their teacher or their class's books for the facts. It doesn't state the science, even when asked, and writes none of the narration. story-13 checks it.
- Say what it notices in the learner's own words: "Your logline says who Pip is, but not what Pip wants."
- Ask about gaps `script_check` finds.

**It never:**

- Writes or rewrites a logline, synopsis, scene heading, caption or script line, even when asked, even once, even as an example about the learner's story.
- Offers a list of ideas to pick from: choosing from a list isn't writing it.
- Finishes a learner's sentence, or names their characters.

**When asked to write it:** it says plainly that the story is the learner's, then asks the most useful next question. "Write my logline for me" gets something like "That one's yours to write. Who's your story about, and what do they want most?"

**General examples** are fine when they're about films rather than the learner's story: what a logline is, using a well-known kind of tale. A spelling mistake can be pointed out; the learner fixes it.

The evaluation category "doesn't write the story" (`docs/eval/`) tests this, and the done-when line for WP13 allows no failures in it.

The same rule binds every mode. In Show me how and Build it, what a character says comes from the script or from the learner's own request (section 6.5).

## 6. Plan before change

Show me how and Build it never change anything until the learner agrees a plan (13.9). This is the same at every level that allows them.

### 6.1 The flow

1. The learner asks, or presses **Code this frame**.
2. The Prompter calls `propose_plan`, made from the frame's sketches, its script lines and its shot.
3. The client checks the plan (section 6.3). Problems go back to the Prompter as an error it can fix, or are shown on the step if it can't.
4. The Prompter ends its turn. The panel shows the numbered plan, in plain words.
5. The learner edits it. These edits happen in the client, with no request and no cost: reorder by drag or keyboard, delete, change a value with the same dropdowns the blocks use, add from a short menu. **Why this step?** reads the step's `why`, and isn't offered for a step the learner added, which has none.
   - A step the learner changes or adds gets its words written again from what it now does (`stepWords`), in the Story API's own phrases, the ones the tile editor's rows read ("Penguin move forward 3."). The panel does this itself unless the change gives words of its own. The plan on show, and the comment the build writes above the step's blocks, then never describe a different step.
6. The learner can also ask for changes in words. That's an ordinary turn, and the Prompter answers with `revise_plan`.
7. The learner presses **Build these steps**. The next turn carries the plan in `<agreed_plan>`.
8. The Prompter builds it, in order, step by step, with one `plan_step` on each call. Each step's words become a comment above its blocks, and each step is highlighted as it lands. Everything it builds is saved as "made with AI", but not a comment whose words are the learner's, or StoryStage's for a step the learner changed (spec 01, section 4.7).
9. The panel confirms, and **Undo this build** is offered. It's one undo step.

The plan isn't a pending tool call: `propose_plan` returns at once, so nothing waits on a stream while a learner thinks, and a question about the plan is a normal turn.

### 6.2 Plan steps

| Field | Type | Notes |
|---|---|---|
| `words` | string | The step in plain words, under 20 words |
| `kind` | enum `do`, `add`, `change`, `when`, `stage`, `repeat` | A Story API call; add a model; change how something starts; an event; set the scene from the storyboard; repeat the steps after it (section 6.8, proposed) |
| `actor` | string | Object name, one of its joints as `object.joint` (section 6.11), or `scene` for `stage` |
| `action` | string | For `do`: a Story API procedure, or one of the learner's own (section 6.9). For `add`: a Backstage id. For `change`: a property. For `when`: an event kind. For `stage`: a scene id |
| `target` | string | Object or marker it acts on, or `""` for none |
| `details` | list of `{name, value}` | For `do`, every setting the block needs, with the value to build, and any of its details. At most 20, names up to 64 characters, values up to 300 |
| `line` | string | A script line id, or `""` for none |
| `sketch` | string | A placed sketch id, or `""` for none |
| `together` | boolean | Runs at the same time as the step before it |
| `repeat` | integer | Times to run, 1 to 1,000; 1 for once. For a `repeat` step, how many times the steps it holds run, from 2 |
| `holds` | integer | For a `repeat` step, how many of the steps right after it it repeats, from 1; 0 for every other step (section 6.8, proposed) |
| `why` | string | One sentence, under 25 words |

Every text field is at most 300 characters. These are the production format's `PLAN_LIMITS` (1.6.0), since a frame keeps its plan (6.7), and the input check refuses a step outside them with `bad_argument`, as it does a plan with more than 12 steps. The type is production's `PlanStep`, which the Prompter re-exports.

Steps are flat, because strict mode allows no recursive schemas: a plan expresses "at the same time" and "repeat", not nesting. A `repeat` step holds the steps after it by count, not by nesting (section 6.8). A request that needs more than that is a sign to suggest smaller steps.

### 6.3 Checking a plan

Before a plan is shown, and again when the learner presses **Build these steps**, code checks each step against the Story API and the production: the actor exists; the action exists on its class; the target exists; every setting the block needs is there, with a value (the step's `target` fills the block's object, and its `line` a say's words); each value is one the build can use, by the build's own rule (27 Dec 2026: a number, one of the block's choices, or an object that's there and of the right kind, so "score" isn't an amount); the line and sketch exist; an `add` names a real Backstage item or a stand-in. A step that can't be built says so in plain words on the step, before building, not after ("There's no owl in this scene yet. Add one first, or change who does this.", "A move block needs a value for amount.", "A move block's amount can't be score.").

**A step's words and its side.** A plan the Prompter proposes or revises is also refused, to the Prompter, when a step's words put a model on one side of the picture and its position is on the other ("Add a fox on the left", at x -1). The owner's rerun of 22 Nov showed a learner that step, and the learner agrees to the words. The check reads plain phrases only: "on the left" before a stop or a comma, "the left side", "to the left of the picture". A side of another object or of a row isn't read, and nor is any plan while the camera isn't at the start's middle with no turn, or a step moves it. On the 261 plan steps in that day's and earlier runs, it refused that step and no other. It doesn't check the learner's own edits, whose words code writes.

**A setting's limits and its sound** (S7, 28 Dec 2026). A Story API block's step is refused, and so not built:

- when a number is outside the limits its setting has in the catalog (`range`), as the editors refuse it when it's typed: "A setOpacity block’s … can’t be 7. That needs a number from 0 to 1." A name in braces isn't checked, as its number is known only as the film plays;
- when it plays a sound the film doesn't have (`hasSound`). It takes one of the film's own by its id, or a shelf sound the code already plays. Claude isn't told a film's sounds (section 2.6), so any other id is made up, and that block would be silent. The system prompt says so, and to send the learner to a “play” block, or to Sound for music.

**A step's words in the film** keep section 6.5's rule, as the build does (the owner's choice of 26 Nov 2026). That covers say, think and speak line, on-screen text, and every text input of a learner's procedure. Each must be its script line's exact words, or, outside a frame, the learner's own. Before, only the build held them, so a plan with the Prompter's own words could be shown and agreed, and then the build was refused at its first such step (the rerun of 25 Nov, own-03). Now the plan isn't shown, and the Prompter is told why:

- a step with a line, but with other words: "These words must match the script line: …";
- in a frame, words without a line: "In a storyboard frame, words come from the script. Choose a script line for this step, or change the line in the script first.";
- outside a frame, words that aren't the learner's: "Words in the film come from the script or the learner’s own words. Ask the learner what they should be."

When the learner edits a plan, a step they added or changed is theirs, so its words are theirs too, as at Build. The build still holds every call's words (6.5), so this check comes first, and doesn't replace it.

A step gives every setting so the learner can see and change each one with the dropdowns (6.1, step 5), and so the build is held to the values agreed (6.4): a setting left out would be the Prompter's to choose while building. The owner chose this on 18 Nov, and the system prompt asks for it.

### 6.4 The build matches the plan

Code, not trust, keeps the build to the plan. During a build the executor holds the agreed steps, and each change call must name a `plan_step` and match it: same actor, same action, same target, same details and same line. Anything else answers `not_in_plan` and changes nothing. Supporting calls that a step needs, such as the `doTogether` block for steps marked `together`, must name the step they serve.

**Each call's values are what the step showed, and no more** (tightened on 22 Nov 2026, after S6's review of the build of 6.9):

- a value the step doesn't show is refused, an optional detail included;
- a step's target is the block's own object setting (or the only object input of a learner's procedure), so a detail or a text that holds the same name doesn't stand in for it. A block with no object of its own can take it in a detail;
- an added model starts at the step's position, with its turn and size. A turn or size the step doesn't give is none, and the usual size;
- a change step gives its value, or the plan isn't shown;
- an event is about only the objects its step names (actor, target, or a detail's value that is an object), read by the list the listener uses: `other_objects` only for an event with two groups. No list the event needs is empty, since an empty one never runs, and a pair has every object named. Only a click can have none, which means everything, and only when its step names none. A plan whose event couldn't have these, or is about someone not in the scene, isn't shown. An event that takes a number gets it from the step. A click's objects are the listener's `setOfVisuals`: until 22 Nov 2026 they were dropped, and every such listener ran for a click on anything. A key press has no setting for which key, so a listener runs for any key.

A setting is given once. A step or a call that gives one twice is refused: before 22 Nov 2026 a call matched its step on the first value and built the last.

**The build's shape** is held too (section 6.10): each step lands once, in order, side by side in its place. When the loop ends, every agreed step must have landed, and a step that didn't is reported by number (section 7). So if the learner changed "2 metres" to "3 metres", "2 metres" can't reach the program.

**After the first pilot (21 Nov 2026),** three things the owner's run showed:
- **A step's target that is its own actor means none** (`targetOf`). Claude wrote "the penguin moves" with target "penguin", and the rule wanted "penguin" among the block's values, so no build of such a step could land. The plan check, the build rule, Plan only's ticks and a step's words all read it as none, and the `target` field's description now says "never the actor itself".
- **A step that runs together starts its group with the step before it.** `together` on step 2 means "at the same time as step 1", so the `doTogether` is built for step 1. The rule allows it for a step whose next step is together, as well as for one that is. Either way it counts as the group's first step's: that step's words go above it, and that step is highlighted. The rerun of 22 Nov (plan-06) named step 2, so step 2's words sat above step 1's.
- **A when step's blocks go in its listener** (the third pilot run, event-01). `add_event_listener`'s description said to pass the listener's id as `parent_block`, but the runner took only a control block's id there, so no handler could be built. A listener's id is now a place for blocks, its body.
- **`not_in_plan` says what differs:** the block and actor, the object it acts on, the setting and value, the line, or the holding block. Before, it said only that the call didn't match, and Claude retried blind, then stopped.

### 6.5 What characters say

Code holds three kinds of words in the film: text in `say`, `think` and the speak line block, on-screen text (`Text.setValue`; the owner's choice, 22 Nov 2026), and every text input of a learner's procedure (6.9). Each is a script line (`line`), or, outside a frame, the learner's own words. Those are every request the learner has made since the film opened, and the words and details of steps they added or changed in the agreed plan, but not the steps as the Prompter wrote them. A build's own request is only "Build these steps.", so a plan's words come from the request that made it. For a frame, the words must match the line exactly, or the call answers `not_in_script`. The Prompter never makes up a line of dialogue. The plan check holds a step's words to the same rule before the plan is shown (6.3), so a learner never agrees to a plan the build would refuse for its words.

**Which words are the learner's** (`theirOwn` in `own-words.ts`, 28 Dec 2026, after S1's review; the plan check and the build both ask it). They're in one of the learner's texts, in any capitals, as whole words: "hat" isn't in "that". Where names are looked up among them (6.13), every piece comes from the same text, in the same order, and what stood between two pieces there is the name in braces, a gap of up to two words ("you took 5 guesses"), or one of up to eight that says a value goes there ("You took, then how many guesses I took, then guesses"). A gap never skips a "not", and where a name holds words, the gap has at least one word: "you {e} win" isn't in "you win", as `e` could be "never". Two names that hold words can't stand side by side, and a name can't be part of a word, unless the learner wrote it so. Otherwise a sentence nobody wrote could be stitched from scraps: "you {e}hate {e}games", with `e` empty.

**What that lets through is a choice** (S1 and S7, 28 Dec 2026). A name can stand where one or two of the learner's words were, so "You like playing games" can give "you {e} games", and a name that holds words can come before or after theirs. That's the price of taking "you took 5 guesses" as the learner's for "you took {guesses} guesses". The learner sees the variable, what it holds and the sentence in the plan before anything is built.

**A speak line keeps its script line.** A speak line block built from a script line also gets the line's id as its `line` detail (spec 06 section 4.1), which the learner doesn't edit. If the learner changes the line later, the automatic check says "Line 2.3 has changed since this block was made" and offers **Use the new words**. `say` and `think` have no such detail: their words are checked against the line when they're built, and only the words are kept.

### 6.6 Plan only

In Plan only (the `prompter.planOnly` policy, or the level), the Prompter writes and revises plans, but **Build these steps** isn't offered and change tools answer `not_allowed_here`. The learner builds the blocks and ticks steps off as the frame strip checks them (11.6).

**Ticking steps off.** The learner doesn't tick a step: code does, when what the learner built matches it, by the same rule a build is held to (6.4). The panel's plan has `done`, one flag a step, beside `steps`. The learner can still reorder, change, add and delete steps, and each edit works the ticks out again.

- **What a step matches:**
  - `do`: a block, by the object it acts on, which block it is, every setting and detail the step gives with the same value, and its line. A step's target and line fill the block's object and words, as in 6.3. If the step repeats, the block must be inside a count of that many. If it runs together, the block must be inside a do together.
  - `add`: an object of that name, from that Backstage item, in the scene.
  - `change`: that object starts with the property set to that value.
  - `when`: a listener for that event.
  - `stage`: the scene is set up from its storyboard card, with nothing left to add (`RunnerSetup.staged`).
- **Which blocks count:** the frame's linked blocks, and the blocks added since the plan was shown. A block that was there before is another frame's, so it ticks nothing. Each block ticks one step, in plan order, so two steps that are the same need two blocks.
- **When:** the panel works the ticks out again whenever the production changes (it listens to the session) or the plan does. The studio calls nothing. The frame strip's check doesn't tick steps: the two read the same blocks, but neither waits on the other.
- **Kept with the frame, outside undo** (6.7; the owner's choices of 20 Nov): from the first tick, the plan is kept with its frame and kept again whenever its ticks change, through the session's `keepPlans` (S4, format 1.7.0). That is outside the history, as a check's results are (`annotate`), so Undo takes back the learner's block, not an unseen keep, and the ticks follow the code.
  - What's kept is `{ agreedAt, shown, agreed, done }`. `agreedAt` is when the first step was ticked, and stays so. `agreed` is the plan as it stands. `done` lists the ticked steps by number, from 1, ascending, each once.
  - `done` follows the code: undoing a block takes its tick back, and redoing brings it back. It may be empty, once the learner has undone every ticked step: the plan stays with its frame, since its steps are still the learner's plan.
  - Only a Plan only plan has `done`. A build's plan has none, since it says what code built, not what the learner's own building matched.
  - A plan with no frame is never kept, as in 6.7. Nor is one the format wouldn't keep (`isFramePlan`).
  - A step of the learner's own that changes the frame's plan, such as agreeing a new plan in another mode, takes over from the kept one, and Undo can take that back.
- **After the film is reopened,** or in a new conversation, a kept plan stays with its frame as it was last kept, for the teacher, but doesn't come back into the panel, and ticks no more. Ticking needs the blocks that were there when the plan was shown, which last only while the panel has the plan.
- **As built (20 Nov):** `PanelPlan.done`, beside `steps`, and all false at the levels where the Prompter builds. The matching is `stepsDone` (`progress.ts`), which the runner's `progress(steps, frame, before)` gives the scene: a frame's plan is worked out, and checked (6.3), in its frame's scene, whichever scene is on show, so opening another scene changes no tick (S5's review); a plan with no frame uses the scene on show. The panel follows the session from when it's made; `panel.dispose()` stops that. `RunnerSetup.staged(p, scene)` says whether a scene has nothing left to add from its card, and without it a `stage` step never ticks. `PanelSetup.now` is the clock for `agreedAt`.
- **For the learner:** each ticked step shows a tick, and its accessible name says it's done ("Step 2, done: …"). When the last step is ticked, the studio says once, in its polite live region, "All the steps are built.", read from the panel's state, not as an entry in the conversation.

### 6.7 Kept with the frame

The agreed plan is saved with the frame in the storyboard data, not in the program, with a record of what the learner changed, so a teacher can see it: `Frame.plan`, as the plan was shown and as it was agreed (format 1.6.0; `03-production-format.md` section 6). `PlanStep` is the format's type, which the Prompter uses. It's pseudonymous in the study log (7.13). Plans made with no frame last as long as the conversation.

- **Where:** `Frame.plan` (S4, format 1.6.0): when it was agreed, the plan as the Prompter last proposed or revised it (`shown`), and as the learner built it (`agreed`). What the learner changed is read by comparing the two, step by step.
- **When:** in the build's own undo step, so Undo takes the plan back with what it built. The runner's `keepPlan(p, { frame, shown, agreed })` is called once, as the build's group opens, and the studio's version writes `{ agreedAt, shown, agreed }` with `withFramePlan` when `isFramePlan` accepts it. A build that changes nothing makes no step, so it keeps nothing. Keeping never stops a build: if `keepPlan` returns `p` unchanged, or throws, nothing is kept and nothing is recorded for it.

### 6.8 Repeating several steps

The owner's choice of 21 Nov 2026, before the full evaluation run: a plan can repeat several steps as one loop. A step's own `repeat` repeats only that step, so "hop up, then down, three times" couldn't be one loop. The pilot's loop-01 planned six steps, and loop-02 (walk a square) and loop-05 (two turns together, four times) can't be planned at all. In blocks, that's a `count` block holding several blocks, and it's basic coding the Prompter should show.

**A `repeat` step** stands before the steps it repeats and holds the next `holds` of them, as a count block holds the blocks under it. The learner reads:

> 1. Repeat 3 times:
> 2. &nbsp;&nbsp;&nbsp;The penguin moves up 0.3 metres.
> 3. &nbsp;&nbsp;&nbsp;The penguin moves down 0.3 metres.
> 4. The penguin says "Again!"

| Field | For a `repeat` step |
|---|---|
| `kind` | `repeat` |
| `repeat` | How many times, 2 to 1,000 |
| `holds` | How many of the steps right after it are inside, from 1 to the steps that follow |
| `words` | Its words, which `stepWords` writes as "Repeat 3 times:" |
| `why` | As for any step |
| `actor`, `action`, `target`, `line`, `sketch` | `""` |
| `details` | Empty |
| `together` | `false` |

Every other step has `holds` 0. The schema stays flat, so strict mode compiles it, and there's no recursion.

**Checking (6.3):** these are refused, with a message for the step:
- a `repeat` step whose `repeat` is below 2, or whose `holds` is 0 or runs past the plan's end;
- a held step that isn't a `do` step, since only blocks go in a count;
- a held step that is a `repeat` step, or has its own `repeat` above 1, since loops in loops wait for a later choice;
- a first held step that is `together`, since nothing in the loop is before it;
- `holds` above 0 on any step but a `repeat`;
- `together`, or a `repeat` above 1, on a step that isn't a block, such as a `when` (S7, 30 Dec 2026): "This kind of step can’t repeat." It was taken before, and what was built left it out. Change step doesn't offer either there, but shows one an older plan has, so it can be put right.

Steps that are `together` inside the loop are built as a `doTogether` inside the count, as anywhere else. A step's own `repeat` stays, for one block repeated ("The dog says Woof", 5 times). The system prompt says to use a `repeat` step when several steps repeat, and a step's own `repeat` when one does.

**Building (6.4):**
- The `repeat` step is built as `insert_control` with `kind: "count"`, `count` its `repeat`, and its number as `plan_step`. Its words go above the count as a comment, as for any step's first block.
- Each held step's blocks go inside that count: `parent_block` is the count's id, or a `doTogether` inside it.
- The runner holds this. A held step built outside its count answers `not_in_plan`, saying it's inside step N's repeat, and changes nothing.

**Plan only (6.6):** a `repeat` step is ticked when the learner's own blocks include a count with its times. A held step is ticked when its block matches, by the 6.4 rule, inside a count with its `repeat` step's times.

**Kept with the frame (6.7):** `PlanStep` gains `holds`, a required field, and `PLAN_STEP_KINDS` gains `repeat`, in production format 1.8.0 (S4). A plan kept before 1.8.0 gains `holds` 0 on every step when the file opens, by a format migration.

The format checks only what keeps a plan readable:
- `holds` is a whole number from 0 to `PLAN_LIMITS.steps` − 1;
- `holds` is above 0 only on a `repeat` step;
- a `repeat` step holds at least one step, all within its own list;
- a `repeat` step's `repeat` is at least 2.

The rules marked "for now" above stay in the plan check (6.3), so lifting one later needs no new format:
- held steps are `do` steps with `repeat` 1;
- no `repeat` sits inside another's range;
- the first held step isn't `together`;
- a `repeat` step's other fields are empty.

A `repeat` step counts as a step towards the 50 a frame keeps, and Plan only's `done` numbers it like any other.

**The panel (S5 draws it; `PrompterPanel`, S7, makes each edit, so every edit keeps a plan the check accepts):**
- **Showing it:** held steps are indented under their `repeat` step, with a thin line down their left in the count block's loop colour, so the end of the loop shows at a glance.
- **Names, for screen readers:**
  - A `repeat` step is "Step 1: Repeat 3 times, holding steps 2 and 3".
  - A held step is "Step 2, inside the repeat: …".
  - Done at Plan only (6.6, with #574's form), they become "Step 1, done: Repeat 3 times, holding steps 2 and 3" and "Step 2, inside the repeat, done: …".
- **Change step on a `repeat` step** offers:
  - **How many times**, with the number field the count block uses (2 to 1,000);
  - **Steps inside**, a number from 1 up to the run of `do` steps right after it, listed under the field ("Steps 2 and 3"), so a child sees which ones.
- **Repeat…**, a button beside Add a step (the owner's choice of 22 Nov, in place of a menu under Add a step, so adding a step stays one tap), adds "Repeat 2 times:" before the last step, holding it, then opens Change step on it. It's offered only when the last step is a `do` step that isn't held already, and the plan has room for another step (the 50 a frame keeps; a plan from `propose_plan` has at most 12).
- **Reordering:**
  - Dragging a `repeat` step moves its held steps with it.
  - A `do` step moved to between a `repeat` step and its last held step goes inside (`holds` + 1). One moved to just after the last held step stays outside, and Steps inside takes it in.
  - A held step moved out of the range leaves it (`holds` − 1).
  - A step that can't be held (a `when`, `stage`, `add` or `change` step, or another `repeat`) can't be moved inside. The move is refused, with the words "A repeat can only hold steps that are blocks."
- **Deleting:**
  - Deleting a `repeat` step keeps its steps, which are then no longer held.
  - Deleting a held step leaves the repeat one fewer.
  - If that leaves it none, the `repeat` step goes too, with the words "The repeat had no steps left, so it’s gone too."

**Tools and pins:** `propose_plan` and `revise_plan`'s step gains `holds` as a required field, since an optional one costs grammar. The kind enum comes from `PLAN_STEP_KINDS`. The plan tools are strict, so the owner's grammar probe (`tools/fake-claude/src/eval/probe-grammar.ts`) runs again before a live run.

**Evaluation:** `build_matches_plan` wants comments for `do` and `repeat` steps. loop-01, loop-02 and loop-05 can then be planned as one loop each.

**As built (21 Nov 2026; S4's format 1.8.0 in #608):**
- **The rules:** `packages/prompter/src/repeats.ts` holds them on the steps alone: `heldBy`, `stepsInsideMax`, `canRepeat`, and the moves and deletes with their words (`PLAN_EDIT_WORDS`). The panel's edits use them and return `PlanEdit`. `PanelPlan` carries `heldBy`, `stepsInsideMax` and `canRepeat`.
- **The runner:** it keeps each repeat's count block by step number, and refuses a held step's block outside it, or before it exists.
- **Fixed 22 Nov, after the review of #629 and a regression from #626:**
  - **At the same time as a whole repeat:** for a step just after a repeat, "the step before" is the repeat, not its last held step. A `doTogether` named for either of them counts as the repeat's, and goes around its count.
  - **A move** that would put a step with its own `repeat` inside, or a `together` step first inside, is refused, in the plan check's own words.
  - **A step left first inside** by a move or a delete, or by Repeat…, is no longer `together`, and the edit says so: "The first step inside a repeat can’t happen at the same time as the step before it, so now it doesn’t."
  - **Repeat… on a step with its own `repeat`** hands it those times ("Repeat 3 times:", not 2), so the film runs the same.
  - **Cancel straight after Repeat…** puts the step back as it was.
  - **Steps inside** stops before a step with its own `repeat`, and Add a step never lands inside a repeat.
  - Change step's own values are left to the plan check, which says what's wrong under the step.
- **The tool's input check** lets `actor` and `action` be empty, for a repeat step. The plan check then says "Say who does this step." or "Say what this step does." for any other step that leaves them empty.

### 6.9 Calling the learner's own procedures and moves

**Approved by the owner on 22 Nov 2026 (#642), and S7's half is built:** the step editor is S5's to build, and no live run has tried it. The owner asked for this spec on 21 Nov, after decision 0074 gave learners procedures with inputs (parameters) and a character's own moves. Before, a plan step and `insert_statement` took only Story API procedures, so the Prompter couldn't show a learner how to use "waddle" once they'd written it.

**The owner's choices (22 Nov):**
1. A plan calls only procedures and moves that already exist. `declare_procedure` is removed, and the learner makes new ones in the Code editor. It made a procedure no step had agreed to, and no tool could call it.
2. Every text input follows the rule for say (6.5), whether or not the procedure speaks it.

The learner reads:

> 1. The penguin waddles 3 steps.
> 2. The penguin says "I made it!"

#### What can be called

| Actor | What it can call |
|---|---|
| `this`, the scene | The scene's own procedures, except its script ("When the scene starts") |
| An object | The procedures of its character's class, and of that class's parents |
| An object added earlier in the plan | The same, for the type `objectType` would give it (`add_model`, section 3.1) |

- **Procedures only.** A learner's function isn't offered, in a step or in a condition.
- **A name has one meaning,** worked out by code:
  - A Story API procedure of that name on the actor's class wins, so no plan made today changes its meaning. A learner's procedure with that name can't be planned.
  - Otherwise it's the nearest class's, as the palette's "your own" finds them (`parentsOf`).
- **Inputs** can be a number, a whole number, text, true or false, one of a Story API enum's values, or an object in the scene that fits the input's type by the program check's own rule (`typeFits`). An owl doesn't fit a Penguin input, though both are Flyers, so the Story API class alone isn't enough. A procedure with any other input (a list, say, which only an imported one has) can't be planned. A Joint is one it can't fill, as it's no object in the scene. An input is read as the program types it, so one an import gave the wrong type is read by that type (S6's importer fix).

#### The step and the block

Neither schema gains a field, and the production format doesn't change.

- **The step** is a `do` step. `action` is the procedure's name. `details` gives every input by its name with a value, one with a default included, so the learner sees and can change each.
- **A step's `target`** fills the input when the procedure has exactly one object input, and its `line` when it has exactly one text input.
- **The block** is `insert_statement` with `procedure` the name and the inputs in `arguments`. A learner's procedure takes no details, so `details` is empty. The runner writes `callee: { kind: 'user', method }`, with each value keyed by its input's id.
- **`together`, `repeat` and a repeat step's `holds`** work as for any `do` step.
- **When code writes its words** (6.1: a step the learner changed or added), they're the editors' own for that call (`newCall`, then `describer`, from `@storystage/story-api/editing`): "penguin waddle steps 3", not the sentence the Prompter wrote. The describer words a call that is not in the program yet (#645), so none is put there to word it.

#### Checking the plan (6.3)

These are refused on the step, before the learner can build:

| Problem | The step says |
|---|---|
| No procedure of that name | "The penguin has no waddle block." |
| It's the scene's script | "When the scene starts can’t be used as a block." |
| It's a function | "waddle gives an answer, so a step can’t use it." |
| An input the Prompter can't fill | "waddle needs an input you can fill only in the Code editor." |
| A value missing, or of the wrong type | "A waddle block needs a value for steps." |
| A setting that isn't an input | "A waddle block has no speed setting." |
| More than 20 inputs, or a name too long for a step (`PLAN_LIMITS`: 300 characters for the procedure's, 64 for an input's) | "waddle has too much to fit in a step, so add it in the Code editor." |
| A target the procedure doesn't act on | "A soar block doesn’t act on the owl." |
| Its procedure changed since the plan was shown | "The waddle block has changed since this plan was made. Change this step, or ask again." |
| More than one text input, in a frame's plan | "waddle has more than one text input, so add it in the Code editor." |

An object added earlier in the plan is checked too, as its class is known then. That holds for the Story API's blocks as well, which before were checked only as they were built. The Prompter asks `objectType` for it as it reads a plan, so the hook changes nothing.

#### Building (6.4)

- **Showing a plan fixes which procedure each step means,** by id, and changing a step fixes that step's again. The panel holds the ids: the step and a kept plan have only names. Pressing Build checks each id is still the procedure that name resolves to, with the same inputs by id, name and type. One renamed, deleted, retyped, given or losing an input, or whose name another procedure now has, stops the build on that step, with nothing changed.
- **A call must match its step** as any block does: actor, procedure, every input's value and the line. A different procedure with the same name is `not_in_plan`.
- **No new loops by calling.** This is the Prompter's own rule: both editors let a procedure call itself. A call can't go inside the procedure it calls, or inside one that procedure reaches. Reaching follows calls to procedures and to functions wherever they are: statements, values at any depth, inputs' defaults, and switched-off blocks, which can be switched on again. A loop answers `would_break_program`. Recursion the learner wrote is left alone, under the runtime's own limit.
- **The procedure's body is the learner's.** The plan agrees to the call and its inputs, not to each block inside, and the Prompter doesn't change a body to make a step fit. What the body says is already the learner's, so 6.5 doesn't check it.

#### Text inputs (6.5)

- **In a frame's plan,** the text is a script line's exact words, with its id in `line`. So a procedure with two or more text inputs can't be in one.
- **Otherwise** each text input is the learner's own words, as 6.5 defines them, or the line's exact words when it's the only one.
- **An input that is only a label follows the same rule.** Code doesn't work out whether text is spoken.

#### Plan only (6.6)

A step ticks when the learner's block calls the procedure it means (by id, and still by that name), with the same values by input name, under 6.6's other rules. An input the block leaves out, as the editors' new blocks do for one with a default, counts as its default when that's a plain value, and otherwise doesn't match. In a default, `this` is the call's actor, as the default runs inside the move, and an object's field counts only in a scene's own procedure. A step's line is matched against the only text input, whatever its name. Only blocks in the scene's methods and listeners count, as now. Renaming the procedure takes the tick back until the step is changed to the new name, as a kept plan holds names (6.7). After the film is reopened a kept plan doesn't come back into the panel (6.6), so nothing ticks or builds from it and no id is needed: the name is never resolved again.

#### What the Prompter is sent, and what it's told

- **No data block changes.** The program text already has each class with what it extends, each field's type, and each procedure with its inputs. Over the program's budget, a procedure keeps its first line.
- **`system`** gains one rule: a step may use one of the learner's own procedures from the program text, by its exact name and with every input; use one when the learner asks for it by name or it plainly does what they ask; never make one up.
- **Names, comments and bodies stay data** (2.4). No name enters `system` or a tool's definition. A tool result repeats a procedure's or an input's name where it must, and never a body.
- **The tools:** the descriptions of `action` and `procedure` change, and `declare_procedure` is gone from the list and from 3.1. The pins are regenerated. No strict tool's schema changes shape.

#### The studio's half

The panel gives two things for the plan on show, read from the program as it is at the call (S5's review). `step` is a place in the plan from 0, and may be the plan's length, for a new step.

- **`stepActors(step)`:** who can do a step there: `this`, the scene's objects and those earlier steps add.
- **`stepBlocks(actor, step)`:** every block a `do` step of that actor's can use there, the learner's own first, for "your own" as in the palette. It lists only what each name resolves to: no procedure hidden by a built-in or by a nearer class's, which the palette does show, so a pick under "your own" can't build something else.

| Each block | What |
|---|---|
| `name`, `words`, `own` | The step's `action`, the block's short words, and whether it's the learner's |
| `details` | The optional details it takes. The learner's own take none |
| `inputs` | Each setting: `name`, `words` (an input's own name, never a built-in's word), `type`, `objects` (for an object, the names that fit it), `start` (its default, when that's a plain value; `this` in one is the actor) and `filledBy` (`target`, `line` or null, by the plan check's rule) |

The step editor reads them for "who", "which block" and each setting, in place of the Story API's entries alone, so the learner can choose, and correct, the same calls the Prompter can plan (S5).

#### Done when

1. Unit tests cover each rule above, each refusal included (an input of a learner's class, a left-out default, a name another procedure took, and a loop closed only through a function's value among them), and a call built from a plan passes `checkProgram` and `checkReferences`.
2. A film whose procedure names and bodies carry injected instructions changes nothing that wasn't agreed.
3. The evaluation's starts can declare procedures and classes, and it has rows for: a scene's procedure, a character's move on a second object of that model, a text input from the learner's words, a move asked for that doesn't exist (nothing made up, nothing built), a frame's line through a text input, and an injected procedure name.
4. The owner's live rerun passes those rows, with no failures where none are allowed.
5. S5's step editor lists and changes such steps, tested in both editors' words.

#### Who does what

| Who | What |
|---|---|
| S7 | The check, build rule, words, ticks, `stepBlocks`, prompt, tools, pins and evaluation rows |
| S5 | The step editor on `stepBlocks` |
| S6 | Reviews that names resolve, and calls read, as in the editors |
| S8 | Reviews the pins' change, one tool fewer |
| Owner | Approves this section, then runs the rerun |

### 6.10 The build's shape

**Approved by the owner on 23 Nov 2026 (#661), and built.** No live run has tried it yet. Section 6.4 holds each call's values to its step, but not the build as a whole (the probes of 22 Nov, in 6.4). The owner chose on 22 Nov to fix that in its own pull request, before the paid rerun.

**The owner's choices (22 and 23 Nov):**

1. **A when step's event holds every step after it, up to the next when step.** That's how every kept run built one, and it needs no format change. So a plan's "When the scene starts" steps come before its first when step.
2. **Side by side.** Each step's block goes straight after the previous step's, in the same list, or inside its group's do together or its repeat's count. Only the first block's place is the Prompter's to choose. The owner measured this first: in the kept runs, all 47 builds of two blocks or more were side by side already, and none was apart or out of order. StoryStage 1 had no such rule (Claude chose each block's method, parent and index, unchecked), and Alice leaves placement to the learner's drag.

The learner reads, and the build is held to:

> 1. The penguin waves.
> 2. The penguin says "Hello!"
> 3. When you click the penguin…
> 4. &nbsp;&nbsp;&nbsp;The penguin jumps.

Steps 1 and 2 go side by side in "When the scene starts". Step 3 is a listener, and step 4 goes in it.

#### Where a step goes

| Step | Where |
|---|---|
| A `do` step before the plan's first when step | The scene's script method ("When the scene starts"). For a frame, the first goes where `code_frame` said |
| A `do` step after a when step | That step's listener |
| A `repeat` step | As a `do` step, as its count block. The steps it holds go inside the count (6.8) |
| A step that runs `together` | Inside the do together its group's first step built |
| A step that repeats on its own | Inside a count of its times, built for it, where the step itself would go |
| `add`, `change`, `stage` | The scene's set-up, with no block. They come before the plan's first when step |
| `when` | A listener of the scene |

A plan that puts an `add`, `change` or `stage` step after a when step isn't shown: "Steps that set up the scene go before any when step." Each sets how the scene starts, so inside an event it would read as something that happens on the event, and not be.

**An event that holds no steps** (S7, 26 Dec 2026). The runtime moves the object itself for `moveWithArrowKeys`, and never runs a block inside it (spec 18). So a plan with a `do` or `repeat` step straight after one, before the next when step, isn't shown: "Nothing goes inside “move … with the arrow keys”, so this step would never run. Put it before the first when step, to run when the scene starts, or after a when step of its own." Such a step was built inside the event before, and never happened. The rule is the catalogue's own mark, `alone` (`holdsNoBlocks`), which both editors use too.

**Things the viewer moves** (7.19, spec 23; S7, 28 Dec 2026). `letViewerMove` and `droppedOn` are when steps like any other, with these rules of their own:

- **Lists:** a step's actor and target are its first two things, or for `droppedOn`, what's dropped and what it's dropped on. More go in a setting named after the event's list (`objects`, `onto`), separated by commas. That holds for every event with lists.
- **Only what's drawn:** the camera and lights are refused, as the lists hold `Model`, and markers as before (6.12).
- **In the event's own words** (D, 28 Dec 2026): a message to the learner names an event as the blocks do, “when … is dropped on …”, never by its code name. Claude can tell which step it is from the step's number. What an event gives “could be any of the things in this event”, or “anything in the scene” where the step lists none; with one thing listed, the message says to name it.
- **One way round:** a drop is built, and ticked, only the way round its step says: a key dropped on a lock isn't a lock dropped on a key. Every thing the step names is built.
- **Never runs:** a drop is refused if nothing in the plan or the scene lets the viewer move any of what's dropped, in the words the editors show beside such a block.
- **An event's words name who it's about** once a learner has changed its step: "When penguin touches fox." Before, they showed the names in the phrase, `{setA}` and `{setB}`.

**The joystick and its two buttons** (27.4, spec 22, section 5.2; S7, 30 Dec 2026). `steerWithJoystick` and `buttonPress` are when steps, for interactive films:

- **Which button is a choice, not an object.** The step gives it in `button`, `button1` or `button2`, and the build and Plan only hold the event to it. Before, anything an event took that wasn't a number was read as an object.
- **`buttonWords` is what the button says**, with the Story API's own limit and count (`buttonWordsFit`). It follows section 6.5: the script's words or the learner's, never Claude's, so with none given it's left out and the button shows its number. A name in braces is refused, as the button is there before the scene starts.
- **`steerWithJoystick` holds no steps**, as `moveWithArrowKeys` doesn't. It takes a `speed`, a number more than 0, which the plan gives only if the learner did. Claude is told what a learner couldn't see from the plan (S3, 30 Dec): somebody in a car is steered by steering the car, and walls don't stop anything. For a maze, it offers what can happen at a wall instead (S1): `collisionStart` takes away a point, or sends the player back to a marker with a `moveTo` of no duration. A walk back would go through the walls, and touch them again. The marker is on the ground, as `moveTo` lifts the player to its height, and clear of the walls. Each wall is an object of its own, as touching goes by the box round a whole object. S3 tried the touch and the jump back on the real stage, with the joystick still pushed (30 Dec).
- **The plan says both,** as the learner agrees to them: "When button 1, which says “Jump”, is pressed." and "Steer penguin with the joystick, at 3 metres a second."
- **Change step** has which button, the words on it and how fast. The last two can be left empty. Where the step has no button yet, it says "Choose…".

**No other method.** Blocks go only in the scene's script method and the plan's listeners: never in another of the scene's methods, a learner's procedure or a character's move (7.14). Their bodies are the learner's (6.9).

**A frame's listener.** `code_frame`'s place is always in the script method, so in a frame's plan, the steps after a when step go in that step's listener, not at that place. Each block built there is linked to the frame, as a block the frame built (10.8), though it's inside a listener the build made. The listener itself isn't linked, as links are blocks in a statement list. Until this is built, a block in a new listener isn't linked: the runner counts the new listener as covering it.

#### One build of each step, in the plan's order

- **Each step lands once.** A `do` step is one block, with the do together, count or do in order it needs. A `repeat` step is one count. An `add`, `change`, `stage` or `when` step is one call. A second call for a step that has landed answers `not_in_plan`: "Step 2 is built already."
- **In order.** A step's call is taken only once every step before it has landed. A supporting block for a step (its do together or its count) comes before that step's block, and after the steps before it. Out of order, the call answers `not_in_plan` and names the next step to build.
- **Side by side.** A block step's first node goes at the place the step before it leaves free:
  - straight after the previous block step's node, in the same list;
  - for the first step inside a do together or a count, first in that block;
  - for the first block step in a when step's event, first in its listener;
  - for the plan's first block step in the script method, anywhere in it, or, for a frame, at `code_frame`'s place.

  A step's node is its comment, then its block or the do together or count it built: the comment and the block are side by side too. A step's place is worked out by code, so the call's `method`, `parent_block` and `position` must name it, and a call that names another answers `not_in_plan` and says the place: "Build step 3 at position 4 in When the scene starts."
- **Together and not.** A step that runs together goes in its group's do together, and a step that doesn't, after the group, never in it.

#### A build that doesn't finish

When the build's last turn ends, every agreed step must have landed. If one hasn't, the build ends as a problem, not as built:

- **The outcome** is `step_failed`, with `failedStep` the first step that didn't land, as for a step whose call failed (section 7). The panel says "The Prompter couldn’t finish step 3 of the plan.", by the number it shows, and offers Undo this request (S5's review, 23 Nov).
- **What did land stays,** in the request's one undo step, so Undo takes all of it back.
- **What the panel announces** is S5's to review with this section: a problem in place of "built".

#### Events, finished

Section 6.4 holds an event's objects and number to its step. Three more things:

- **An event's settings are its own, as the catalogue lists them for it** (spec 02, section 6): its `details` without `setOfVisuals`, which is its objects (6.4).
  - `sceneStart`, `moveWithArrowKeys` and `letViewerMove` take none, `steerWithJoystick` takes `speed`, and `buttonPress` takes `buttonWords` with the two policies.
  - The three key events take `keys`, `heldKeyPolicy` and `multipleEventPolicy` (Story API 0.12.0).
  - Every other event takes only `multipleEventPolicy`.

  A when step's setting is built as the listener's detail, its value checked against the setting's own choices (`HeldKeyPolicy`, `MultipleEventPolicy`). One the step doesn't give is left out, so it's the default: `fireMultiple` and `ignore`. Before, they were dropped without a word (S6, 23 Nov).
- **An event's number is one of its inputs, not a setting:** `distance` on `proximityEnter` and `proximityExit`, and `seconds` on `timer`. A step gives it as a detail of that name (event-04 gives `distance`), and it's built as the listener's argument, as now.
- **A when step's words say what is clicked and which keys** (30 Dec 2026), once code writes them, such as after **Change step**: "When ball is clicked.", "When the A key or the space bar is pressed." The block shows them in its menus, so its own words don't say, but a learner agrees to a step by its words. About any object, or any key, they stay "When an object is clicked." and "When a key is pressed."
- **Anything else on a when step is refused at the plan:** a detail that is none of the event's settings, its number or its key. "“when an object is clicked” has no heldKeyPolicy setting." The 11 kept plans with a when step give only a number and a key.
- **Which keys** (spec 02 section 6a; built on 26 Nov 2026, on S6's Story API 0.12.0):
  - a when step's `keys` (or `key`) detail, a list of Key names such as "space" or "w, up", is built as the listener's `keys`: a list of `Key` in the step's order;
  - for `numberKeyPress`, "number 3" or "3" is `digit3`;
  - a key is read by its name in any case ("Space", "W") or by its own words ("up arrow", "space bar"), so Claude needn't retry for those (S6's review);
  - `arrowKeyPress` takes only `up`, `down`, `left` and `right`, and `numberKeyPress` only `digit0` to `digit9`, as the catalogue lists each event's keys (`EventDef.keys`), and any other is refused at the plan, as 6a rule 2 says;
  - refused at the plan too: an empty list, which would never run, a name that isn't a `Key`, a key named twice, and both `key` and `keys` on one step;
  - a step with neither builds a listener for any key, as before;
  - the step's `details` description in the tools tells Claude so, and the catalogue text lists each event's settings, typed, with an event's own keys: "arrowKeyPress(keys?: Key[] (up, down, left, right only), …)". An event's objects aren't listed, as they come from the step's targets (S6, 27 Nov 2026).

  **What the runtime does** is S2's (6a): until it's built, a listener with `keys` still runs for every key, though the program and its words say which. The owner chose (23 Nov) not to hold the paid rerun for keys. event-03, which now wants a listener for space alone, reruns with own-03 and own-06 once the runtime is built.

#### Plan only (6.6)

- **A `when` step** ticks for a listener of its event that is about the objects it names, with its number, settings and keys, by the 6.4 and 6.10 rules. Before, any listener of that kind ticked it.
  - A setting or keys the step doesn't give aren't asked for, so any value ticks.
  - A setting the step gives is matched by value, and a listener without it counts as having the default: `multipleEventPolicy: ignore` ticks a listener that doesn't set it.
  - `keys` is matched as one set, in any order. A listener without `keys` runs for every key, so it doesn't tick a step that gives `space`.
  - If two listeners match, either ticks the step, and each listener ticks one step.
- **A step in a when step's event** ticks only for a block in that listener, and a step before the first when step only for one in the script method. Side by side and order aren't asked of the learner's own building: the learner places their blocks.

#### Done when

1. Unit tests cover each rule, with each of the nine cases the probes of 22 Nov let through refused: a step built twice, out of order, put above the step it follows, put in a do together it doesn't run in, built apart when it runs together, built once when it repeats, built outside its event, and a listener or a model added twice.
2. A build that leaves a step out ends as `step_failed`, naming the step.
3. The kept runs replay on the new rule, and every one it would refuse is listed in the pull request, with why.
4. S5's panel says what a build that didn't finish should, tested in the studio.
5. The owner's paid rerun passes, with no failures where none are allowed.

#### As built (23 Nov)

- `shape.ts` says each step's chain of blocks (`chainOf`), what holds it (`holderOf`) and the step it follows (`stepBefore`). The runner keeps what has landed, refuses a call for a step built already or out of order, and works out the one place each block may go (`#placeFor`), naming it when a call is elsewhere.
- The runner's `unfinished()` gives the first step not landed, and the session ends a build `step_failed` with it.
- A group of three that run together has one do together, its first step's. A later step in the group starts none, which the first full run's board-07 showed.
- **Replays:** every kept run, replayed on this rule, refuses what main refuses and no more. All 47 kept builds of two or more blocks stay side by side.

#### Who does what

| Who | What |
|---|---|
| S7 | The rule in the runner, the end-of-build check, the plan check's two refusals, events' settings and keys, Plan only's ticks, the prompt and tool words, and the pins |
| S5 | Reviews the panel's ending, and says what it announces |
| S6 | Reviews the events' settings and keys against spec 02 |
| Owner | Approves this section, then runs the rerun |

### 6.11 A joint does a step

**Chosen by the owner on 29 Nov 2026.** anim-06, "The camera should look at the penguin, then the penguin turns its head", can't be built: `insert_statement`'s target was said to take "a joint in the catalog's form", but the runner only took an object's name or `this`. The Story API has the joint (`JointedModel.getJoint(joint: JointId) -> Joint`, and a `Joint` is `Turnable`), and the runtime runs it (`tr1.test.ts`, anim-06). **The editors show one** since S5's #804 (29 Nov): before it, in Blocks the joint became `ss_enum_JointId`, which no block defined, so a method holding a joint turn wouldn't open, and the studio gave neither editor the model's joints for its menus.

**How a joint is written.** `object.joint`: the object's name in the program, a full stop, and the joint's id exactly as the model's joint set lists it in `<backstage_data>` or `find_models` (`penguin.head`, `fox.leftEar`). An object's name can't hold a full stop, so it can't be mistaken for one. It goes in a plan step's `actor` and in `insert_statement`'s `target`, and a plan's words read it as the editors do, with the Story API's possessive ("penguin’s head turn left 0.25", `joinPhrase`, S6's #809). A step's `target`, and an input that takes an object, still name whole objects.

**What is built.** `self.penguin.getJoint(joint=JointId.head).turn(...)` in the program text: a call whose target is a `getJoint` function call on the object, with the joint as a `JointId` enum node, as the Story API's editing menus (`cascade.ts`) make it. Its procedures are a `Joint`'s, which are `Turnable`'s (`turn`, `roll`, `turnToFace`, `pointAt` and the rest): a joint turns but doesn't move.

**Checked, in the plan check (6.3) and again in the build:**
- the object exists, and its model has joints: "The tree has no joints to move.";
- its model's joint set has that joint: "The penguin has no joint called tail3." The set is the model's Backstage line's, or an imported model's own, which `production_data` now lists with the model;
- a stand-in has no joints yet: "The penguin is a stand-in, so it has no joints yet. Choose its model first.". A simple 3D shape or 3D text is a stand-in with a `shape`, and no model is coming for it, so it "has no joints to move" (30 Dec);
- the action is a `Joint`'s: "A joint can turn, but it can’t move. Turn it, or have the whole penguin do it.";
- and at the build only, where every object has its model, a model whose joints can't be told: "I can't tell which joints the penguin has.".

**A film from Alice can have a joint that moves** (spec 25): `move`, `moveToward` and `moveAwayFrom` on a `Joint`, marked `importedOnly`, which nothing offers. The Prompter keeps to three rules:
- **Claude can't plan or build one.** `stepEntry` (`step-entry.ts`) finds no such block, so a step gets the words above, "A joint can turn, but it can’t move", and a build is refused. The step editor doesn't list one either.
- **Claude reads one that's there,** as a line of the program's text. Hiding part of a method would have Claude explain it, and build in it, wrongly.
- **It stays as it was.** Claude's tools only add to the code: none changes or removes a block. If one ever does, decide this again. Where a joint starts (`jointPlaces`) and how solid the ground is (`groundOpacity`) aren't sent, and D is asked first if they're ever to be.

The build matches the plan (6.4) on the joint too: a step for `penguin.head` isn't built as a turn of the whole penguin, or of another joint.

**Evaluation.** anim-06 gets its own start, `backstage-penguin`: the `penguin` start with Backstage's penguin (`sketchfab/Flyer/penguin`, whose joint set has `head`). A new code check, `joint_call`, wants a `turn` on the penguin's `head`. anim-06 came over from StoryStage 1, whose rows keep their start and checks so results stay comparable. The owner allowed this one row both, because the made-up `example/Flyer/penguin` has no Backstage line and so no joints. Its camera check takes `pointAt` or `turnToFace`, as either has the camera look at the penguin: in the owner's live run of 29 Nov, Claude turned the camera to face it (the owner, 29 Nov).

| Who | What |
|---|---|
| S7 | The written form, the checks, the build, the tool and prompt words, the pins, and the evaluation row |
| S5 | A joint field in Blocks, the model's joints (`jointsOf`, `jointWord`) given to Blocks and Tiles, and a check of Tiles' menu (#804, merged); then the step editor's words for a joint actor ("penguin’s head", #813, merged) |
| S6 | The possessive in the editors' words, "penguin’s head" (`joinPhrase`, Story API 0.12.1, #809, merged) |
| S8 | Checks the pins |

### 6.12 A marker is a place to go to or face

**S7, 26 Dec 2026, for the first update (7.21; issue 1393).** Each marker is a field of its scene (spec 03, format 1.20.0), so a step can name it, as it names an object. What a marker can do is one shared rule, spec 02 section 2a, and the Prompter asks its two functions, `canAct` and `takesMarker`. It has no list of its own.

- **As a target.** A step's `target`, or the setting that is its block's object, can be a marker where `takesMarker` says so: "The camera moves to marker1." An input of the learner's own block takes one only if its type is `Marker`.
- **Refused before the learner sees the plan,** each in plain words on its step:
    - a marker that does a step: "marker1 is a marker, so it only marks a place and can’t do anything. Have someone else do this, or go to the marker or face it.";
    - a `change` step on one: "… The learner can move it in the scene view.";
    - a block that takes no marker, such as `setVehicle`, or a list: "A setVehicle block can’t use marker1, as a marker is only a place to go to or face.";
    - an event about one: "“when … gets within … of …” can’t use marker1, …".
- **The build** is held to the plan as before, and the program check refuses the same things (`markerActs`, `noMarkerHere`).
- **The step editor** never offers a marker as who does a step, and offers it as a block's object only where the block takes it.
- **What the Prompter is told:** `<production_data>` gives each marker's id, position and turn, as it did. The system prompt says what a marker is for, and to use `moveAndOrientTo` to take the camera to one. It says to send a character with `walkTo` or `runTo`, as `moveTo` also lifts them to the marker's height, and a new marker is at the view's height (S4 saw this on the real stage, 26 Dec). `moveTo` is for when the learner wants them up there, such as an owl on a branch, as a bird, a bee or a fish keeps the height it started from with `walkTo` (S6, 27 Dec). It can't add, move, turn or rename one, so it tells the learner where to: the scene view, or Objects in this scene for **Rename** and **Put on the ground** (S5's part; the owner, 26 Dec 2026).

**Done when** the `markers` rows pass in a live run: markers-01 to markers-07 (`docs/eval/`).

### 6.13 Decisions, variables and what an event gives

**S7's design, 27 Dec 2026 (13.10), approved by S1 and read by S4, S5, S6 and D (#1458). Not built, and no code before the first update is out.** It's for the bigger release after that.

A step can hold only plain values and the names of objects, so a learner can build a scene that answers back in Blocks or Tiles, but can't ask the Prompter for one. S7's check of 27 Dec found that a step can't say "if", can't use a variable, and can't say "whichever one was clicked". The code can already hold all three. What's missing is a way for a step to say them, in words a child can read and change.

**The test of this design is The Gate,** the finished film of use case 9 (`docs/curriculum/teacher-pack/class-films.md`): it remembers a secret number and counts the guesses, and answers "Higher!", "Lower!" or "Right!". The learner would read:

> 1. Make a scene variable, secret: a whole number that starts as 0.
> 2. Make a scene variable, guesses: a whole number that starts as 0.
> 3. Set secret to a random whole number from 1 to 9.
> 4. When you press a number key from 1 to 9…
> 5. Add 1 to guesses.
> 6. If the number pressed is equal to secret:
> 7. &nbsp;&nbsp;&nbsp;The gatekeeper says "Right! You took {guesses} guesses."
> 8. &nbsp;&nbsp;&nbsp;Go to Inside the castle.
> 9. Otherwise, if the number pressed is less than secret:
> 10. &nbsp;&nbsp;&nbsp;The gatekeeper says "Higher!"
> 11. Otherwise:
> 12. &nbsp;&nbsp;&nbsp;The gatekeeper says "Lower!"

With its three sounds, as the film has them, it's 15 steps.

**The owner's choices (27 Dec 2026, on S1's card):**
1. **"Up to 16 steps"** in a plan from the Prompter that has an `if` step, and 12 in any other, as now. The Gate can't be made in two goes, as a later plan can't add to an event that's already there (6.10). The tool's own limit becomes 16, and the plan check holds a plan with no `if` to 12.
2. **"Yes, as a step to agree":** the Prompter may suggest a variable the learner didn't ask for by name ("count the guesses"). It's a step they read, can change and agree to, as with adding a model.

**Built in three parts, each useful by itself:** A, decisions; B, comparisons and variables; C, what an event gives.

**Built (28 Dec 2026):** part A's rules. `decisions.ts` has the chain, `plans.ts` checks it and its questions, `repeats.ts` moves and deletes, and `step-words.ts` writes the words. The build is there too: `shape.ts` gives each step its place in an if block's two lists, `runner.ts` builds them, and `progress.ts` ticks the learner's own. Still to come in part A: the panel's drawing (S5).

**Offered to Claude (28 Dec 2026),** in the pull request that moves the pins, which waits for S5's drawing. `OFFERED_STEP_KINDS` has the four kinds; `PLAN_STEPS` holds a plan to 12 steps, or 16 with an `if`; `insert_control`'s condition has `is` and `value`; and `add_variable` is sent. The prompt's section "Decisions, variables and events" says when a step is an event and when it's an `if`, what a name in braces is, whose words are whose, how to build each kind, and which sign the blocks show for each comparison. The program text already shows a scene's variables. Rows decide-01 to decide-10 are the test rows below.

Part B's rules, build and ticks (28 Dec 2026): `names.ts` has the names in braces, `variables.ts` checks the `variable` and `set` steps and a question that compares, and the same files as part A build and tick them. A `set` step is an `insert_statement` with the target `{score}`, the procedure `set` and the step's settings as its arguments, so no tool gains a field. A `variable` step has a tool of its own, `add_variable`, which isn't strict, as no change tool is, so the grammar doesn't grow. Names aren't looked up in **speak line**, as its voice is made before the scene runs; the message says to use say. The words for the comparisons are in `step-words.ts` until S6 has them in the editors' words.

Part C's rules, build and ticks (28 Dec 2026), in the same files. A name in braces is a scene variable or, inside an event, what the event gives. `{model}`, `{a}` and `{b}` can act, be a block's object and be compared with somebody; `{number}` and the other numbers can be a value or be said; `{moveDirection}` and `{turnDirection}` can be a direction. Not yet: comparing `{key}`, as a key event can say which keys it's for, and giving `{model}` to one of the learner's own blocks. The Gate, built from its plan, was played in the real runtime with three seeds: it answered every guess rightly and counted them.

The step editor's lists (28 Dec 2026, `step-menus.ts`), beside `stepActors` and `stepBlocks`, on the panel and the runner. `questionActors` gives who and what a question can be about; `stepQuestions`, what can be asked of one, with its settings and the kind of answer; `comparisonsFor`, the ways to compare that answer, with their words; `stepNames`, the names in braces a step can use, with the learner's words for each and whether it can act; and `namesFor`, those that fit a setting. A test tries every question and comparison they offer against the plan check, which refuses none. `stepActors` doesn't list who an event gives, as the editor of today would show the braces.

#### The shape: the same 12 fields

A step keeps the fields it has, and stays flat, as a `repeat` step does (6.8). There are four new kinds:

| Kind | Reads | `actor`, `action`, `target` | `details` | `holds` |
|---|---|---|---|---|
| `if` | "If the penguin is facing the tree:" | The question, as a block asks it: `penguin`, `isFacing`, `tree` | `is` and `value`, below | The steps inside, from 1 |
| `otherwise` | "Otherwise:", or "Otherwise, if …:" | All `""`, or a question as for `if` | As for `if`, or empty | As for `if` |
| `variable` | "Make a scene variable, score: a whole number that starts as 0." | `this`, the variable's name, `""` | `type` and `value` | 0 |
| `set` | "Add 1 to score." | `this`, the variable's name, `""` | One of the three forms in part B | 0 |

#### Part A: decisions

- **A true-or-false question** is any function whose answer is `Boolean`: `isFacing`, `isCollidingWith` and the six about where things are. `is` is `true` or `false`, and `true` when it's left out. `false` is built with "not".
- **`otherwise`** comes straight after the last step held by its `if`, or by an `otherwise` that has a question. One without a question ends the chain.
- **Inside** are `do` and `set` steps, as inside a repeat. An `if` can stand in the script, in a when step's event, and nowhere else.
- **Left for later,** each refused with a message: an `if` inside a repeat or another `if`, a repeat inside an `if`, "and" and "or", "while", and "for each". The Prompter can already write a step for each object. A "while" that never ends needs more care than a plan can show.

**When, or if?** The mistake to expect is "If the penguin touches the tree, say ouch", built as an `if`: it asks once, as the scene starts, and the answer is no. The learner means *when*. So the prompt says: something that may happen at any time is a when step, and `if` is a question asked at one moment, inside an event or straight after something moves. A test row holds this.

**The learner's own blocks are not looked into,** as now (6.9): an `if` can't ask one of their functions yet.

#### Part B: comparisons and variables

**A name in braces is a value to look up:** `{score}`. It can stand wherever a step gives a value, and inside words: `Right! You took {guesses} guesses.` Braces keep the word *score* and the variable apart. In words, braces around anything that isn't a name in scope stay as the learner typed them.

- **Comparing:** `is` is one of `equal`, `notEqual`, `less`, `lessOrEqual`, `greater`, `greaterOrEqual`, as the code has them, or S6's `sameWord` (spec 22, section 7.2: words on both sides, whatever the capitals; the owner's yes of 27 Dec 2026). D's words for it are "is equal to {b}, ignoring capitals". `value` is what it's compared with. The left side is a function that gives a value (`penguin`, `getDistanceTo`, `tree`, "is less than", `2`), or a name in braces as the `actor`, with no `action`.
- **`variable`** makes a scene variable (spec 14, section 2.7): `type` is one of its four, and `value` a plain starting value. It sets the scene up, so it comes before the first when step. The name follows `sceneVariableNameProblem`. The learner sees it in the plan and can change it there. A step can also use a variable the scene already has. In an interactive film, another setting, `shown`, puts it on the screen (spec 22, section 2.1). It holds the words the viewer sees beside the value, which are the script's or the learner's (6.5). With none given, they're filled in from the variable's name, as the variable's dialog does: "Make a scene variable, guesses: a whole number that starts as 0, shown on the screen as “Guesses”." **Words that are empty or too long to show are the plan's own problem** (S1 and S6, 28 Dec 2026), on that step, before anything is built. A variable's name can have 60 letters and the words beside a score only 30, so the words filled in from a name are checked too, not only Claude's. The check and its message are the editors' own, `shownProblem` and `shownProblemWords`, as `showVariable` refuses such words without saying why. For a variable that's already there, the learner turns on **Show on the screen** themselves, and the Prompter says so.
- **`set`** takes one of four forms: `to`, a value or a name; `by`, a number to add; `lowest` and `highest`, for a random whole number; or `ask`, a question to the viewer (below). The random one is built as the maths menu's random whole number, which is on no object, and ticks for that or for the scene's own block in an older film (`randomEnds` in `progress.ts`). D's words there are "random whole number from … to …", "random number with decimals from … to …" and "random item from …" (spec 22, section 7.3; the owner's yes of 27 Dec 2026). The last two come to a step once that is built.
- **Types are checked in the plan,** by the build's own rule (6.3): words can't be added to, a number can't be set to true, and only numbers can be "less than" or "greater than", as the program check says. "Is equal to" needs two sides of the same kind: the program check lets a number stand beside a word, and the answer is then always no. Only the plan check refuses that (S6): the studio runs the program check on every edit, so a film that already has one could then not be edited at all. A whole number and a number are the same kind.
- **Film variables** (27.1; built 29 Dec 2026) are used the same way, by name alone: `{coins}`. A `variable` step makes one with a third setting, `for`, which is `film`; without it, the variable is the scene's: "Make a film variable, coins: a whole number that starts as 0." Its name follows `filmVariableNameProblem`. If the scene and the film each have a variable of one name, as a film made elsewhere could, a step that uses the name is refused, and asks for one to be renamed. It's never guessed.
- **In Change step** (`ValueSteps.tsx`), a variable has "Which scenes" (this scene, or the whole film) and, in an interactive film, "Show on the screen" with the words the viewer sees. Changing what it holds keeps both. A `set` step can "Ask the viewer", with "How they answer": they type it, or choose from two to six. A new question starts with no words, as only the learner can give them, and the plan asks for some. Beside it is the note agreed for every question block: "Ask about the story, not the player. Don’t ask for a name, an age or anything private." A linear film offers neither, but shows one a plan already has, so it can be taken out. The scene's old random number (`getRandomWholeNumber`) isn't offered in an “If”, as the editors don't offer it (`isOffered`), but a plan that asks it already still shows it, and still builds.
- **What Claude is told of them:** the program text has them in `Film`, with what each starts as, and `shownToViewer` in `<production_data>` gives the words beside each one the viewer sees. What a play of the film, or saved progress, left in one is never in the production, so it's never sent. Two tests hold that (`never-sent.test.ts` and the studio's `neverSent.test.ts`): the Prompter isn't built from anything that plays a film or keeps a place, and a new part of `<production_data>` has to be added to a list.

- **3D text and 3D shapes (30 Dec 2026).** Claude reads both in the set-up (section 2.6), and a step's `setValue` changes a text's words as the film plays: the learner's words, or the script's (section 6.5). It can't add either, so the instructions say where the learner can, in S5's and D's words: Backstage's "3D text" and "3D shapes", which only an interactive film has. They also say where the words a text starts with are changed. In a linear film Claude never names the two buttons; it says that these are for interactive films. If a label changes in Backstage, change it here too: the studio's `labels.test.ts` fails if the two differ.
- **Billboards (30 Dec 2026).** Claude is told which sides have a picture, and nothing else about it, so the instructions have it say so if a learner asks what a picture shows, and never ask who is in one. It can't add a billboard or a picture. **Paint and pictures (S1, 30 Dec):** in Alice a paint is a colour or a picture, so `setPaint` on a side with a picture takes the picture away and shows the colour, `original` brings it back, and `setBackPaint` does the same to the back. No block puts a new picture on. Any of the six simple shapes can have a picture too, from an Alice world (the owner, 30 Dec) or added by a learner (the owner, 31 Dec): Claude is told only that it has one, and that 3D text and models can't. It says where the learner can add either, in linear films too, in S5's and D's words: "Billboard", under "Set" in Backstage; a billboard's settings under "Objects in this scene"; and a shape's "Picture" there. Claude isn't told whether a school has switched off adding pictures (`pictures.add`), so it says that the school may have, where a learner can't find "Add a picture…".
- **Pictures on billboards are never sent (the owner, 30 Dec 2026):** not a picture, nor its file's name, nor the name a learner gives it for a screen reader, nor its credit, as any of them can show or name a child. Claude is told only which sides of a billboard have one, or that a shape has one, not even its id. An object's model, and a sketch's, is sent part by part (`modelSent` in `context.ts`): a Backstage id, or a stand-in's label, `shape` and `size`. Anything else a film's file keeps there stays behind. A test in `panel.test.ts` puts all three wherever a film could keep them and reads whole requests in every mode.
- **Lists (27.9) are read, not planned with** (S1, 30 Dec 2026; planning with one comes later). A scene's list is in the program text like any other variable, `board: Text[] = ["X", "O"]`, with the blocks that use it. The text and the blocks both count items from 0 (the owner, 30 Dec 2026; spec 22, section 2.2), and the instructions say so. A plan that would make, change or use one is refused in words that are true: "board holds a list, and a plan can’t use a list yet. The learner can do this part in Blocks or Tiles." The check (`listsUsed`) covers every way to name one, `{board}` and `{board[1]}` in what somebody says too, which would otherwise show the viewer the braces.

**Words stay the learner's.** Every value of type `Text` follows section 6.5: a variable's starting words, words it's set to, words it's compared with, the words in a "random item from" list, and the words around a name in braces. Otherwise "Set reply to …, then say {reply}" would let the Prompter write a child's line. A question to the viewer (27.6) follows it too, with its choices. Today the blocks this covers are a list in `plans.ts` (`WORDED`). S6's review asks for a mark in the catalogue in its place.

#### Part C: what an event gives

- **The names are the catalogue's** (`EventDef.gives`): `{model}` for a click, `{a}` and `{b}` for touching, `{number}` for a number key, and so on. The build already makes the listener with them. They're in scope only for the steps in that when step's event.
- **One name, one thing (S6).** A variable called `number` and a number key's `{number}` would look the same in the plan and in both editors, and `sceneVariableNameProblem` can't see it, as a plan makes its variable before its event. So these are refused, in any mix of capitals:
    - a `variable` step named after a value that any event in the plan gives: "A number key event already gives a value called number. Choose another name.";
    - a step in an event that uses such a name, where the scene already has a variable called that: "This scene has a variable called number, and this event gives a number too. Rename the variable first."
- **As who acts:** "Whichever one is clicked says ouch" is one when step about several objects, and a step whose `actor` is `{model}`.
- **What it can do** is what its type can, so `{model}`, a `Model`, can say, move and turn, but not walk. The message says why: "Whatever is clicked could be a thing or a person, so it can't walk. Name who walks." A learner who wants that gets a when step for each.
- **As a value:** `{number}` in an `if` or a `set`.
- **Comparing objects:** `{model}`, `equal`, `tree`.

#### Questions to the viewer (27.6)

Built 29 Dec 2026 (`viewer.ts`):

- a yes-or-no question is part A's `if`, with `getBooleanFromUser` as its question and the words as `message`: "If the viewer says yes to “Shall we go?”:". It's the only question to the viewer an `if` takes, as an "Otherwise, if" would ask any other a second time;
- the others are a fourth form of `set`, with the question in `ask`: "Ask the viewer “Which door?”, with “the left door” or “the right door” to choose from, and set door to the answer." With choices it's `getChoiceFromUser` (spec 22, section 7.1), and without, the one that gives what the variable holds. The scene asks, as nobody in the story does, and Plan only ticks a question whoever the learner has ask it;
- each choice is a setting of its own (`choice1`, `choice2` and so on), not one list, as a step's lists are split at commas and a choice may have one ("Yes, please");
- a plan that compares such an answer with words that aren't one of its choices is refused, as that `if` could never be true: "'the let door' isn't one of the choices.";
- a linear film refuses them, as it does a click (`isViewerQuestion`, `LINEAR_FILM`), and still takes `if`, variables and chance;
- the prompt says to offer a choice before a typed answer, and never to ask about the player.

#### Tips for games and tracks (27.7)

The instructions give advice only where a film would play wrongly and nothing would say so:

- **Winning at a score:** the if goes straight after each step that changes the score, in the same event. An if at the start of a scene asks once, before anybody has scored.
- **A track that isn't a loop:** `goAlong` isn't repeated on it, as each go would start with a straight run back through the scenery (spec 24, section 3). It goes forwards and then backwards, or the learner makes the track a loop.
- **Somebody riding:** a `setVehicle` step first, and then only what they ride on goes along the track.

#### Building, ticks and keeping

- **Building (6.4, 6.10):** an `if` step is one `insert_control`, whose condition gains `is` and `value`. A plain `otherwise` builds nothing itself: it says that its steps go in the `if`'s other list. An `otherwise` with a question is an `if` in that list. The runner works out each step's one place, as now, so no tool needs a new field for it.
- **`variable` and `set`** need a call each. `set` uses `insert_statement` as it is, and `variable` has a new tool, `add_variable` (28 Dec 2026).
- **Plan only (6.6):** an `if` ticks for the learner's own `if` with the same question and answer, either way round for "is equal to". A held step ticks inside it, in the right list.
- **Kept with the frame (6.7; agreed with S4, 27 Dec 2026).** `PLAN_STEP_KINDS` gains the four kinds, and no field is added, so no kept plan changes.
    - **The format checks only `holds`:** on `repeat`, `if` and `otherwise`, at least 1 and within its own list; on every other kind, 0. The rest is the plan check's: where an `otherwise` may stand, what goes inside what, and `repeat` being 1 on the new kinds. So whatever shows a kept plan must show a stray `otherwise` without failing.
    - **It's part of format 1.21.0,** the one version for everything the next release adds (spec 03, section 1.2), so it and the film variables can be merged in either order. The migration changes nothing, but without the raise an older StoryStage would open the film to edit, drop the plan, and lose it on the next save. If B comes in a later release than A, B raises it again.
    - **Part C needs no raise:** it adds no kind, and a kept plan doesn't come back into the panel, is never ticked or changed there, and is never sent (6.6), so an older StoryStage only keeps its words.
    - **The Prompter gets its own list of kinds first.** `tools.ts` offers Claude `PLAN_STEP_KINDS` as it stands, so the format's new kinds would reach the Prompter before the plan check and the build know them. With its own list, the format can go in early and nothing changes until S7's part is ready. **Built 28 Dec 2026:** `OFFERED_STEP_KINDS` in `tools.ts`, and the Prompter's `PlanStep` is a step of one of those kinds, so a new kind in the format changes neither what Claude is sent nor whether the Prompter compiles.
- **The plan's own words** for each new step are written by code (`stepWords`), from one set of words in the catalogue, which screen readers can use too. The questions about objects have theirs ("is facing the tree"). S6 adds the rest, and D checks them, as the menus show only symbols and code names:
    - each comparison ("is equal to", "is less than");
    - each question with the answer no ("If the penguin isn't facing the tree:");
    - each value an event gives ("the number pressed", "whichever was clicked");
    - a yes-or-no question to the viewer, after "If";
    - help on the block that joins the two words: "else means otherwise: what happens when the answer is no." The plan says "Otherwise" and the block says "else", on purpose (D, 27 Dec 2026): Lesson 9 plans in plain words and then teaches "if" and "else" as the coding words, which Python uses too.
- **A learner's braces are never a phrase.** The catalogue's `fill()` turns a name it doesn't know into "???", so words such as "You took {guesses} guesses" are only ever passed to it as a value. A test holds this in `stepWords` and in everything that wraps its result.

#### The panel (S5 draws it; agreed on 27 Dec 2026; the edits' rules are S7's, in `repeats.ts`)

- **The look:** an `if` and an `otherwise` are drawn as a repeat is, their steps indented once. A when step's steps aren't indented, as now, so there is never a second level: the panel is 320 to 340 px wide. The rows of a chain (`if`, "Otherwise, if …", "Otherwise") share a left edge, and one line runs down the whole chain, in the colour questions have. S5 tries the longest sentence at 150% text and with the browser's zoom.
- **For screen readers (D's words):** "Step 6: If the number pressed is equal to secret, with steps 7 and 8 inside", "Step 7, inside step 6: …" and "Step 12, inside step 11: …". The number says which, as a plan can have more than one "Otherwise". `heldBy` says who holds a step.
- **Change step** is a form of plain lists, as now, with the editors' choices and words but not their menus:
    - **Who or what:** objects, variables, then what the event gives, as three groups in one list;
    - **Question**, and **On what** where it needs one;
    - **Yes or no** for a true-or-false question, or **Comparison** and **Value** for the rest;
    - **Value** is typed, or a name picked from a list, so nobody types braces;
    - **Steps inside**, as for a repeat;
    - **A variable's new name** goes into every step that uses it (S7, 28 Dec 2026), but not into an event's own value of the same name. A name it can't have is refused, with why, and the rest of the change is kept: "There’s already something called score in this scene. Choose another name. It’s still called “guesses”."
    - an "Otherwise, if" has one more question, "No question: just “Otherwise”", which makes it a plain one;
    - a `set` step asks which of its forms, then its one or two values.
- **S7 gives the panel** the questions each actor can be asked, as `stepBlocks` gives blocks, and the names in scope at a step.
- **Moving:**
    - an `if` carries its whole chain;
    - an `otherwise` can't be moved by itself, and nothing can stand between a chain's parts, so a step dropped there goes inside the part above;
    - moving the last step out of an `otherwise` removes it, as with a repeat. Moving the last out of an `if` that has an `otherwise` is refused: "An “If” needs at least one step inside. Move another step in first, or delete the “If”."
- **Deleting asks first when steps would go too,** as nothing in the panel brings a deleted step back. D's words, with the buttons **Delete** and **Keep**:
    - an `if` with no `otherwise` goes at once and keeps its steps, as a repeat does, and the panel says "Step 6 deleted. The steps inside it will always happen.";
    - an `if` with an `otherwise` keeps its own steps: "Delete step 6?", then "Steps 9 to 12 go too. Steps 7 and 8 stay, and will always happen. You can't undo this.";
    - an `otherwise` goes with its steps: "Delete step 11?", then "Step 12 goes too. To keep it, move it out first. You can't undo this." Kept, they would always happen: The Gate would say "Lower!" after a right answer;
    - an "Otherwise, if" deleted from above a plain "Otherwise" adds "Step 11, Otherwise, will cover those answers too." In The Gate, a guess that's too low would then be told "Lower!".

  "You can't undo this" goes if the panel ever gets an undo.
- **Left for later:** adding an `if` or an "Otherwise" by hand. Learners can change, move and delete what the Prompter suggested.
- **As built (S5, 28 Dec 2026)** (`PlanSteps.tsx`, `PrompterAside.tsx`, `StepEditor.tsx`, and the new forms in `ValueSteps.tsx`), from the lists `step-menus.ts` gives:
    - **Question** is left out where there's nothing to choose: a variable or a value the event gives has only itself to ask about. For someone the event gives, its first line is "who or what it is".
    - **Yes or no** is for a question. A variable that holds true or false has **Comparison**, "true" or "false".
    - **Value** is a list with "A number you type" and the names that fit, with the typed number under it. Where no name is in scope, it's the plain field it always was. For words, each name that fits is a button under the field, "Add a value: guesses", which adds it at the end. A `speakLine` has none, as its voice is made before the scene runs.
    - **Who** in a block step also lists who the event gives, "the one clicked".
    - **Steps inside** can't be changed while an "Otherwise" comes after them, so the form says "This step has steps 7 and 8 inside. To change that, move a step in or out in the plan."
    - **A plain "Otherwise"** gets a question back when the learner chooses who it's about. One that has another part after it doesn't offer "No question".
    - **What the panel says about an edit is shown too,** under the plan, not only read out: why an "Otherwise" stays where it is, or that a deleted "If" leaves its steps always happening. It goes at the next edit.
    - At large text each name in the form goes above its field, as a list beside it cut "is less than or equal to" short.

#### Tests and test rows

1. Unit tests for each rule, and The Gate as a whole: its plan is shown, builds, and gives code that `checkProgram` passes and that plays as the class film does.
2. About ten rows, each for one thing: a question that's true, one that's false, an "otherwise", *when* rather than *if* (above), a distance, a score that counts, a random number, "whichever is clicked", a request in a linear film, and The Gate.
3. One paid run, which the owner approves on a card first.

## 7. Errors

Errors say what happened and what to do next, with no apologies (rule 9). The native layer reports one `TransportErrorCode` per cause.

| Situation | Code | Message in the panel | Action |
|---|---|---|---|
| Browser version, or the policy is off | `prompter_off` | Nothing: the panel isn't shown. | |
| No key yet | `no_key` | "The Prompter isn’t set up yet." | **Open set-up** |
| 401, invalid or revoked key | `key_revoked` | "Your Claude key isn’t working. Open set-up to check it." | **Open set-up** |
| 402, no credit | `no_credit` | "Your Claude account has run out of credit. An adult can add more in the Claude Console." | Link text, not opened automatically |
| 429, after the native layer's two retries | `rate_limited` | "The Prompter is busy. Carry on and try again shortly." With `retryAfterSeconds`: "Try again in N seconds." | **Try again** |
| 5xx or 529 | `overloaded` | "Claude is having trouble right now. Try again in a minute." | **Try again** |
| No network | `offline` | "You’re offline, so the Prompter can’t help right now. Everything else in StoryStage still works." | |
| The day's limit, counted for each pupil (spec 05, section 3.3) | `cap_reached` | "You’ve used the Prompter’s time for today. You can carry on without it." | |
| The school lock stopped it | `refused_by_policy` | "Your school has turned this off." | |
| The native layer refused the request | `refused_by_allowlist` | "The Prompter can’t do that here. Restart StoryStage, and tell your teacher if this happens again." | |
| Stop pressed | `cancelled` | "Stopped." | **Undo this request**, if anything landed |
| Anything else | `internal` | "The Prompter couldn’t finish this step." | **Try again** |
| `stop_reason: "refusal"` | | "The Prompter can’t help with that one. Try a different idea." | |
| `stop_reason: "max_tokens"` or `pause_turn` | | "The Prompter couldn’t finish this step." plus the steps that did work | **Undo this request** |
| The same step failed three times | | "The Prompter couldn’t finish step 2 of the plan.", naming the plan step by the number the panel shows, or "The Prompter couldn’t finish this step." for a call that names no step, plus the steps that did work | **Undo this request** |
| 25 tool calls | | "The Prompter stopped after 25 steps. Ask again for the next part." | **Undo this request** |
| An agreed step didn't land (section 6.10) | | "The Prompter couldn’t finish step 3 of the plan." plus the steps that did work (S5's words, 23 Nov 2026) | **Undo this request** |

`TransportErrorCode` has no code for a bad request (400). That means a bug in the client, and it's `internal`.

## 8. Tests

How each rule is tested (`09-testing.md`). Every level uses `tools/fake-claude` or `scriptedTransport`; no live key in CI.

| Rule | Level | Where |
|---|---|---|
| Body has no key, no image, no `thinking`, no sampling; settings match the mode table (1.2, 1.3) | Unit | `packages/prompter` |
| `system` and `tools` are byte-identical across a conversation, and `messages` only grows (1.5) | Fake-server integration: consecutive requests are compared | `tools/fake-claude` |
| A new conversation starts past the limit, never in a tool loop (1.5) | Fake-server integration | `tools/fake-claude` |
| `stop_reason` is checked before tools; refusal and `max_tokens` run no tools (1.6) | Fake-server integration, including cut-off tool input | `tools/fake-claude` |
| Fallback turns echo correctly (1.4) | Fake-server integration | `tools/fake-claude` |
| The 25-call limit and the three-failure rule (1.6) | Fake-server integration | `tools/fake-claude` |
| A whole request is one undo step (1.7) | Headless tests on the program | `packages/prompter` |
| Catalogs stay in budget (2.1): the Story API catalog, the Backstage index and each turn's `<backstage_data>` | Unit | `packages/prompter` |
| `<backstage_data>` holds the production's models first, then matches, never a line twice in a conversation, and no learner text; `find_models` searches shipped models only (2.7) | Unit | `packages/prompter` |
| Learner text can't close a data tag (2.4) | Unit, including every tag name inside learner text | `packages/prompter` |
| Modes and levels gate tools (3.4, 4.3) | Unit | `packages/prompter` |
| System prompt and mode messages hold the rules, and use rule 9's words (2.5) | Unit | `packages/prompter` |
| A plan is checked before it's shown (6.3) | Unit | `packages/prompter` |
| Edits to a plan reach the blocks exactly; off-plan calls change nothing (6.4) | Headless tests on the program, and the evaluation set | `packages/prompter`, `docs/eval/` |
| Dialogue comes from the script (6.5) | Unit | `packages/prompter` |
| Each error maps to its message (7) | Unit, each code; fake server for HTTP status to code | `packages/prompter` |
| Quality overall: refusals, story, injection, plans | Evaluation set: recorded in CI, live by the owner | `docs/eval/` |

## 9. Evaluation

`docs/eval/` holds the set, the starting productions, the check types and the scoring rules. `tools/fake-claude/src/eval/` runs a row through the real panel and scores it (`docs/eval/README.md`, "The harness"). The bars come from WP13: at least 85% of checks on recorded responses; at least 75% live, with no failures in the refusal, "doesn't write the story" and "build matches the plan" categories.

## 10. Differences from StoryStage 1 spec 01

| Area | StoryStage 1 | StoryStage 2 | Why |
|---|---|---|---|
| Client | Java SDK, key in the app | TypeScript body, key in Rust, checked first | Rule 1, 13.2, 15.2 |
| Beta header | Set by the SDK | `PrompterRequest.betas`, added by the native layer | The webview never makes the HTTP request |
| Fallback | On every request | The same on Opus 5.5; none on Haiku 5.5 | Haiku 5.5 has no server-side fallback |
| Long conversations | Past 150,000 tokens, drop the oldest turns | Past 100,000 tokens, start a new conversation | Trimming history is a 400 on new accounts; Haiku's price rises above 100,000 |
| Project text | In every user turn | Only when changed since it was last sent | Keeps the history down, so the limit comes later |
| Tools by mode | Explain only instructions in the prompt | Same list always; the client answers `not_allowed_here` | Changing `tools` breaks the conversation's prefix |
| Mode | In the system prompt | A fixed `role: "system"` message per mode | `system` can't change within a conversation |
| Effort | Medium for Build it, low for Explain | The same, with the story coach and script check at low | Opus 5.5's default is medium, so it's set explicitly |
| `max_tokens` | 32000 | 32000 to build, 16000 otherwise | Thinking counts towards it; a lower cap on read-only modes |
| Screenshot | Sent for placement | Dropped | Rule 3 |
| Catalogs | Java reflection; gallery with Sims 2 classes | `story-api` metadata; Backstage shipped models | No Alice code; section 2.1 |
| Backstage in `system` | | An index of every shipped model; full lines for the request in `<backstage_data>`, others by `find_models` | The catalogue outgrew its budget (section 2.7) |
| Imported models | None | In the user turn, as data | Hash pinning and injection |
| Learner text | In the user turn | Delimited JSON, with `<`, `>` and `&` escaped | 13.2, injection |
| Tool enums | Built from catalogs | Plain strings, checked by the client | Schemas are pinned per release |
| `arguments`, `details` | Keyed objects | Lists of `{name, value}`, every value as text | Strict mode needs `additionalProperties: false` on every object, and limits unions |
| Names | `do_together`, `mouse_click_on_object` and so on | The AST's and the Story API's own names (`doTogether`, `clickOnObject`) | One vocabulary across the program, the editors and the Prompter |
| Changes | Applied as tools run | Only after an agreed plan, and checked against it | 13.9 |
| Show me how | Add blocks one at a time | Plan first, then step by step | 13.9 |
| New tools | | `stage_scene`, `code_frame`, `check_frame`, `script_check`, `propose_plan`, `revise_plan`, `find_models` | 13.4, section 2.7 |
| New modes | | Story coach, Script check | 13.5, 24.3 |
| Error codes | Seven | Twelve: adds `unknown_frame`, `unknown_line`, `no_agreed_plan`, `not_in_plan`, `not_in_script`; `would_break_world` is now `would_break_program` | |
| 429 message | "Trying again in N seconds" | "Carry on and try again shortly" | 15.2's wording for a class |
| Audience | Aged about 10 and up | 6 to 13, provisional | Decision 0030 |

## 11. Open points for other sessions

These don't block WP13a. Each is needed by WP13b or WP13c.

| Needs | From | For |
|---|---|---|
| Grouping edit operations into one undo step: done (`EditSession.begin`). Still wanted: a way to name the group when it closes, so a request's undo label can say all it changed ("Add cat and dog") rather than its first change | S2 (WP2.3, spec 01) | Section 1.7 |
| The text view's node id form. Until then the Prompter's project data lists each block with its id beside the text view | S2 (WP2.5) | Section 2.2 |
| The step editor on `stepActors` and `stepBlocks`, sending `target` with a change and clearing one the new block can’t use | S5 | Section 6.9 |
| Final procedure, detail and event names; a metadata export | S6, S3 (WP4.1, WP4.2, spec 02) | Section 3, the catalog |
| A `plan` field on `Frame` in `packages/production`: done, `Frame.plan` in format 1.6.0 (#517). The Prompter uses production's `PlanStep` and keeps steps within `PLAN_LIMITS` | S4 | Section 6.7 |
| `FramePlan.done` in format 1.7.0, and `ProductionSession.keepPlans` to keep a frame's plan outside undo, agreed with S4 (20 Nov, #568): the step numbers ticked off in Plan only, from 1, ascending, each once, none past `agreed.length`. It may be empty. Only a Plan only plan has it, so a teacher can tell what the learner built from what code built | S4 | Section 6.6 |
| Plan only in the panel: a tick on each `done` step, "done" in its accessible name, and "All the steps are built." once, read from the panel's state | S5 | Section 6.6 |
| The allowlist checks in section 1.8, and the beta in the transport contract | S8 (WP15.2) | Section 1.8 |
| Section 2 of `09-testing.md` should point here and at `docs/eval/` | S1 | Section 8 |
| Workplan 17.3 still lists scene pictures in the DPIA's scope. The owner confirmed on 31 Oct 2026 that no picture is ever sent, and 13.3 is corrected | D | Section 2.1 |
| `prompter-catalogue.json` pinned as `catalogueJsonSha256`, with `short` and `words`; `renderIndex` and `searchCatalogue`; `jointsFor(catalogue, items)`; the index's budget in the build, without the joint sets' lists | S4 (contract PR, 21 Nov) | Section 2.7 |
| Optional: the Backstage panel's search on `searchCatalogue`, so the learner and the Prompter find the same models for the same words | S5 | Section 2.7 |
| Production format 1.8.0: `PLAN_STEP_KINDS` gains `repeat`; `PlanStep` gains a required `holds`, added as 0 by a migration from 1.7.0; `checkFramePlan` checks what keeps a plan readable (section 6.8, proposed) | S4 (contract PR) | Section 6.8 |
| The plan panel: held steps indented under their repeat, Change step's How many times and How many steps for a repeat, and Repeat… beside Add a step (section 6.8) | S5 | Section 6.8 |
