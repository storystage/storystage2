/**
 * WP26.6: the camera looks, drawn over the scene's finished picture (spec 21, section 6), after
 * the glow, because the sky's plain colour isn't on any surface.
 *
 * - **Colours, dark corners and flare** are one pass. In a crossfade it also lays the leaving
 *   scene over this one, after this one's look, so each scene keeps its own.
 * - **Focus blur** adds two passes and a map of how far away everything is. The blur is worked out
 *   on a picture with a fixed number of rows, so it's the same share of a thumbnail, a Chromebook's
 *   screen and an export.
 *
 * At `low` the blur is worked out on fewer rows from fewer places, and there's no flare.
 *
 * With no look on, no pass runs, and the scene is drawn straight to the screen as it always was.
 */
import type { FreeCamera } from '@babylonjs/core/Cameras/freeCamera.js';
import { Constants } from '@babylonjs/core/Engines/constants.js';
import { ShaderStore } from '@babylonjs/core/Engines/shaderStore.js';
import type { Effect } from '@babylonjs/core/Materials/effect.js';
import { ShaderLanguage } from '@babylonjs/core/Materials/shaderLanguage.js';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture.js';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture.js';
import { PostProcess } from '@babylonjs/core/PostProcesses/postProcess.js';
import '@babylonjs/core/PostProcesses/postProcessManager.js';
import { DepthRenderer } from '@babylonjs/core/Rendering/depthRenderer.js';
import '@babylonjs/core/Rendering/depthRendererSceneComponent.js';
import type { SubMesh } from '@babylonjs/core/Meshes/subMesh.js';
import type { Scene } from '@babylonjs/core/scene.js';
import type { Timeline } from '../timeline.ts';
import type { Quality } from './quality.ts';

/** How far the most blurred things spread, as a share of the picture's height. */
const SPREAD = 0.02;
/** The blur's rows, how many places each of its pixels looks, and the most rows of the map. */
const BLUR = {
  standard: { rows: 540, taps: 48, mapRows: 1080 },
  low: { rows: 270, taps: 24, mapRows: 270 },
} as const;
/** How dark the very corners go with dark corners at 1. */
const CORNERS = 0.85;
/** How many samples smooth the edges, as on the canvas itself. */
const SMOOTHED = 4;

const PACK = 'storystageFocusPack';
const SPREADING = 'storystageFocusBlur';
const FILM = 'storystageFilm';

/** How blurred something is by how far away it is (`blurAt` in `../film-looks.ts`). */
const GLSL_BLUR = `
uniform sampler2D depths;
uniform vec4 focus;
float blurAt(vec2 at) {
  float away = abs(texture2D(depths, at).r);
  if (away <= 0.) return focus.z;
  if (away < focus.x) return -focus.z * min(1., focus.x / away - 1.);
  return away > focus.y ? focus.z * (1. - focus.y / away) : 0.;
}`;
const WGSL_BLUR = `
var depthsSampler: sampler;
var depths: texture_2d<f32>;
uniform focus: vec4f;
fn blurAt(at: vec2f) -> f32 {
  let away = abs(textureSampleLevel(depths, depthsSampler, at, 0.).r);
  if (away <= 0.) { return uniforms.focus.z; }
  if (away < uniforms.focus.x) { return -uniforms.focus.z * min(1., uniforms.focus.x / away - 1.); }
  return select(0., uniforms.focus.z * (1. - uniforms.focus.y / away), away > uniforms.focus.y);
}`;

/**
 * The picture at the blur's size, with how blurred each place is where its opacity would be. Four
 * reads, each of 2 by 2 pixels, cover all of a place up to 4 times the size (a 1080p export). In a
 * bigger picture (a 4K export's) small bright points would fall between them and flicker as they
 * move, so there it's sixteen (`pixel.z` is 1).
 */
