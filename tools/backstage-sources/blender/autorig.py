"""WP3.6: gives a found character a humanoid skeleton, headless, in Blender (spec 17, section 3).

Run by the assets repository's "Rig found characters" workflow. Blender is a GPL build tool and is
never linked into the app (CLAUDE.md, rule 8); the models keep their own licences.

    blender -b --python-exit-code 1 --python autorig.py -- <rigs.json> <models folder> <previews folder>

A previews folder of `-` draws none. The teachers' asset kit (`tools/asset-kit`) carries this script
as `rig.py` and runs it that way, in a Blender the teacher has installed.

`rigs.json` sits beside the original files and lists them:

    {"models": [{"name": "grandmother", "file": "Granny.glb",
                 "landmarks": {"hips": 0.4}, "still": ["arms"]}]}

For each model it:

1. imports the file (glTF or FBX), drops any skeleton, clips and flat ground plane it brought, and
   joins its meshes, standing on the ground at the middle; `turn` (degrees about the vertical,
   anticlockwise seen from above) first turns a model made facing the side to face the front;
2. finds the joints from the shape, as a person standing in a T-pose facing the front: the arms
   are the widest part, the legs the two columns at the bottom, and the rest is in proportion.
   `landmarks` overrides any of them as a fraction of the height (`hips`, `shoulders`, `knees`)
   or of the half-width (`shoulderWidth`, `legWidth`). `hand`, `[how far out, height]`, says where
   the fingertips are when the arms are held out at an angle but can't be followed: a backpack
   behind them, say. The arm runs straight there from the shoulder;
3. makes a skeleton with our joint names (spec 17, section 2a: VRM's humanoid bones), so the joint
   map reads it as it is, and the stage poses it as any humanoid resting in a T-pose;
4. binds the mesh to it with Blender's automatic weights. Those miss a surface cut into loose
   pieces, as a glTF's often is, so any corner they leave out takes the weights of the same model
   joined up, or else goes to its nearest bone. A part in `still` (`arms`, `legs`, `head`) keeps its bones but moves no mesh:
   a cloak that hides its arms shouldn't be pulled about by them. `whole` takes every corner's
   weights from the joined-up model: for a model made of loose flat pieces, which would come apart.
   `rigid` moves each loose part but the biggest (a backpack, a hose, an eye) with one bone of the
   middle, by its height, so it doesn't bend or follow an arm;
5. exports a binary glTF, and renders it at rest and posed (arms down, a step, the head turned),
   so a reviewer can see how the skin bends.

It writes `rig-report.json` beside the models: the joints found and how each was found.
"""

import json
import math
import os
import sys
import traceback

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.kdtree import KDTree

# Our joint names (VRM 1.0 humanoid bones) and the parts `still` may name.
PARTS = {
    "arms": [f"{s}{b}" for s in ("left", "right") for b in ("Shoulder", "UpperArm", "LowerArm", "Hand")],
    "legs": [f"{s}{b}" for s in ("left", "right") for b in ("UpperLeg", "LowerLeg", "Foot", "Toes")],
    "head": ["neck", "head"],
}


def clear_scene():
    bpy.ops.wm.read_homefile(use_empty=True)
    for action in list(bpy.data.actions):
        bpy.data.actions.remove(action)


def import_model(path):
    ext = os.path.splitext(path)[1].lower()
    if ext in (".glb", ".gltf"):
        bpy.ops.import_scene.gltf(filepath=path)
    elif ext == ".fbx":
        bpy.ops.import_scene.fbx(filepath=path)
    else:
        raise ValueError(f"Can't read {ext} files: give a glTF or an FBX")


def select_only(objs, active=None):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = active or (objs[0] if objs else None)


