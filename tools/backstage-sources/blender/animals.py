"""3.13: gives a found four-legged animal a skeleton it can walk with, headless, in Blender (spec 17, section 3).

The four-legged partner of `autorig.py`, whose helpers it uses:

    blender -b --python-exit-code 1 --python animals.py -- <animals.json> <models folder> [name ...]

`animals.json` sits beside the original files and lists them. With names, only those are made:

    {"models": [{"name": "beaver", "file": "../poly-google/beaver.glb",
                 "neck": [0.19, 0.46], "head": [0.11, 0.5]}]}

`neck` and `head` say where those joints are, as [how far from the nose to the tail, how high], each
from 0 to 1, as no shape says so by itself. The rest are found from the shape. For each animal it:

1. imports the file and stands it on the ground at the middle, facing the front (`turn`, as there);
2. finds its four feet, the patches that touch the ground on each side, and follows each leg up,
   slice by slice, to where it joins the body. `feet` gives [[across, along], [across, along]] for
   the front and back feet, `frontLeave` and `backLeave` the height at which the legs join, and
   `legTop` how high to look, for an animal whose belly or neighbouring leg hides them;
3. makes the skeleton with our Quadruped joint names (spec 17, section 2a);
4. weights each corner by how near it is to a leg's own line, blending over each joint, and shares
   the rest between the four spine joints, the neck and the head. Past `tail`, nothing follows a
   back leg;
5. with `stand`, [how far forward, bent back or not, how high the wrist's line ends], stands front
   legs that were made reaching forward under the shoulders. `flat` is how much of that turn the paw takes back;
6. exports a binary glTF.
"""

import json
import math
import os
import sys
import traceback

import bpy
import numpy as np
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import autorig as rigging  # noqa: E402

SIDES = ("Left", "Right")
SPINE = ("pelvis", "spineBase", "spineMiddle", "spineUpper")


def smooth(a, b, x):
    """0 at `a`, 1 at `b`, easing at both ends."""
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def patches(points, cell):
    """Points in groups that touch, seen from above."""
    cells = {}
    for i, key in enumerate(map(tuple, np.floor(points[:, :2] / cell).astype(int))):
        cells.setdefault(key, []).append(i)
    seen, groups = set(), []
    for start in cells:
        if start in seen:
            continue
        todo, group = [start], []
        seen.add(start)
        while todo:
            x, y = todo.pop()
            group += cells[(x, y)]
            for near in [(x + dx, y + dy) for dx in (-1, 0, 1) for dy in (-1, 0, 1)]:
                if near in cells and near not in seen:
                    seen.add(near)
                    todo.append(near)
        groups.append(points[group])
    return groups


def find_feet(p, given=None):
    """The middle of each foot, by name (`frontLeft`): the patches that touch the ground, away from the middle."""
    height, length, nose = p[:, 2].max(), np.ptp(p[:, 1]), p[:, 1].min()
    low = p[p[:, 2] < 0.07 * height]
    far = np.abs(low[:, 0]).max()
    feet = {}
    for side, sign in zip(SIDES, (1, -1)):
        if given:
            for end, (across, along) in zip(("front", "back"), given):
                feet[end + side] = (sign * across * np.abs(p[:, 0]).max(), nose + along * length)
            continue
        found = [
            g
            for g in patches(low[low[:, 0] * sign > 0], 0.022 * length)
            if len(g) >= 8 and np.abs(g[:, 0]).mean() > 0.25 * far and np.abs(g[:, 0]).min() > 0.02 * far
        ]
        found = sorted(found, key=len)[-2:]
        if len(found) < 2:
            raise ValueError(f"{side}: found {len(found)} feet, not two")
        for end, g in zip(("front", "back"), sorted(found, key=lambda g: g[:, 1].mean())):
            feet[end + side] = ((g[:, 0].min() + g[:, 0].max()) / 2, (g[:, 1].min() + g[:, 1].max()) / 2)
    return feet


