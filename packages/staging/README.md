# @storystage/staging

Set the stage from the storyboard (WP10.10; `docs/spec/07-ux.md` section 7.2): what a scene's storyboard shows that its stage doesn't have yet, and the one step that places it. The studio's **Set up from storyboard** and the Prompter's `stage_scene` (spec 04 section 3.2) both call it, so the two always agree.

- **Owner:** S5
- **Why a package of its own:** S7's evaluation harness runs the Prompter outside the studio, in plain Node, and needs the same step. It can't live in `@storystage/production`, because it uses `@storystage/check`'s geometry and `@storystage/sketches`, which both depend on production (S4's review, 17 Nov).
- **Loads in plain Node:** no DOM, canvas or WebGL is touched when it loads (`scene.test.ts`).

| Use | Gives |
|---|---|
| `storyboardPlan(p, scene, backstage)` | What frame N.1 and the scene's heading ask for that the stage hasn't got: cast and props placed as the sketches show them, backdrop parts (one whose sketch is drawn is kept, whichever of that sketch's backdrops it is, and a night drawn is shown by the sky, not by swapping the ground), and a camera move when something would break the shot. What an Alice import drew isn't counted until the learner changes it (`plannedSketches`) |
| `placeFromStoryboard(p, scene, plan, label)` | One scene step placing the plan. Each object goes through `@storystage/production`'s `addObject`, so a placement the Prompter makes is refused in plain words, as a learner's own add would be (a `SceneRefusal`, with the object's name). The backdrop parts and the camera are set on the scene's set-up. It never moves an object already on the stage |
| `sketchedModels(p, scene)` | The models a scene's storyboard shows, in any frame, so the studio can tell new cast from old |
| `chosenPlan(…)` | The plan narrowed to what the learner ticked in Choose what to place |
| `sceneFrames`, `STANDARD_HEIGHT` | A scene's frames in order; a sketch's height on its frame at size 1 |
| `backdropPartOf`, `withBackdrop`, `withRoomOpen`, `withCamera`, `withSetup` | A scene's ground, sky or lighting, whether its Room is open, and its camera, as pure changes to a production |
| `partOfBackdrop`, `withChosenBackdrop` | The part a Backstage item sets (a shipped sky's class is `Scene`), and the scene with it chosen: a sky brings the lighting of its own name |
