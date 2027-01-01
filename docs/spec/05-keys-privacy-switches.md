# 05 Keys privacy switches

- **Covers:** Wizard, key store per platform, the gate and transport, policy and managed configuration, updates and channels, speech models, pupil folders on the device (from StoryStage 1 spec 02)
- **Work package:** WP15.2 (sections 1 and 2); WP15.3, WP15.7 (sections 3 and 4); WP15 for WP14.1 (section 5); WP24.4 (section 6)
- **Owner:** S8
- **Status:** all sections written, each before the code it governs: sections 3 and 4 on 31 Oct 2026, sections 1 and 2 on 1 Nov 2026, sections 5 and 6 on 8 Nov 2026.
- **Carried over from:** StoryStage 1 spec 02 (keys, privacy, switches); see `docs/carried-over/` and its note on what changes.

## 0. Decisions this spec relies on

[0003 Delivery](../decisions/0003-delivery.md), [0005 API key](../decisions/0005-api-key.md), [0022 Off switches](../decisions/0022-off-switches.md), [0026 App identifier](../decisions/0026-app-identifier.md), [0028 Host interface](../decisions/0028-host-interface.md), [0034 Teacher Prompter levels](../decisions/0034-prompter-levels.md), [0047 Update hosting and the updater key](../decisions/0047-update-hosting-and-key.md), [0056 Key entry](../decisions/0056-key-entry.md), [0057 The speech model is bundled](../decisions/0057-speech-model-bundled.md), [0060 Dictation in every field](../decisions/0060-dictation-in-every-field.md), [0061 The optional speech model's host](../decisions/0061-speech-model-host.md), [0065 Where a pupil's work lives between lessons](../decisions/0065-pupil-work-between-lessons.md), [spike 1.6 Key path](../decisions/spike-1.6-key-path.md). The threats these sections answer are in `15-security.md` sections 2.1 (W1 to W10), 2.9 (M1 to M6) and 2.10 (PS1 to PS6).

## 1. Wizard

The studio draws the set-up pages (Direction A screens 10a to 10d). The key itself is typed into a **system dialog**, never into the studio (decision 0056, CLAUDE.md rule 1).

### 1.1 The pages

| Page | Who draws it | Content |
|---|---|---|
| 10a Who is setting up | Studio | Learner or adult. A learner skips to the app, with the Prompter off |
| 10b About the Prompter | Studio | What the Prompter does, what is sent, what is never sent, and the adult's consent. "The Claude account must belong to an adult." It also says the key belongs on the adult's own login, not one that pupils share (threat W10) |
| 10c Add your Claude key | Studio, with one system dialog | The steps for making a key, with a spending limit on its workspace. An **Add key** button opens the dialog. There is no key field in the studio |
| 10d You're ready | Studio | The summary. It shows the key's status, and never the key |

Finishing the wizard is the only way to switch the Prompter on (0022).

### 1.2 The system dialog

One small dialog from the platform's own controls, in the native layer. It has a masked field, Cancel and Add, and pasting works as it does anywhere on that platform. There's no Show: a key is pasted, not typed, and a wrong paste is pasted again. It has no microphone, as on screen 10c.

| Platform | Controls |
|---|---|
| Windows | A small window of Win32 controls, with a password edit control |
| macOS | `NSAlert` with an `NSSecureTextField` |
| Android and Chromebook | `AlertDialog` with a password `EditText`, in the `secure-key` plugin |
| iPad | `UIAlertController` with a secure text field, in the `secure-key` plugin's Swift side (the owner's choice, 21 Nov): no dictation, autocorrect or suggestions, and no content type, so iPadOS doesn't offer to save it as a password. The key then goes to the Keychain from Rust. It compiles in CI with no Apple account; trying it waits for the Apple team |

When the adult presses Add, the native layer trims the text and checks the key against `GET /v1/models`, which uses no tokens. It stores the key only if that succeeds. Then it clears the text.

### 1.3 What the studio can do

Three commands, and none of them takes or returns the key.

| Command | Takes | Returns |
|---|---|---|
| `key_add` | Nothing | One outcome from the table below |
| `key_status` | Nothing | `present` or `absent` |
| `key_remove` | Nothing | Nothing. It deletes the key and switches the Prompter off |

| Outcome | When | On screen 10c |
|---|---|---|
| `saved` | The check passed and the key is stored | "Key works. Checked just now." |
| `cancelled` | The adult closed the dialog | Nothing changes |
| `notAccepted` | 401 | "That key wasn’t accepted." |
| `noClaudeAccess` | 403 or 404 | "That key works but can’t use Claude models." |
| `unreachable` | No connection | "Couldn’t reach Anthropic: check the internet connection or school proxy." |
| `storeUnavailable` | The secure store refused | "This device can’t keep the key safely, so the Prompter stays off." |
| `refusedByPolicy` | The level is Off, so a pupil can't add a key on a locked device. No dialog opens | "Turned off by your school" |

## 2. Key store, gate and transport

### 2.1 Where the key lives

| Platform | Store | Entry |
|---|---|---|
| Windows | Credential Manager | Service `StoryStage2`, account `anthropic-api-key` |
| macOS, iPad | Keychain | The same |
| Android and Chromebook | An AES key held in Android Keystore, which can't leave it, encrypts the Claude key. The result is a file in `noBackupFilesDir`, so it never goes into a cloud backup | The same names |

There is **no fallback**. StoryStage 1's DPAPI file is gone (threat model): if the store can't be used, the Prompter stays off and the outcome is `storeUnavailable`. Nothing is kept for the session.

### 2.2 Rules for the key

- It is read only inside `prompter_send`, after the gate has passed the request, and held only for that one request.
- The type that holds it clears its memory when dropped, and prints as `(hidden)`.
- No command returns it, and nothing derived from it, such as a hash or a last few characters.
- It never appears in a log, settings file, production, export, study log or diagnostic bundle.
- The `ANTHROPIC_API_KEY` environment variable is ignored.
- It is sent only to `https://api.anthropic.com`. That address is fixed. Only a test build (a Cargo feature that release builds never turn on) can change it, for the fake server.

### 2.3 The gate

Every request passes the gate before the key is read. The gate is `storystage-gate`, a crate with no Tauri and no network. It carries out spec 04 section 1.8 in this order, and stops at the first refusal, so nothing is sent:

| Check | Refused with |
|---|---|
| The level in force (3.4) allows the mode: Off allows none; Explain only allows `explain`, `storyCoach` and `scriptCheck`; Plan only and Full allow all | `refused_by_policy` |
| The level allows it once the day's cap is taken into account (2.4) | `cap_reached` |
| Nothing in the body or `betas` looks like a key or an auth field | `refused_by_policy` |
| `model` is allowed for `mode`, and `max_tokens` is at or under the mode's ceiling | `refused_by_allowlist` |
| `stream` is `true` | `refused_by_allowlist` |
| `betas` is a subset of the allowed list, and `fallbacks` is absent or `"default"` | `refused_by_allowlist` |
| `system` and `tools` hash to the pinned values | `refused_by_allowlist` |
| Each `role: "system"` entry in `messages` is one of the pinned mode messages | `refused_by_allowlist` |
| No top-level `thinking`, `tool_choice`, `temperature`, `top_p` or `top_k`, and no field outside the known list | `refused_by_allowlist` |
| No `image` or `document` content anywhere in `messages` (rule 3) | `refused_by_allowlist` |
| The per-minute and per-day caps (2.4) | `rate_limited` for the minute, `cap_reached` for the day |

A request refused by any check above doesn't count towards the caps.

**Pins.** `apps/desktop/src-tauri/gate/pins.json` is built into the app. It holds the allowed model and token ceiling for each mode (spec 04 section 1.3), the allowed betas, and SHA-256 hashes of `system`, `tools` and each mode message. Both sides hash the JSON with keys sorted and no spaces, and a test proves they agree. A pin that isn't set yet refuses everything it guards. `packages/prompter` makes the file, and CI fails if it's out of date, as the schedule check does.

### 2.4 Caps

| Cap | Value | Counted | Reached |
|---|---|---|---|
| Per minute | 10 requests, on one device | In memory | `rate_limited`, with the seconds until a slot frees |
| Per day | `prompter.dailyCap` (3.3), or no limit | Per pupil on the device: whoever's folder is open, or the device when nobody's is. By local date, in the app's data folder | `prompter.capAction` |

When the day's cap is reached and `capAction` is `explainOnly`, the level drops to Explain only for the rest of the day, and requests in other modes get `cap_reached`. With `off`, every request gets `cap_reached`. A further 50% of the cap in Explain only is allowed, and then every request gets `cap_reached`: the graduated limit in 24.5.

Only requests that reach the network count. A learner who can edit the app's data folder can reset the count on that device, so the Console's spending limit is the real ceiling (threat L7).