def one_mesh(turn=0.0):
    """The model's meshes as one object, in world space, without the skeleton or clips it came with,
    turned `turn` degrees about the vertical (anticlockwise seen from above) so it faces the front."""
    scene = bpy.context.scene
    meshes = [o for o in scene.objects if o.type == "MESH"]
    if not meshes:
        raise ValueError("The file has no meshes")
    for m in meshes:
        for mod in list(m.modifiers):
            if mod.type == "ARMATURE":
                m.modifiers.remove(mod)
        m.animation_data_clear()
        m.vertex_groups.clear()
    select_only(meshes)
    bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    for o in list(scene.objects):
        if o.type != "MESH":
            bpy.data.objects.remove(o, do_unlink=True)
    for action in list(bpy.data.actions):
        bpy.data.actions.remove(action)

    # A flat plane at the feet is a ground or a shadow, not the character.
    removed = []
    zs_all = np.concatenate([corners(m)[:, 2] for m in meshes])
    height = zs_all.max() - zs_all.min()
    for m in list(meshes):
        z = corners(m)[:, 2]
        if z.max() - z.min() < 0.01 * height and z.mean() < zs_all.min() + 0.05 * height:
            removed.append(m.name)
            meshes.remove(m)
            bpy.data.objects.remove(m, do_unlink=True)

    select_only(meshes)
    if len(meshes) > 1:
        bpy.ops.object.join()
    body = bpy.context.view_layer.objects.active
    body.name = "body"

    # A model made facing the side is turned to face the front, as the joints are found from it.
    if turn:
        body.data.transform(Matrix.Rotation(math.radians(turn), 4, "Z"))
        body.data.update()

    # Standing on the ground, at the middle.
    v = corners(body)
    shift = Vector(((v[:, 0].max() + v[:, 0].min()) / -2, (v[:, 1].max() + v[:, 1].min()) / -2, -v[:, 2].min()))
    body.data.transform(Matrix.Translation(shift))
    body.data.update()
    return body, removed


def corners(obj):
    co = np.empty(len(obj.data.vertices) * 3)
    obj.data.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3)
    m = np.array(obj.matrix_world)
    return co @ m[:3, :3].T + m[:3, 3]


def surface(obj, count=40_000):
    """Points spread evenly over the model: a simple one has too few corners to follow an arm by."""
    obj.data.calc_loop_triangles()
    tris = np.array([t.vertices for t in obj.data.loop_triangles])
    a, b, c = (corners(obj)[tris[:, i]] for i in range(3))
    area = np.linalg.norm(np.cross(b - a, c - a), axis=1)
    pick = np.random.default_rng(1)
    at = pick.choice(len(tris), count, p=area / area.sum())
    s, t = pick.random((2, count, 1))
    over = s + t > 1
    s, t = np.where(over, 1 - s, s), np.where(over, 1 - t, t)
    return a[at] + s * (b - a)[at] + t * (c - a)[at]


def slanted_arms(points):
    """Arms held out at an angle, as many characters are made: points along the arm from the shoulder
    to the tip, each as (how far out, depth, height). None if they're level, hang straight down, or can't be told from the body.

    It follows the arm in from the hand until it grows thick, which is the body."""
    out, height = np.abs(points[:, 0]), points[:, 2].max()
    half = out.max()
    along = []
    step = 0.03 * half
    for far in np.arange(half, 0.1 * half, -step):
        s = points[(out <= far) & (out > far - step)]
        if along and len(s):
            # The part of this slice that goes on from the last, up and down to the first gap.
            z = np.sort(s[:, 2])
            gap = np.diff(z) > 0.025 * height
            piece = np.concatenate([[0], np.cumsum(gap)])
            here = piece[np.abs(z - along[-1][2]).argmin()]
            low, high = z[piece == here][[0, -1]]
            s = s[(s[:, 2] >= low) & (s[:, 2] <= high)]
        if len(s) < 12:
            break
        low, high = np.percentile(s[:, 2], (5, 95))
        # Not the hand itself, which may be wide. A sleeve grows a little, and the body a lot.
        if len(along) > 8 and high - low > 1.7 * np.median([a[3] for a in along[4:]]):
            break
        along.append((far - step / 2, float(np.median(s[:, 1])), float((low + high) / 2), high - low))
    if len(along) < 10:
        return None
    a = np.array(along)
    slope, start = np.polyfit(a[2:, 0], a[2:, 2], 1)
    if np.abs(a[2:, 2] - (slope * a[2:, 0] + start)).max() > 0.04 * height:
        return None
    inner = float(a[-1, 0])
    if abs(slope) * (half - inner) < 0.05 * height:
        return None
    # Straight, seen from the front; from the side, it may bend forward at the elbow.
    x = np.concatenate([[inner], a[-2:0:-1, 0], [half]])
    return np.column_stack([x, np.interp(x, a[::-1, 0], a[::-1, 1]), slope * x + start])


