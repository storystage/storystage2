# Move pictures

Records the small moving pictures beside each move in the code editors' menus ([spec 14](../../docs/spec/14-editors.md) section 2.3 item 7): `doMove`'s 30 moves, the 8 ways of walking and the 5 gestures. The owner chose them on 18 December 2026.

```
pnpm backstage:fetch
pnpm moves:record                 # all 43, and the list: about a minute
pnpm moves:record chop sneaking   # only these
```

It plays each move on the real stage, in Edge with software rendering, so a picture always shows what the stage does. It writes to `apps/studio/public/moves/`, which is committed:

- `<type>.<value>.webp`, a loop, and `<type>.<value>.still.webp`, one frame of it, both 96 px square;
- `index.json`, the list the studio reads (`movePictures.ts`).

Each picture's frames in a row go to `tools/move-pictures/out/`, which isn't committed. Look at them before committing: that's what found the moves that left the picture.

**Record again** when a move, way or gesture is added, or its clip changes. The tests fail if a menu entry has no picture, or a clip's length has changed; a clip that changes at the same length needs a person to notice.

## How each is taken

- **One that keeps going** (push-ups, a walk) plays three times round, and the middle one is recorded, so its end joins its beginning.
- **One that plays once** (a chop, a wave) has 0.3 s of standing still each side.
- **A walk** is on the spot, with pebbles passing at the pace the stage walks that character, so backwards and sideways show which way it's going.
- **Appearing** begins with nobody there, and ends the picture at the ground, so it comes in from the air or up out of the ground.
- **A nod** is a close-up, and **pointing** is seen from the side.

The character is Niamh (`makehuman/Biped/p06`, CC0): a jacket and jeans of different colours, and long limbs, so a small picture is clear. `LOOK` in `src/cli.ts` changes it.