const GLSL_PACK = `
precision highp float;
varying vec2 vUV;
uniform sampler2D textureSampler;
uniform vec3 pixel;
${GLSL_BLUR}
void main() {
  vec3 sum = vec3(0.);
  if (pixel.z > 0.5) {
    for (int i = 0; i < 16; i++) {
      vec2 at = vec2(float(i % 4), float(i / 4)) * 0.25 - 0.375;
      sum += texture2D(textureSampler, vUV + pixel.xy * at).rgb * 0.25;
    }
  } else {
    sum = texture2D(textureSampler, vUV + pixel.xy * vec2(-0.25, -0.25)).rgb
      + texture2D(textureSampler, vUV + pixel.xy * vec2(0.25, -0.25)).rgb
      + texture2D(textureSampler, vUV + pixel.xy * vec2(-0.25, 0.25)).rgb
      + texture2D(textureSampler, vUV + pixel.xy * vec2(0.25, 0.25)).rgb;
  }
  gl_FragColor = vec4(sum * 0.25, blurAt(vUV) * 0.5 + 0.5);
}`;
const WGSL_PACK = `
varying vUV: vec2f;
var textureSamplerSampler: sampler;
var textureSampler: texture_2d<f32>;
uniform pixel: vec3f;
${WGSL_BLUR}
@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
  let pixel = uniforms.pixel.xy;
  var sum = vec3f(0.);
  if (uniforms.pixel.z > 0.5) {
    for (var i = 0; i < 16; i++) {
      let at = vec2f(f32(i % 4), f32(i / 4)) * 0.25 - 0.375;
      sum += textureSampleLevel(textureSampler, textureSamplerSampler, input.vUV + pixel * at, 0.).rgb * 0.25;
    }
  } else {
    sum = textureSampleLevel(textureSampler, textureSamplerSampler, input.vUV + pixel * vec2f(-0.25, -0.25), 0.).rgb
      + textureSampleLevel(textureSampler, textureSamplerSampler, input.vUV + pixel * vec2f(0.25, -0.25), 0.).rgb
      + textureSampleLevel(textureSampler, textureSamplerSampler, input.vUV + pixel * vec2f(-0.25, 0.25), 0.).rgb
      + textureSampleLevel(textureSampler, textureSamplerSampler, input.vUV + pixel * vec2f(0.25, 0.25), 0.).rgb;
  }
  fragmentOutputs.color = vec4f(sum * 0.25, blurAt(input.vUV) * 0.5 + 0.5);
}`;

/**
 * Each place looks round itself in a spiral and takes the colours that spread as far as it. What's
 * sharp spreads nowhere, so nothing leaks from it; what's behind a thing doesn't spread over it;
 * and something blurred in front does spread over what's sharp, by as much as the opacity says.
 */
const glslBlur = (taps: number) => `
precision highp float;
varying vec2 vUV;
uniform sampler2D textureSampler;
uniform vec2 spread;
void main() {
  vec4 here = texture2D(textureSampler, vUV);
  float own = here.a * 2. - 1.;
  vec3 sum = here.rgb;
  float count = 1.;
  float over = 0.;
  for (int i = 0; i < ${taps}; i++) {
    float out_ = sqrt((float(i) + 0.5) / ${taps}.);
    float angle = float(i) * 2.39996323;
    vec4 there = texture2D(textureSampler, vUV + spread * out_ * vec2(cos(angle), sin(angle)));
    float blur = there.a * 2. - 1.;
    float reach = blur > own ? min(abs(blur), abs(own) * 2.) : abs(blur);
    float share = smoothstep(out_ - 0.08, out_ + 0.08, reach);
    sum += mix(sum / count, there.rgb, share);
    count += 1.;
    if (blur < 0.) over += share;
  }
  gl_FragColor = vec4(sum / count, min(1., 2. * over / ${taps}.));
}`;
const wgslBlur = (taps: number) => `
varying vUV: vec2f;
var textureSamplerSampler: sampler;
var textureSampler: texture_2d<f32>;
uniform spread: vec2f;
@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
  let here = textureSampleLevel(textureSampler, textureSamplerSampler, input.vUV, 0.);
  let own = here.a * 2. - 1.;
  var sum = here.rgb;
  var count = 1.;
  var over = 0.;
  for (var i = 0; i < ${taps}; i++) {
    let far = sqrt((f32(i) + 0.5) / ${taps}.);
    let angle = f32(i) * 2.39996323;
    let there = textureSampleLevel(textureSampler, textureSamplerSampler, input.vUV + uniforms.spread * far * vec2f(cos(angle), sin(angle)), 0.);
    let blur = there.a * 2. - 1.;
    let reach = select(abs(blur), min(abs(blur), abs(own) * 2.), blur > own);
    let share = smoothstep(far - 0.08, far + 0.08, reach);
    sum += mix(sum / count, there.rgb, share);
    count += 1.;
    if (blur < 0.) { over += share; }
  }
  fragmentOutputs.color = vec4f(sum / count, min(1., 2. * over / ${taps}.));
}`;

