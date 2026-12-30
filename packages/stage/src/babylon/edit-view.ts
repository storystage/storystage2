/**
 * What the scene view draws over the scene while editing (07-ux section 7.2): the chosen object's
 * amber outline (the edges of its box), its turn ring and resize knob, the markers, and a small
 * lamp where each placed light is, which a film never shows (WP26.5). They are
 * in a utility layer of their own: drawn over the scene on the live canvas, never in `picture`,
 * and `renderFrame` turns the layer off while it draws. Lines keep the same width on the view
 * however near or far they are.
 */
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder.js';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder.js';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder.js';
import { CreateTube } from '@babylonjs/core/Meshes/Builders/tubeBuilder.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { UtilityLayerRenderer } from '@babylonjs/core/Rendering/utilityLayerRenderer.js';
import type { Scene } from '@babylonjs/core/scene.js';
import type { LightKind, Quat, Transform, Vec3 } from '@storystage/story-api';
import type { Colour } from '../backdrops.ts';
import { MARKER_BOX, MARKER_NOSE, boxPoints } from '../editing.ts';
import {
  KNOB_SIZE,
  metresPerPixel,
  ringPoints,
  type HandlePlaces,
  type Viewing,
} from '../handles.ts';
import type { Box } from '../hull.ts';
import { LAMP_BOX } from '../lamps.ts';
import { rotate, sub, v } from '../math.ts';
import { color3 } from './materials.ts';

/** The studio's amber (`@storystage/ui`'s `amber`), for what's chosen. */
const AMBER = Color3.FromHexString('#F4B740');
/** Markers that aren't chosen: a quiet blue, so they don't look chosen. */
const MARKER = Color3.FromHexString('#5B8DEF');
/** The sketches' ink, round a pose handle, so it shows on the amber outline (07-ux 7.4). */
const INK = Color3.FromHexString('#161412');
/** A placed light that gives none: one past the most a scene draws. */
const DARK = Color3.FromHexString('#7A7672');
/** Widths on the view, in CSS pixels. */
const LINE = 2.5;
const RING = 3.5;

/** What to draw. */
export interface EditDrawing {
  readonly view: Viewing;
  readonly chosen: {
    readonly box: Box;
    readonly transform: Transform;
    readonly places: HandlePlaces;
    /** False while posing: the outline alone, without the ring and the knob (S5). */
    readonly handles?: boolean;
  } | null;
  /** The pose handles shown: where each hand and foot is (5.9). */
  readonly poseHandles?: readonly Vec3[];
  readonly markers: readonly {
    readonly id: string;
    readonly position: Vec3;
    readonly rotation: Quat;
    readonly chosen: boolean;
  }[];
  /** The placed lights, each in its own colour, or dark if it's past the most a scene draws. */
  readonly lamps?: readonly {
    readonly kind: LightKind;
    readonly position: Vec3;
    readonly rotation: Quat;
    readonly colour: Colour;
    readonly shines: boolean;
  }[];
  /** The tracks' lines: every hidden one, and the chosen one. */
  readonly tracks?: readonly {
    readonly id: string;
    readonly path: readonly Vec3[];
    readonly chosen: boolean;
  }[];
  /** The chosen track's handles: its points, and the pluses that add one. */
  readonly trackHandles?: readonly {
    readonly kind: 'point' | 'add';
    readonly place: Vec3;
    readonly chosen: boolean;
  }[];
}

/** A track's point on the view, in CSS pixels: the chosen one is bigger, not only amber. */
const POINT = 14;
const CHOSEN_POINT = 20;
const PLUS = 16;

const toVector = (p: Vec3) => new Vector3(p.x, p.y, p.z);
const toQuaternion = (q: Quat) => new Quaternion(q.x, q.y, q.z, q.w);