def follow_leg(p, x, y, sign, top):
    """Up a leg from its foot, to where it joins the body: rows of (z, x, y, half-width across, half-width along)."""
    height = p[:, 2].max()
    step, gap = 0.025 * height, 0.02 * np.ptp(p[:, 1])
    own = p[p[:, 0] * sign > 0]
    rows = []
    for z in np.arange(step / 2, top * height, step):
        s = own[np.abs(own[:, 2] - z) < step * 0.75]
        if len(s) < 6:
            break
        # The slice's points, split where there's a gap from front to back: this leg is the nearest run.
        nearest = s[np.hypot(s[:, 0] - x, s[:, 1] - y).argmin(), 1]
        along = np.sort(s[:, 1])
        gaps = np.flatnonzero(np.diff(along) > gap)
        starts, ends = np.r_[along[0], along[gaps + 1]], np.r_[along[gaps], along[-1]]
        run = np.flatnonzero((starts <= nearest) & (ends >= nearest))[0]
        s = s[(s[:, 1] >= starts[run]) & (s[:, 1] <= ends[run])]
        half_x, half_y = np.ptp(s[:, 0]) / 2, np.ptp(s[:, 1]) / 2
        if len(rows) >= 3:
            usual = np.median([r[4] for r in rows[1:]])
            if half_y > 1.75 * usual or (s[:, 0] * sign).min() < 0.12 * abs(rows[1][1]):
                break  # it has widened into the body, or met the other leg
        x, y = (s[:, 0].min() + s[:, 0].max()) / 2, (s[:, 1].min() + s[:, 1].max()) / 2
        rows.append((z, x, y, half_x, half_y))
    return np.array(rows)


def leg_joints(leg):
    """A leg's three joints, from the top."""
    return [leg + j for j in (("Shoulder", "Knee", "Ankle") if leg.startswith("front") else ("Hip", "Knee", "Hock"))]


def find_joints(p, spec):
    """Where every joint goes, and each leg's own line."""
    height, nose, length = p[:, 2].max(), p[:, 1].min(), np.ptp(p[:, 1])
    width = np.abs(p[:, 0]).max()
    at, legs = {}, {}
    for name, (x, y) in find_feet(p, spec.get("feet")).items():
        sign = 1 if name.endswith("Left") else -1
        rows = follow_leg(p, x, y, sign, spec.get("legTop", 0.75))
        if len(rows) < 3:
            raise ValueError(f"{name}: only {len(rows)} slices of leg")
        legs[name] = {"rows": rows, "sign": sign}

    for end in ("front", "back"):
        # Both sides leave the body at the same height.
        given = spec.get(end + "Leave")
        leaves = given * height if given else np.mean([legs[end + s]["rows"][-1, 0] for s in SIDES])
        for side in SIDES:
            leg = legs[end + side]
            r = leg["rows"]
            under = r[:, 0] <= leaves + 1e-6
            if under.sum() >= 3:
                r = leg["rows"] = r[under]
            y = r[-1, 2]
            back = p[np.abs(p[:, 1] - y) < 0.04 * length][:, 2].max()
            # The top joint is inside the body, further up the way the leg leans.
            up = min(0.32 * (back - leaves), 0.22 * height)
            half = len(r) // 2
            lean = np.clip((r[-1, 1:3] - r[half, 1:3]) / max(r[-1, 0] - r[half, 0], 1e-6), -0.8, 0.8)
            top = np.array([r[-1, 1] * 0.9 + 0.3 * lean[0] * up, y + lean[1] * up, leaves + up])

            def on_leg(z):
                return np.array([np.interp(z, r[:, 0], r[:, 1]), np.interp(z, r[:, 0], r[:, 2]), z])

            upper, middle, lower = leg_joints(end + side)
            knee, ankle = (0.5, 0.16) if end == "front" else (0.58, 0.27)
            at[upper], at[middle], at[lower] = top, on_leg(knee * top[2]), on_leg(ankle * top[2])
            at[lower + "Tip"] = on_leg(0)
            leg.update(leaves=leaves, back=back, half_x=np.median(r[1:, 3]), half_y=np.median(r[1:, 4]))

    def middle_height(y):
        slice_ = p[(np.abs(p[:, 1] - y) < 0.03 * length) & (np.abs(p[:, 0]) < 0.35 * width)][:, 2]
        return (np.percentile(slice_, 2) + np.percentile(slice_, 98)) / 2

    front = np.mean([at[f"front{s}Shoulder"][1] for s in SIDES])
    rear = np.mean([at[f"back{s}Hip"][1] for s in SIDES])
    for name, share in zip(SPINE, (1, 0.8, 0.45, 0.12)):
        y = front + (rear - front) * share
        at[name] = np.array([0, y, middle_height(y)])
    for name in ("neck", "head"):
        along, up = spec[name]
        at[name] = np.array([0, nose + along * length, up * height])
    at["root"] = at["pelvis"] * [1, 1, 0]
    return at, legs