/** The flare's rings, along the line from the sun through the picture's middle. */
const GHOSTS = [
  { at: 0.42, size: 0.05, colour: [0.5, 0.75, 1], light: 0.16 },
  { at: 0.62, size: 0.09, colour: [1, 0.75, 0.45], light: 0.1 },
  { at: 0.86, size: 0.035, colour: [0.65, 1, 0.75], light: 0.18 },
  { at: 1.12, size: 0.15, colour: [1, 0.6, 0.4], light: 0.09 },
] as const;
const f = (x: number) => x.toFixed(4);
const ghosts = (vec2: string, vec3: string) =>
  GHOSTS.map(
    ({ at, size, colour, light }) =>
      `light += ${vec3}(${colour.map(f).join(', ')}) * ${f(light)} * (1. - smoothstep(${f(size * 0.75)}, ${f(size)}, length((uv - mix(sun, ${vec2}(1.) - sun, ${f(at)})) * shape)));`,
  ).join('\n  ');

const GLSL_FILM = `
precision highp float;
varying vec2 vUV;
uniform sampler2D textureSampler;
uniform sampler2D leaving;
uniform mat4 colours;
uniform vec4 amounts;
uniform vec4 flare;
#ifdef FOCUS
uniform sampler2D sharp;
${GLSL_BLUR}
#endif
vec3 flaring(vec2 uv) {
  vec2 shape = vec2(amounts.y, 1.);
  vec2 sun = flare.xy;
  float away = length((uv - sun) * shape);
  vec3 light = vec3(1., 0.86, 0.6) * (0.62 * exp(-2.6 * away) + 0.5 * exp(-40. * away * away));
  ${ghosts('vec2', 'vec3')}
  return light * flare.z;
}
void main() {
  vec4 picture = texture2D(textureSampler, vUV);
#ifdef FOCUS
  vec4 clear = texture2D(sharp, vUV);
  float own = abs(blurAt(vUV));
  picture = vec4(mix(clear.rgb, picture.rgb, max(smoothstep(0.02, 0.16, own), picture.a)), clear.a);
#endif
  vec3 colour = picture.rgb;
  vec3 light = min(flaring(vUV), vec3(1.));
  colour += light * (1. - colour);
  colour = clamp((colours * vec4(colour, 0.)).rgb, 0., 1.);
  vec2 shape = vec2(amounts.y, 1.);
  float out_ = length((vUV - 0.5) * shape) / length(shape * 0.5);
  colour *= 1. - ${f(CORNERS)} * amounts.x * smoothstep(0.4, 1.05, out_);
  vec4 before = texture2D(leaving, vUV);
  float over = before.a * amounts.z;
  gl_FragColor = vec4(mix(colour, before.rgb, over), min(1., picture.a + over));
}`;
const WGSL_FILM = `
varying vUV: vec2f;
var textureSamplerSampler: sampler;
var textureSampler: texture_2d<f32>;
var leavingSampler: sampler;
var leaving: texture_2d<f32>;
uniform colours: mat4x4f;
uniform amounts: vec4f;
uniform flare: vec4f;
#ifdef FOCUS
var sharpSampler: sampler;
var sharp: texture_2d<f32>;
${WGSL_BLUR}
#endif
fn flaring(uv: vec2f) -> vec3f {
  let shape = vec2f(uniforms.amounts.y, 1.);
  let sun = uniforms.flare.xy;
  let away = length((uv - sun) * shape);
  var light = vec3f(1., 0.86, 0.6) * (0.62 * exp(-2.6 * away) + 0.5 * exp(-40. * away * away));
  ${ghosts('vec2f', 'vec3f')}
  return light * uniforms.flare.z;
}
@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
  var picture = textureSampleLevel(textureSampler, textureSamplerSampler, input.vUV, 0.);
#ifdef FOCUS
  let clear = textureSampleLevel(sharp, sharpSampler, input.vUV, 0.);
  let own = abs(blurAt(input.vUV));
  picture = vec4f(mix(clear.rgb, picture.rgb, max(smoothstep(0.02, 0.16, own), picture.a)), clear.a);
#endif
  var colour = picture.rgb;
  let light = min(flaring(input.vUV), vec3f(1.));
  colour += light * (1. - colour);
  colour = clamp((uniforms.colours * vec4f(colour, 0.)).rgb, vec3f(0.), vec3f(1.));
  let shape = vec2f(uniforms.amounts.y, 1.);
  let far = length((input.vUV - 0.5) * shape) / length(shape * 0.5);
  colour *= 1. - ${f(CORNERS)} * uniforms.amounts.x * smoothstep(0.4, 1.05, far);
  let before = textureSampleLevel(leaving, leavingSampler, input.vUV, 0.);
  let over = before.a * uniforms.amounts.z;
  fragmentOutputs.color = vec4f(mix(colour, before.rgb, over), min(1., picture.a + over));
}`;