def arm_to(points, out, up, hand):
    """An arm from a shoulder `out` from the middle and `up` high to a hand at `hand` (how far out,
    height), in the form `slanted_arms` gives: straight, and as deep as the model is along it."""
    x = np.linspace(out, hand[0], 12)
    z = np.interp(x, [out, hand[0]], [up, hand[1]])
    near = 0.04 * points[:, 2].max()
    depth = []
    for ax, az in zip(x, z):
        s = points[(np.abs(np.abs(points[:, 0]) - ax) < near) & (np.abs(points[:, 2] - az) < near)]
        depth.append(float((s[:, 1].min() + s[:, 1].max()) / 2) if len(s) else np.nan)
    known = ~np.isnan(depth)
    if not known.any():
        raise ValueError("hand: the model has nothing between the shoulder and there")
    return np.column_stack([x, np.interp(x, x[known], np.array(depth)[known]), z])


def landmarks(v, overrides, arms=None):
    """The joints of a person standing in a T-pose, facing -Y (glTF's +Z), from the shape. `arms`
    is where they are if they aren't level."""
    how = {}
    x, y, z = v[:, 0], v[:, 1], v[:, 2]
    height = z.max()
    half = np.abs(x).max()

    def band(lo, hi):
        return v[(z >= lo * height) & (z <= hi * height)]

    def depth(points, fallback=0.0):
        return float(np.median(points[:, 1])) if len(points) else fallback

    # The arms: the widest part, if they reach well beyond the body.
    wide = v[np.abs(x) > 0.75 * half]
    shoulders = overrides.get("shoulders")
    if arms is not None and shoulders is not None and abs(arms[0][2] / height - shoulders) > 0.1:
        arms = None  # a hat's brim, perhaps
    if shoulders is None:
        shoulders = float(np.median(wide[:, 2]) / height) if len(wide) else 0.7
        how["shoulders"] = "the widest part"
        if arms is not None:
            shoulders = float(arms[0][2] / height)
            how["shoulders"] = "where the arms leave the body"
    else:
        how["shoulders"] = "given"
    below = band(shoulders - 0.14, shoulders - 0.05)
    torso = float(np.percentile(np.abs(below[:, 0]), 90)) if len(below) else 0.3 * half
    arms_out = half > 1.6 * torso
    how["arms"] = "outstretched" if arms_out else "not outstretched: placed level with the shoulders"
    shoulder_x = overrides.get("shoulderWidth", min(torso, 0.6 * half) / half) * half
    tip = half if arms_out else max(half, 2.5 * shoulder_x)
    if arms is not None:
        how["arms"] = "held out at an angle"
        torso, tip = arms[0][0], float(arms[-1][0])
        shoulder_x = overrides.get("shoulderWidth", torso / half) * half

    # The legs: two columns at the bottom, joined at the crotch.
    feet = band(0, 0.06)
    split = len(feet) and not np.any(np.abs(feet[:, 0]) < 0.12 * torso)
    hips = overrides.get("hips")
    if hips is None:
        hips = 0.45 * shoulders / 0.7
        if split:
            for step in np.arange(0.06, 0.65, 0.01):
                s = band(step, step + 0.01)
                if len(s) and np.any(np.abs(s[:, 0]) < 0.12 * torso):
                    hips = float(step) + 0.03
                    break
            how["hips"] = "where the legs meet"
        else:
            how["hips"] = "in proportion: the legs are hidden (a long skirt or cloak)"
    else:
        how["hips"] = "given"
    leg_x = overrides.get("legWidth")
    leg_x = leg_x * half if leg_x is not None else (
        float(np.median(np.abs(feet[:, 0]))) if split else 0.45 * torso
    )
    knees = overrides.get("knees", (hips + 0.05) / 2)
    toe_y = float(feet[:, 1].min()) if len(feet) else -0.1 * height

    spine = hips + 0.3 * (shoulders - hips)
    chest = hips + 0.65 * (shoulders - hips)
    neck = shoulders + 0.03
    head = neck + 0.05
    centre = {
        "hips": depth(band(hips - 0.03, hips + 0.03)),
        "spine": depth(band(spine - 0.03, spine + 0.03)),
        "chest": depth(band(chest - 0.03, chest + 0.03)),
        "neck": depth(band(neck - 0.03, neck + 0.03)),
        "head": depth(band(head, 1.0)),
    }
    p = {
        "hips": (0, centre["hips"], hips * height),
        "spine": (0, centre["spine"], spine * height),
        "chest": (0, centre["chest"], chest * height),
        "neck": (0, centre["neck"], neck * height),
        "head": (0, centre["head"], head * height),
        "top": (0, centre["head"], height),
    }
    arm_y = depth(wide, centre["chest"]) if arms_out else centre["chest"]
    for side, sign in (("left", 1), ("right", -1)):
        reach = tip - shoulder_x
        p[f"{side}Shoulder"] = (sign * 0.2 * shoulder_x, arm_y, shoulders * height)
        p[f"{side}UpperArm"] = (sign * shoulder_x, arm_y, shoulders * height)
        p[f"{side}LowerArm"] = (sign * (shoulder_x + 0.42 * reach), arm_y, shoulders * height)
        p[f"{side}Hand"] = (sign * (shoulder_x + 0.8 * reach), arm_y, shoulders * height)
        p[f"{side}Fingers"] = (sign * tip, arm_y, shoulders * height)
        if arms is not None:
            # Along the arm, from where the shoulder has been put.
            for joint, t in (("UpperArm", 0), ("LowerArm", 0.42), ("Hand", 0.8), ("Fingers", 1)):
                ax = shoulder_x + t * (tip - shoulder_x)
                az = shoulders * height + t * (arms[-1][2] - shoulders * height)
                p[f"{side}{joint}"] = (sign * ax, float(np.interp(ax, arms[:, 0], arms[:, 1])), az)
        p[f"{side}UpperLeg"] = (sign * leg_x, centre["hips"], hips * height)
        p[f"{side}LowerLeg"] = (sign * leg_x, centre["hips"], knees * height)
        p[f"{side}Foot"] = (sign * leg_x, centre["hips"], 0.05 * height)
        p[f"{side}Toes"] = (sign * leg_x, toe_y, 0.01 * height)
    fractions = {"shoulders": shoulders, "hips": hips, "knees": knees, "shoulderWidth": shoulder_x / half,
                 "legWidth": leg_x / half}
    return p, fractions, how


