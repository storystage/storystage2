/**
 * WP26.4: draws effects' particles and the weather (spec 21, section 4). `../particles.ts` works
 * out where each particle is; this draws them all as one mesh, a square turned to the camera and
 * drawn once for each.
 *
 * Their pictures are drawn here in code, into one small texture, so there's nothing to download,
 * credit or wait for.
 */
import type { FreeCamera } from '@babylonjs/core/Cameras/freeCamera.js';
import { Constants } from '@babylonjs/core/Engines/constants.js';
import { ShaderStore } from '@babylonjs/core/Engines/shaderStore.js';
import { ShaderLanguage } from '@babylonjs/core/Materials/shaderLanguage.js';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial.js';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture.js';
import { Quaternion, Vector4 } from '@babylonjs/core/Maths/math.vector.js';
import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import '@babylonjs/core/Meshes/thinInstanceMesh.js';
import { Scene } from '@babylonjs/core/scene.js';
import { axisTurns, mul, v } from '../math.ts';
import {
  Particles,
  SCENE_MOST,
  SHAPES,
  STRIDE,
  drawParticles,
  fromTheSky,
  type ParticleShape,
} from '../particles.ts';
import type { Timeline } from '../timeline.ts';
import type { SceneGlow } from './glow.ts';
import type { Quality } from './quality.ts';
import { Roofs } from './roofs.ts';
import type { Caster } from './shadows.ts';

const NAME = 'stageParticles';
/** The pictures' size in pixels, and how many across and down. */
const CELL = 128;
const ACROSS = 4;
const DOWN = 2;
/** The least radius a particle is drawn at, in pixels: a smaller one is fainter instead. */
const LEAST = 0.8;
/**
 * How much nearer the camera smoke is taken to be than it is, as a share of its radius: enough
 * that a puff touching someone covers them, where its flat square would cut through them with a
 * hard edge. It's moved along the line of sight, so it's in the same place in the picture.
 */
const NEARER = 0.7;

// Each particle's sixteen numbers (`Particles`) are where Babylon.js has an instance's matrix.
const GLSL_VERTEX = `
precision highp float;
attribute vec3 position;
attribute vec4 world0;
attribute vec4 world1;
attribute vec4 world2;
attribute vec4 world3;
uniform mat4 view;
uniform mat4 projection;
uniform vec4 air;
uniform float pixel;
#ifdef ROOFS
uniform mat4 toRoofs;
uniform float roofsOn;
varying vec4 under;
#endif
varying vec2 at;
varying vec4 tint;
varying vec3 look;
varying vec3 where;
void main() {
  vec3 right = vec3(view[0][0], view[1][0], view[2][0]);
  vec3 up = vec3(view[0][1], view[1][1], view[2][1]);
  float away = length((view * vec4(world0.xyz, 1.)).xyz);
  float radius = max(world0.w, away * pixel * ${LEAST});
  vec2 corner = position.xy * 2.;
  vec2 streak = vec2(dot(right, world1.xyz), dot(up, world1.xyz));
  float along = length(streak);
  vec2 turned = vec2(cos(world1.w), sin(world1.w));
  if (along > 1e-5) turned = vec2(streak.y, -streak.x) / along;
  vec2 flatAt = turned * corner.x * radius + vec2(-turned.y, turned.x) * corner.y * (radius + along);
  vec3 placed = world0.xyz + right * flatAt.x + up * flatAt.y;
  at = (vec2(mod(world3.x, ${ACROSS}.), floor(world3.x / ${ACROSS}.)) + corner * 0.5 + 0.5) / vec2(${ACROSS}., ${DOWN}.);
  tint = vec4(world2.rgb, world2.a * min(1., world0.w / radius));
  look = vec3(world3.y, world3.z, exp(-away * air.w));
  where = vec3(placed.y, radius, world3.x);
  vec4 seen = view * vec4(placed, 1.);
  if (world3.x < 1.5) seen.xyz *= max(0.2, 1. - radius * ${NEARER} / away);
  gl_Position = projection * seen;
#ifdef ROOFS
  under = vec4((toRoofs * vec4(world0.xyz, 1.)).xyz, roofsOn * world3.w);
#endif
}`;

