# The production's code: film.mjs

One module beside `film.json`. Each frame of the approved storyboard has a function that says how the shot moves, looks and sounds. The tool turns it into StoryStage blocks, plays them and checks them.

```js
export default {
  mix: { speech: 1, music: 0.6, effects: 0.5 },
  scenes: {
    cliff: {                       // the scene's name in film.json
      lights: { … }, music: [ … ], ambience: [ … ],
      before: (s) => [ … ],        // set as the scene opens: weather, colours
      frames: {
        1.1: (s) => { s.camera({ push: 1 }); return [ /* all start together */ ]; },
      },
      extras: { chime: (s) => [ … ] },   // interactive: what each small extra does
    },
  },
};
```

**What you return starts together.** Use `s.inOrder(…)` for one after another, `s.at(1.5, …)` for so many seconds in, `s.together(…)`, and `s.repeat(3, …)`. The shot lasts until all of it is done, and never less than its planned seconds.

**Each shot opens on a cut:** everybody is put where they should be, and the camera cuts. The drawing is how it **ends**. For anyone who moves in the shot, `s.from('Juno', { at: [-2, 1], turn: 90 })` says where they start (leave out `at` if only the height or the turn is different). `s.now(…)` does something on the cut itself, unseen, such as a pose already held. `s.carryOn(seconds)` in place of a cut glides the camera on from the frame before.

## People, animals and things

| | |
| --- | --- |
| `s.walk('Juno', { run, way, to })` | Real steps, to where the drawing has them, or to `to`: `[across, back]` or a name. Ways: briskly, slowly, sneaking, crawling, backwards. How long it takes is worked out from the way there |
| `s.enter('Juno', 'left')`, `s.exit('Juno', 'right')` | In or out past the edge of the picture |
| `s.glide('Boat', { seconds, bob, style, smooth })` | For boats, birds and things: floats to where the drawing has it. `bob` rises and falls, in metres. A bird spreads its wings in the air and folds them as it lands (`wings: false` if not). Give it a `lean` of about 35 up there, or it hangs upright. To see it beat them, `s.walk` flies it at the height it has |
| `s.hover('Fairy', { bob })`, `s.turn('Juno', 'Nan')`, `s.tip('Tree', 20)` | On the spot |
| `s.say(3)` | Says line 3 of the scene, in their voice. The words come from the script |
| `s.think('Juno', 'Hmm')` | A thought bubble |
| `s.look('Juno', 'Nan')` | Head and eyes. `'camera'` looks at the audience |
| `s.face('Juno', 'surprised')` | neutral, happy, sad, angry, surprised, relaxed, blink. Only for those with faces that move |
| `s.gesture('Juno', 'point')` | wave, nod, shrug, clap, point |
| `s.act('Juno', 'jump')` | A move of the whole body: see `BodyMove` in `blocks.md` |
| `s.reach('Nan', 'log', 'leftHand')` | Reaches for a thing, or a joint |
| `s.pose('Nan', { chest: { forward: 25 }, head: { turn: 20 } }, 0.8)` | Bends joints, in degrees. The way to act for animals, and for people whose faces don't move |
| `s.arms('Nan', { out: 60 })` | A person's arms, in degrees from hanging: `out` to the side (90 is level) or `ahead`. `only: 'left'` for one |
| `s.flying('Fairy')` | Arms out and legs trailing, for a person who flies, swims or falls. Use it in `s.now(…)`, with `lean` on the plan, and `s.glide` |
| `s.relax('Nan')` | Back to standing plainly |
| `s.show('Ghost', 0.4, 1)` | See-through (0) to solid (1) |

`s.pose` bends from how they are: `forward` tips the top of that part to the front, so a head nods down and a leg swings back; `right` tilts it to its owner's right; `turn` turns it to its owner's left. It's the same for everybody in Backstage. For arms use `s.arms`.

**Some animals already move by themselves,** breathing, blinking or looking about, and that can win over a pose: Backstage's toy dragon opens its eyes again however you shut them, and a joint may bend a little askew. If a pose doesn't show in the picture, or isn't what you meant, choose another animal. **To lay an animal down,** pick one with legs that bend, fold them, and lower it with `up`, as the bear in `examples/interactive` does.

**If somebody opens the blocks:** in StoryStage, a joint turns in its own way, which its maker chose. So on many people and animals "turn forward" bends a joint backward, or to one side. The tool picks the word that does what you asked for, so the picture is right even where the word looks wrong. Say so if they ask, or if they mean to change those blocks.

## Camera

`s.camera({ push, slide, crane, orbit, seconds, style })`, once for each shot. Metres nearer, metres to the picture's right, metres up, and degrees round, all **ending on the drawing**. `style`: gentle (the usual), even, easeIn, easeOut. `s.hold()` keeps it still on purpose.

Also `s.shake(0.05, 3)`, `s.focus('Juno', 0.5)`, `s.colours('warm', 2)` (natural, blackAndWhite, sepia, night, warm, cool), `s.darkCorners(0.5)` and `s.sunFlare(0.5)`. The last two and every brightness go from 0 to 1.

## Light, weather and effects

```js
lights: {
  fire: { kind: 'firelight', at: [3, 1], up: 0.7, brightness: 0, reach: 12 },
  lantern: { kind: 'lamplight', at: [0, 1], up: 1.5, colour: '#ffd9a0', on: 'Nan' },   // goes where Nan goes
  spot: { kind: 'spotlight', at: [0, -4], up: 5, to: [0, 1, 1], cone: 30 },
}
```

Three lights shine in a scene. Change one with `s.light('fire', { brightness: 1, seconds: 2 })`, or `s.flicker('fire', 5)`.

`s.weather('rain', { heaviness: 0.6 })`: clear, rain, snow, embers, sparkles, bubbles; one at a time. `s.fog(0.2, 3)`.

`s.effect('log', 'smoke', { size, seconds, colour, joint })`: smoke, sparkles, snow, embers, splash, bubbles. `colour` is a StoryStage colour's name, such as `'yellow'`.

`s.fadeOut(1)` goes last in a scene's last frame: the next scene fades up from it. **It ends the scene as it finishes,** so put it in `s.at(…)`, after everything that is said or heard.

## Sound

- `s.sound('kenney/Effect/coins-1')` for a sound that belongs to a moment. Find ids with `sounds`.
- **The shot waits for its sounds,** so a long one goes in the scene's `ambience: ['freesound/Effect/heavy-rain']`, under the whole scene, again and again. `{ sound, from: '1.6' }` starts it at a frame. In a scene that waits for the viewer, it must be shorter than the scene.
- `music: [{ sound, start, from, to, fadeIn, fadeOut, loop, volume, carriesOn }]`: one piece at a time. `carriesOn` keeps it going into the next scene. In a scene that waits for the viewer, `loop: true`.

## Any other block

`s.do('Boat', 'roll', ['left', 0.02], { duration: 0.6 })`. `'scene'` and `'camera'` have blocks too. Every one is in `blocks.md`, with its values. For something that changes with a choice: `variables: { coins: 0 }`, `s.set('coins', 1)` and `s.when(s.value('found'), [ … ], [ … ])`.