# Each bone runs from its joint to the next one along; parents first.
BONES = [
    ("hips", None, "hips", "spine"),
    ("spine", "hips", "spine", "chest"),
    ("chest", "spine", "chest", "neck"),
    ("neck", "chest", "neck", "head"),
    ("head", "neck", "head", "top"),
] + [
    bone
    for s in ("left", "right")
    for bone in (
        (f"{s}Shoulder", "chest", f"{s}Shoulder", f"{s}UpperArm"),
        (f"{s}UpperArm", f"{s}Shoulder", f"{s}UpperArm", f"{s}LowerArm"),
        (f"{s}LowerArm", f"{s}UpperArm", f"{s}LowerArm", f"{s}Hand"),
        (f"{s}Hand", f"{s}LowerArm", f"{s}Hand", f"{s}Fingers"),
        (f"{s}UpperLeg", "hips", f"{s}UpperLeg", f"{s}LowerLeg"),
        (f"{s}LowerLeg", f"{s}UpperLeg", f"{s}LowerLeg", f"{s}Foot"),
        (f"{s}Foot", f"{s}LowerLeg", f"{s}Foot", f"{s}Toes"),
    )
]


def make_skeleton(points, still):
    data = bpy.data.armatures.new("skeleton")
    rig = bpy.data.objects.new("skeleton", data)
    bpy.context.scene.collection.objects.link(rig)
    select_only([rig])
    bpy.ops.object.mode_set(mode="EDIT")
    made = {}
    for name, parent, head, tail in BONES:
        b = data.edit_bones.new(name)
        b.head = points[head]
        b.tail = points[tail]
        if parent:
            b.parent = made[parent]
            b.use_connect = name not in ("leftShoulder", "rightShoulder", "leftUpperLeg", "rightUpperLeg")
        made[name] = b
    bpy.ops.object.mode_set(mode="OBJECT")
    quiet = {n for part in still for n in PARTS[part]}
    for b in data.bones:
        b.use_deform = b.name not in quiet
    return rig


