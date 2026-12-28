# The storyboard's plan: film.json

One JSON file, beside the Fountain script. `storyboard` reads it, checks it against the script and Backstage, and says in plain words what's wrong.

```json
{
  "title": "…", "kind": "linear", "arc": "threePart",
  "logline": "up to 200 characters", "synopsis": "up to 1,000",
  "script": "My script.fountain",
  "cast": [ … ], "scenes": [ … ]
}
```

`kind`: `linear` or `interactive`. `arc`: `threePart`, `fivePart` or `free`. If the script has no logline or synopsis, write them, and tell the person they're yours to change.

## cast: everyone who moves

```json
{ "name": "Juno", "model": "osa/juanita", "height": 1.25,
  "voice": { "preset": "girl", "speed": 0.95, "pitch": 1.05 },
  "others": ["osa/leaf-boy"], "why": "Her face can show surprise and joy." }
```

- `name` is as the script has it. `model` is an id from `find`, which also says which faces they can make.
- `height` in metres. Leave it out for the model's own.
- `voice.preset`: woman, man, girl, boy, small-animal, animal, big-animal. Give people who talk together voices that are easy to tell apart.
- **A narrator,** or any voice nobody sees: `{ "name": "Narrator", "unseen": true, "voice": { "preset": "woman" } }`, with no model. Their lines go on whatever frame they're heard over.
- `"on": "Juno"` for wings or a hat somebody wears, with `lift`, how far above their feet, in metres.
- `paint`: a colour, such as `"#3a3230"`.

## scenes: in the script's order, one for each heading

```json
{ "name": "cliff", "part": "beginning", "ground": "darkGrass", "sky": "night", "fog": 0.05,
  "set": { "tree": { "model": "…", "at": [3, 4], "turn": 20, "up": 0, "height": 5 } },
  "frames": [ … ] }
```

`name` is one short word in lower case. `places` lists the grounds and skies. `light` can be another sky's light. `fog` goes from 0 to 1, and 0.05 is already a mist.

**Where things are:** `"at": [across, back]` in metres. Across goes to the picture's right (minus: left), and back goes away from the audience. `"turn": 0` faces the audience, 90 the picture's right, -90 the left, 180 away. In a frame, `"turn": "Nan"` faces somebody or something. `up` lifts it off the ground, and `lean` tips a body forward, in degrees, to fly or swim (a minus: to fall back).

**A scene of up to 100 things.** Hidden marks that the camera and people move to count too, so keep a set under about 50.

## frames: one for each shot

```json
{ "name": "1.2", "shot": "twoShot", "on": ["Juno", "Nan"], "seconds": 7, "lines": [2, 3],
  "places": { "Juno": { "at": [-0.65, 0.9], "turn": 55 }, "Nan": { "at": [0.7, 1.15], "turn": -45 } },
  "camera": { "round": -8 },
  "caption": "Juno turns to Nan: the light has gone out.",
  "action": "Juno runs in to Nan and points back.", "cameraMove": "Pushes in as they talk.",
  "effects": "Rain", "sound": "Wind" }
```

- **The drawing shows how the shot ends.** `places` has only those who have moved, or are new. Everybody else stays. `gone` lists who has left. `hidden` lists what is there but can't be seen in this frame, such as a fire that isn't lit yet: give it in every frame where that's so, and hide it with `s.show(name, 0, 0)` in the code.
- `shot`: wide, medium, closeUp, overTheShoulder, follow, twoShot. `on`: whom it's of, the main one first.
- `lines`: line numbers from `lines`. Each line of speech goes on one frame. `caption`: up to 200 characters.
- `camera` is for when the shot's own framing isn't what you want:
  - `width`: metres of the scene the picture's width shows, where its subject stands. A close-up is about 1, two people 2.5 to 3.5, a small place 7 to 10.
  - `round`: degrees round the subject, from the front. `above`: degrees above; a minus looks up at them.
  - `aim`: `[across, back, up]`, to look there in place of at the subject.
- `seconds`: a whole number from 1 to 30.

For choices (`viewer`, `next`, `after`), see `interactive.md`.