def make_skeleton(at, height):
    parent = {
        "root": None, "pelvis": "root", "spineBase": "root", "spineMiddle": "spineBase",
        "spineUpper": "spineMiddle", "neck": "spineUpper", "head": "neck",
    }  # fmt: skip
    points_to = {"spineBase": "spineMiddle", "spineMiddle": "spineUpper", "spineUpper": "neck", "neck": "head"}
    for side in SIDES:
        for end, body in (("front", "spineUpper"), ("back", "pelvis")):
            upper, middle, lower = leg_joints(end + side)
            parent.update({upper: body, middle: upper, lower: middle})
            points_to.update({upper: middle, middle: lower, lower: lower + "Tip"})
    points_to["pelvis"] = "backRightHip"
    data = bpy.data.armatures.new("skeleton")
    rig = bpy.data.objects.new("skeleton", data)
    bpy.context.scene.collection.objects.link(rig)
    rigging.select_only([rig])
    bpy.ops.object.mode_set(mode="EDIT")
    made = {}
    for name, above in parent.items():
        bone = made[name] = data.edit_bones.new(name)
        bone.head = Vector(at[name])
        if name == "head":
            tail = at["head"] + (at["head"] - at["neck"]) * 0.6
        elif name in points_to:
            tail = at[points_to[name]]
        else:
            tail = at[name] + np.array([0, 0, 0.08 * height])
        if np.linalg.norm(tail - at[name]) < 1e-3 * height:
            tail = at[name] + np.array([0, 0, 0.05 * height])
        bone.tail = Vector(tail)
        if above:
            bone.parent = made[above]
    bpy.ops.object.mode_set(mode="OBJECT")
    return rig


def weights(v, at, legs, spec, nose, length, height):
    """How much each joint moves each corner. A corner's shares add up to 1."""
    share = {name: np.zeros(len(v)) for name in at if name != "root" and not name.endswith("Tip")}
    rest = np.ones(len(v))
    z = v[:, 2]
    for name, leg in legs.items():
        r, sign, leaves = leg["rows"], leg["sign"], leg["leaves"]
        off_x = np.abs(v[:, 0] - np.interp(z, r[:, 0], r[:, 1]))
        off_y = np.abs(v[:, 1] - np.interp(z, r[:, 0], r[:, 2]))
        half_x = np.maximum(np.interp(z, r[:, 0], r[:, 3]), leg["half_x"])
        half_y = np.maximum(np.interp(z, r[:, 0], r[:, 4]), leg["half_y"])
        below = 1 - smooth(1.2, 2.0, off_x / half_x)
        beside = smooth(0.0, 0.45 * abs(r[-1, 1]), v[:, 0] * sign)
        fades = 1 - smooth(leaves, leaves + 0.45 * (leg["back"] - leaves), z)
        w = (1 - smooth(1.15, 1.9, off_y / half_y)) * np.where(z <= leaves, below, beside) * fades
        # Well below the body, all of the leg is the leg's.
        plainly = (z < leaves * 0.9) & (v[:, 0] * sign > 0) & (off_y < 1.5 * half_y) & (off_x < 1.7 * half_x)
        w = np.minimum(np.where(plainly, 1, w), rest)
        if spec.get("tail"):
            w = np.where(v[:, 1] > nose + spec["tail"] * length, 0, w)
        rest -= w
        upper, middle, lower = leg_joints(name)
        blend = 0.07 * at[upper][2]
        to_knee = 1 - smooth(at[middle][2] - blend, at[middle][2] + blend, z)
        to_foot = 1 - smooth(at[lower][2] - blend, at[lower][2] + blend, z)
        share[upper] += w * (1 - to_knee)
        share[middle] += w * to_knee * (1 - to_foot)
        share[lower] += w * to_knee * to_foot

    along = at["head"] - at["neck"]
    t = ((v - at["neck"]) @ along) / np.linalg.norm(along) ** 2
    ahead = v[:, 1] < at["neck"][1] + 0.12 * length
    neck, head = smooth(-0.35, 0.45, t) * ahead, smooth(0.6, 1.25, t) * ahead
    share["head"] += rest * neck * head
    share["neck"] += rest * neck * (1 - head)
    rest = rest * (1 - neck)
    place = np.interp(-v[:, 1], [-at[name][1] for name in SPINE], range(len(SPINE)))
    for i, name in enumerate(SPINE):
        share[name] += rest * np.clip(1 - np.abs(place - i), 0, 1)
    return share


