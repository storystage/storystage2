# @storystage/progress

Turns where somebody had got to in a film into what may be saved on the device, and back.

- **Owner:** S8
- **Workplan:** 27.2 (decision 0099)
- **Spec:** `docs/spec/22-games-and-rides.md`, section 3; `docs/spec/05-keys-privacy-switches.md`, section 6.8

`await filmPlaces(production)` looks at the film once, as a play is set up. Make a new one if the film is changed. Then:

- `place(scene, variables)` gives the `Progress` to save, or null if the film has no such scene. It leaves out every variable that `whatMayBeSaved` doesn't allow, and any value that doesn't fit;
- `read(progress)` gives the scene and the values to start from, or `'changed'` if the film is different now or anything in the file doesn't fit it.

It saves and reads nothing itself: that's `PupilFolder` in `@storystage/host`.