const GLSL_FRAGMENT = `
precision highp float;
varying vec2 at;
varying vec4 tint;
varying vec3 look;
varying vec3 where;
uniform sampler2D pictures;
uniform vec4 air;
uniform vec4 light;
#ifdef ROOFS
uniform highp sampler2DShadow roofs;
varying vec4 under;
#endif
void main() {
  vec4 p = texture2D(pictures, at);
  vec3 colour = mix(tint.rgb * p.g, vec3(1.), p.r) * mix(vec3(1.), light.rgb, look.y);
  colour = mix(air.rgb * (1. - look.x), colour, look.z);
  float alpha = p.a * tint.a;
  if (where.z < 1.5) alpha *= smoothstep(0., where.y * 0.6, where.x - light.w);
#ifdef ROOFS
  // The same place for the whole of a drop, so it's all there or all gone.
  bool within = all(greaterThan(under.xy, vec2(0.))) && all(lessThan(under.xy, vec2(1.)));
  if (under.w > 0.5 && within) alpha *= textureLod(roofs, vec3(under.xy, min(under.z, 0.9999)), 0.);
#endif
  gl_FragColor = vec4(colour * alpha, alpha * (1. - look.x));
}`;

const WGSL_VERTEX = `
attribute position : vec3f;
attribute world0 : vec4f;
attribute world1 : vec4f;
attribute world2 : vec4f;
attribute world3 : vec4f;
uniform view : mat4x4f;
uniform projection : mat4x4f;
uniform air : vec4f;
uniform pixel : f32;
#ifdef ROOFS
uniform toRoofs : mat4x4f;
uniform roofsOn : f32;
varying under : vec4f;
#endif
varying at : vec2f;
varying tint : vec4f;
varying look : vec3f;
varying where_ : vec3f;
@vertex
fn main(input : VertexInputs) -> FragmentInputs {
  let m = uniforms.view;
  let right = vec3f(m[0][0], m[1][0], m[2][0]);
  let up = vec3f(m[0][1], m[1][1], m[2][1]);
  let a = vertexInputs.world0;
  let b = vertexInputs.world1;
  let c = vertexInputs.world2;
  let d = vertexInputs.world3;
  let away = length((m * vec4f(a.xyz, 1.0)).xyz);
  let radius = max(a.w, away * uniforms.pixel * ${LEAST});
  let corner = vertexInputs.position.xy * 2.0;
  let streak = vec2f(dot(right, b.xyz), dot(up, b.xyz));
  let along = length(streak);
  var turned = vec2f(cos(b.w), sin(b.w));
  if (along > 1e-5) { turned = vec2f(streak.y, -streak.x) / along; }
  let flatAt = turned * corner.x * radius + vec2f(-turned.y, turned.x) * corner.y * (radius + along);
  let placed = a.xyz + right * flatAt.x + up * flatAt.y;
  let cell = vec2f(d.x - ${ACROSS}.0 * floor(d.x / ${ACROSS}.0), floor(d.x / ${ACROSS}.0));
  vertexOutputs.at = (cell + corner * 0.5 + 0.5) / vec2f(${ACROSS}.0, ${DOWN}.0);
  vertexOutputs.tint = vec4f(c.rgb, c.a * min(1.0, a.w / radius));
  vertexOutputs.look = vec3f(d.y, d.z, exp(-away * uniforms.air.w));
  vertexOutputs.where_ = vec3f(placed.y, radius, d.x);
  var seen = m * vec4f(placed, 1.0);
  if (d.x < 1.5) { seen = vec4f(seen.xyz * max(0.2, 1.0 - radius * ${NEARER} / away), 1.0); }
  vertexOutputs.position = uniforms.projection * seen;
#ifdef ROOFS
  vertexOutputs.under = vec4f((uniforms.toRoofs * vec4f(a.xyz, 1.0)).xyz, uniforms.roofsOn * d.w);
#endif
}`;