/** The scene of a crossfade that's going: its picture, and how much of it is left. */
export interface LeavingPicture {
  readonly texture: BaseTexture;
  readonly amount: number;
}

interface Size {
  width: number;
  height: number;
}

export class FilmLooks {
  private readonly scene: Scene;
  private readonly camera: FreeCamera;
  private readonly quality: Quality;
  private readonly canvasSmoothed: boolean;
  /** The size drawn. A pass keeps the object it's given, so changing this changes the pass. */
  private readonly drawn: Size = { width: 1, height: 1 };
  private readonly blurred: Size = { width: 1, height: 1 };
  /** In place of a leaving scene, as WebGPU won't draw with nothing there. */
  private readonly nobody: BaseTexture;
  private readonly plain: PostProcess;
  /** The passes with focus blur, in order, and their map: made when it's first needed. */
  private focusing: { passes: readonly PostProcess[]; map: DepthRenderer } | null = null;
  private attached: readonly PostProcess[] = [];
  private timeline: Timeline | null = null;
  private leaving: LeavingPicture | null = null;
  /** Whether everything has been ready once: from then on, live frames don't look again. */
  private started = false;

  constructor(scene: Scene, camera: FreeCamera, quality: Quality, canvasSmoothed: boolean) {
    this.scene = scene;
    this.camera = camera;
    this.quality = quality;
    this.canvasSmoothed = canvasSmoothed;
    const { taps } = BLUR[quality];
    ShaderStore.ShadersStore[`${PACK}FragmentShader`] = GLSL_PACK;
    ShaderStore.ShadersStoreWGSL[`${PACK}FragmentShader`] = WGSL_PACK;
    ShaderStore.ShadersStore[`${SPREADING}${taps}FragmentShader`] = glslBlur(taps);
    ShaderStore.ShadersStoreWGSL[`${SPREADING}${taps}FragmentShader`] = wgslBlur(taps);
    ShaderStore.ShadersStore[`${FILM}FragmentShader`] = GLSL_FILM;
    ShaderStore.ShadersStoreWGSL[`${FILM}FragmentShader`] = WGSL_FILM;
    this.nobody = RawTexture.CreateRGBATexture(new Uint8Array(4), 1, 1, scene, false);
    this.plain = this.film(this.drawn);
    scene.postProcessesEnabled = false;
    scene.onDisposeObservable.addOnce(() => {
      for (const pass of [this.plain, ...(this.focusing?.passes ?? [])]) pass.dispose();
      this.focusing?.map.getDepthMap().dispose();
    });
  }

