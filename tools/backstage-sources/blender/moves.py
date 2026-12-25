"""3.13: gives a rigged character the walk another model's maker animated, headless, in Blender (spec 17, section 3).

    blender -b --python-exit-code 1 --python moves.py -- <moves.json> <rigged models folder> [name ...]

Run it after `autorig.py` or `animals.py` has made the character's skeleton: it adds the clips to that
file. `moves.json` sits beside the files it takes the moves from, and says which go to whom:

    {"skeletons": {"ape.glb": {"spine.01": "spineBase", "upper_arm.": "frontShoulder"}},
     "models": [{"name": "gorilla", "from": "ape.glb", "stance": "Idle",
                 "clips": {"walk": "KnuckleWalk", "run": "Gallop"}}]}

`stance` is the clip whose first moment stands as the character rests (left out, the other model's own
rest does). The body, neck and head turn as far from their rest as the other model's do from that
stance. An arm that isn't walked on hangs the way the other model's does. Each foot, and each hand walked on, follows the other model's path over the
ground, by how much longer or shorter the character's leg is, and its knee or elbow bends to reach,
the way it bends at rest (or, if it's nearly straight, the way the other model's does): so
the two needn't be the same shape, and no foot sinks or floats. `feet` is how much of the
other model's turn a foot, or a hand walked on, takes, 1 if left out: less for long, flat ones. The last moment is
the first again, so the clip loops.
"""

import json
import os
import sys

import bpy
from mathutils import Matrix, Quaternion

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import autorig as rigging  # noqa: E402

FPS = 30
# A limb whose middle joint is less than this share of its length off the line is nearly straight.
STRAIGHT = 0.12


def armature_in(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.data.objects if o not in before]
    return next(o for o in new if o.type == "ARMATURE"), new


def play(rig, action):
    """Shows one of the rig's clips, and nothing else of its."""
    data = rig.animation_data or rig.animation_data_create()
    for track in data.nla_tracks:
        track.mute = True
    data.action = action
    if action.slots:
        data.action_slot = action.slots[0]


def turns(rig, bones):
    """How each of the bones is turned in the world just now."""
    bpy.context.view_layer.update()
    return {b: (rig.matrix_world @ rig.pose.bones[b].matrix).to_quaternion() for b in bones}


def moment(frame):
    bpy.context.scene.frame_set(int(frame), subframe=frame % 1)


def head(rig, bone):
    return rig.matrix_world @ rig.pose.bones[bone].head


def set_turn(rig, bone, turned):
    """Turns a bone in the world, leaving it where its parent holds it."""
    pose = rig.pose.bones[bone]
    pose.matrix = Matrix.LocRotScale(pose.head, rig.matrix_world.to_quaternion().inverted() @ turned, None)
    pose.location = (0, 0, 0)
    bpy.context.view_layer.update()


def limbs_of(names):
    """The limbs that walk: the joint at the top, the knee or elbow, and the foot or hand walked on."""
    found = []
    for upper in names:
        for ends in (("Shoulder", "Knee", "Ankle"), ("Hip", "Knee", "Hock"), ("UpperLeg", "LowerLeg", "Foot")):
            limb = [upper.replace(ends[0], end) for end in ends]
            if upper.endswith(ends[0]) and all(n in names for n in limb):
                found.append(limb)
    return found


def bend(at, limb):
    """Which way a limb's middle joint is off the line from its top to its end, and how far."""
    a, b, c = (at[j] for j in limb)
    straight = (c - a).normalized()
    return (b - a) - straight * (b - a).dot(straight)


def reach(rig, limb, rest, to, towards):
    """Turns the top two bones so the third starts at `to`, the joint between them bending `towards`."""
    upper, middle, end = limb
    top = head(rig, upper)
    first, second = ((rest["at"][b] - rest["at"][a]).length for a, b in ((upper, middle), (middle, end)))
    line = to - top
    far = min(max(line.length, abs(first - second) * 1.001), (first + second) * 0.999)
    line.normalize()
    along = (first**2 + far**2 - second**2) / (2 * far)
    out = (towards - line * towards.dot(line)).normalized()
    knee = top + line * along + out * max(first**2 - along**2, 0) ** 0.5
    for bone, a, b, way in ((upper, upper, middle, knee - top), (middle, middle, end, top + line * far - knee)):
        was = rest["at"][b] - rest["at"][a]
        set_turn(rig, bone, was.rotation_difference(way) @ rest["turn"][bone])