const WGSL_FRAGMENT = `
varying at : vec2f;
varying tint : vec4f;
varying look : vec3f;
varying where_ : vec3f;
var picturesSampler : sampler;
var pictures : texture_2d<f32>;
uniform air : vec4f;
uniform light : vec4f;
#ifdef ROOFS
var roofsSampler : sampler_comparison;
var roofs : texture_depth_2d;
varying under : vec4f;
#endif
@fragment
fn main(input : FragmentInputs) -> FragmentOutputs {
  let p = textureSample(pictures, picturesSampler, fragmentInputs.at);
  let look = fragmentInputs.look;
  let w = fragmentInputs.where_;
  var colour = mix(fragmentInputs.tint.rgb * p.g, vec3f(1.0), p.r) * mix(vec3f(1.0), uniforms.light.rgb, look.y);
  colour = mix(uniforms.air.rgb * (1.0 - look.x), colour, look.z);
  var alpha = p.a * fragmentInputs.tint.a;
  if (w.z < 1.5) { alpha *= smoothstep(0.0, w.y * 0.6, w.x - uniforms.light.w); }
#ifdef ROOFS
  let under = fragmentInputs.under;
  if (under.w > 0.5 && all(under.xy > vec2f(0.0)) && all(under.xy < vec2f(1.0))) {
    alpha *= textureSampleCompareLevel(roofs, roofsSampler, under.xy, min(under.z, 0.9999));
  }
#endif
  fragmentOutputs.color = vec4f(colour * alpha, alpha * (1.0 - look.x));
}`;

/** How solid a picture is at a point (-1 to 1 each way), how white, and how bright its colour. */
type Dot = readonly [solid: number, white: number, bright: number];

const smooth = (a: number, b: number, x: number) => {
  const p = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return p * p * (3 - 2 * p);
};

/** `Math.hypot`, which is much slower: these are drawn as a scene plays. */
const far = (x: number, y: number) => Math.sqrt(x * x + y * y);

/** Soft cloudy noise, 0 to 1, over a picture and a little above and below it. */
function clouds(seed: number): (x: number, y: number) => number {
  const corners = new Float64Array(80 * 80).fill(-1);
  const corner = (i: number, j: number) => {
    const key = i * 80 + j;
    let n = corners[key]!;
    if (n < 0) {
      n = Math.sin(i * 127.1 + j * 311.7 + seed * 74.7) * 43758.5453;
      n -= Math.floor(n);
      corners[key] = n;
    }
    return n;
  };
  return (x, y) => {
    let sum = 0;
    let size = 0.5;
    for (let k = 0, f = 2.2; k < 4; k++, f *= 2, size /= 2) {
      const px = x * f + 40;
      const py = y * f + 40;
      const i = Math.floor(px);
      const j = Math.floor(py);
      const u = smooth(0, 1, px - i);
      const w = smooth(0, 1, py - j);
      const top = corner(i, j) * (1 - u) + corner(i + 1, j) * u;
      const low = corner(i, j + 1) * (1 - u) + corner(i + 1, j + 1) * u;
      sum += size * (top * (1 - w) + low * w);
    }
    return sum / 0.9375;
  };
}

const smoke = (seed: number) => {
  const cloud = clouds(seed);
  return (x: number, y: number): Dot => {
    const r = far(x, y);
    // Its edge is ragged, and its lumps are lit from above.
    const solid = smooth(1, 0.25, r + (0.5 - cloud(x, y)) * 0.7) * smooth(1, 0.8, r);
    if (solid <= 0) return [0, 0, 0.9];
    const lump = cloud(x, y - 0.08) - cloud(x, y + 0.08);
    return [solid, 0, Math.min(1, Math.max(0.6, 0.9 + 0.8 * lump + 0.08 * y))];
  };
};