def unweighted(body):
    """The corners no bone moves yet."""
    return [v.index for v in body.data.vertices if not any(g.weight > 0 for g in v.groups)]


def welded_weights(body, rig, missed):
    """Gives the corners Blender missed the weights of the same model with its split corners joined.

    A glTF splits a corner wherever its colour or shading changes, which cuts the surface into loose
    pieces, and Blender's weights need it whole. So a copy is joined up and bound, and each missed
    corner takes the weights of the nearest corner of the copy that has some.
    """
    copy = body.copy()
    copy.data = body.data.copy()
    copy.parent = None
    copy.modifiers.clear()
    copy.vertex_groups.clear()
    bpy.context.scene.collection.objects.link(copy)
    mesh = bmesh.new()
    mesh.from_mesh(copy.data)
    size = max(v.co.z for v in mesh.verts) - min(v.co.z for v in mesh.verts)
    bmesh.ops.remove_doubles(mesh, verts=mesh.verts, dist=size * 1e-4)
    mesh.to_mesh(copy.data)
    mesh.free()
    select_only([copy, rig], active=rig)
    bpy.ops.object.parent_set(type="ARMATURE_AUTO")
    names = {g.index: g.name for g in copy.vertex_groups}
    given = [(v.co.copy(), [(names[g.group], g.weight) for g in v.groups if g.weight > 0]) for v in copy.data.vertices]
    given = [(co, weights) for co, weights in given if weights]
    bpy.data.objects.remove(copy)
    if not given:
        return
    tree = KDTree(len(given))
    for i, (co, _) in enumerate(given):
        tree.insert(co, i)
    tree.balance()
    for i in missed:
        _, nearest, _ = tree.find(body.data.vertices[i].co)
        for name, weight in given[nearest][1]:
            group = body.vertex_groups.get(name) or body.vertex_groups.new(name=name)
            group.add([i], weight, "REPLACE")


def bind(body, rig, whole=False):
    """Blender's automatic weights (or, for a `whole` model, none of them); then, for the corners they missed, those of the joined-up model;
    then the nearest moving bone. Says how many each of the last two gave."""
    select_only([body, rig], active=rig)
    bpy.ops.object.parent_set(type="ARMATURE_AUTO")
    if whole:
        for group in body.vertex_groups:
            group.remove(range(len(body.data.vertices)))
    split = unweighted(body)
    if split:
        welded_weights(body, rig, split)
    missed = unweighted(body)
    if missed:
        moving = [b for b in rig.data.bones if b.use_deform]
        heads = np.array([b.head_local for b in moving])
        tails = np.array([b.tail_local for b in moving])
        co = np.array([body.data.vertices[i].co for i in missed])
        d = tails - heads
        t = np.clip(((co[:, None, :] - heads) * d).sum(-1) / np.maximum((d * d).sum(-1), 1e-9), 0, 1)
        nearest = np.linalg.norm(co[:, None, :] - (heads + t[..., None] * d), axis=-1).argmin(1)
        for i, b in zip(missed, nearest):
            group = body.vertex_groups.get(moving[b].name) or body.vertex_groups.new(name=moving[b].name)
            group.add([i], 1.0, "REPLACE")
    return len(split) - len(missed), len(missed)


