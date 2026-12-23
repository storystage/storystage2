---
name: prepare-pictures
description: Turns drawings, paintings, photos and pictures into models StoryStage can import, as stand-up cut-outs, painted walls or floors, since StoryStage doesn't import pictures. Use when someone says "put the children's drawings in StoryStage", "use this picture as a background", "make a cut-out character from a drawing", "make a backdrop from our painting", or "import an image into StoryStage".
---

# Turn pictures into models

StoryStage imports models, not pictures, and its Backdrops shelf can't be added to. So a picture goes in as a flat model.

```
node "${CLAUDE_PLUGIN_ROOT}/tools/storystage-assets.mjs" picture "<picture>" --name "Class dragon" --as cutout --height 1.2 --out "<folder>"
```

| `--as`   | For                                                   | Size                                                          |
| -------- | ----------------------------------------------------- | ------------------------------------------------------------- |
| `cutout` | a character, animal, tree or sign, cut out like card  | `--height` in metres                                          |
| `wall`   | a painted backdrop, a poster, a view through a window | `--width` or `--height`; for a backdrop start at `--width 12` |
| `floor`  | a map, a rug, a pond, a pavement drawing              | `--width`                                                     |

PNG and JPEG go in. For HEIC, WebP, SVG or PDF, ask for a PNG or JPEG copy.

## Steps

1. Look at the picture first. Stop if it has a child's face or full name in it. Crop out a name written on the page.
2. Run the command. It saves the model, "(views)" from four sides, and for a cut-out "(cut out)", shown on blue. Open the "(cut out)" one: nothing missing, no table or hand left, and no blue inside the drawing.
3. If the cut is wrong, in this order:
   - table or hand showing: `--crop 10,5,10,0` takes that much per cent off the left, top, right and bottom
   - see-through inside: `--cut fill` keeps the paper in, cut loosely round the drawing. Use it for now, and suggest closing the outline and a new photo
   - still wrong: a better photo (below), or the whole rectangle with `--cut none`
4. For a pack, put the photo itself in the list with the same choices (`"as"`, `"cut"`, `"crop"`, `"height"`). In that list, cut-outs and floors are kind `prop`, walls are kind `set`. For the class's own work the licence is `own-work`, and its credit then reads "made by our class".

## A good photo of a drawing

Give the teacher this list:

- one drawing on each sheet of plain white paper, drawn large, with a thick dark outline **that has no gaps**, coloured in
- daylight, no flash, straight above, with the paper filling the picture and no table showing
- draw characters from the side or the front, standing, with nothing cut off by the paper's edge

An outline with a large gap comes out see-through inside.

## On the stage

- A cut-out moves, turns, grows and shrinks. It can't walk, and edge-on it's a thin line, so keep it facing the camera.
- Put a wall well behind everything (about 6 metres back) or it slices through the cast. Anything behind it is hidden.
- Two cut-outs of one character, such as a happy and a sad one, can swap places in the story.

Pictures found online follow the same licence rules as models: see `find-assets`. A photo of a poster, book page or toy is still a copy of somebody's work.