const PICTURES: Readonly<Record<ParticleShape, (x: number, y: number) => Dot>> = {
  puff: smoke(1),
  wisp: smoke(2),
  star: (x, y) => {
    const r = far(x, y);
    const ray = (a: number, b: number) =>
      Math.exp(-Math.abs(b) * 26) * Math.max(0, 1 - Math.abs(a)) ** 2;
    const core = Math.exp(-r * r * 60);
    const edge = smooth(1, 0.8, r);
    return [
      Math.min(1, core + 0.35 * Math.exp(-r * r * 9) + ray(x, y) + ray(y, x)) * edge,
      Math.min(1, core * 1.2),
      1,
    ];
  },
  flake: (x, y) => {
    const r = far(x, y);
    const six = 0.9 + 0.06 * Math.cos(6 * Math.atan2(y, x));
    return [smooth(1, 0.15, r / six), 0, 1];
  },
  spark: (x, y) => {
    const r = far(x, y);
    return [
      Math.min(1, Math.exp(-r * r * 30) * 1.3 + 0.35 * Math.exp(-r * r * 6)) * smooth(1, 0.75, r),
      0.7 * Math.exp(-r * r * 60),
      1,
    ];
  },
  drop: (x, y) => {
    const r = far(x, y);
    return [smooth(1, 0.1, r), 0.5 * smooth(0.5, 0, far(x + 0.2, y - 0.25)), 1];
  },
  bubble: (x, y) => {
    const r = far(x, y);
    const rim =
      Math.exp(-(((r - 0.84) / 0.07) ** 2)) * (0.6 + 0.4 * Math.sin(Math.atan2(y, x) + 0.8));
    const shine = smooth(0.24, 0.05, far((x + 0.36) * 1.2, (y - 0.42) * 1.2));
    const inside = 0.1 * smooth(0.92, 0.8, r) + 0.14 * smooth(0.3, 0.85, r) * smooth(0.95, 0.85, r);
    return [Math.min(1, inside + rim + 0.95 * shine), Math.min(1, shine + 0.35 * rim), 1];
  },
};

let drawn: Uint8Array | null = null;

/**
 * The pictures' pixels, drawn once and kept: the same for every scene. The stage asks for them as
 * it first loads a scene, or drawing them would hold up the first puff (30 ms on S3's computer).
 */
export function particlePictures(): Uint8Array {
  if (drawn) return drawn;
  const width = CELL * ACROSS;
  const pixels = new Uint8Array(width * CELL * DOWN * 4);
  for (const [n, shape] of SHAPES.entries()) {
    const picture = PICTURES[shape];
    const left = (n % ACROSS) * CELL;
    const top = Math.floor(n / ACROSS) * CELL;
    // A clear edge a few pixels wide, so a small one doesn't show its neighbour.
    const half = CELL / 2 - 4;
    for (let y = 0; y < CELL; y++)
      for (let x = 0; x < CELL; x++) {
        const across = (x + 0.5 - CELL / 2) / half;
        const up = (y + 0.5 - CELL / 2) / half;
        // Every picture fades out before the edge of its circle.
        if (across * across + up * up >= 1) continue;
        const [solid, white, bright] = picture(across, up);
        const i = ((top + y) * width + left + x) * 4;
        pixels[i] = Math.round(255 * white);
        pixels[i + 1] = Math.round(255 * bright);
        pixels[i + 3] = Math.round(255 * Math.min(1, Math.max(0, solid)));
      }
  }
  return (drawn = pixels);
}

export class ParticleCloud {
  private readonly mesh: Mesh;
  private readonly material: ShaderMaterial;
  private readonly low: boolean;
  private readonly found = new Particles();
  /** The same, furthest first: what's drawn. */
  private readonly sorted = new Float32Array(SCENE_MOST * STRIDE);

  private readonly roofs: Roofs | null;