def hold_parts(body, rig):
    """Each loose part but the biggest moves with one bone: the head, chest, spine or hips, whichever
    its middle is level with. Says how many parts that was."""
    mesh = bmesh.new()
    mesh.from_mesh(body.data)
    mesh.verts.ensure_lookup_table()
    size = max(v.co.z for v in mesh.verts) - min(v.co.z for v in mesh.verts)
    # Split corners at one place are one corner, so a part is what's joined there or by an edge.
    root = list(range(len(mesh.verts)))

    def top(i):
        while root[i] != i:
            root[i] = root[root[i]]
            i = root[i]
        return i

    tree = KDTree(len(mesh.verts))
    for v in mesh.verts:
        tree.insert(v.co, v.index)
    tree.balance()
    for v in mesh.verts:
        for _, other, _ in tree.find_range(v.co, size * 1e-4):
            root[top(other)] = top(v.index)
    for e in mesh.edges:
        root[top(e.verts[0].index)] = top(e.verts[1].index)
    parts = {}
    for v in mesh.verts:
        parts.setdefault(top(v.index), []).append((v.index, v.co.z))
    mesh.free()
    loose = sorted(parts.values(), key=len)[:-1]
    middle = [rig.data.bones[n] for n in ("hips", "spine", "chest", "head")]
    for part in loose:
        z = (min(z for _, z in part) + max(z for _, z in part)) / 2
        bone = [b for b in middle if b.head_local.z <= z][-1:] or middle[:1]
        corners_of = [i for i, _ in part]
        for group in body.vertex_groups:
            group.remove(corners_of)
        group = body.vertex_groups.get(bone[0].name) or body.vertex_groups.new(name=bone[0].name)
        group.add(corners_of, 1.0, "REPLACE")
    return len(loose)


def export(body, rig, path):
    select_only([rig, body], active=rig)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_skins=True,
        export_animations=False,
        export_morph=False,
        export_yup=True,
    )


def render(glb, png, posed):
    """A front view of the exported file in an empty scene; posed, it bends the arms, a leg and the head."""
    clear_scene()
    bpy.ops.import_scene.gltf(filepath=glb)
    scene = bpy.context.scene
    rig = next(o for o in scene.objects if o.type == "ARMATURE")
    if posed:
        turns = {
            "leftUpperArm": ("Y", 60), "rightUpperArm": ("Y", -60),
            "leftLowerArm": ("Z", 45), "leftUpperLeg": ("X", -35),
            "leftLowerLeg": ("X", 30), "head": ("Z", 30),
        }
        for name, (axis, degrees) in turns.items():
            pb = rig.pose.bones.get(name)
            if pb is None:
                continue
            pb.rotation_mode = "XYZ"
            # Turned about the world's axes, whatever the bone's own.
            world = {"X": Vector((1, 0, 0)), "Y": Vector((0, 1, 0)), "Z": Vector((0, 0, 1))}[axis]
            local = (pb.bone.matrix_local.to_3x3().inverted() @ world).normalized()
            pb.rotation_mode = "AXIS_ANGLE"
            pb.rotation_axis_angle = (math.radians(degrees), *local)
        bpy.context.view_layer.update()
    meshes = [o for o in scene.objects if o.type == "MESH"]
    pts = np.concatenate([corners(m) for m in meshes])
    xs, zs = pts[:, 0], pts[:, 2]
    camera = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
    camera.data.type = "ORTHO"
    camera.data.ortho_scale = max(zs.max() - zs.min(), xs.max() - xs.min()) * 1.15
    # At rest from the front; posed from three-quarters, so a step forward shows.
    turn = math.radians(35 if posed else 0)
    middle = ((xs.max() + xs.min()) / 2, (pts[:, 1].max() + pts[:, 1].min()) / 2, (zs.max() + zs.min()) / 2)
    camera.location = (middle[0] + 10 * math.sin(turn), middle[1] - 10 * math.cos(turn), middle[2])
    camera.rotation_euler = (math.pi / 2, 0, turn)
    scene.collection.objects.link(camera)
    scene.camera = camera
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy = 2.5
    sun.rotation_euler = (math.radians(70), 0, math.radians(-25))
    scene.collection.objects.link(sun)
    world = bpy.data.worlds.new("world")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.85, 0.85, 0.85, 1)
    scene.world = world
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 24
    scene.view_settings.view_transform = "Standard"
    scene.render.resolution_x = 400
    scene.render.resolution_y = 400
    scene.render.filepath = png
    bpy.ops.render.render(write_still=True)