  /** Gets the blur ready before there's any to draw. */
  withFocus(): void {
    if (this.focusing) return;
    this.focusing = this.focus();
    this.started = false;
  }

  /**
   * Before each drawing through the scene's camera, at this size, on the canvas or into a picture.
   * Says whether it lays the leaving scene's picture over this one itself.
   */
  fit(
    timeline: Timeline,
    { width, height }: Readonly<Size>,
    onCanvas: boolean,
    leaving: LeavingPicture | null,
  ): boolean {
    this.timeline = timeline;
    this.leaving = leaving;
    const { colours, darkCorners, sunFlare } = this.looks();
    const plainColours = colours.every((x, i) => Math.abs(x - (i % 4 === 0 ? 1 : 0)) < 1e-6);
    const focused = timeline.focus() !== null;
    const on = this.begun() && (focused || !plainColours || darkCorners > 0 || sunFlare > 0);
    this.scene.postProcessesEnabled = on;
    const passes = !on ? [] : focused ? this.focusing!.passes : [this.plain];
    this.attach(passes, focused && on);
    if (!on) return false;
    Object.assign(this.drawn, { width, height });
    const { rows, mapRows } = BLUR[this.quality];
    const blurRows = Math.min(height, rows);
    Object.assign(this.blurred, {
      width: Math.round((width * blurRows) / height),
      height: blurRows,
    });
    passes[0]!.samples = onCanvas && this.canvasSmoothed ? SMOOTHED : 1;
    if (focused) {
      const map = this.focusing!.map.getDepthMap();
      const down = Math.min(1, mapRows / height);
      const size = { width: Math.round(width * down), height: Math.round(height * down) };
      if (map.getRenderWidth() !== size.width || map.getRenderHeight() !== size.height)
        map.resize(size);
    }
    return true;
  }

  /**
   * Whether it can draw live: once it has, it always can. Something that needs a new shader later,
   * such as a model starting to fade, is out of the blur's map until it's ready.
   */
  begun(): boolean {
    return (this.started ||= this.ready());
  }

  /** Whether everything it draws with is ready now, for a frame that must be exact. */
  ready(): boolean {
    if (!this.plain.isReady()) return false;
    if (!this.focusing) return true;
    const { passes, map } = this.focusing;
    if (!passes.every((pass) => pass.isReady())) return false;
    const engine = this.scene.getEngine();
    const pass = engine.currentRenderPassId;
    // The map's own drawing keeps its shaders apart from the picture's by this number.
    engine.currentRenderPassId = map.getDepthMap().renderPassId;
    try {
      return this.scene.meshes.every(
        (mesh) =>
          !mesh.isEnabled() ||
          !mesh.material ||
          mesh.material.disableDepthWrite ||
          // Whatever its type says, a mesh with nothing to draw has no list.
          ((mesh.subMeshes as SubMesh[] | undefined) ?? []).every((part) =>
            map.isReady(part, false),
          ),
      );
    } finally {
      engine.currentRenderPassId = pass;
    }
  }

  /**
   * The film's looks now. The flare fades out with its scene, as it's light added after the fade.
   * At `low` there's none.
   */
  private looks(): ReturnType<Timeline['film']> {
    const film = this.timeline!.film();
    const flare = this.quality === 'low' ? 0 : film.sunFlare * (1 - this.timeline!.fade());
    return { ...film, sunFlare: flare };
  }