def bind(body, rig, share):
    for modifier in list(body.modifiers):
        body.modifiers.remove(modifier)
    body.vertex_groups.clear()
    body.parent = rig
    modifier = body.modifiers.new("rig", "ARMATURE")
    modifier.object = rig
    for name, w in share.items():
        group = body.vertex_groups.new(name=name)
        for i in np.flatnonzero(w > 0.01):
            group.add([int(i)], float(w[i]), "REPLACE")


def stand(body, rig, at, forward, bent_back, up, flat):
    """Front legs made reaching forward are stood under the shoulders, and that becomes how the animal rests."""

    def angle(v):
        return math.atan2(v[0], -v[1])

    def turn(bone, by):
        pose = rig.pose.bones[bone]
        axis = (pose.bone.matrix_local.to_3x3().inverted() @ Vector((1, 0, 0))).normalized()
        pose.rotation_mode = "AXIS_ANGLE"
        pose.rotation_axis_angle = (by, *axis)

    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="POSE")
    way = 1 if bent_back else -1
    for side in SIDES:
        shoulder, knee, ankle = leg_joints(f"front{side}")
        a, b, c = at[shoulder][1:], at[knee][1:], at[ankle + "Tip"][1:]
        upper, lower = np.linalg.norm(b - a), np.linalg.norm(c - b)
        to = np.array([a[0] - forward, up]) - a
        reach = min(np.linalg.norm(to), (upper + lower) * 0.999)
        # The two bones and the line from shoulder to paw make a triangle.
        at_shoulder = math.acos(np.clip((upper**2 + reach**2 - lower**2) / (2 * upper * reach), -1, 1)) * way
        at_paw = math.acos(np.clip((lower**2 + reach**2 - upper**2) / (2 * lower * reach), -1, 1)) * way
        turned_upper = angle(to) + at_shoulder - angle(b - a)
        turned_lower = angle(to) - at_paw - angle(c - b)
        turn(shoulder, turned_upper)
        turn(knee, turned_lower - turned_upper)
        turn(ankle, -turned_lower * flat)
    bpy.context.view_layer.update()
    bpy.ops.object.mode_set(mode="OBJECT")
    rigging.select_only([body])
    bpy.ops.object.modifier_copy(modifier="rig")
    bpy.ops.object.modifier_apply(modifier=body.modifiers[0].name)
    rigging.select_only([rig])
    bpy.ops.object.mode_set(mode="POSE")
    bpy.ops.pose.armature_apply(selected=False)
    bpy.ops.object.mode_set(mode="OBJECT")


def rig_animal(body, spec):
    p = rigging.surface(body, 60_000)
    height, nose, length = p[:, 2].max(), p[:, 1].min(), np.ptp(p[:, 1])
    at, legs = find_joints(p, spec)
    rig = make_skeleton(at, height)
    bind(body, rig, weights(rigging.corners(body), at, legs, spec, nose, length, height))
    if "stand" in spec:
        forward, bent_back, up = spec["stand"]
        stand(body, rig, at, forward * height, bent_back, up * height, spec.get("flat", 1))
    return rig, {name: round(float(leg["leaves"] / height), 2) for name, leg in legs.items()}


def main():
    listed, models, *only = sys.argv[sys.argv.index("--") + 1 :]
    folder = os.path.dirname(os.path.abspath(listed))
    os.makedirs(models, exist_ok=True)
    with open(listed, encoding="utf-8") as f:
        animals = json.load(f)["models"]
    unknown = set(only) - {a["name"] for a in animals}
    if unknown:
        raise SystemExit(f"Not in {listed}: {', '.join(sorted(unknown))}")
    failed = []
    for spec in animals:
        name = spec["name"]
        if only and name not in only:
            continue
        try:
            rigging.clear_scene()
            rigging.import_model(os.path.join(folder, spec["file"]))
            body, _ = rigging.one_mesh(spec.get("turn", 0))
            rig, leaves = rig_animal(body, spec)
            rigging.export(body, rig, os.path.join(os.path.abspath(models), f"{name}.glb"))
            print(f"rigged {name}: legs join the body at {leaves}", flush=True)
        except Exception:  # one animal's failure is reported; the rest are still rigged
            traceback.print_exc()
            failed.append(name)
    if failed:
        raise SystemExit(f"Could not rig: {', '.join(failed)}")


if __name__ == "__main__":
    main()