def main():
    args = sys.argv[sys.argv.index("--") + 1 :]
    rigs_file, models, previews = args
    folder = os.path.dirname(os.path.abspath(rigs_file))
    with open(rigs_file, encoding="utf-8") as f:
        rigs = json.load(f)["models"]
    os.makedirs(models, exist_ok=True)
    draw = previews != "-"
    if draw:
        os.makedirs(previews, exist_ok=True)
    report = []
    for spec in rigs:
        name = spec["name"]
        try:
            unknown = set(spec.get("still", [])) - set(PARTS)
            if unknown:
                raise ValueError(f"still may name only {', '.join(PARTS)}, not {', '.join(sorted(unknown))}")
            clear_scene()
            import_model(os.path.join(folder, spec["file"]))
            turn = spec.get("turn", 0)
            if not isinstance(turn, (int, float)) or isinstance(turn, bool) or not -180 <= turn <= 180:
                raise ValueError("turn is degrees about the vertical, from -180 to 180")
            body, removed = one_mesh(turn)
            given = spec.get("landmarks", {})
            arms = None
            if "hand" in given:
                if "shoulders" not in given or "shoulderWidth" not in given:
                    raise ValueError("hand needs shoulders and shoulderWidth too")
                points = surface(body)
                height, half = points[:, 2].max(), np.abs(points[:, 0]).max()
                out, up = given["hand"]
                arms = arm_to(
                    points,
                    given["shoulderWidth"] * half,
                    given["shoulders"] * height,
                    (out * half, up * height),
                )
            elif "arms" not in spec.get("still", []):
                arms = slanted_arms(surface(body))
            points, fractions, how = landmarks(corners(body), given, arms)
            rig = make_skeleton(points, spec.get("still", []))
            joined, missed = bind(body, rig, spec.get("whole", False))
            held = hold_parts(body, rig) if spec.get("rigid") else 0
            glb = os.path.join(models, f"{name}.glb")
            export(body, rig, glb)
            if draw:
                render(glb, os.path.join(previews, f"{name}.png"), posed=False)
                render(glb, os.path.join(previews, f"{name}-posed.png"), posed=True)
            entry = {
                "name": name,
                "file": spec["file"],
                "removed": removed,
                **({"turn": turn} if turn else {}),
                "landmarks": {k: round(v, 3) for k, v in fractions.items()},
                "how": how,
                "still": spec.get("still", []),
                **({"whole": True} if spec.get("whole") else {}),
                **({"rigidParts": held} if held else {}),
                "cornersJoined": joined,
                "cornersNearestBone": missed,
                "bytes": os.path.getsize(glb),
            }
            report.append(entry)
            print(f"rigged {name}: {json.dumps(entry)}", flush=True)
        except Exception as e:  # one model's failure is reported; the rest are still rigged
            traceback.print_exc()
            report.append({"name": name, "error": str(e)})

    with open(os.path.join(models, "rig-report.json"), "w", encoding="utf-8") as f:
        json.dump(report, f, indent=2)
    if draw:
        with open(os.path.join(previews, "README.md"), "w", encoding="utf-8") as f:
            f.write("# Found characters, rigged: previews\n\n")
            f.write("Rendered from the exported glTF files, at rest and posed (arms down, a step, the head turned).\n\n")
            f.write("| Model | At rest | Posed |\n|---|---|---|\n")
            for r in report:
                if "error" not in r:
                    f.write(f"| {r['name']} | ![]({r['name']}.png) | ![]({r['name']}-posed.png) |\n")
    failed = [r["name"] for r in report if "error" in r]
    if failed:
        raise SystemExit(f"Could not rig: {', '.join(failed)}")


if __name__ == "__main__":
    main()