def borrow(target, source, joints, stance, clips, feet):
    """Works out each clip on the target, moment by moment. `joints` is {the source's bone: the target's}."""
    actions = {a.name: a for a in bpy.data.actions}
    missing = {c for c in [*clips.values(), *([stance] if stance else [])] if c not in actions}
    if missing:
        raise ValueError(f"No clip called {', '.join(sorted(missing))}: it has {', '.join(sorted(actions))}")
    order = [b.name for b in target.data.bones if b.name in joints.values()]  # parents first
    of = {mine: theirs for theirs, mine in joints.items()}
    limbs = limbs_of(order)
    bent = {bone for upper, middle, _ in limbs for bone in (upper, middle)}
    hangs = {}
    for side in ("left", "right"):
        upper, lower, hand = (side + part for part in ("UpperArm", "LowerArm", "Hand"))
        if all(b in order for b in (upper, lower, hand)):
            hangs.update({upper: (upper, lower), lower: (lower, hand), hand: (lower, hand)})
    hips = next(b for b in order if b in ("pelvis", "hips"))
    top = target.pose.bones[0]

    if stance:
        play(source, actions[stance])
        moment(0)
    else:
        source.data.pose_position = "REST"
    rest = {"turn": turns(target, order), "at": {b: head(target, b) for b in order}}
    standing = {"turn": turns(source, joints), "at": {b: head(source, b) for b in joints}}
    source.data.pose_position = "POSE"

    def height(at, limb):
        return at[limb[0]].z - at[limb[2]].z

    # How much bigger the character is, by its legs.
    legs = [limb for limb in limbs if not limb[0].startswith("front")]
    bigger = sum(height(rest["at"], leg) for leg in legs) / sum(
        height(standing["at"], [of[b] for b in leg]) for leg in legs
    )
    made = {}
    for name, theirs in clips.items():
        play(source, actions[theirs])
        start, end = actions[theirs].frame_range
        frames = []
        for k in range(steps := max(8, round(end - start))):
            moment(start + (end - start) * k / steps)
            now = {"turn": turns(source, joints), "at": {b: head(source, b) for b in joints}}
            moved = {b: (now["at"][of[b]] - standing["at"][of[b]]) * bigger for b in order}
            up = target.matrix_world.to_3x3().inverted() @ moved[hips]
            top.location = top.bone.matrix_local.to_3x3().inverted() @ up
            bpy.context.view_layer.update()
            for bone in order:
                if bone in bent:
                    continue
                turn = now["turn"][of[bone]] @ standing["turn"][of[bone]].inverted()
                if any(bone == limb[2] for limb in limbs):
                    turn = Quaternion().slerp(turn, feet)
                turned = turn @ rest["turn"][bone]
                for limb in (limb for limb in limbs if limb[2] == bone):
                    own = bend(rest["at"], limb)
                    straight = own.length < STRAIGHT * (rest["at"][limb[2]] - rest["at"][limb[0]]).length
                    towards = bend(now["at"], [of[j] for j in limb]) if straight else own
                    reach(target, limb, rest, rest["at"][bone] + moved[bone], towards)
                if bone in hangs:
                    # Whichever way the two arms are held at rest, they point the same way now. A hand
                    # keeps in line with its arm.
                    a, b = hangs[bone]
                    way = rest["at"][b] - rest["at"][a]
                    turn = way.rotation_difference(now["at"][of[b]] - now["at"][of[a]])
                    turned = turn @ rest["turn"][bone]
                set_turn(target, bone, turned)
            frames.append(({b: target.pose.bones[b].rotation_quaternion.copy() for b in order}, top.location.copy()))
        made[name] = [*frames, frames[0]]
    return order, top.name, made


def keep(target, order, top, name, frames):
    """One clip, as an action the exporter writes under its name."""
    action = bpy.data.actions.new(name)
    data = target.animation_data or target.animation_data_create()
    data.action = action
    last = {}
    for k, (rotations, up) in enumerate(frames):
        for bone in order:
            q = rotations[bone].copy()
            if bone in last and q.dot(last[bone]) < 0:
                q.negate()  # the same turn, the short way round
            last[bone] = q
            target.pose.bones[bone].rotation_quaternion = q
            target.pose.bones[bone].keyframe_insert("rotation_quaternion", frame=k)
        target.pose.bones[top].location = up
        target.pose.bones[top].keyframe_insert("location", frame=k)
    track = data.nla_tracks.new()
    track.name = name
    track.strips.new(name, 0, action).name = name
    data.action = None


def main():
    listed, models, *only = sys.argv[sys.argv.index("--") + 1 :]
    folder = os.path.dirname(os.path.abspath(listed))
    with open(listed, encoding="utf-8") as f:
        plan = json.load(f)
    for spec in plan["models"]:
        if only and spec["name"] not in only:
            continue
        rigging.clear_scene()
        bpy.context.scene.render.fps = FPS  # so every moment is a whole frame
        path = os.path.join(os.path.abspath(models), spec["name"] + ".glb")
        target, own = armature_in(path)
        for bone in target.pose.bones:
            bone.rotation_mode = "QUATERNION"
        source, theirs = armature_in(os.path.join(folder, spec["from"]))
        joints = plan["skeletons"][spec["from"]][spec.get("as", "Quadruped")]
        unknown = [b for b in joints if b not in source.pose.bones] + [b for b in joints.values() if b not in target.pose.bones]
        if unknown:
            raise ValueError(f"{spec['name']}: no joint called {', '.join(unknown)}")
        order, top, made = borrow(target, source, joints, spec.get("stance"), spec["clips"], spec.get("feet", 1))
        for o in theirs:
            bpy.data.objects.remove(o, do_unlink=True)
        for action in list(bpy.data.actions):
            bpy.data.actions.remove(action)
        for name in spec["clips"]:
            keep(target, order, top, name, made[name])
        for bone in target.pose.bones:
            bone.matrix_basis = Matrix.Identity(4)
        body = [o for o in own if o.type == "MESH" and o.parent == target]
        rigging.select_only([target, *body], active=target)
        bpy.ops.export_scene.gltf(
            filepath=path, export_format="GLB", use_selection=True, export_apply=False, export_skins=True,
            export_animations=True, export_animation_mode="NLA_TRACKS", export_force_sampling=False,
            export_morph=False, export_yup=True,
        )  # fmt: skip
        print(f"moves for {spec['name']}: {', '.join(spec['clips'])}", flush=True)


if __name__ == "__main__":
    main()