export class EditView {
  private readonly layer: UtilityLayerRenderer;
  private readonly scene: Scene;
  private readonly amber: StandardMaterial;
  private readonly blue: StandardMaterial;
  private readonly edges: Mesh[] = [];
  private ring: Mesh | null = null;
  private readonly knob: Mesh;
  private markers: Mesh[] = [];
  private readonly poses: Mesh[] = [];
  private readonly lamps: { readonly spot: boolean; readonly body: Mesh }[] = [];
  private readonly ink: StandardMaterial;
  private readonly lines = new Map<string, { mesh: Mesh; places: number }>();
  private readonly points: Mesh[] = [];
  private readonly pluses: Mesh[] = [];
  private readonly pale: StandardMaterial;
  private readonly dark: StandardMaterial;
  private on = true;

  constructor(scene: Scene) {
    this.layer = new UtilityLayerRenderer(scene, false);
    this.scene = this.layer.utilityLayerScene;
    this.scene.useRightHandedSystem = true;
    this.amber = glow('chosen', AMBER, this.scene);
    this.blue = glow('marker', MARKER, this.scene);
    // Drawn from inside, larger, behind the amber ball: a rim of ink round it.
    this.ink = glow('pose edge', INK, this.scene);
    this.ink.cullBackFaces = false;
    this.pale = glow('plus', Color3.White(), this.scene);
    this.dark = glow('plus back', INK, this.scene);
    for (let i = 0; i < 12; i++) {
      const edge = CreateCylinder(
        'outline',
        { height: 1, diameter: 1, tessellation: 8 },
        this.scene,
      );
      edge.material = this.amber;
      edge.rotationQuaternion = Quaternion.Identity();
      this.edges.push(edge);
    }
    this.knob = CreateSphere('resize', { diameter: 1, segments: 12 }, this.scene);
    this.knob.material = this.amber;
    this.draw(null);
  }

  /** The meshes it draws, for a test. */
  meshes(): readonly Mesh[] {
    return this.scene.meshes.filter((m) => m.isEnabled()) as Mesh[];
  }

  /** Off while `renderFrame` draws, so a frame never shows what's being edited. */
  set showing(on: boolean) {
    this.on = on;
    this.layer.shouldRender = on;
  }

  get showing(): boolean {
    return this.on;
  }

