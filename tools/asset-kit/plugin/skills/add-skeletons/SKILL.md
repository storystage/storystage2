---
name: add-skeletons
description: Gives a 3D person or character without a skeleton one that StoryStage understands, so it can walk and gesture, using Blender (free), and guides a teacher through installing Blender. Use when someone says "this character can't walk in StoryStage", "it says prop only", "add a skeleton", "rig this character", "how do I install Blender", or when a person a film needs to walk comes out as "Prop only".
---

# Give a character a skeleton

A character walks and gestures in StoryStage only if it has a skeleton StoryStage knows. Without one it's "Prop only": it can move and turn like a statue. This makes the skeleton.

The tool is `node "${CLAUDE_PLUGIN_ROOT}/tools/storystage-assets.mjs"` (written `KIT` below).

## 1. Is it worth it?

Try the easy ways first, and say which you think is best:

- **Does it need to walk?** A shopkeeper behind a counter doesn't. "Prop only" is fine.
- **Would another character do?** StoryStage has many who walk already (`KIT backstage "<words>"`), and so have the sources in `find-assets`. That's quicker, and always works.

It works only for a **person-shaped character**: two arms, two legs, standing up, with the arms held away from the body, level or at an angle. It doesn't work for:

- animals on four legs, birds, fish, snakes
- anybody sitting, crouching, running or holding something with both hands
- drawings and cut-outs, which are flat
- a character whose arms hang against its body or are joined to it, as many statues' and scans' are

Say so before the teacher installs anything. **The licence must allow changes**: CC0, CC BY and CC BY-SA do.

## 2. Is Blender there?

Run `KIT blender`. If it isn't found, ask whether they have it. If they don't, explain why it's needed, and give them the steps for their computer from `${CLAUDE_PLUGIN_ROOT}/references/blender.md`. Then **stop and wait**. Never download or install it for them.

## 3. Make the skeleton

`KIT rig "<model>" --name "Gran" --height 1.6 --out "<the lesson folder>"`

- Look at the "(views)" picture first (`KIT model … --kind person`). It must stand upright and face the front: use `--turn` and `--tilt` as you do there.
- It takes the files StoryStage does, and **.fbx** as well. For an .fbx, look at the result with care, as it can't be tried first.
- If Blender can't be reached from here, it says so and leaves a folder ready. Give the teacher the five steps in `references/blender.md`, wait, then run `KIT rigged "<that folder>"`.

## 4. Look at it bend

Open "<name> (posed).png": standing, walking, pointing and sitting. Is each arm and leg bending where it should? Is anything torn, stretched or left behind?

| What you see | Try again with |
|---|---|
| A cloak, sleeves or wide clothes pulled about by the arms | `--still arms` |
| A long skirt or robe torn by the legs | `--still legs` |
| A big hat, hood or beard bending with the head | `--still head` |
| Shoulders or arms bending too high or too low | `--shoulders 0.75` (a share of its height: 0 is the feet, 1 the top) |
| Legs bending too high or too low | `--hips 0.45`, `--knees 0.25` |

It prints the shares it found, so change those a little at a time. "Still" parts stay as they are, so arms kept still don't gesture: tell the teacher.

After three tries that look wrong, stop. Say honestly that this one won't work, and offer a character that walks already.

## 5. Show the teacher, then use it

**Show them the posed picture and ask if they're happy** before it goes in the pack. Then use "<name> (with skeleton).glb" in the pack's list, with `"kind": "person"` and the **original** page, maker, title and licence. The teacher's own file isn't changed.