  private attach(passes: readonly PostProcess[], mapped: boolean): void {
    if (passes.length !== this.attached.length) {
      for (const pass of this.attached) this.camera.detachPostProcess(pass);
      passes.forEach((pass, i) => this.camera.attachPostProcess(pass, i));
      this.attached = passes;
    }
    const targets = this.camera.customRenderTargets;
    const map = this.focusing?.map.getDepthMap();
    if (!map || targets.includes(map) === mapped) return;
    if (mapped) targets.push(map);
    else targets.splice(targets.indexOf(map), 1);
  }

  private pass(
    name: string,
    size: Size,
    uniforms: readonly string[],
    samplers: readonly string[],
    defines: readonly string[] = [],
  ): PostProcess {
    const engine = this.scene.getEngine();
    const pass = new PostProcess(name, name, {
      engine,
      size,
      uniforms: [...uniforms],
      samplers: [...samplers],
      defines: [...defines],
      samplingMode: Constants.TEXTURE_BILINEAR_SAMPLINGMODE,
      shaderLanguage: engine.isWebGPU ? ShaderLanguage.WGSL : ShaderLanguage.GLSL,
    });
    return pass;
  }

  /** The last pass, on a picture of this size: colours, corners, flare and the leaving scene. */
  private film(size: Size, focus = false): PostProcess {
    const pass = this.pass(
      FILM,
      size,
      ['colours', 'amounts', 'flare', 'focus'],
      ['leaving', 'sharp', 'depths'],
      focus ? ['#define FOCUS'] : [],
    );
    pass.onApplyObservable.add((effect) => {
      const { colours: c, darkCorners, sunFlare } = this.looks();
      // Columns, as a shader has them.
      effect.setMatrix('colours', {
        asArray: () => [
          ...[c[0], c[3], c[6], 0],
          ...[c[1], c[4], c[7], 0],
          ...[c[2], c[5], c[8], 0],
          ...[0, 0, 0, 1],
        ],
      } as never);
      const { width, height } = this.drawn;
      effect.setFloat4('amounts', darkCorners, width / height, this.leaving?.amount ?? 0, 0);
      effect.setFloat4('flare', 0.1, 0.92, sunFlare, 0);
      effect.setTexture('leaving', this.leaving?.texture ?? this.nobody);
    });
    return pass;
  }

  private focus(): NonNullable<FilmLooks['focusing']> {
    const { scene, camera } = this;
    const { taps } = BLUR[this.quality];
    const map = new DepthRenderer(
      scene,
      Constants.TEXTURETYPE_HALF_FLOAT,
      camera,
      false,
      Constants.TEXTURE_NEAREST_SAMPLINGMODE,
      true,
    );
    // So a character stays in focus as they fade away.
    map.forceDepthWriteTransparentMeshes = true;
    const focused = (effect: Effect) => {
      const { near, far, blur } = this.timeline!.focus()!;
      effect.setFloat4('focus', near, far, blur, 0);
      effect.setTexture('depths', map.getDepthMap());
    };
    const pack = this.pass(PACK, this.drawn, ['pixel', 'focus'], ['depths']);
    pack.onApplyObservable.add((effect) => {
      const { width, height } = this.blurred;
      const big = this.drawn.height > 4 * height;
      effect.setFloat3('pixel', 1 / width, 1 / height, big ? 1 : 0);
      focused(effect);
    });
    const blur = this.pass(`${SPREADING}${taps}`, this.blurred, ['spread'], []);
    blur.onApplyObservable.add((effect) => {
      effect.setFloat2('spread', (SPREAD * this.blurred.height) / this.blurred.width, SPREAD);
    });
    const film = this.film(this.blurred, true);
    film.onApplyObservable.add((effect) => {
      effect.setTextureFromPostProcess('sharp', pack);
      focused(effect);
    });
    return { passes: [pack, blur, film], map };
  }
}