**Whom a request counts against.** When a pupil's folder opens (`ClassFolders.open`), the host tells the native layer with `prompter_pupil`, and `null` when it closes. `folder(id)`, for Collect and Hand back, doesn't change it. If the native layer can't be told, the folder still opens and requests count against the device, which the teacher's screen shows as "this device" (S5's review of #224). The day's file holds the date, then one `<who> <count>` line per pupil and one for `device`. Choosing another pupil's name would count against them instead, which the name picker's trust model already accepts (PS1), and the spending limit still holds (L7).

**Usage for the teacher (24.5).** `prompter_usage` gives the date, the policy's level, `dailyCap`, `capAction`, and for each pupil with a request today their count and their level now. Ids only: the studio has the names. It reaches the studio as `HostInterface.prompterUsage`. Class-wide totals across devices wait for the route chosen in 24.3 (owner, 8 Nov): the classroom relay would give them live, and an adult's own key is usually on one device.

### 2.5 Transport

- One request in flight on a device at a time. A second gets `rate_limited`.
- HTTPS only, with the system's certificates, so a school's inspecting proxy works, and the system's proxy settings. Connection timeout 30 seconds. A stream that's silent for 120 seconds ends with `offline`.
- `POST /v1/messages`, with `anthropic-version: 2023-06-01`, `anthropic-beta` from the checked `betas`, and the key added last.
- **Retries:** at most two, only for 429 and 5xx, and only before the first byte of the reply. The wait doubles from 1 second, with up to 100% random jitter added, and `retry-after` is honoured if it's longer. A device that gets `retry-after` longer than 60 seconds doesn't retry at all.
- **Cancelling:** `prompter_cancel` ends the request. It ends with `cancelled`, and no retry follows.
- After `end` or `error`, nothing else is sent on the channel.

| Cause | Code |
|---|---|
| No connection, a timeout, or a dropped stream | `offline` |
| No key in the store | `no_key` |
| 401 or 403 | `key_revoked` |
| 402 | `no_credit` |
| 429, after retries | `rate_limited`, with `retryAfterSeconds` |
| 5xx or 529, after retries | `overloaded` |
| Anything else, including 400 | `internal` |

### 2.6 Commands and windows

`prompter_send`, `prompter_cancel` and `prompter_status` follow the transport contract. Each has its own permission in `capabilities/`, as do the `key_*` commands. There is one window today, so `main` holds them. When the Prompter gets a window of its own, they move to it. `prompter_status` reads the policy again, so a lock applied while the app is open shows at once. It reports `prompter_off` at level Off, then `no_key`, and otherwise `available`.

### 2.7 CI

- **The leak scan** from spike 1.6 runs on each desktop build: the page, storage, IPC replies and a heap snapshot, with a positive control. It uses a test build with a random key made in CI. The port it needs is never in a release build.
- **The retry storm test:** 30 simulated clients against a fake server that answers 429. The test passes if no client retries more than twice and the retries spread out.

## 3. Policy and managed configuration

A school sets the policy once, with the tools it already uses. The native layer reads it, and the studio is told the result through the host interface (decision 0028).

### 3.1 Who decides what

From strongest to weakest:

| Level | Set by | Where it lives |
|---|---|---|
| Build | The release | The browser version has no transport, so no Prompter (0022) |
| School lock | The school's IT manager | The policy file, or managed app configuration (3.2) |
| Class set-up | The teacher | The class settings (WP24, screen 11) |
| This device | The learner or adult | The app's own settings |

**A lower level can only narrow what a higher level allows.** The policy never turns anything on for a learner. `prompter.enabled=true` means "the Prompter may be used", and the Prompter still stays off until an adult completes the wizard and the user switch is on (0022).

### 3.2 Where the policy comes from

| Platform | Source | Who can change it |
|---|---|---|
| Windows | `%PROGRAMDATA%\StoryStage\policy.properties` | An administrator, if an administrator created it (3.6) |
| macOS | `/Library/Application Support/StoryStage/policy.properties` | An administrator |
| iPad | Managed app configuration: the `com.apple.configuration.managed` dictionary in the app's user defaults, pushed by device management | The school's device management |
| Android and Chromebook | Managed configuration: `RestrictionsManager.getApplicationRestrictions()`, with a schema in `app_restrictions.xml`, pushed by managed Google Play | The school's device management |
| Browser version | None. The browser version hands the studio a fixed policy with the Prompter off | Nobody |

The Windows and macOS paths are StoryStage 1's on purpose. A school running both versions during the move sets one file, and an exam lock covers both.

There is no environment variable, command-line switch or developer override for the policy. Tests pass a path to the reader directly. On Windows the native layer asks the system for the folder, rather than reading the `PROGRAMDATA` variable, because a learner can start the app with that variable changed. If the folder can't be found, the policy is unreadable (3.5).

### 3.3 The keys

Every platform uses these key names. Names are case-sensitive.

| Key | Values | With no policy | When unreadable (3.5) | Widens? (3.6) |
|---|---|---|---|---|
| `prompter.enabled` | `true`, `false` | `true` | `false` | No |
| `prompter.explainOnly` | `true`, `false` | `false` | n/a, the Prompter is off | No |
| `prompter.planOnly` | `true`, `false` | `false` | n/a, the Prompter is off | No |
| `prompter.voiceInput` | `true`, `false`: speaking a request to the Prompter, one use of dictation | `true` | `false` | No |
| `speech.dictation` | `true`, `false`: dictation into any text field, on the device, with or without the Prompter (decision 0060) | `true` | `false` | Yes, for `true` |
| `prompter.dailyCap` | A whole number from 0 to 100000: requests per pupil per day. 0 allows no requests | no limit | n/a, the Prompter is off | No |
| `prompter.capAction` | `explainOnly`, `off` | `explainOnly` | n/a, the Prompter is off | No |
| `storyboard.allowImportedWithoutStoryboard` | `true`, `false` | `false` | `false` | Yes, for `true` |
| `editor.default` | `blocks`, `tiles` | `blocks` | `blocks` | Yes |
| `editor.locked` | `true`, `false` | `false` | `false` | No |
| `study.enabled` | `true`, `false` | `false` | `false` | Yes, for `true` |
| `backstage.import` | `off`, `teacher`, `learners` | `teacher` | `off` | Yes, for `learners` |
| `backstage.search` | `true`, `false`: Poly Pizza search for teachers; learners never see it (decision 0058) | `true` | `false` | Yes, for `true` |
| `pictures.add` | `true`, `false`: whether anybody can add or change a picture on a billboard or a 3D shape. With `false`, an Alice world comes in without its pictures, and those already in a film stay and can be removed | `true` | `false` | Yes, for `true` |
| `progress.save` | `true`, `false`: whether the app remembers where somebody has got to in a film they play (6.8). `false` from the school also deletes what's saved (decision 0099) | `true` | `false`, and nothing is deleted | Yes, for `true` |
| `update.channel` | `stable`, `pilot`, `off` (section 4) | `stable` | `off` | Yes |
| `update.pin` | A version, such as `1.4.2`, or empty for none | none | none | Yes |
| `update.automatic` | `true`, `false`: whether updates install without being asked for (4.1) | the person chooses; `true` with `update.channel` set to `stable` or `pilot` | none | Yes |

`update.channel=off` is an addition to the values in WP15.7: a school that deploys updates through its own tools needs a way to stop the app contacting the update host at all.

### 3.4 The four Prompter levels

Decision 0034 maps the keys onto the levels. The native layer works out one level, and it is what the transport enforces (WP15.2) and what the studio shows:

| `prompter.enabled` | `prompter.explainOnly` | `prompter.planOnly` | Level |
|---|---|---|---|
| `false` | any | any | **Off** |
| `true` | `true` | any | **Explain only** (the more restrictive wins) |
| `true` | `false` | `true` | **Plan only** |
| `true` | `false` | `false` | **Full** |

### 3.5 The policy file's format, and what "malformed" means

The file is plain text so a school can deploy it with its usual tools:

- One `key=value` per line. Spaces around the key and the value are ignored. Blank lines are ignored, as are lines starting with `#` or `!`.
- UTF-8, with or without a byte order mark. UTF-16 with a byte order mark is also read, because that is what `>` writes in Windows PowerShell 5.
- No larger than 64 KiB.

**Any of these makes the policy unreadable, and an unreadable policy fails closed:**

- a line that is not a comment, not blank and has no `=`;
- a value a known key does not accept;
- the same key twice with different values;
- an unknown key starting with `prompter.`, in any case, so that a typing slip in an exam lock (`prompter.enable=false`) turns the Prompter off rather than leaving it on;
- a file that is too large, or can't be decoded;
- a file that exists but can't be read. Only "no such file" counts as no policy.

**An unknown key starting with `progress.`, in any case, turns `progress.save` off,** in case that's what was meant. The rest of the policy still applies, the diagnostic gives the line, and nothing is deleted on a guess (6.8). **One starting with `pictures.` turns `pictures.add` off** in the same way, so a typing slip doesn’t let in the photos a school meant to keep out.

Other unknown keys are ignored, as in StoryStage 1, so that a policy written for a newer version works on an older one. The diagnostic gives their line numbers.

Unreadable means every key takes the "When unreadable" column in 3.3: the Prompter is off, nothing is imported, no picture is added, nothing goes out, and updates stop, because a pin the app couldn't read must not be overridden by an update. The app itself keeps working, and learners keep their work.

The native layer keeps a one-line diagnostic with the line number and the reason, never the line's contents, for the IT manager.

Managed configuration on iPad and Android goes through the same checks. Its values are turned into the same strings first, so a device-management typing slip fails the same way. A key whose managed value is the wrong type (a number for a true-or-false key) is unreadable, like a bad value in the file.

### 3.6 Files a learner made

TR1 found that a standard Windows user can create the file if it doesn't exist yet: `C:\ProgramData` lets anyone create a folder there. A file a learner creates can't be allowed to widen anything, so:

- On Windows, a policy file is **trusted** only if the owner of the file and of its folder is the Administrators group or SYSTEM. That is what an elevated prompt, Group Policy and Intune give. A file copied by someone signed in as themselves is not trusted until the `StoryStage` folder is deleted and an administrator makes it again, and the diagnostic says so. It used to say `takeown /a`, which changes the owner but not the permissions: whoever made the folder could still change the file, which would then be trusted (S8, 29 Dec 2026). **For later (S1):** the app could also refuse to trust a file or folder that ordinary users can change, whoever owns it. That covers a device where somebody has already run `takeown /a`.
- If it isn't trusted, the keys marked "Widens?" in 3.3 go back to their "With no policy" values, and the rest still apply. So a file a learner makes can restrict that device, as in StoryStage 1, and can't switch on study logs, imports by learners or a different update channel. Four keys are on with no policy, `speech.dictation`, `backstage.search` (decision 0058), `pictures.add` and `progress.save` (decision 0099): such a file can switch them off, but its `true` is ignored, so it can't take them out of the teacher's hands. Its `progress.save=false` stops saving and deletes nothing, so nobody can wipe a class's places by making a file.
- On macOS, `/Library/Application Support` is writable only by administrators, so the file is trusted. Managed configuration is always trusted.
- A broken file that isn't trusted is still unreadable (3.5). A learner can turn the Prompter off on a device by making a bad file, which they could do anyway by not using it.

### 3.7 When it is read

Once at start-up. The transport reads it again before each Prompter request (WP15.2), so an exam lock applied while the app is open holds at the next request. A change to anything else takes effect at the next start.

### 3.8 What the studio is told

The policy in force reaches the studio through the host interface as one object, read through a single command, `policy_in_force`, which takes no arguments. It says what the policy *is*, never how to change it: no Tauri command writes the policy. The shape is the `PolicyInForce` type in `packages/host`, and one shared fixture is tested from both sides (section 5).

```json
{
  "source": "file",
  "trusted": true,
  "diagnostic": null,
  "set": ["prompter.planOnly", "prompter.dailyCap", "editor.locked"],
  "prompter": {
    "level": "planOnly",
    "voiceInput": true,
    "dailyCap": 20,
    "capAction": "explainOnly"
  },
  "storyboard": { "allowImportedWithoutStoryboard": false },
  "editor": { "default": "blocks", "locked": true },
  "study": { "enabled": false },
  "speech": { "dictation": true },
  "backstage": { "import": "teacher", "search": true },
  "pictures": { "add": true },
  "progress": { "save": true, "clear": false },
  "update": { "channel": "stable", "pin": null, "automatic": null }
}
```

- `source` is `none`, `file`, `managed`, or `unreadable`. The browser version uses `none` and level `off`.
- `set` lists the keys the school set, so the studio shows those controls disabled with "Turned off by your school" (wording from StoryStage 1 spec 02 §4; S5 owns the screens). Anything not in `set` is the teacher's to change.
- `diagnostic` is the line from 3.5, or `null`. It holds no file contents, because the webview shows it.
- `dailyCap` is `null` when there is no limit.
- `progress.clear` is `true` only when the school's own policy was read and plainly says `progress.save=false`. The host then deletes every saved place as the app starts (6.8).

### 3.9 What people are told (S1 agreed to the card, 29 Dec 2026; the details are S8’s; built by S5, 29 Dec)

The studio reads what it needs from `PolicyInForce` as it is (`settingsFrom.ts`).

**A card in Settings,** first in Class set-up, shows when `diagnostic` isn't `null` or `trusted` is `false`. With no policy it never shows.

| `source` | `trusted` | What the card says (D's words) |
|---|---|---|
| `unreadable` | always `false` | **"This device’s settings for StoryStage can’t be read"** "None of them are in use. To be safe, the Prompter, Talk to type, importing models and some other things are off." |
| `file` | `false` | **"An administrator didn’t make the settings file on this device"** "StoryStage uses it only to turn things off or limit them, and ignores the rest." |
| `file` or `managed` | `true` | **"Some of your school’s settings aren’t in use"** "StoryStage doesn’t know their names. Check how they’re spelt. The school’s other settings are in use." |

After all three: "Your films are fine. A teacher or the IT team can put this right. Afterwards, close StoryStage and open it again."

- **It says "the school" only in the last row.** A learner may have made the file in the second. An unreadable one is never trusted, whoever made it, so nobody can tell.
- **Pupils see Settings too,** so the card says that their films are fine, and who can put it right.
- **For the IT team:** under "What’s wrong", the `diagnostic` line, if there is one, with its line number. Under "Settings in use", the names in `set`, or "None". Managed configuration has no lines, so there the list is how a misspelt name is found.

**Everywhere else, a line names the school only when `trusted` is `true`.** Otherwise it points to Settings, as a teacher meets "The Prompter is switched off" long before they open Settings (D's words):

- "The Prompter is off on this device. Settings says why, under Class set-up."
- "You can’t import models on this device. Settings says why, under Class set-up. Models already in the class stay."
- "Updates are off on this device. Settings says why, under Class set-up."
- The code editor's menu, when the policy is unreadable, as `editor.locked` has gone to `false`: "This device’s settings can’t be read, so you can use either editor. Settings says more, under Class set-up."
- The code editor's menu, when it's locked by a file that isn't the school's: "Set to Blocks on this device. Settings says why, under Class set-up." (S5's words, and D agreed; or Tiles, or Text.)

**The report in Report a problem** calls the list "Settings in use", not "The school set", for a file that isn't the school's.

**Known, and left for this release (S1 and S8, 29 Dec):** the Prompter reads the settings again before each request. If a file that no administrator made turns it off while StoryStage is open, the Prompter's panel, and the message when somebody adds a key, name the school until StoryStage is opened again. Only the wording is wrong.

Talk to type has no line today where it's off: its card in Settings and the mics just aren't there. The card above names it.

A slip in a name outside `prompter.` or `progress.` stays ignored (3.5). This card is what makes that safe enough.

## 4. Updates and channels

Desktop only (WP15.7). The iPad and Android apps are updated by the stores and the school's device management, and they ignore `update.channel` and `update.pin`. Managed Play tracks and App Store phased release are set up in WP15b.

### 4.1 What the app does

**Nobody gets an update without being asked** (the owner, 26 Dec 2026; workplan 15.10), unless they or their school chose **Update automatically**, or their school holds a version. The screens are in 4.8.

1. **It looks.** At start-up the app reads one static file from the update host (4.2): at most once a day, and also at the first start after its version changes, while it knows its own version was withdrawn, while a downloaded update is waiting, or if the policy now names another file. At any other start it shows again what the last look found, which it keeps on the device, and asks nobody. It looks with Update automatically off too, and then only looks. **Check for updates** looks at once, whenever the last look was. Nothing identifying the device or the learner is sent: a request names the file and nothing else, not even the app. GitHub sends each one on to its file store, which is also told the GitHub address it came from. The host sees an IP address, as any web host does.
2. **It decides,** with the table in 4.3, whoever asked. The buttons get the same answer as the daily look, so they can never offer an older build in any other case. If a newer build exists that the rollout hasn't brought to this device, it says so, and never "up to date".
3. **It downloads,** when someone chooses Download, or by itself with Update automatically on. The build goes to disk rather than memory, for the low-end devices, as an update is more than 600 MB. The app fetches it itself, as Tauri's updater downloads into memory, and stops at 2 GB, GitHub's limit for one file. It uses only `https` addresses, redirects included. Before it starts, it checks for room for the download and the copy the installer makes, and says how much is needed if there isn't enough. A download that nobody asked for waits while Windows says the connection is paid for by the amount; one that someone chose doesn't. **Cancel** stops it and deletes it. A stopped download starts again from the beginning.
4. **It installs,** after checking the signature (4.5): at once for **Close and update now**, which opens the app again afterwards, or when the app is next closed, for **Update when I close** or Update automatically, and then the app stays closed. The updater makes that check, on a file that nothing else can write to meanwhile, and reads it from disk as it goes. The app checks too that it's the setup .exe, as a changed manifest could name our .msi. Only one install is ever under way: if the window is closed during Close and update now, the app waits for it. The window stays up until the installer has started, so if Windows refuses it, the app is still there to say so. **A finished download is kept** if the app closes without installing it, so nobody downloads it twice. At the next start, once the look has shown that it's still the right build and its size and SHA-256 are still right, it's `ready` again. Any other leftover is removed: a part-finished download, a build that's no longer the right one, and the copy the installer left in the temporary folder. Only a copy of the app that's open alone removes any of these, as another's download may be under way. If updates are turned off later, a finished download goes too. **Nothing installs when Windows shuts down, restarts or signs out:** Windows could end the installer half-way, or wait for it. The update is kept, with the choice to install it on closing, for the next ordinary close.

**The film comes first.** The studio saves the film and asks for the install only if that worked. The native layer refuses (`busy`) while it is writing a film, a copy or an export, or has a Collect that hasn't ended. Once an install begins, no file can start being written (also `busy`), unless the installer doesn't start after all. An install when the app closes waits for the same save as any close.

**An install that doesn't finish.** The app has to end before the installer can replace it, so it can't see how the install went. It writes down the version it is trying. If the next start is still the old version, it says the update didn't finish, and everything still works. After two tries at one version it stops trying by itself; the person still can. A download that fails its signature check counts as a try, so a bad build isn't fetched again at every start.

**Two copies open at once.** The installer would end the other copy with its film unsaved. So nothing installs until this is the only copy open: Close and update now says so (`other_copy`), and otherwise the last copy to close installs. A copy opened as another installs closes itself again, as the installer would end it without asking. It knows from what the other wrote down before it began, with either the other still open (it waits for that for up to 20 seconds) or the installer still running. Each copy shares a lock on one small file in the app's local data. To ask whether it's alone, a copy lets go of its share for a moment, so a second file, the gate, lets only one copy ask at a time, and none is ever left without its share. This covers one Windows account's copies, which is what one install of the setup .exe covers too.

**Who looks after updates.** `update.channel=off` stops the check and the buttons. So does an unreadable policy. It stands down, and never asks for an administrator's password, if the current user can't write to the folder the app is installed in: on a shared school computer installed per machine, the school's deployment tools own updates. **A copy installed with the .msi never looks at all,** even for an administrator who could write there. The app decides that from how it was installed. A school that holds a version with `update.pin` gets that version by itself, with no buttons.

**A school that names a channel** (`stable` or `pilot`) is looking after updates, so Update automatically is on and locked there unless its policy says `update.automatic=false`. Otherwise fixes would wait for someone to press a button on every device. With no policy, the choice is the person's, and off until they turn it on.

### 4.2 The update host

Update files are static, so there is no StoryStage server (rule 2). They are hosted on GitHub Releases on `storystage/storystage2` (decision 0047), because publishing and rollback then run from CI. Decision 0046 uploads the website by hand through a file manager, which can't support a timed rollback. GitHub is a host that sees update checks, so the DPIA (WP17.3) names it.

| Purpose | File |
|---|---|
| The latest build on a channel | `https://github.com/storystage/storystage2/releases/download/channel-<channel>/latest.json` |
| One exact build, for `update.pin` | `https://github.com/storystage/storystage2/releases/download/v<version>/latest.json` |

Each build's release keeps its own `latest.json` for ever. `channel-stable` and `channel-pilot` are releases that hold only a `latest.json`, and moving a channel means replacing that one file.

### 4.3 Which build a device should be on

The manifest is Tauri's updater format, plus four fields of our own, which the updater ignores. The decision below reads the first two:

- `rollout`: 0 to 100, the percentage of devices offered this build. No field means 100.
- `withdrawn`: a list of versions pulled from the channel.
- `withdrawnReasons`: for each of those, why, in a sentence or two for the person using it.
- `bytes`: the download's size for each platform.

Tauri's own `notes` holds what's new, also in a few plain sentences.

Each install picks a random `bucket` from 0 to 99 the first time it runs. It is kept in the app's local data and never sent anywhere.

| Case | Move? |
|---|---|
| `update.channel=off`, or the policy is unreadable, or the app can't write to its folder | No check at all |
| `update.pin` is set | Read that version's file. Move if it differs from the installed version, up or down: the school asked for exactly that build |
| The manifest's version is newer | Move if `bucket < rollout`, or if the installed version is in `withdrawn` and `rollout` isn't 0, so nobody waits on a version known to be bad |
| The manifest's version is older, and the installed version is in `withdrawn` | Move: this is a rollback, and `rollout` doesn't apply |
| Anything else, including older and not withdrawn | No |

A rollback is therefore one change to one file: point the channel's `latest.json` at the last good build and list the bad version in `withdrawn`. No rebuild is needed. But an older build opens a film in a newer format only to read it, or can't open it at all. So where the format has changed since, put out a fixed newer build instead. If going back can't wait, the reason says that some films can't be opened or changed until then.

**What a channel has withdrawn stays withdrawn** when a newer build moves into it: the `Release` and `Channel` workflows carry the list and its reasons over, and stop if they can't read it, or if the build going in is on it. `WITHDRAW` takes versions as numbers only, like `1.4.3`. A `rollout` of 0 holds a build back from everyone, those on a withdrawn version included. **After a rollback, promote the next build at 100%** all the same, so that people who went back to the older build aren't kept waiting for the one that mends it.

**The words people read** (D's; the `Release` and `Channel` workflows ask for them, in at most 600 characters, on one line, with no links or tags). For what's new, a few short sentences. For a withdrawn version, the app says "There's a problem with the version of StoryStage on this device." before the reason and "Use version 1.2.0 instead." after it, so the reason doesn't repeat them:

1. What goes wrong, and when: "Films with music can lose it when you export them."
2. What to do: "After you update, check the films you exported this week and export them again."
3. Only if the replacement can't open or change newer films: "Some films you've made or changed in this version can't be opened or changed until a fixed version comes, so keep them."

Never "your films are safe" unless that was checked, and no date for a fix. D writes the real one from the facts.

**What a person sees of it.** Where nobody else looks after updates, a withdrawn version is offered its replacement like any update, but with a stronger notice that says why. Not now still works, and it asks again at the next start (the owner, 26 Dec). With Update automatically on, it installs at the next close. A held version stays held: the pin wins, and Settings shows the reason so that the teacher can act. For that, a held device reads its channel's file too.

### 4.4 Channels and staged rollout

Every build goes to `pilot` first, at the rollout the release workflow is given. Promotion to `stable` copies the manifest to `channel-stable`, starting at a low `rollout` and raising it in steps by re-publishing the same manifest. Pilot schools choose `update.channel=pilot`.

A school holds a version through a term with `update.pin`. That is the only way to hold one: a pinned device installs only that version, on any channel.

**Before anything is public,** `channel-stable` must have a manifest. A copy with no policy reads it, so without one Check for updates fails for everybody. The `Release` workflow moves only the pilot channel, so the first public build is promoted to `stable` before the website links to it, and the check is tried on that build.

**Each public build has its own version number,** on whichever platform it comes out. Two different builds never share one.

### 4.5 Signing

Update files are signed with an updater key (Tauri's minisign format), separate from the Windows and Apple code-signing certificates (WP15.4). The public key is built into the app, and a build with none switches updates off. The release stops if an update is signed with any other key, which every app would refuse. The private key lives in a GitHub Actions secret in a `release` environment, used only by the release workflow. It can't be rotated without reinstalling every copy of the app, so the owner keeps an offline copy.

The manifest itself isn't signed, only the builds it points to. Someone who took over the host could offer an older signed build but not a tampered one. They couldn't pass it off as a newer version: each signature also covers the build's version, and the app refuses an update if that differs from the version the manifest gives, or is missing (`requireSignedVersion`). They could also put back an old manifest, so that devices are told they're up to date. They could also change the words in `notes` and `withdrawnReasons`, so the native layer cuts each to 600 characters and drops control and text-direction characters, and the studio shows them as plain text, never as links or formatting (threat U8). The release stops if a signature has the wrong version. A rollback still works, as its manifest gives the older version. The threat model (WP0.9) records what is left.

**Windows code signing** (WP15.4, decision 0085). The release workflow signs the Windows app with Azure Artifact Signing, in Sensonido Limited's name. Tauri runs the sign command on every file it makes: the app's .exe, the NSIS installer's plugins and uninstaller, the installer, and the MSI. Each signature is SHA-256 with Microsoft's timestamp, because Artifact Signing's certificates last three days. The update signature is made after the code signature, over the signed installer.

- **No stored secret.** The workflow signs in to Azure with GitHub's short-lived token, through a federated credential that trusts only the `release` environment. That identity holds only the Artifact Signing Certificate Profile Signer role, on the one certificate profile.
- **Pinned tools.** SignTool and Artifact Signing's client come from NuGet, pinned by size and SHA-256 in `apps/desktop/src-tauri/signing-tools.json`.
- **Checked after the build.** The NSIS installer is installed and the MSI unpacked on the runner. Every .exe and .dll in them must be validly signed by "Sensonido Limited", with a timestamp. Pull requests run the same sign command and check with a throwaway certificate, so a file left unsigned fails before a release.
- **Two Windows downloads** (the owner's choice of 4 Dec). Each release publishes the setup .exe, which installs for one user with no administrator, and the MSI, which installs for every user in Program Files and is what device management such as Intune expects. The manifest gives each its own entry (`windows-x86_64-nsis`, `windows-x86_64-msi`; Tauri's updater looks for its installer's entry first), so an MSI install is never offered the per-user .exe. A learner can't write to Program Files, so an MSI install stands down (4.1) and the school's tools push new versions.
- **Which folder the .msi goes in** (WP15.13; `windows/main.wxs`, our copy of Tauri's template). The first of these that there is: the folder named on the command line (`INSTALLDIR=`); the one an earlier .msi wrote down for the whole computer (HKLM); the one it wrote down for whoever installed it (HKCU: all that 0.1.2 and older did); Program Files. In the installer's own window that folder is only offered, and the one the person picks is used; `INSTALLDIR` is marked secure so that Windows Installer keeps it for someone who isn't an administrator. It never takes the folder of a person's own copy, from the setup .exe. 0.1.1 and 0.1.2 did, so that removing either copy removed both. Where that has already happened, an update put on by hand leaves the folder once the person's own copy has gone. Until then it stays, because moving out would take the files they share. An update from a management tool can't see that note, so it goes to Program Files, and the person's own copy needs its setup .exe run again. It also can't see a folder that 0.1.2 or older was told to use, so the first update after those names it again. The .msi never writes down for the whole computer a folder inside someone's AppData, which nobody else can open. Films are never in either folder.
- **Unsigned only by choice.** Without the Azure settings, the release stops. It builds Windows unsigned only if "unsigned" is ticked, which 0085 allows on 18 Dec only while Microsoft's check of the company isn't done.

**Store builds** (WP15.5). The `Store` workflow, run by hand in the same `release` environment and with no Rust build cache, makes the Android and iPad builds the stores take. The stores update these apps, so channels and pins don't apply (section 4).

- **Android.** The release app bundle is signed with Play's upload key; Play App Signing keeps the key that signs what devices install. `android-signing.mjs` has the generated Gradle script read the keystore's path, alias and passwords from the environment, so no password is written to disk, and the keystore is decoded from a secret only for the build. `android-upload-check.sh` then needs every entry verified and the bundle's one signer to be the certificate whose SHA-256 the environment names. The bundle is kept as an artifact for Play, whose first upload is by hand. Pull requests sign with a throwaway key and run the same check.
- **Google Play's Automatic protection stays on** (the owner, 26 Dec 2026). Google adds its own code, the installer check, to the copy it delivers: if the app didn't come from Google Play, the person is asked to get it there. Our own build doesn't hold that code, so CI never sees it. Google's pages don't say what the check sends, or how it treats managed Google Play, so Google is being asked. Until it answers, nobody but the owner tests the app, and nothing we publish says what the check does or doesn't send. The setting is in Play Console, under Protected with Play.
- **No emoji font from Google Play services.** AndroidX's `emoji2`, which appcompat brings in, asks Play services for a font as the app opens. Android then ties the app to them, and closes it without a word whenever they restart, as they do to update themselves: a learner would lose any change made since the last save. `android-manifest.mjs` takes out that one start-up entry. The webview draws its own emoji, so the studio's text doesn't change. Google Play services are still asked for a few fonts each time the app opens, most likely by Android's web view, which does so for any app; we know of no setting that stops it (seen with WebView 113, 28 Dec 2026). So a restart in the app's first seconds can still close it.
- **iPad.** Built with `--export-method app-store-connect`, signed with an Apple Distribution certificate and an App Store Connect profile, with Xcode 26 and the iPadOS 26 SDK, then uploaded with an App Store Connect API key that has the Developer role only. The key's file exists only during the upload.
- **Build numbers.** Both stores need a new build number for every upload, and Tauri takes both from the version, so the version is raised before each store release.
- **Missing settings stop the job.** Each platform's job checks its settings first and names any that are missing.

### 4.6 The version in About

The host interface gives the studio the installed version and the channel in force, and About shows them. On a pinned device it also says the version is held by the school.

### 4.7 The rollback drill

WP15's done-when. On the pilot channel:

1. Publish a good build with the `Release` workflow, and let a test install take it.
2. Publish a build marked broken the same way, and let the test install take it.
3. Run the `Channel` workflow with `rollback`, the good version, and the broken version to withdraw.
4. Start the test install, close it, and confirm that the next start is the good build.

The time from step 3 to step 4 is recorded in `docs/lanes.md`.

### 4.8 Updates people choose

Desktop only, and only where nobody else looks after updates (4.1). The studio gets it as `HostInterface.updates` (`packages/host/src/updates.ts`). It is `null` in the browser version, the iPad and Android apps, a build with no update key, and an app whose native layer has no such commands. Then Settings shows the version only.

**What the owner chose** (26 Dec 2026):

| Where | What it shows |
|---|---|
| Settings, Checks & updates | The version, **Check for updates**, when it last looked, and **Update automatically** |
| A small notice on My films, never while someone is working on a film | The new version, its size and what's new, with **Download** and **Not now**; then progress and **Cancel**; then **Close and update now** and **Update when I close** |
| A device with a class list | No notice where pupils see it: My films there is always a pupil's. Only in Settings, under Checks & updates, and a withdrawn version's notice too |
| A withdrawn version | A stronger notice that says why (4.3) |
| Managed by the school, or installed with the .msi | The version, who looks after updates, and no buttons |

**When the notice is due:** an update is there to choose, a download someone asked for is under way or ready, or a download or an install failed. A look that failed is silent, as nobody asked for it, and Settings says so. What Update automatically does by itself is silent too. The notice waits for an open dialog. On a device with no films yet, or with a film left open for days, nobody sees My films, so Settings always says the same.

**Not now** hides the notice for a week, or until a newer version than that one. For a withdrawn version it hides it until the next start. Settings still offers the update.

**Turning Update automatically on** while an update is there to choose starts its download at once.

**The commands** take no version, address or file, so the studio can only ask for *the* update:

| Command | Does |
|---|---|
| `update_watch` | Gives the state, then each new one on a channel |
| `update_check` | Looks now |
| `update_download`, `update_cancel` | Starts and stops the download |
| `update_not_now` | Hides the notice |
| `update_install_now` | Closes, installs and opens again. Refused with nothing ready, while a file is being written, or with another copy open |
| `update_install_on_close` | Update when I close, on or off. The app stays closed afterwards |
| `update_automatic` | Update automatically, on or off. Refused where the school chose. Kept by the native layer, because the first look comes before the studio has loaded |

**The errors,** one code per cause: `offline`, `no_space`, `check_failed`, `install_failed`, `busy`, `other_copy`, `internal`. The app works as before after each one. A look that fails is `offline`, whatever answered instead, and leaves an update that was already available or ready as it was. `check_failed` is only for a download.

**Done when** a signed copy has updated itself to a newer signed build for real, once from the notice and once on closing.

### 4.9 Files a newer version no longer has

The Windows setup .exe writes over the files of the version before. It never removes one that the new version dropped or renamed, and its remover knows only its own version's files. So a dropped file would stay on the computer for good, even once StoryStage is removed. That matters most for a model taken out because we may no longer share it. The .msi removes the old version's files first.

**No public version has dropped one:** 0.1.1, 0.1.2 and 0.1.4 only added files (30 Dec 2026). **So for now there's only a check** (`scripts/dropped-files.mjs`; S1, 30 Dec). It compares the Backstage with that of every public version, which are the repository's `v…` tags, and the speech files with the list in `apps/desktop/public-files.json`.

- **A file is missing:** CI and the release stop, and say what to do. Put it back, or add its name to `dropped` in that list.
- **A name is on `dropped`:** the release stops, until the installer can delete it. Once it can, the names stay on the list for good, as somebody may update straight from 0.1.1 years later.

**The deleting comes soon after the bigger release,** and before anything is dropped, so that nobody has to write it on the day a model must go. The full installer, and the remover, delete exactly the files on `dropped`, all under `backstage\` and `speech\`, and then the folders that are left empty. Never a whole folder, a name with `..` or a full path, or anything through a link out of the install folder. A person's own file put there stays.

### 4.10 Small updates

For the setup .exe on Windows (15.11; S1 agreed the design, 30 Dec 2026). Nearly all of its 616 MB installer is the Backstage and the speech files, the **kept files**, which most updates don't change. A small update leaves them out, and is about 17 MB. The .msi and the Mac always get the full one.

**The kept files** are everything under `backstage\` and `speech\` in the install folder. Each build has a list of them, with each one's size, and the **kept number**: one SHA-256 over every path, size and SHA-256, in order of path. `scripts/kept-files.mjs` writes both just before the build. The list and the number are built into the app; a build made without them takes full updates only. The full installer also leaves the number in `kept-files.txt`, beside the app. The small one only reads it, so it always tells what the last full one left.

**In the manifest,** a build that has a small installer says so inside its `windows-x86_64-nsis` entry. Tauri's updater, and versions before this one, ignore it:

| Field of `small` | What it is |
|---|---|
| `url`, `signature`, `bytes` | As for the full one. The signature carries the version too (4.5) |
| `kept` | The kept number it needs |

**What decides whether to update doesn't change** (4.3): `rollout`, `withdrawn`, a held version and the buttons are about the build, whichever installer brings it. Only then does the app choose. It takes the small one if all of these are true, and otherwise the full one:

1. The build is newer than the installed one. Going back always takes the full one.
2. `kept` is the app's own kept number. So it doesn't matter how many versions were skipped.
3. Every kept file is there, at its right size. This reads sizes only. A damaged file of the right size is no worse than before the update.
4. No small update to that version has failed here: the installer didn't finish, or the download failed its signature check. This is kept in `updates.json`, with the version. A full update to that version, once installed, clears it, and so does any other version.

The size people see is the one they will download, so it differs between computers.

**The small installer** is made from the same program as the full one, in the same release job, by running Tauri's bundler again with our copy of its template (`windows/small.nsi`). It lists every kept file for the remover, but doesn't hold them. It has three checks of its own, which its signature covers, while the manifest isn't signed. It goes on only if all three are true, and otherwise stops with nothing changed:

- it was started as an update. Somebody who runs it by hand would get StoryStage without its Backstage, so a box tells them, in D's words below;
- `kept-files.txt` in the install folder holds the number it was built for;
- the installed version is not newer than its own. The full installer does allow that, because a rollback needs it (4.3), so a changed manifest can still offer an older full build, as 4.5 says.

**Its box,** titled "StoryStage update", for somebody who runs it by hand:

> This file only updates a StoryStage that’s already installed, and it can’t be used by itself. Nothing on this computer has changed.
>
> To install StoryStage, go to storystage.org/download
>
> If you already have StoryStage, open it, go to Settings and choose Check for updates. In newer versions, it’s under Checks & updates.

**If the small installer stops, or doesn't finish,** the app has already closed itself. So that StoryStage doesn't vanish in the middle of a lesson:

- **It opens again by itself** after Close and update now: still the old version, with the films as they were. The installer opens it, both when a check stops it and when copying a file fails. It shows no message of its own, as Tauri's template would for an older version.
- **It tells the app that it stopped,** with `--update-stopped`. Otherwise the app would close itself again: one that starts while an installer is running stands aside for it. With that word it waits up to 10 seconds for the installer to end, and stands aside only if it's still running then. The app that opens is the old one, so the version before the first small update must have this already. `now.update.ts` tries it, with another program in the installer's place.
- **The app says that the update didn't finish,** and offers it again on My films and in Settings. It's the full one now, with its size.
- **Try again gives the size,** as it may be a much bigger download than the first. After a small one that failed, its signature check included, it says why: "This time StoryStage will download everything again, so it’s bigger."
- **It downloads nothing without being asked,** unless Update automatically is on. Then it tries once more by itself, as it does today after any failed update, and that's the full download.
- **If the installer is ended from outside,** or the computer loses power, nothing opens the app, as today with a full one. After Update when I close it stays closed too. In both, it says so when it's next opened.

**On GitHub's release page** its name begins `update-only`, so that nobody takes it for the download, and the page says which file to choose. No page of ours links to it.

**The release stops if** the program in the two installers differs, or in a signed build differs in anything but its code signature, which carries the time; the small one holds a kept file, or its remover's list differs from the full one's; or a file in it isn't signed (4.5).

**A dropped file** (4.9) changes the kept number, so the version that drops one is always a full update.

**Tried on GitHub's Windows computers** (30 Dec 2026, with throwaway builds of the real app, unsigned, before any of this was built into the app):

| | Full | Small |
|---|---|---|
| Size | 616.8 MB | 16.5 MB |
| Kept files inside it | 12,901 | None |
| Time to make, on top of the build | | 21 s |
| Time to install | 65 s | 2 s |

- The program was the same in both, byte for byte. Tauri writes the kind of installer into it, and puts it back afterwards.
- A small one over the full one left as many files as before, 12,904. A kept file changed by hand stayed as it was.
- An older small one over a newer one stopped, with nothing changed. So did one run by hand, one with nothing installed, and one for another Backstage.
- Removed after a small update, nothing was left but the film.

**Done when** the update test (`update-test.yml`) covers a small update; a full one after it; a skipped version; a small one that stops, with the old version open again by itself, the film whole, the full one offered with its size, and nothing downloaded until it's pressed; that full one installed; a changed `kept`; and the app removed after a small update, with nothing left but the films.

## 5. Speech models

Speech input (spec 06 section 1) runs whisper in a worker in the webview. The worker gets its model from the native layer, already checked. The webview never fetches it and the content security policy gains no remote host (threat W4). Tauri apps only: the browser version has no speech input.

### 5.1 The models

`apps/desktop/src-tauri/speech-models.json` pins each one. Nothing else may be loaded.

| Name | File | Bytes | SHA-256 | Where it comes from |
|---|---|---|---|---|
| `tiny.en-q5_1` | `ggml-tiny.en-q5_1.bin` | 32,166,155 | `c77c5766f1cef09b6b7d47f21b546cbddd4157886b3b5d6d4f709e91e66c7c2b` | Bundled in the app (decision 0057) |
| `tiny.en` | `ggml-tiny.en.bin` | 77,704,715 | `921e4cf8686fdd993dcd081a5da5b6c365bfde1162e72b08d75ac75289920b1f` | Downloaded on request, into the app's data folder |

The byte counts are the files' sizes, checked by the build. A pin that doesn't match the bytes stops the build.

### 5.2 Bundled

Before each build, `apps/desktop/scripts/fetch-models.mjs` fetches the bundled model from whisper.cpp's model repository (`huggingface.co/ggerganov/whisper.cpp`). It checks the file against the pin, and fails the build if it doesn't match, so a changed upstream file never reaches the app. The model goes into the app's resources (`bundle.resources`). It isn't kept in the repository.

On Windows, macOS and iPad the native layer reads it from the resource folder. On Android, resources live inside the app's package, so it reads them in place through Android's AssetManager, from Rust only (`src/android_assets.rs`). It doesn't use the file system plugin for them, because that plugin copies each file it reads into the app's cache and never removes it. The same reader finds a file whether it's in the base module or an install-time asset pack (workplan 15.8). On start, the app removes the copies earlier builds left in `cache/_assets/backstage/` and `cache/_assets/speech/`, and nothing else. The webview can't reach the reader.

### 5.3 Downloaded

The optional model is published as a file on a GitHub release, `speech-models-v1`, by the `Speech models` workflow, which checks its pin first (decision 0061). Decision 0047 already names GitHub Releases as the host for static files, so this adds no new third party.

- Only after the learner agrees in Settings (spec 06 section 1.4). Nothing downloads at start-up.
- Over HTTPS, to a temporary file in the app's data folder, never into memory whole.
- It stops once more bytes arrive than the pin allows, or a different `Content-Length` is announced.
- The file is kept only if its SHA-256 matches: renamed into place if so, deleted if not.
- **Cancel** stops the download and deletes the temporary file.

### 5.4 Loading

Every load reads the file and checks its SHA-256 against the pin again, then hands over the bytes. A file that fails the check is deleted if it was downloaded, and refused if it's the bundled one. So a model changed on disk is never used, and a downloaded one can be fetched again.

### 5.5 What the studio can do

Through the host interface (`HostInterface.speech`, `null` in the browser version):

| Command | Takes | Returns |
|---|---|---|
| `speech_models` | Nothing | Each model's name, bytes, whether it's bundled, and whether it's ready |
| `speech_model_load` | `{ name }` | The checked bytes, as a raw reply rather than JSON |
| `speech_model_download` | `{ name, channel }` | Progress on the channel (`received`, `total`), then `end` or one error |
| `speech_model_cancel` | `{ name }` | Nothing |
| `speech_model_remove` | `{ name }` | Nothing. The bundled model can't be removed |

A name that isn't pinned is refused. So is any command, apart from `speech_models`, when `speech.dictation` is false (decision 0060). Dictation doesn't depend on the Prompter, so the Prompter's level doesn't matter here; `prompter.voiceInput` only decides whether the Prompter's Hold to talk is shown (spec 06 section 1.1).

| Error | When | Spec 06's message (1.10) |
|---|---|---|
| `refused_by_policy` | `speech.dictation` is false | No mic is shown |
| `not_downloaded` | Loading a model that isn't there | The consent step |
| `check_failed` | The SHA-256 or size didn't match | "The download didn't arrive whole. Try again." |
| `offline` | No connection, or the download stopped | "The download didn't arrive whole. Try again." |
| `no_space` | The data folder is full | "Voice input stopped working. You can still type." |
| `cancelled` | Cancel was pressed | Nothing |
| `internal` | Anything else | "Voice input stopped working. You can still type." |

### 5.6 Cross-origin isolation

whisper's threads need `crossOriginIsolated` (spec 06 section 1.1). The Tauri apps send `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp` on every response (`app.security.headers` in `tauri.conf.json`). Everything the studio loads is its own, so nothing breaks under `require-corp`.

## 6. Pupil folders on the device

Decision 0065. The contract is `ClassFolders` and `PupilFolder` in `packages/host/src/files.ts`, reached through the host interface as `HostInterface.classes`. Every implementation passes `describeClassFoldersContract`.

### 6.1 One set of rules, over a small store

The rules are written once, in `storedClassFolders` in `packages/host`: backups, the original, the bin and keys. They run over a **file store** that each host provides:

| Host | Store | Where |
|---|---|---|
| Tauri apps | The native layer, through a few commands confined to one folder (6.4) | `<local app data>/classes/`, inside the device user's own data |
| Browser version | The Origin Private File System | The site's own storage, on `app.storystage.org` only (0046) |
| Tests | Memory | |

A store does five things, on paths made of **safe parts**: `read`, an atomic `write`, `remove` (a file or a folder), `list` and `move`. A safe part is 1 to 64 characters from `a-z`, `0-9`, `.`, `_` and `-`, starting with a letter or digit. It never ends in a dot, which Windows drops, and is never one of Windows' device names (`con`, `prn`, `aux`, `nul`, `com1` to `com9`, `lpt1` to `lpt9`, with or without an extension). Every path is checked against that before a store touches anything, so no path can leave the store's folder (threat F1).

**In the browser version, the store asks the browser to keep its files** (`navigator.storage.persist()`), once, the first time it's used: otherwise Chromium and Firefox may clear them under storage pressure, and Safari after a time unused. A refusal or a missing API is fine and shows nothing then; `HostInterface.storagePersistent()` gives the answer, so Settings can say "This browser may clear your films if space runs low", and Save a copy is the way to keep them (07-ux §9.2). Firefox may ask the person; Chromium decides by itself. The Tauri apps' answer is always `true`.

**Android copies none of it off the device.** By default, Android backs an app's data up to the person's Google account, and carries it to a new device. That would take the class list, the films and the webview's own storage, though the privacy notice says that they stay on the device. So `android-manifest.mjs` turns backup off, and adds rules that leave everything out, as backup being off doesn't stop a move to a new device from Android 12. Android's guide says that some makers' devices may still copy an app when moving to a new one. **The cost:** a lost tablet's films can't come back from Google, so Save a copy is the way to keep them. The iPad's own backup is still to settle.

The Tauri apps use the native store, not the browser's. WebKit deletes script-written storage in Safari after a period without use (the board review's OPS4), and whether that ever reaches an app's own webview on iPad isn't something pupils' work should depend on. The rule for safe parts is the same on both sides: `apps/desktop/src-tauri/classes/fixtures/parts.json` is tested from each.

### 6.2 What's on disk

```
class.json                                    the class list: { "version": 1, "pupils": [...] }
pupils/<pupil id>/<key>/meta.json             { "layout": 2, "name", "current", "backups": [...], "original" }
pupils/<pupil id>/<key>/v-<time>-<random>.storystage  the current version, and each backup
pupils/<pupil id>/<key>/sound-<32 hex>.<type>  each sound kept once, which versions use (spec 03 1.4.1)
pupils/<pupil id>/<key>/progress.json          where somebody had got to in playing it (6.8)
pupils/<pupil id>/<key>/original.storystage    the untouched original of a migrated production
bin/<pupil id>/<key>/...                       the same, with "binnedAt" in meta.json
binned-pupils.json                             removed pupils: [{ "pupil", "binnedAt" }], newest first
study/...                                      the study's own files (spec 14 section 6.7), written by packages/study only
```

**The device's own folder** is `pupils/device/`, for a device with no class list, at home or in a club (`ClassFolders.openDevice`, 07-ux section 9.1). No class pupil has the id `device`, as theirs are random. It's outside the class list, so `folder(id)` and Collect never reach it, and the Prompter counts against the device while it's open. A film removed there goes to the bin as `pupil: "device"`, and can be restored. While the class list has pupils, `openDevice` is `invalid`, so a pupil on a class device can't keep work where Collect never reaches it, or use the Prompter outside their own count (S4's review of #248). In the class Backstage, the person at home imports as `'class'`: they are their own teacher. If names are added later, on a home device for example, the films already in `pupils/device/` stay there, safe and outside every pupil's folder; `deviceFilms()` lists them without opening the device's folder, and `moveDeviceFilms(to)` moves them, with their backups and originals, into a pupil's folder (07-ux §9.4: **Move to…** in Pupils and folders). So nothing is stranded, and the device's folder is never opened beside a class list.

**Removing a pupil can be undone** until the bin is emptied. `removePupil` keeps their record in `binned-pupils.json` before changing the class list, `restorePupil(id)` puts them back with the same id, name and picture, and then `restore(id, key)` brings back each film. The record sits beside the bin, not in it, because a store lists the bin's folders. `emptyBin` clears both.

**A film that can't be read is kept until the bin is emptied.** `list()` and `bin()` leave it out, but nothing else deletes it. It has a `meta.json` with something in it that can't be read, or one that can't be read just now, as when another program holds it; or its `meta.json` is empty or missing and it has two versions or more, or an original, which only a film that had a record can have. Otherwise that's a first save that never finished. A film that can't be read goes to the bin with its pupil, comes back with them, and moves with the device's other films. `removePupil` moves these first: if one won't move, or anything after it fails, they stay in the pupil's folder and the pupil stays in the class. `emptyBin` deletes them with everything else there, because emptying the bin is the teacher's word that it should go. It deletes each film's `meta.json` last, so if another program holds a file, `emptyBin` fails and the film is still in the list.

**These films can be counted** (issue 1496, S1 and S5, 27 Dec 2026), so no box tells a teacher there are none. `PupilFolder.unread()` gives those in a pupil's folder or the device's, and `ClassFolders.unreadInBin()` those in the bin, each with its versions' times, taken from their files' names. Each has a state:

| State | What it means | What a box should say |
|---|---|---|
| `damaged` | Its record can't be read | StoryStage can't open it |
| `held` | It, or its folder, can't be read just now | It's probably fine: close other programs and try again |
| `newer` | Its layout is after this build's, in a shape this build can't list | It isn't damaged: it should open once StoryStage is updated |

- **Never "none" by mistake.** One film that can't be looked at is `held`. If the pupil's folder or the bin can't be listed, the call fails, and the box says it couldn't check. Emptying the bin stops there; removing a pupil may go on, as their films only go to the bin.
- **Checked again as the bin is emptied.** The box gives `emptyBin` the films it showed. `emptyBin` looks again once the changes in progress are done, so a film on its way to the bin is there by then. If it finds one the teacher wasn't shown, it deletes nothing and fails with `BinChangedError`, and the box is shown again. If it can't look, it fails and deletes nothing.
- **It doesn't hold up a save.** The calls don't wait for changes in progress. Only a film they'd call unreadable is looked at again after those, so one that was being moved isn't counted. Records are read ten at a time.

**A damaged film can be opened again, as a new film** (issue 1496, step 2; S1 and S4, 28 Dec 2026). StoryStage never mends one: a guess at a lost record could lose more. Instead, a version that opens is saved as a new film, and the damaged one goes to the bin as it is. A pupil can do it from My films.

1. **Look.** `unread()` gives a film's versions, newest first, and says if it has an `original`, which is offered last, with no date.
2. **Open one.** `PupilFolder.readUnread(key, version)` and `readUnreadKept(key, name)` give a damaged film's files, and change nothing. `openUnreadVersion` in `@storystage/production` puts them through every check that an ordinary version has. If it's `broken`, the next older version is tried. If it's `unavailable`, as when another program holds it, StoryStage stops and says so: an older version isn't the answer then. The calls refuse a film that isn't damaged: `locked` for a held one, `invalid` for a newer one or one that can be read.
3. **Show it.** The learner sees the version, with its date and time, and is told that the old film goes to the bin, before anything is saved (S1).
4. **Save it as a new film,** through `ProductionSaver` with no key, so its sounds are kept beside it again. Then its original, if there is one. The film's own `original` comes before one made by migrating this version.
5. **Bin the damaged one last,** with `remove(key)`, which moves it as it is. If a step before this fails, the damaged film is still where it was. A full device is likelier here, as the film's sounds are there twice until the bin is emptied, so the message says that the old film is still there.

`remove` refuses a held film (`locked`) and a newer one (`newer`), and both stay. `restore` brings any of them back as they are. `ClassFolders.unreadDeviceFilms()` gives those in the device's own folder, and `moveDeviceFilms` counts them among the films it moved. **A game's saved progress** (6.8) stays with the damaged film: the new film starts from the beginning.

**The study's own store** is `ClassFolders.study()`, a `FileStore` over the `study/` folder (spec 14 section 6.7, S6's ask): the same store and the same safe parts, with every path put inside `study/` (`storeWithin`), so nothing through it reaches a pupil's folder, and `list([])` lists `study/` itself. It's beside the pupil folders, never in one, so Collect, Hand back and a production never carry it, and removing a pupil or emptying the bin leaves it. What it keeps of a pupil is pseudonymous and limited: no names anywhere, and a pupil id only in the teacher's ticks, which drop a removed pupil's id (spec 14 section 6.2). The session logs hold no pupil id at all, so a pupil who withdraws has their sessions deleted by code, from the school's private list, in Settings' Study card (spec 14 section 6.8). `packages/study` alone writes there: `sessions/<code>.json`, the teacher's ticks and the study's settings. In the Tauri apps it is `<local app data>/classes/study/`, through the same five commands: nothing new for the native layer.

`current` and each backup are `{ "file", "savedAt", "bytes", "kept" }`: `bytes` is the version file's own size, and `kept` lists the kept files it uses, `[{ "file", "bytes" }]`. A missing `kept` means none. A production's size, in `ProductionInfo.bytes` and `BackupInfo.bytes`, is the whole film's, the version and its kept files, worked out from `meta.json`.

**Kept sounds** (spec 03 section 1.4.1): each sound a production imports is kept once in its own folder, named `sound-<the first 32 hex digits of its SHA-256>.<mp3, wav or m4a>` (`KEPT_FILE`), and every version that uses it lists it. `PupilFolder.kept(key)` gives every kept file a listed version uses that the folder has. One that another window's tidy or something outside StoryStage deleted is left out, so a save naming it is `not_found`, and the saver adds it again, which heals the current version (S4's review of #701). A save counts kept files the same way. `readKept(key, name)` gives one of them, and is `invalid` for a name that isn't a `KEPT_FILE`, `not_found` for one no version uses or the folder doesn't have, so a missing sound makes its version damaged (spec 03 1.4.1, point 4), not the folder unreadable (S8's review of #711). A save gives `WriteOptions.kept`, `{ uses, add }`: the names this version uses, and the bytes of those the folder lacks. The folder checks every one before writing anything. A name that isn't a `KEPT_FILE`, an add that isn't among `uses`, or an add whose SHA-256 isn't its name is `invalid`; an add over `FILE_LIMIT` is `too_big`; a use that's neither kept nor added is `not_found`, and the saver asks `kept` again and retries once. An add it keeps already is skipped. The write returns `kept`, the kept files left after step 3. Films never share kept files, so removing, binning, restoring and moving a production (`moveDeviceFilms`) take its whole `<key>` folder, as they always have.

**The layout** is 2 since kept sounds, 3 while any version the record lists has pictures (spec 03 section 1.9), and 1 when `meta.json` has none. Each version's pictures are in a list of their own, `pictures`, beside `kept`: StoryStage 0.1.4 would drop the film from its list if one were in `kept`, and tidy the picture away if the layout stayed 2. A production in a layout this build doesn't know is listed, but reading or writing it is `newer`, so a build that has been rolled back never tidies away files it doesn't know. The learner reads that it was made with a newer StoryStage, on opening it or on saving over it, and none of its earlier versions is offered. Collect counts it as newer, not damaged. (0.1.4 and before say `unreadable`, which the learner reads as a film that couldn't be saved.) Binning and restoring it keep every field. Layout 2 doesn't protect against a build older than itself: the rollback drill (15.7) covers that (spec 03 1.4.1, point 8).

Pupil ids and keys are random (`pupil-` or `production-`, then 12 letters and digits), so two windows never pick the same one. Names are only ever in `class.json` and `meta.json`, never in a path. A name can't be unsafe on disk, and the class list stays on the device (threat PS3).

### 6.3 A save is atomic

1. The new version is written to a new `v-<time>-<random>.storystage`, where `<time>` is when, in milliseconds in base 36. Then each kept file the folder lacks is written, each atomically. The version file comes first, so a first save that crashes is dated by it.
2. `meta.json` is replaced, atomically, to point at it. With `backup` (the default), the version it replaces is listed first among the backups and only `BACKUPS_KEPT` stay. Without it, the replaced version is dropped.
3. Files the new `meta.json` doesn't list are deleted: versions, and kept files no listed version uses. It reads `meta.json` again first and keeps what that lists too, so a save another window made between steps 2 and 3 keeps its version and its sounds (S8's review of spec 03 1.4.1). If `meta.json` can't be read then, nothing is deleted.

A crash before step 2 leaves the last whole version and stray files, which the next save deletes, or adds again with the same bytes if it needs them. A first save that crashes there leaves a folder with no `meta.json`. It isn't listed, and opening the pupil's folder removes it once its version files are a minute old, with any kept files beside them, so a save still going on in another window is left alone. Reads wait for saves in progress, so a read never finds a file a save has just tidied away. A crash after step 2 leaves the new version. So a production is never half-written (threat PS4). A store's `write` is itself atomic: a temporary file then a rename on the native side, and `createWritable`, which commits on close, in the browser.

In the browser a new file is made empty and filled as it's closed, so a page that closes during a file's very first write leaves it empty; a later write that's cut off leaves the file as it was. An empty `class.json`, `binned-pupils.json` or Backstage `retired.json` is therefore a list not made yet, not a damaged one. The exception is `class.json` where `pupils` or `bin` has a pupil's folder: there was a class, so it's `unreadable`, and the device isn't opened as one with no class. Every other empty file is treated as before.

### 6.4 The native store's commands

On Windows, removing the app leaves this folder alone. The remover has a tick box, off by default, that deletes it and says it means the person's films (`windows/English.nsh`). An update, and a removal without windows, never delete it. Neither way takes the Claude key out of Credential Manager (2.1): remove it in the app first.

`classes_read`, `classes_write`, `classes_remove`, `classes_list` and `classes_move` each take paths of safe parts, under `<local app data>/classes/` only, and each has its own permission. The rules are in the `storystage-classes` crate, which has no Tauri in it. Local app data is used rather than roaming, so a roaming profile doesn't carry every film at each sign-in.

Writes carry raw bytes, not JSON (but see Android below), with the path in an `x-storystage-path` header as its parts joined by `/`, which no safe part contains. They're refused over `FILE_LIMIT` before anything is written. A write goes to a temporary file in the same folder, whose name starts with a dot so it's never listed, is flushed to disk, then renamed over the old file. Reads come back as raw bytes too, and nothing there is `not_found`, which the studio reads as no file. Symbolic links, and junctions on Windows, are never followed: one on the way is `unreadable`, one in a folder isn't listed, and removing a folder removes the links in it, never what they point at. Errors are `FileError` codes: `full` when the disk is full, `locked` when another program holds the file, and `unreadable` otherwise.

**On Android, bytes can't cross raw** (found on 28 December 2026: until then the Android app saved nothing). Android's web view doesn't show an app the body of a request, so Tauri sends the bytes as a list of numbers, many times their size. So the apps ask once at start, with a body of one byte, how bytes arrive (`body_kind`: `raw` or `text`; `packages/host/src/bodies.ts` and `storystage_classes::bodies`). Where they arrive as `text`, every command here and in 6.5 that takes a raw body takes Base64 text instead, with the same headers and the same checks:

- **3 MB or less:** `{ "text": … }`, in one message.
- **More:** parts of 3 MB with `body_part` (`id`, `at`, `total`, `text`), in order, then the command itself with `{ "parts": id }`. A part out of order, a body with a part missing, or one over `FILE_LIMIT` and 16 MB (an exported film with its captions) is refused. `body_drop` forgets a body whose sending failed, and at most four are held.

Reads come back raw everywhere.

The webview can reach every pupil's folder through these commands, as it can in the browser. Pupils are kept apart by the app (threat PS1), and the operating system adds to it where a school has per-pupil sign-in (PS2).

### 6.5 The file picker

`HostInterface.picker` is `FilePicker` in `files.ts`: Save a copy, Open, Collect and Hand back, through the system's own picker, so a file can go to the device, a school drive, OneDrive or Google Drive without StoryStage signing in to anything (0065). StoryStage gets only what the person picks, never a path, and everything read is untrusted until `packages/production`'s import rules have checked it (PS5).

In the browser version (`browserPicker`):

| | Chrome, Edge, Chromebooks | Safari, Firefox |
|---|---|---|
| Save a copy | The system's save picker | A download |
| Open | The system's open picker | A file input |
| Collect | The teacher picks a folder; one folder per pupil is written in it | Each file downloads on its own, named `<pupil> - <production>.storystage` |
| Hand back | The teacher picks a folder; every `.storystage` one level down is read | A folder input, with the same rule |

Collect refuses a clash or a name `safeFileName` wouldn't give, and anything over `FILE_LIMIT`, before writing anything. Open and Hand back refuse a file over `FILE_LIMIT` before reading it, and Hand back reads nothing if any is. Closing a picker, or refusing it permission, is `cancelled`.

In the Tauri desktop apps (`tauriPicker`), the system's dialog is opened by the native layer, with `tauri-plugin-dialog` used from Rust only: no window is given the plugin's permissions. The webview sends bytes and names and gets bytes back, and never holds a path:

| Command | Takes | Gives |
|---|---|---|
| `picker_kind` | | `native` on desktop, Android and iPad |
| `picker_save` | A file as a raw body: a copy of a film, a script, a model pack, study logs or an Alice report; its suggested name in `x-storystage-name`. On desktop the window offers that name's own kind of file (`picked::save_kind`), as Windows puts the offered ending on a name whose own it doesn't know | Nothing, or `cancelled` |
| `picker_save_film` | An exported film's files one after another as a raw body; `mp4:1234,vtt:56,srt:78` in `x-storystage-files`; the name to suggest, already plain, in `x-storystage-name` | Nothing, or `cancelled` |
| `picker_open` | | One raw reply: the name's length in four bytes (big-endian), the name, then the file |
| `picker_collect_start` | | A session, once the teacher has picked a folder |
| `picker_collect_write` | A file as a raw body; `folder/file` in `x-storystage-name`, the session in `x-storystage-session` | Nothing |
| `picker_collect_finish` | A session | On Android, finishes the zip and copies it to where the teacher picked; on iPad, finishes it and asks where it goes, so closing that dialog is `cancelled`; on desktop, nothing to do. Ends the session |
| `picker_hand_back_start` | | A session, and `{ folder, file }` for each production one level down |
| `picker_hand_back_read` | A session and an index | The file, as a raw reply |
| `picker_end` | A session | Forgets the picked folder |

`saveFilm` (S2's ask, for spec 08 section 4) saves an exported film: the video and its `.vtt` and `.srt` captions. One dialog opens, for the video, with the film's name suggested. The captions are written beside it, under the name the person chose with their own extensions, each whole or not at all; captions of that name are replaced, as the video is once the person agrees. Only `mp4`, `vtt` and `srt` are accepted, each once, each at most `FILE_LIMIT`, and the lengths must add up to the body. On Android the dialog saves one zip instead, with the three side by side; on iPad the three are exported together into the place the person picks. `saveFilm` is optional on `FilePicker`: the browser version doesn't have it, and the studio saves the files its own way there (a folder the learner picks, or one zip).

**A film written as it's made** (11.11; [0103](../decisions/0103-4k-films-and-stories-to-play.md), point 7). A film of 15 minutes can't be held in memory, so `startFilm(name)` asks where it goes before the export starts, and gives a `FilmWriter`: `free` (the room there), `write(at, bytes)`, `finish(captions)` and `discard()`. It's optional on `FilePicker`: missing in Firefox and Safari, on Android (its browsers too, even one with a folder picker) and on iPad, which keep `saveFilm` or the studio's own way, and the shorter length. Everywhere:

- Until `finish` works there's only a part-file, and neither side discards it by itself. `finish` throws only if the film isn't in its place. `locked`, because the old film is open in a player, can be asked again. After any other failure, of a `write` too, only `discard` is left; `invalid` and `too_big` write nothing, so after those the film can go on.
- `finish` gives the name used, and whether all the captions are beside the film. If they aren't, the film is whole and `discard` leaves it alone; asking `finish` again tries the missing captions only.
- **The calls are taken in turn,** on both sides: each waits for the one before. So `discard` can't cut in while the film goes into its place, and take away a film that `finish` then says is saved (S4's review of #1604, seen in Edge). A Cancel can come too late: the caller goes by what `finish` says, not by Cancel having been pressed.
- **A second `discard` of the same film does nothing,** on both sides: a newer film may have the same name by then, and it isn't this one's to take away (S1's reading of #1631).
- A piece is at most 8 MB (`FILM_WRITE_LIMIT`). It may go back over what's written, but one that starts past the end is `invalid`, so a film never has a hole in it. Past `FILM_DISK_LIMIT`, one byte under 4 GB, is `too_big`: a USB stick's FAT32 takes no more.
- The captions are only `.vtt` and `.srt`, each once.

*In Chrome and Edge* (`browser-film.ts`) the person picks a folder, straight from their press, and nothing is awaited before it. Nothing of theirs is replaced: where the folder has a film or captions of that name, this one is "Our film (2)". The browser writes to a file of its own beside it (`Our film.mp4.crswap`) and puts that in place at the end. Until then the folder also has an empty file with the film's name, which `discard` takes away. If the browser is closed part-way, it clears its own file but **the empty one stays** (seen in Edge, 28 Dec 2026). Captions are never written over a file that turned up during the export: they count as not saved. A stream that has failed can't be used again, so nothing here is `locked`, and permission taken away part-way is `unreadable`, not `cancelled`. `free` is `null`, as nothing says. `discard` takes away only what this film made.

*In the Windows and Mac apps* (`storystage_classes::film_file` and `src/films.rs`) the Save window comes first, as for `picker_save_film`. `picker_kind` answers `native-films` there, and `native` on Android and iPad, which have no such window; the studio asks as its page starts, and any film an earlier page was making is taken away:

| Command | Takes | Gives |
|---|---|---|
| `picker_film_start` | The name to suggest, in `x-storystage-name` | `{ session, free }`, the session a random number; or `cancelled` |
| `picker_film_write` | A piece as a raw body; the session in `x-storystage-session`; `at` in `x-storystage-at` | Nothing |
| `picker_film_finish` | The captions as a raw body, `vtt:56,srt:78` in `x-storystage-files`; the session | `{ name, captions }`: the name used, without its extension or its folder, and whether the captions are there |
| `picker_film_discard` | A session | Nothing |

- **The part-file** is beside the film, so putting it in place is a rename on the same disk. It's named by the native side, `.<random>.storystage-part`, and is made new: if a file or a link of that name is there, another name is tried. The webview never names it, or learns where it is.
- **It's held while it's written:** other programs may read it but not write to it, move it or delete it. The same handle is used throughout, so nothing put in its place is ever written to. A Mac can't refuse other programs this way.
- **One film is made at a time.** Starting another meanwhile is `invalid`. One that's made and waits for its place, as the old film is open in a player, may wait while the next is made: the studio keeps it until there's a place for the new one (#1631).
- **The native side checks each piece itself:** `at`, the 8 MB and the 4 GB, as in the browser.
- **Finishing** flushes it to the disk, then renames it over the film the person agreed to replace, never over a folder or a link. On Windows it's renamed through the handle that holds it (`SetFileInformationByHandle`), as a rename by path is refused while it's held, so it's never let go. A disk that refuses that, as some school's file server may, gets it by its path instead, once it's let go: better than losing the film at its very end. The problem report then has a line saying so, with no name or place in it. If it can't go there after all, because something else has turned up under that name or the old film is read-only, it's "Our film (2)" rather than lost; an old film that's only open in a player is `locked`, and can be asked again. A film the Save window didn't ask about (the person typed "Our film.txt", and there's an "Our film.txt.mp4") is `invalid` at the start. On a Mac, the path is first checked to be still the file the handle has. The captions follow, each whole or not there, as `saveFilm` writes them: captions of the film's name that are there already are replaced, and the person isn't asked about those, whether or not there was a film.
- **Left behind** when the app is ended part-way, it's taken away as the app next starts. The app keeps a note of each of its part-files in its own folder (`film-parts`), and writes the note before it makes the file. There's one small file for each, so two StoryStages never write to the same one. A note stays while its disk, such as a USB stick, isn't there. The app deletes only a path in a note whose name is that note's own part-file's, which is a plain file and no link, and which nobody holds: a second StoryStage may be exporting. It never looks through folders for them.
- **The room there** is asked of the system for the chosen folder, for this person (a quota counts), and is `null` if it won't say. The studio decides what to do with it.

Names in headers are encoded with `encodeURIComponent`. The native side checks every name again (`storystage_classes::picked`): Collect writes only a plain name and a `.storystage` file inside the picked folder, a save or a write is whole or not at all, nothing over `FILE_LIMIT` is written or read, and no link is followed. **On Android** the same commands use the system's dialog too. A picked file comes back as a content URI, which the fs plugin opens from Rust, so the webview still never holds it. Open reads at most `FILE_LIMIT` and is counted as it reads, since a content URI may not say its size. Save a copy writes straight to the picked file, which can't be renamed over. Collect saves a zip and Hand back opens one (below). The zip is built in, or copied to, a file of the app's own in its cache, and removed when the session ends. **On iPad** (the owner's choice, 17 Nov) the commands use iPad's own Files dialogs, through `tauri-plugin-files-export`, a Swift plugin with no commands of its own, called from Rust only. iPadOS has no "save as", so Save a copy, a Collect's zip and an exported film's files are written first, to a new folder of the app's own in its cache, then exported (`UIDocumentPickerViewController(forExporting:asCopy:)`) to the device, iCloud Drive, OneDrive or Google Drive, and the folder is removed whatever happened. So on iPad Collect asks where the zip goes at the end, and closing that dialog is `cancelled`. Open and Hand back pick a file (`forOpeningContentTypes:asCopy:`, a `.storystage` file or a zip), which iPadOS copies into the app; the copy is read under the same rules (links refused, `FILE_LIMIT`, the zip's rules below) and removed.

**Collect and Hand back as one zip on iPad and Android** (decision 0070). Neither can pick a folder, so Collect saves one zip, with `<pupil>/<production>.storystage` inside, wherever the teacher picks; Hand back opens one. `storystage_classes::class_zip` writes and reads it:

- Collect **stores** each film as it is (a production is already compressed), a film at a time into a file, never the whole class in memory. Names are checked as on desktop, and a name twice, ignoring case, is `invalid`.
- Hand back **never trusts the zip**. The whole zip is `unreadable` if any entry's name breaks spec 15 section 3.2 (`..`, absolute, a backslash or control character, a device name, a part ending in a dot or space, over 255 characters, or two names the same ignoring case), if an entry is a link, or if it has more than 2,000 entries. A film declared over `FILE_LIMIT` is `too_big`, and nothing is read. Anything but `<pupil>/<production>.storystage` one level down is left out.
- Sizes are counted while reading (spec 15 section 3.1): no film over `FILE_LIMIT`, no entry over 1 MiB that unpacks to more than 200 times its packed size, and no more than 8 GiB from one zip. Stored and deflated entries are read, as Windows and macOS make when a teacher compresses a folder; nothing else.

**Files opened with a file input.** Some files are opened by the page itself, with a hidden `<input type="file">`, on every host, the apps included:

| What | Accepts | Who reads it |
|---|---|---|
| An Alice world (WP9) | `.a3p` | `packages/a3p-import` |
| A class's model pack (decision 0066) | `.storystage-models` | `packages/backstage-import` |
| A script (WP10) | `.fountain`, `.txt` | The Storyboard's Fountain reader |
| A sound to import (decision 0076, WP11.7) | `.mp3`, `.wav`, `.m4a` | S4's sound import |

The owner chose a file input for sound (21 Nov) over new native commands, because it gives the same guarantees:

- **No path.** The webview gets the file's name, size and bytes, never where it is. Desktop webviews show the system's dialog. iPad's shows Files. Android's (wry) sends the system's file chooser.
- **The size first.** Each caller refuses a file over its limit from `File.size`, before reading it: `FILE_LIMIT` for a world or a model pack, the Fountain limit for a script, and 25 MB for a sound.
- **Untrusted contents.** What's read is checked by its reader, never by its name. A sound's real type comes from its first bytes (ID3 or an MPEG frame, RIFF/WAVE, an M4A `ftyp`), and it must decode, as S4's import does.
- **Nothing native.** No command or plugin permission is added, so the leak scan and the webview's capabilities are unchanged.

**Android needs a type it knows.** wry (0.57) turns `accept` into the chooser's types. An extension goes through Android's own list, and one Android doesn't know is dropped. If none is left, nothing is offered: when `accept`'s first entry is an extension, wry sets the chooser's type to the first that survived, and with none it reads past the end of an empty list (`RustWebChromeClient.showFilePicker`), so the chooser fails. So every `accept` lists a MIME type as well as its extensions:

- **Sound:** `.mp3,.wav,.m4a,audio/mpeg,audio/wav,audio/x-wav,audio/mp4,audio/x-m4a`.
- **`.a3p`, `.storystage-models` and `.fountain`:** Android doesn't know these extensions, so they also need `application/octet-stream` (or `*/*` on Android only). The reader checks the contents anyway. Until then, on Android, Open Alice world and Open model pack likely fail, and a `.fountain` script can't be chosen (only `.txt`). This comes from reading wry's code; nothing has been tried on a device.

### 6.6 The class Backstage

Decision 0066, spec 17 section 5. Imported models live beside the pupil folders, in the same store, through `ClassFolders.backstage()` (`ClassBackstage` in `files.ts`). The host keeps records and bytes and never reads a model: `packages/backstage-import` checks every file before it's added (spec 17).

```
backstage/items/<key>/item.json    { id, owner, record, addedAt, files: [{ path, bytes, file }] }
backstage/items/<key>/f-<time>-<n>  each file, under a name made here
backstage/bin/<key>/...            the same, with "binnedAt"
backstage/retired.json             ids emptied from the bin
```

- **Who it belongs to:** `'class'` or a pupil in the class list. The teacher promotes a pupil's item to the class; the studio checks who may (`backstage.import`). Removing a pupil sends their own items to the bin with their productions, and one restored after its pupil has left comes back as the class's.
- **All or nothing:** an add writes its files first and `item.json` last, so an item is listed only once it's whole. An add that never finished is swept away at a later add, once its files are a minute old.
- **Ids are never reused,** live, binned or emptied from the bin, because productions carry imported models by id (decision 0049). The ids emptied are written to `retired.json` before the bin is emptied.
- **Paths** are the import's own, plain and relative: `/` between parts, none empty, `.` or `..`, no backslash, at most 255 characters. On disk each file has a name made here, so a path never reaches the file system.
- **Limits:** `FILE_LIMIT` for each file (`too_big`), `BACKSTAGE_RECORD_LIMIT` (1 MiB) for a record (`too_big`), and `CLASS_BACKSTAGE_LIMIT` (2 GiB) for every item's files together, the bin's included (`full`). Records don't count towards it.
- Changes run through the pupil folders' queue, one at a time. Reading a model's file waits in it too, so it looks first in the folder where the model last was, and lists every model only if it isn't there.

### 6.7 Closing the window

Desktop only. The studio saves a moment after each change, so someone can close the window before that, or after a save that failed. In the browser version the page's own question before leaving covers both. A window closed in the app never asks it, so the app holds the close itself.

1. The window is asked to close: by its X, Alt+F4, the taskbar, or another program. The app holds it, and sends the studio a number for this close (`close_watch`'s channel). The studio gives the number back with its answer, and only the answer to the latest close counts. Otherwise a slow save, given up on earlier, could finish and close the window on newer work.
2. The studio leaves the box being typed in, so that its words count, and saves.
3. **Saved, or nothing to save:** it answers `close_answer` with `close`, and the window closes.
4. **Not saved:** it answers `stay`, and asks the person, with the reason: **Go back to my film**, or **Close anyway**, which is `close_now` and doesn't ask the studio again. An exported film that's still being made, or not saved yet, is asked about in the same way. The app brings the window back first, as it can be closed from the taskbar while it's minimised.
5. **No answer in 5 seconds:** the app asks in a dialog of its own, as the page may have stopped: **Wait, then close** (Enter), **Close anyway**, or **Go back to my film** (Esc). If the save finishes meanwhile, the window closes, as the person asked. So the window can always be closed.

A studio that hasn't started listening has nothing to lose, and the window closes at once. Pressing close again while it waits does nothing more. An update that installs on closing (section 4) comes after all this, and after `close_now` too. **Close and update now** doesn't ask the studio, which has saved before it calls that.

**Windows shutting down, restarting or signing out** doesn't ask the window to close (issue 1489; `session_end.rs`). Windows first asks every app whether the session may end, and ends it once they have answered. An installer that needs the app closed can ask in the same way, through Windows' Restart Manager.

1. **At the question,** the app asks the studio as for a close, and waits up to 4 seconds, as Windows allows 5. It doesn't leave the save until the session is ending, because the page's own process may have ended by then.
2. **Saved, or nothing to save:** it says yes. If the shutdown is called off, the app stays open.
3. **Not saved, an exported film not finished, or no answer:** it says no, with a reason that Windows shows on its own screen, where the person can still choose **Shut down anyway**. If they go back instead, the studio's question is there (4 above). So StoryStage can't keep a computer from shutting down, and doesn't lose work without a word. A forced shutdown doesn't wait for any app.
4. **When the session ends,** it saves once more if anything has changed since, then ends. No update installs then, because Windows could end the installer half-way.

**On a Mac,** Cmd+Q may end the app without asking the window. That must be checked before a Mac version is public.

The rules are `storystage_classes::closing`, with no window in it. `HostInterface.closing` is `null` in the browser version and on iPad and Android.

### 6.8 Where somebody had got to

Built in the folders and the policy; the studio doesn't use it yet (27.2, decision 0099, spec 22 section 3).

`progress.json` sits in the film's own folder, beside its versions: `{ "version": 1, "film", "scene", "values", "places" }`. It's the `Progress` type in `packages/host`.

| Part | What it holds |
|---|---|
| `film` | The film's fingerprint, 32 hex digits. If the film's is different now, start again |
| `scene` | The scene reached, as its place in the running order |
| `values` | Film variables that are numbers, or yes or no, by their ids |
| `places` | Film variables that hold the maker's own words, each as its place among those words |

- **It has no place for words.** A variable is named by its id, never its name, and a value is a number, or yes or no. Anything else is `invalid`, and so is any part not listed here. This is checked when it's written and again when it's read, whatever the rest of the app hands over. Which variables may be saved at all is decided from the film's program (`@storystage/story-api/may-save`).
- **A file that can't be used is as if there were none:** damaged, over 64 KB, of another version, or with anything more in it. The film still opens, and starts from the beginning.
- **It isn't in `meta.json`,** so playing a film never writes the film's own record. A save's tidy keeps it.
- **It goes where the film goes in the same folder:** to the bin, back from it, and away for good when the bin is emptied. It's **deleted when a film moves to somebody else's folder** (`moveDeviceFilms`), as nobody can tell whose place it was. `deviceFilmsHaveProgress` says whether there's one to lose, so the studio can say so first: the device's folder can't be opened once there's a class list.
- **"Start again" is `clearProgress`,** which deletes it at once, and works when saving is off.
- **`saveProgress` is for a real play only,** at a change of scene, with the film variables as they are as the new scene begins, never for Rehearse. If it fails, the film plays on.
- **Saving off** (`progress.save`, 3.3): nothing is read or written, and `saveProgress` gives `false`.
- **Turned off by the school** (`progress.clear`, 3.8): the host calls `clearAllProgress` as the app starts, for every folder and the bin, a few films at a time so a film being opened needn't wait for all of them. It does every film it can, and one folder that can't be listed doesn't stop the others. One held by another program isn't read, and goes at a later start.
- **It never leaves the device:** it isn't in the `.storystage` file, an export, Collect, Hand back, a report, a study log or a request to the Prompter.
- **The browser version** keeps it in the browser's own storage with the film. It has no school policy, so saving is always on there, and the browser may clear it.

## 7. The shipped Backstage

Decision 0062. The studio finds it at `HostInterface.backstageFolder`, a URL ending in `/`, and opens it with `openBackstage(folder)` from `@storystage/backstage`, which reads and checks `backstage.json` once. The stage fetches model files by URL from there.

| Host | Where | How |
|---|---|---|
| Tauri apps | `backstage://localhost/`, or `http://backstage.localhost/` on Windows and Android | `.backstage/` is bundled as a resource, and the app's own `backstage` protocol serves it, read-only. The `backstage_folder` command gives the address; the host takes no other |
| Browser version | `backstage/` beside the app | S1 serves `.backstage/` there, with the app |

**The protocol** serves only plain relative paths inside the bundled folder (`storystage_classes::backstage_files`): letters, digits, `.`, `_` and `-` between `/`, no part starting with a dot, nothing percent-encoded, at most 255 characters, and never a link. Anything else is not found. Only GET and HEAD. Each reply has its content type and `nosniff`, and `Access-Control-Allow-Origin: *` and `Cross-Origin-Resource-Policy: cross-origin`, so the studio, which is cross-origin isolated (5.6), can fetch and show it. The content security policy allows that one origin in `connect-src` and `img-src`. On Android the files are inside the app's package, so the protocol reads them in place through the AssetManager reader (5.2), from Rust. It isn't a file system scope given to the webview: nothing but the shipped Backstage can be reached.

**Every build fetches it first.** `pnpm backstage:fetch` fetches the commit `backstage.lock.json` pins and checks it. Tauri copies resources when it builds, so a build without `.backstage/` fails, in CI and on a developer's machine alike.

**On Android it ships in an install-time asset pack** (workplan 15.8; decision 0062, update of 23 Nov 2026). Play allows 500 MB for an app bundle's base module, and the Backstage alone is about 346 MB compressed. So the Android app is a Play app bundle, and the Backstage is its `backstage` pack, delivered `install-time`: Play installs it with the app, so the Backstage is there offline from the first launch. After `tauri android init`, `apps/desktop/scripts/android-asset-pack.mjs` adds the pack's Gradle module, copies `.backstage/` into it and lists it in the app module's `assetPacks`; `tauri android build --aab --config src-tauri/android-bundle.conf.json` then leaves `.backstage/` out of the app's own assets. The app reads the pack through the same AssetManager, at the same `backstage/...` paths (5.2), so nothing else changes. `tauri android dev` still puts the Backstage in the app itself. CI checks the release bundle against Play's limits, on download size as bundletool measures it: 500 MB for the base module, 1.5 GB for the pack, and 4 GB for both together. It also checks that the bundle has only those two modules and that none of the Backstage is in the base module. The universal APK made from the debug bundle, for sideloading on a Chromebook, carries the pack too.

### 7a. Speak line's engine and whisper.js

The same way for speech's own files (spec 06 sections 1.11 and 4.6): `.speech/` is bundled as a resource, and the app serves it at `speech/...` on **its own origin**, by putting it in front of the studio's embedded files (`src/speech_files.rs`), so the studio finds it where the browser version does, with no other address, CSP or header. Only the files listed in `.speech/<folder>/files.json` when the app was built are served (`build.rs` makes the pins from them; `pnpm speech:fetch` checked each against its own pin first), and each is checked against its SHA-256 every time it is read. A file not pinned, or one that doesn't match, isn't served, and nothing is ever written there. On Android it reads from the app's package through the AssetManager reader (5.2), from Rust. Every build fetches `.speech/` first, as for the Backstage: speak line's engine with `pnpm speech:fetch`, and whisper.js with `apps/desktop/scripts/fetch-whisper.mjs`, from the `whisper-js-v1.9.5-audio-ctx` release, against its pin in `src-tauri/whisper.json`.

### 7b. Credit links in the system's browser

About's Credits (spec 07 section 9.6a) link to each licence's deed and to each shipped model's and shelf sound's own page, and Settings, Help and guides links to the teacher guide and the teacher pack (workplan 12.6). In the browser version they are plain links that open a new tab. In the Tauri apps the studio calls `HostInterface.openLink(url)`, and the native `open_link` command opens the link in the system's browser, through the opener plugin's Rust side, on every platform.

- **Only the shipped credits' links and the two help pages.** `open_link` opens a link only if it is exactly one of them (`storystage_classes::credit_links`): a licence's deed, from the same list as `LICENCE_LINKS` in `@storystage/backstage` (a test keeps the two the same); a voice's licence not among those (`VOICE_PAGES`: Kokoro's Apache 2.0, decision 0083), which a test keeps in step with every link written in `@storystage/export`'s film credits, whatever its field; one of Help and guides' two pages on `storystage.org` (`HELP_PAGES`, the same as `apps/studio/src/settings/help-links.json`, kept so by a test, so a change there opens nothing new until it is made in the native layer too); or the `source.url` of an item or a shelf sound in the shipped `backstage.json`, read once, the first time a link is asked for. Each must be a plain `https` link: printable ASCII, at most 2,048 characters, with none of the characters a URL never has unescaped. Anything else is `not_allowed`, and `internal` if the system couldn't be asked to open it. `openLink` gives `true` or `false` and never throws.
- **No plugin permission for the webview.** `open_link` has its own permission in `capabilities/`. The opener plugin's own commands aren't given to any window, so the webview can't open a link, a file or a program itself. A class's own models aren't in About, so their pages aren't opened.
- **No new windows.** The main window is built by the shell (`links.rs`; `"create": false` in `tauri.conf.json`) so that, on desktop, a request for a new window (a link with `target="_blank"` reached without the studio's click handler, such as a middle-click, or `window.open`) is always denied. If its link is one `open_link` would open, it opens in the system's browser; anything else does nothing. Android and iOS webviews don't open new windows themselves.
- **The window stays on the app's pages.** On every platform the shell refuses a navigation away from the app's own pages (`storystage_classes::app_pages`), such as a plain link or `location` set to an address, so no outside page takes the studio's place. Allowed: the app's own origin (`tauri://localhost` or `http://tauri.localhost`), the dev server's only in `tauri dev`, a `blob:` of one of those (the problem report's Save), and `about:blank` or `about:srcdoc` for a frame inside the page. If the refused link is one `open_link` would open, it opens in the system's browser.
- **The Prompter's report email** (spec 04 section 4.6). "Report this reply" › "Email it to StoryStage" calls `HostInterface.openReportEmail(subject, body)` (`null` in the browser version, which has no Prompter). The native `open_report_email` command builds `mailto:feedback@storystage.org?subject=…&body=…` itself (`storystage_classes::report_email`), so nothing from the webview chooses the recipient, and opens it with the opener plugin's Rust side on Windows, iPad and Android. The subject and body are percent-encoded as UTF-8, everything but RFC 3986's unreserved characters, so neither can add a field, recipient or header; the body's line breaks become CRLF. It refuses an empty subject or body (`empty`), a subject over 200 or a body over 2,000 characters, counted before encoding as JavaScript's `Array.from` counts (`too_long`), and any control character but a line break or a tab in the body (`not_allowed`), and gives `internal` if the system couldn't be asked to open it, such as with no email app. On Windows with none, the system may show its own choice of app instead, which counts as opened. `openReportEmail` gives `true` or `false` and never throws, and the learner sends the message themselves.

How each rule in this spec is tested, and at which level (`09-testing.md`).

| Rule | Test | Level |
|---|---|---|
| Every check in the gate (2.3) | One test per row, each refused before the network, with one good request as a positive control | Rust unit, `storystage-gate` |
| Caps (2.4) | The minute's window, the day's roll-over, both cap actions and the 50% allowance | Rust unit |
| Retries (2.5) | Waits, jitter, `retry-after`, and no retry after the first byte | Rust unit |
| One code per cause (2.5) | One test per row, and the same codes as `TRANSPORT_ERROR_CODES` | Rust unit and Vitest |
| Hashes agree between Rust and TypeScript (2.3) | One fixture, hashed on both sides | Rust unit and Vitest |
| The key can't reach the webview (2.2) | The leak scan (2.7) | Windows job |
| No retry storm (2.5) | 30 simulated clients (2.7) | Rust integration |
| The key's type hides it (2.2) | Its `Debug` output | Rust unit |
| The store round trip (2.1) | Store, read, replace and delete under a test-only entry | Windows and macOS jobs |
| What happens after the dialog (1.2, 1.3) | Stored only if the check passes, and nothing contacted if it's closed | Rust integration |
| The system dialogs (1.2) | By hand on each platform | Device (owner) |
| Only the shipped credits' links and the two help pages open (7b) | Each kind of link in and out, plain `https` only, an unreadable manifest, the licences' deeds matching `LICENCE_LINKS`, and the help pages matching `help-links.json`, each on `storystage.org` | Rust unit, `storystage-classes`, and Vitest |
| The window stays on the app's pages; no new windows (7b) | The app's origins, the dev server's only when given, blobs and blank frames in; anywhere else out, including a port, a longer host or a user name. In the Windows app, a middle-click, a click and `window.open` open no window, and a plain link and `location` leave the studio where it is | Rust unit, `storystage-classes`; the M5 desktop gate |
| The report email goes only to StoryStage (7b) | The fixed address, no added field or recipient from `&`, `?`, `#`, `=` or `@`, CRLF line breaks, UTF-8 encoding, the empty and too-long refusals counted in characters, control characters refused but a tab in the body; the host's call and its `false` | Rust unit, `storystage-classes`, and Vitest |
| The webview can't reach the Android plugin (2.1) | `plugin:secure-key` is refused, because no capability grants it | Android job, with the human review |
| Parsing, values, defaults (3.3, 3.5) | One unit test per key and per way of being malformed | Rust unit, `storystage-policy` |
| Fail closed, with every "When unreadable" value (3.5) | A table of broken files, all giving the same result | Rust unit |
| The four levels, and the more restrictive winning (3.4) | All eight combinations of the three keys | Rust unit |
| A policy can only narrow (3.1, 3.6) | Each widening key, with an untrusted file | Rust unit |
| UTF-16 and byte order marks (3.5) | The same policy in each encoding | Rust unit |
| File ownership on Windows (3.6) | A file owned by TrustedInstaller is untrusted, and one given to Administrators is trusted | Rust unit, Windows job |
| People are told when the settings aren't in force (3.9) | Each row of the table, and none with no policy; no line names the school unless `trusted` is `true` | Vitest |
| The Windows folder comes from the system, not the variable (3.2) | The path doesn't move when `PROGRAMDATA` is changed | Rust unit, Windows job |
| `PolicyInForce` agrees on both sides (3.8) | One fixture, read by Rust and by TypeScript | Rust unit and Vitest |
| Managed configuration reaches the same checks (3.5) | Pairs of strings go through the file's rules | Rust unit |
| The schema is in the Android app (3.2) | `aapt2` finds it in the universal APK made from the debug bundle | Android job |
| Bundled files are read in place on Android (5.2, 7, 7a) | Installed on an emulator from the debug bundle as Play would install it, with the `backstage` pack among its parts, the app's webview fetches `backstage.json` and a speech file, each arriving whole with its size on disk; nothing of either is in `cache/_assets/`; and the copies an older build left there are gone | Android job, emulator |
| The Backstage is in its pack, and each part is within Play's limits (7) | The release bundle has the base module and the `backstage` pack alone, none of the Backstage in the base module, and each part's download size, and both together, within Play's limits | Android release job; Vitest for the scripts |
| Android's app asks Google Play services for no emoji font (4.5) | `emoji2`'s start-up entry isn't in the built app's manifest, and AndroidX's lifecycle library's still is | Android job; Vitest for the script |
| Android copies none of the app's data off the device (6.1) | Backup is off in the built app's manifest, and its rules leave out each of Android's nine places, for a backup and for a move | Android job; Vitest for the script |
| The iPad code compiles (3.2) | `cargo check` for iPad, with no Apple account, which builds the plugins' Swift too | `ios (rust)` job |
| The iPad's key dialog (1.2) | By hand on an iPad: Add with a real key, with a wrong one, and Cancel | Device (owner, once the Apple team is set) |
| A real push reaches the app (3.2) | A setting pushed through managed Google Play, and through the iPad's device management | Device (owner). Android's push needs a device policy controller, which CI doesn't have |
| Which build to move to (4.3) | One unit test per row, with pins, rollout boundaries and rollbacks | Rust unit |
| When a device checks (4.1) | Once a day, and after a version change | Rust unit |
| Manifests, rollouts and rollbacks (4.2 to 4.4) | Building and changing a manifest | Vitest |
| The lock holds in the app (WP15 done-when) | With the file set, `prompter_status` reports `prompter_off` | WP15k, then device (owner) |
| Rollback (4.7) | The drill | CI, then a device (owner) |
| The pins match the files (5.1) | `fetch-models.mjs` fails the build on any mismatch | Every app build |
| Every load checks the model again (5.4) | A tampered file, bundled and downloaded, refused, and the downloaded one deleted | Rust unit |
| The download stops at the pin's size, and keeps nothing that doesn't match (5.3) | A local server sending too much, the wrong size and the wrong bytes | Rust integration |
| Only pinned names (5.5) | A path, an unknown name, an empty name | Rust unit |
| Refused when dictation is off (5.5) | Each command with `speech.dictation=false`, and still allowed at Prompter level Off | Rust unit |
| Cross-origin isolation (5.6) | The shipped config has both headers | Rust unit, on `tauri.conf.json` |
| Every rule of the folders, on every store (6.1 to 6.3) | `describeClassFoldersContract` over the memory store, the browser store (with a stand-in for its handles) and the native store's commands (over a stand-in for the native side) | Vitest |
| Safe path parts only (6.1, 6.4) | One fixture of safe and unsafe parts (`classes/fixtures/parts.json`), tested in TypeScript and in Rust, so the two rules stay the same | Vitest, Rust unit |
| A crash mid-save leaves a whole version (6.3) | A store that fails each step in turn, then a read | Vitest |
| The class Backstage (6.6) | `describeClassFoldersContract` on every store: records kept exactly, owners and promotion, ids never reused, plain paths only, the bin and a removed pupil's items; and the limits, an add that fails part-way and the sweep | Vitest |
| The file picker (6.5) | Every row of the table, with stand-ins for the browser's pickers and for the fallbacks: clashes, unsafe names and the size limit refused before anything is written or read | Vitest |
| Collect and Hand back as a zip (6.5, 0070) | Round trip; names checked when writing; films one level down only, from a folder rezipped and deflated; every bad name in spec 15 section 3.2 refuses the zip; a link; a zip bomb stopped while reading; too many entries; a file that isn't a zip | Rust unit on Windows and macOS |
| Speech files from the app (7a) | ONNX Runtime's WebAssembly served from the app's own origin, whole and as `application/wasm`; a file the build didn't pin not served | The leak scan |
| The shipped Backstage's protocol (7) | Plain paths served, anything that could leave the folder refused, content types | Rust unit on Windows and macOS |
| … in the real app (7) | `backstage.json` served to the page, and a path out of the folder not found | The leak scan |
| The native picker's rules (6.5) | Plain names, whole saves, Collect inside the picked folder only, Hand back one level down, the size limit and links; and the TypeScript side over a stand-in for the commands | Rust unit on Windows and macOS, Vitest |
| The page can't reach the dialog itself (6.5) | `plugin:dialog|open` refused on the real Windows app | The leak scan |
| An exported film saved (6.5) | The list of files and its lengths against the body; the name chosen, with or without its extension; captions written beside the video and replacing old ones; nothing written for a name that isn't plain; Android's zip; and the TypeScript side refusing before the dialog opens | Rust unit on Windows and macOS, Vitest |
| The native dialogs (6.5) | By hand on Windows and a Mac: each of the five, and closing each | Device (owner) |
| iPad's Files dialogs (6.5) | `tauri-plugin-files-export` and the iPad picker compile, with no Apple account | `ios (rust)` job |
| iPad's Files dialogs by hand (6.5) | On an iPad: Save a copy, Open, Collect and Hand back, and saving an exported film, each to Files and to OneDrive or Google Drive, and closing each | Device (owner, once the Apple team is set) |
| The browser's own pickers and inputs (6.5) | By hand in Chrome on a Chromebook, and in Safari on an iPad | Device (owner) |
| The file inputs in the apps (6.5) | By hand in the Android and iPad apps: opening an Alice world, a model pack, a script and a sound, and closing each | Device (owner) |
| The native store stays in its folder (6.4) | Paths, symbolic links, the size limit, no temporary file left behind, and moves never onto something; then on the real Windows app, a 3 MB film in and out whole as raw bytes and a path out of the folder refused | Rust unit on Windows and macOS; the leak scan's run of the real app |
| Work is saved where bytes can't cross raw (6.4) | The two sides' parts, in order, missing, too long and forgotten; then in the Android app, a film made in the studio is there after the app is ended and started again, and a 6 MB file goes in and out whole | Vitest, Rust unit; `android-saves-check.mjs` on the emulator |
| The model reaches the worker whole (5.4) | Load the bundled model in the leak scan's app and compare its SHA-256 | Leak scan job |
