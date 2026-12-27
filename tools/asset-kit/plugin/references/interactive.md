# Choices, clicks and branches

## In the plan

```json
"viewer": [
  { "name": "wake", "does": "Clicks the dragon to wake it gently", "event": { "click": ["Dragon"] },
    "kind": "choice", "goes": "friends", "from": "script" },
  { "name": "chime", "does": "Clicks the crystals to make them ring", "event": { "click": ["blue crystals"] },
    "kind": "extra", "from": "suggested" }
],
"next": "end"
```

- **A choice** ends the scene: the scene waits for one, takes only the first, and goes to `goes`. Its own frames, if it has any, have `"after": "wake"`, and play before it goes.
- **An extra** is something small that can happen at any time, again and again, while the story carries on.
- `event`: `{ "click": [names] }`, `{ "key": "a" }` or `{ "arrow": "left" }`. Clicks work on every screen; keys don't on a tablet, so never make a key the only way on.
- `does` is what the person reads on the storyboard. Say what the viewer does, not what the code does.
- `next`: the scene that follows one with no choices, or `"end"`.

**An ending that isn't the script's last scene has to wait,** because StoryStage plays scenes in order and would run on into the next. Give it a choice: "Clicks to play again", which goes to the first scene. It's a good ending anyway.

## In the script

The writer can say what the viewer does, on a line of its own: `[[Viewer: clicks the lantern]]`. The tool takes these notes out before StoryStage reads the script.

## What makes a choice good

- **It's a real choice.** Both ways lead somewhere worth going, and the viewer can guess a little of what each means.
- **It can be found.** Put what can be clicked in the light, big enough to touch with a finger (a tenth of the picture's height or more), with nothing in front of it. Point at it: a look, a sparkle, a glow, a line of speech ("What would *you* do?").
- **It answers at once.** Something should happen within half a second of a click: a sound, a turn of the head, a sparkle.
- **Something is alive while it waits.** The scene can wait for minutes. Music with `loop: true` and weather carry on. A long sound in `ambience` can't be used here: StoryStage would count it as part of the scene. Play it as the music in place of a tune, or use a short one.
- **There's always a way on,** and no way to get stuck.
- **Two or three choices.** Four is a menu.
- **A few extras** reward the curious. Three small ones are worth more than one more branch.

A story with every branch splitting again soon needs more scenes than anyone can make. Let branches meet again, or make them short.

## Faults to look for

- Two clicks at once, or a second click while the first is still answering. The tool sees to it that only the first choice counts. For an extra, keep what it does under two seconds.
- Someone clicked while they're walking: an extra on somebody who is moving should only make a sound or an effect, not move them.
- Going back to a scene starts it again from the beginning, with everyone where they began.
- A thing behind another can't be clicked. Look at the picture of the last frame before the wait.
- A long speech after a choice makes the viewer wait again. Keep the answer short, then let them do something.