  /** Draws `drawing`, or nothing. */
  draw(drawing: EditDrawing | null): void {
    const chosen = drawing?.chosen ?? null;
    const handles = !!chosen && chosen.handles !== false;
    for (const edge of this.edges) edge.setEnabled(!!chosen);
    this.knob.setEnabled(handles && !!chosen?.places.knob);
    this.ring?.setEnabled(handles);
    this.drawMarkers(drawing);
    this.drawPoseHandles(drawing);
    this.drawLamps(drawing);
    this.drawTracks(drawing);
    this.drawTrackHandles(drawing);
    if (!drawing || !chosen) return;
    const { view } = drawing;
    const pixel = (p: Vec3) => metresPerPixel(view, p);
    const corners = boxPoints(chosen.box, chosen.transform).slice(0, 8);
    let e = 0;
    for (let i = 0; i < 8; i++)
      for (const bit of [4, 2, 1])
        if (!(i & bit)) {
          const a = corners[i]!;
          const b = corners[i | bit]!;
          const middle = v((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
          placeBar(this.edges[e++]!, a, b, LINE * pixel(middle));
        }
    if (!handles) return;
    const { ring, knob } = chosen.places;
    const path = ringPoints(ring).map(toVector);
    const radius = (RING / 2) * pixel(ring.centre);
    this.ring = CreateTube(
      'turn',
      {
        path,
        radius,
        tessellation: 8,
        updatable: true,
        ...(this.ring ? { instance: this.ring } : {}),
      },
      this.scene,
    );
    this.ring.material = this.amber;
    this.ring.setEnabled(true);
    if (knob) {
      this.knob.position.copyFrom(toVector(knob));
      this.knob.scaling.setAll(KNOB_SIZE * pixel(knob));
    }
  }

  dispose(): void {
    this.layer.dispose();
  }

  /** An amber ball at each hand and foot that can be dragged, the knob's size on the view. */
  private drawPoseHandles(drawing: EditDrawing | null): void {
    const wanted = drawing?.poseHandles ?? [];
    while (this.poses.length < wanted.length) {
      const ball = CreateSphere('pose', { diameter: 1, segments: 12 }, this.scene);
      ball.material = this.amber;
      const edge = CreateSphere('pose edge', { diameter: 1.4, segments: 12 }, this.scene);
      edge.material = this.ink;
      edge.parent = ball;
      this.poses.push(ball);
    }
    this.poses.forEach((ball, i) => {
      const at = wanted[i];
      ball.setEnabled(!!at);
      for (const edge of ball.getChildMeshes()) edge.setEnabled(!!at);
      if (!at || !drawing) return;
      ball.position.copyFrom(toVector(at));
      ball.scaling.setAll(KNOB_SIZE * metresPerPixel(drawing.view, at));
    });
  }

  /** Each line as wide on the view all along it, however far it goes. */
  private drawTracks(drawing: EditDrawing | null): void {
    const wanted = drawing?.tracks ?? [];
    for (const [id, { mesh, places }] of this.lines) {
      if (wanted.some((t) => t.id === id && t.path.length === places)) continue;
      mesh.dispose();
      this.lines.delete(id);
    }
    for (const { id, path, chosen } of wanted) {
      const width = chosen ? RING : LINE;
      const mesh = CreateTube(
        'track',
        {
          path: path.map(toVector),
          radiusFunction: (i) => (width / 2) * metresPerPixel(drawing!.view, path[i]!),
          tessellation: 6,
          updatable: true,
          ...(this.lines.has(id) ? { instance: this.lines.get(id)!.mesh } : {}),
        },
        this.scene,
      );
      mesh.material = chosen ? this.amber : this.blue;
      this.lines.set(id, { mesh, places: path.length });
    }
  }

  /** A ball on each point, and a white plus on ink for each place that a point can be added. */
  private drawTrackHandles(drawing: EditDrawing | null): void {
    const wanted = drawing?.trackHandles ?? [];
    const place = (pool: Mesh[], make: () => Mesh, kind: 'point' | 'add') => {
      const handles = wanted.filter((h) => h.kind === kind);
      while (pool.length < handles.length) pool.push(make());
      pool.forEach((body, i) => {
        const h = handles[i];
        body.setEnabled(!!h);
        if (!h || !drawing) return;
        const size = kind === 'add' ? PLUS : h.chosen ? CHOSEN_POINT : POINT;
        body.position.copyFrom(toVector(h.place));
        body.scaling.setAll(size * metresPerPixel(drawing.view, h.place));
        // Its near side to the camera, wherever it is on the view.
        const { position, rotation } = drawing.view.pose;
        const ahead = rotate(rotation, v(0, 0, 1));
        const way = toVector(sub(h.place, position)).normalize();
        Quaternion.FromUnitVectorsToRef(toVector(ahead), way, body.rotationQuaternion!);
        body.rotationQuaternion!.multiplyInPlace(toQuaternion(rotation));
        if (kind === 'point') body.material = h.chosen ? this.amber : this.blue;
        // Over the lines, and the chosen one over the others.
        for (const part of [body, ...body.getChildMeshes()])
          part.renderingGroupId = h.chosen ? 2 : 1;
      });
    };
    place(this.points, () => this.point(), 'point');
    place(this.pluses, () => this.plus(), 'add');
  }

  private point(): Mesh {
    const ball = CreateSphere('track point', { diameter: 1, segments: 8 }, this.scene);
    ball.rotationQuaternion = Quaternion.Identity();
    const edge = CreateSphere('track point edge', { diameter: 1.35, segments: 8 }, this.scene);
    edge.material = this.ink;
    edge.parent = ball;
    return ball;
  }

  private plus(): Mesh {
    const ball = CreateSphere('add point', { diameter: 1, segments: 8 }, this.scene);
    ball.rotationQuaternion = Quaternion.Identity();
    ball.material = this.dark;
    for (const [width, height] of [
      [0.62, 0.18],
      [0.18, 0.62],
    ]) {
      const bar = CreateBox('add point', { width, height, depth: 0.1 }, this.scene);
      bar.material = this.pale;
      bar.parent = ball;
      // The ball looks away from the camera, so its near side is behind it.
      bar.position.z = -0.55;
    }
    return ball;
  }

  /**
   * A bulb for a light that shines all round, and a cone opening the way it shines for a
   * spotlight, each with a rim of ink, so a white one shows on a pale scene.
   */
  private drawLamps(drawing: EditDrawing | null): void {
    const wanted = drawing?.lamps ?? [];
    wanted.forEach(({ kind }, i) => {
      const spot = kind === 'spot';
      if (this.lamps[i]?.spot === spot) return;
      this.lamps[i]?.body.dispose(false, true);
      this.lamps[i] = { spot, body: this.lamp(spot) };
    });
    this.lamps.forEach(({ body }, i) => {
      const lamp = wanted[i];
      body.setEnabled(!!lamp);
      if (!lamp) return;
      body.position.copyFrom(toVector(lamp.position));
      body.rotationQuaternion!.copyFrom(toQuaternion(lamp.rotation));
      (body.material as StandardMaterial).emissiveColor = lamp.shines ? color3(lamp.colour) : DARK;
    });
  }

  private lamp(spot: boolean): Mesh {
    const across = LAMP_BOX.max.x - LAMP_BOX.min.x;
    const make = (name: string, size: number) => {
      if (!spot) return CreateSphere(name, { diameter: size, segments: 16 }, this.scene);
      const cone = CreateCylinder(
        name,
        { height: size, diameterTop: size, diameterBottom: size / 3, tessellation: 24 },
        this.scene,
      );
      // Its wide end is up: lay it along +Z, the way it shines.
      cone.rotation.x = Math.PI / 2;
      cone.bakeCurrentTransformIntoVertices();
      return cone;
    };
    const body = make('lamp', across);
    body.rotationQuaternion = Quaternion.Identity();
    body.material = glow('lamp', INK, this.scene);
    const edge = make('lamp edge', across * 1.2);
    edge.material = this.ink.clone('lamp edge');
    edge.parent = body;
    return body;
  }

  private drawMarkers(drawing: EditDrawing | null): void {
    const wanted = drawing?.markers ?? [];
    while (this.markers.length < wanted.length) {
      const body = CreateBox('marker', { size: MARKER_BOX.max.x - MARKER_BOX.min.x }, this.scene);
      const nose = CreateBox('marker nose', { size: MARKER_NOSE }, this.scene);
      nose.parent = body;
      nose.position.z = MARKER_BOX.max.z + MARKER_NOSE / 2;
      body.rotationQuaternion = Quaternion.Identity();
      this.markers.push(body);
    }
    this.markers.forEach((body, i) => {
      const m = wanted[i];
      body.setEnabled(!!m);
      if (!m) return;
      body.position.copyFrom(toVector(m.position));
      body.rotationQuaternion!.copyFrom(toQuaternion(m.rotation));
      const material = m.chosen ? this.amber : this.blue;
      body.material = material;
      for (const child of body.getChildMeshes()) child.material = material;
    });
  }
}

function glow(name: string, colour: Color3, scene: Scene): StandardMaterial {
  const m = new StandardMaterial(name, scene);
  m.disableLighting = true;
  m.emissiveColor = colour;
  m.diffuseColor = Color3.Black();
  m.specularColor = Color3.Black();
  m.fogEnabled = false;
  return m;
}

/** Stretches a cylinder of height 1 standing on +Y from `a` to `b`, `width` across. */
function placeBar(bar: Mesh, a: Vec3, b: Vec3, width: number): void {
  const from = toVector(a);
  const to = toVector(b);
  const way = to.subtract(from);
  const length = way.length();
  bar.position.copyFrom(from.add(to).scale(0.5));
  if (length > 1e-9)
    Quaternion.FromUnitVectorsToRef(Vector3.Up(), way.scale(1 / length), bar.rotationQuaternion!);
  bar.scaling.set(width, Math.max(length, 1e-6), width);
}