  constructor(
    scene: Scene,
    quality: Quality,
    glow: SceneGlow | null,
    overhead: readonly Caster[] = [],
  ) {
    this.low = quality === 'low';
    const roofs = overhead.length > 0 ? new Roofs(scene, overhead) : null;
    this.roofs = roofs;
    ShaderStore.ShadersStore[`${NAME}VertexShader`] = GLSL_VERTEX;
    ShaderStore.ShadersStore[`${NAME}FragmentShader`] = GLSL_FRAGMENT;
    ShaderStore.ShadersStoreWGSL[`${NAME}VertexShader`] = WGSL_VERTEX;
    ShaderStore.ShadersStoreWGSL[`${NAME}FragmentShader`] = WGSL_FRAGMENT;
    const material = new ShaderMaterial(NAME, scene, NAME, {
      attributes: ['position'],
      uniforms: [
        'view',
        'projection',
        'air',
        'light',
        'pixel',
        ...(roofs ? ['toRoofs', 'roofsOn'] : []),
      ],
      samplers: ['pictures', ...(roofs ? ['roofs'] : [])],
      defines: roofs ? ['#define ROOFS'] : [],
      needAlphaBlending: true,
      useClipPlane: false,
      shaderLanguage: scene.getEngine().isWebGPU ? ShaderLanguage.WGSL : ShaderLanguage.GLSL,
    });
    // Smoke covers what's behind it and a spark adds to it, in one drawing: each says how much.
    material.alphaMode = Constants.ALPHA_PREMULTIPLIED;
    material.disableDepthWrite = true;
    material.backFaceCulling = false;
    const pictures = RawTexture.CreateRGBATexture(
      particlePictures(),
      CELL * ACROSS,
      CELL * DOWN,
      scene,
      true,
      false,
      Constants.TEXTURE_TRILINEAR_SAMPLINGMODE,
    );
    pictures.name = NAME;
    pictures.wrapU = Constants.TEXTURE_CLAMP_ADDRESSMODE;
    pictures.wrapV = Constants.TEXTURE_CLAMP_ADDRESSMODE;
    material.setTexture('pictures', pictures);
    const mesh = CreatePlane(NAME, { size: 1 }, scene);
    mesh.material = material;
    mesh.isPickable = false;
    mesh.applyFog = false;
    mesh.alwaysSelectAsActiveMesh = true;
    mesh.doNotSyncBoundingInfo = true;
    mesh.thinInstanceSetBuffer('matrix', this.sorted, STRIDE, false);
    glow?.leaveOut(mesh);
    if (roofs) {
      material.onBindObservable.add(() => roofs.bind(material.getEffect()));
      const own = mesh.isReady.bind(mesh);
      mesh.isReady = (...how) => own(...how) && roofs.ready();
    }
    this.mesh = mesh;
    this.material = material;
    this.count(0);
    // Its shader starts getting ready now, before there's anything to draw.
    mesh.isReady(true);
  }

  /** Works out what to draw for this camera, now, at this size: called before each drawing. */
  fit(timeline: Timeline, camera: FreeCamera, width: number, height: number): void {
    const effects = timeline.effects();
    const weather = timeline.weather();
    this.roofs?.fit(timeline, camera, width, height, fromTheSky(weather));
    if (effects.length === 0 && weather.length === 0) {
      this.count(0);
      return;
    }
    const scene = this.mesh.getScene();
    const { x, y, z } = camera.position;
    const turn = camera.rotationQuaternion ?? Quaternion.FromEulerVector(camera.rotation);
    drawParticles(
      this.found,
      effects,
      weather,
      timeline.time() / 1_000_000,
      {
        position: v(x, y, z),
        // A Babylon.js camera looks along its own -Z in a right-handed scene.
        rotation: mul({ x: turn.x, y: turn.y, z: turn.z, w: turn.w }, HALF_TURN),
        angle: camera.fov,
        aspect: width / height,
      },
      { ground: timeline.ground(), room: timeline.room(), low: this.low },
    );
    this.sort(x, y, z);
    this.count(this.found.count);
    if (this.found.count === 0) return;
    this.mesh.thinInstanceBufferUpdated('matrix');
    // Drawn after everything else that's see-through, which goes by how far away it is.
    this.mesh.position.set(x, y, z);
    const sky = timeline.sky();
    const fog = scene.fogMode === Scene.FOGMODE_EXP ? scene.fogDensity : 0;
    this.material.setVector4(
      'air',
      new Vector4(sky.atmosphere.r, sky.atmosphere.g, sky.atmosphere.b, fog),
    );
    const { r, g, b } = sky.fromAbove;
    this.material.setVector4('light', new Vector4(r, g, b, timeline.ground()));
    this.material.setFloat('pixel', (2 * Math.tan(camera.fov / 2)) / height);
  }

  /** One is always there, so its shader is the one for many; with none to draw, it's off. */
  private count(n: number): void {
    this.mesh.thinInstanceCount = Math.max(1, n);
    this.mesh.setEnabled(n > 0);
  }

  private sort(x: number, y: number, z: number): void {
    const { data, count } = this.found;
    const far = new Float64Array(count);
    for (let i = 0; i < count; i++) {
      const k = i * STRIDE;
      far[i] = (data[k]! - x) ** 2 + (data[k + 1]! - y) ** 2 + (data[k + 2]! - z) ** 2;
    }
    const order = Array.from(far.keys()).sort((a, b) => far[b]! - far[a]! || a - b);
    order.forEach((from, to) =>
      this.sorted.set(data.subarray(from * STRIDE, (from + 1) * STRIDE), to * STRIDE),
    );
  }
}

const HALF_TURN = axisTurns(v(0, 1, 0), 0.5);
