/**
 * WP26.3: the shadow every object casts (the owner's choice, 22 and 23 Dec 2026; spec 21,
 * section 3). It only darkens. Babylon.js darkens the light that casts, and the backdrop's five
 * lights give no one direction to cast from, while a sixth would change how everything is lit
 * and, with three placed lights, pass the eight WebGPU can draw a surface with. So here:
 *
 * - A light that lights nothing says where shadows fall. It draws the shadow map, and no more.
 * - Each surface reads that map itself (`ShadowOnSurface`) and is darkened where the map says so,
 *   before the fog. A surface turned away from the light keeps its look, so a character's own
 *   dark side is only what the backdrop's lights make it.
 *
 * The direction belongs to the stage, not the camera, so shadows stay put when the camera moves.
 */
import type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine.js';
import type { FreeCamera } from '@babylonjs/core/Cameras/freeCamera.js';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight.js';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator.js';
import { MaterialPluginBase } from '@babylonjs/core/Materials/materialPluginBase.js';
import type { MaterialDefines } from '@babylonjs/core/Materials/materialDefines.js';
import { ShaderLanguage } from '@babylonjs/core/Materials/shaderLanguage.js';
import type { UniformBuffer } from '@babylonjs/core/Materials/uniformBuffer.js';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh.js';
import type { SubMesh } from '@babylonjs/core/Meshes/subMesh.js';
import type { Material } from '@babylonjs/core/Materials/material.js';
import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import type { Scene } from '@babylonjs/core/scene.js';
import type { ObjectId, Vec3 } from '@storystage/story-api';
import { boxPoints } from '../editing.ts';
import type { Box } from '../hull.ts';
import type { Timeline } from '../timeline.ts';
import { fitShadow, type Region } from '../shadow-fit.ts';
import { blending } from './view.ts';

/** How a shadow looks. */
export interface ShadowLook {
  /** How far to the side it falls, in degrees from straight back (towards +Z); + is towards +X. */
  readonly side: number;
  /** How high the light is, in degrees above the ground. */
  readonly height: number;
  /** How much of the light a shadow takes away, 0 to 1. */
  readonly darkness: number;
}

export const SHADOW: ShadowLook = { side: -40, height: 55, darkness: 0.4 };

const MAP = 2048;
/** How far a shadow's edge is softened, in metres, each way. */
const SOFT = 0.025;

const DEGREE = Math.PI / 180;

/** The way the shadows' light shines. */
export function shadowDirection({ side, height }: ShadowLook): Vec3 {
  const flat = Math.cos(height * DEGREE);
  return {
    x: flat * Math.sin(side * DEGREE),
    y: -Math.sin(height * DEGREE),
    z: flat * Math.cos(side * DEGREE),
  };
}

/** What a scene's surfaces read to be shaded, worked out before each drawing. */
interface Shade {
  readonly generator: ShadowGenerator;
  /** From the world to the map: across, up, and depth, each 0 to 1. */
  readonly toMap: Matrix;
  /** Towards the light. */
  readonly towards: Vector3;
  darkness: number;
  /** The softness as a share of the map, across and up. */
  softX: number;
  softY: number;
  /** How far a point is lifted off its surface before it's looked up, in metres. */
  lift: number;
  /** Whether a mesh's part can be drawn into the map yet. */
  ready(part: SubMesh): boolean;
}

/** Sixteen points spread over a disc (Vogel's spiral), the same for every pixel. */
const DISC = Array.from({ length: 16 }, (_, i) => {
  const r = Math.sqrt((i + 0.5) / 16);
  const a = i * 2.399963;
  return [r * Math.cos(a), r * Math.sin(a)] as const;
});

const GLSL_TAPS = DISC.map(
  ([x, y]) =>
    `stageLit += textureLod(stageShadowSampler, vec3(stageAt.xy + vec2(${x.toFixed(5)}, ${y.toFixed(5)}) * stageShadow.yz, stageAt.z), 0.);`,
).join('\n');
const WGSL_TAPS = DISC.map(
  ([x, y]) =>
    `stageLit += textureSampleCompareLevel(stageShadowSampler, stageShadowSamplerSampler, stageAt.xy + vec2f(${x.toFixed(5)}, ${y.toFixed(5)}) * uniforms.stageShadow.yz, stageAt.z);`,
).join('\n');

/** A surface that objects' shadows fall on. */
class ShadowOnSurface extends MaterialPluginBase {
  private readonly shade: Shade;

  constructor(material: StandardMaterial, shade: Shade) {
    super(material, 'StageShadow', 200, { STAGESHADOW: false });
    this.shade = shade;
    this._enable(true);
  }

  override getClassName(): string {
    return 'StageShadow';
  }

  override isCompatible(): boolean {
    return true;
  }

  /** A scene isn't ready until its surfaces can be drawn into the map (`partReady`). */
  override isReadyForSubMesh(
    _defines: MaterialDefines,
    _scene: Scene,
    _engine: AbstractEngine,
    part: SubMesh,
  ): boolean {
    return this.shade.ready(part);
  }

  override prepareDefines(defines: MaterialDefines): void {
    defines['STAGESHADOW'] = true;
  }

  /** Which way it faces counts even where no light falls on it. */
  override prepareDefinesBeforeAttributes(defines: MaterialDefines): void {
    defines._needNormals = true;
  }

  override getSamplers(samplers: string[]): void {
    samplers.push('stageShadowSampler');
  }

  override getUniforms(language: ShaderLanguage = ShaderLanguage.GLSL) {
    const ubo = [
      { name: 'stageToMap', size: 16, type: 'mat4' },
      { name: 'stageShadow', size: 4, type: 'vec4' },
      { name: 'stageTowards', size: 4, type: 'vec4' },
    ];
    return language === ShaderLanguage.WGSL
      ? { ubo }
      : {
          ubo,
          fragment:
            'uniform mat4 stageToMap;\nuniform vec4 stageShadow;\nuniform vec4 stageTowards;',
        };
  }

  override bindForSubMesh(
    uniforms: UniformBuffer,
    _scene: Scene,
    _engine: AbstractEngine,
    part: SubMesh,
  ): void {
    const { shade } = this;
    uniforms.updateMatrix('stageToMap', shade.toMap);
    uniforms.updateFloat4('stageShadow', shade.darkness, shade.softX, shade.softY, shade.lift);
    const { x, y, z } = shade.towards;
    uniforms.updateFloat4('stageTowards', x, y, z, 0);
    part.effect?.setDepthStencilTexture('stageShadowSampler', shade.generator.getShadowMap());
  }

  override getCustomCode(type: string, language: ShaderLanguage = ShaderLanguage.GLSL) {
    if (type !== 'fragment') return null;
    return language === ShaderLanguage.WGSL
      ? {
          CUSTOM_FRAGMENT_DEFINITIONS:
            'var stageShadowSamplerSampler: sampler_comparison;\nvar stageShadowSampler: texture_depth_2d;',
          CUSTOM_FRAGMENT_BEFORE_FOG: `{
            let stageFacing = dot(normalW, uniforms.stageTowards.xyz);
            var stageAt = (uniforms.stageToMap * vec4f(fragmentInputs.vPositionW + normalW * uniforms.stageShadow.w, 1.0)).xyz;
            stageAt.z = min(stageAt.z, 0.9999);
            let stageIn = all(stageAt.xy > vec2f(0.0)) && all(stageAt.xy < vec2f(1.0));
            if (uniforms.stageShadow.x > 0.0 && stageFacing > 0.0 && stageIn) {
              var stageLit = 0.0;
              ${WGSL_TAPS}
              let stageDark = (1.0 - stageLit / ${DISC.length}.0) * smoothstep(0.0, 0.35, stageFacing);
              color = vec4f(color.rgb * (1.0 - uniforms.stageShadow.x * stageDark), color.a);
            }
          }`,
        }
      : {
          CUSTOM_FRAGMENT_DEFINITIONS: 'uniform highp sampler2DShadow stageShadowSampler;',
          CUSTOM_FRAGMENT_BEFORE_FOG: `{
            float stageFacing = dot(normalW, stageTowards.xyz);
            vec3 stageAt = (stageToMap * vec4(vPositionW + normalW * stageShadow.w, 1.)).xyz;
            stageAt.z = min(stageAt.z, 0.9999);
            bool stageIn = all(greaterThan(stageAt.xy, vec2(0.))) && all(lessThan(stageAt.xy, vec2(1.)));
            if (stageShadow.x > 0. && stageFacing > 0. && stageIn) {
              float stageLit = 0.;
              ${GLSL_TAPS}
              float stageDark = (1. - stageLit / ${DISC.length}.) * smoothstep(0., 0.35, stageFacing);
              color.rgb *= 1. - stageShadow.x * stageDark;
            }
          }`,
        };
  }
}

/** A surface that casts a shadow and has none on it: the scene still waits for its shaders. */
class ShadowFromSurface extends MaterialPluginBase {
  private readonly shade: Shade;

  constructor(material: Material, shade: Shade) {
    super(material, 'StageCasts', 200);
    this.shade = shade;
    this._enable(true);
  }

  override getClassName(): string {
    return 'StageCasts';
  }

  override isCompatible(): boolean {
    return true;
  }

  override isReadyForSubMesh(
    _defines: MaterialDefines,
    _scene: Scene,
    _engine: AbstractEngine,
    part: SubMesh,
  ): boolean {
    return this.shade.ready(part);
  }
}

/** Something that casts a shadow. */
export interface Caster {
  readonly object: ObjectId;
  readonly meshes: readonly AbstractMesh[];
  /** Its box at scale 1, and the box it stays in however it's posed. */
  readonly box: Box;
  readonly reach: Box;
}

export interface StillReach {
  readonly tall: readonly Vec3[];
  readonly low: readonly Vec3[];
}

/** Something of the scene's own that casts a shadow and never moves by itself, as rails do. */
export interface Still {
  readonly meshes: readonly AbstractMesh[];
  /**
   * Its furthest points along and across a light that shines `along`: of what stands up off the
   * ground, and of what lies on it, which counts only close to the camera (`LOW_REACH`).
   */
  reach(along: Vec3): StillReach;
}

/** A scene's shadows, moved to match the scene before each drawing. */
export interface Shadows {
  fit(timeline: Timeline, camera: FreeCamera, width: number, height: number): void;
}

export class MappedShadows implements Shadows {
  private readonly light: DirectionalLight;
  private readonly shade: Shade;
  private readonly casters: readonly Caster[];
  private readonly still: Still | null;
  private readonly look: ShadowLook;
  private region: Region | null = null;
  /** While a frame is drawn, a shadow not ready yet is missed, and its surface isn't. */
  private drawing = false;
  /** The parts whose faded shadow is ready too, so none blinks out as a fade begins. */
  private readonly fadeReady = new WeakSet<SubMesh>();

  constructor(
    scene: Scene,
    casters: readonly Caster[],
    surfaces: ReadonlySet<StandardMaterial>,
    look: ShadowLook,
    still: Still | null = null,
  ) {
    this.casters = casters;
    this.still = still;
    this.look = look;
    const { x, y, z } = shadowDirection(look);
    const light = new DirectionalLight('shadows', new Vector3(x, y, z), scene);
    // It lights nothing, so it takes no surface's place for a light.
    light.setEnabled(false);
    scene.removeLight(light);
    this.light = light;
    const generator = new ShadowGenerator(MAP, light);
    generator.usePercentageCloserFiltering = true;
    generator.bias = 0;
    // A part-faded thing's shadow is as faint as it is: drawn as a fine grid of dots, which the
    // softening smooths.
    generator.transparencyShadow = true;
    generator.enableSoftTransparentShadow = true;
    const map = generator.getShadowMap()!;
    map.renderList = [...casters, ...(still ? [still] : [])].flatMap((c) => [...c.meshes]);
    // A skin off the picture is posed for its shadow, which may be on it.
    map.onBeforeRenderObservable.add(() => {
      for (const mesh of map.renderList!) mesh.skeleton?.prepare();
    });
    // Both sides of every surface cast: a wall one side thick let light through in stripes.
    generator.onBeforeShadowMapRenderMeshObservable.add(() => scene.getEngine().setState(false));
    light.customProjectionMatrixBuilder = (_view, _list, projection) => this.project(projection);
    const casting = new Set(map.renderList);
    this.shade = {
      generator,
      toMap: Matrix.Identity(),
      towards: new Vector3(-x, -y, -z),
      darkness: 0,
      softX: 0,
      softY: 0,
      lift: 0,
      ready: (part) => this.drawing || !casting.has(part.getMesh()) || this.partReady(part),
    };
    for (const surface of surfaces) new ShadowOnSurface(surface, this.shade);
    const unlit = new Set(casters.flatMap((c) => c.meshes.map((m) => m.material)));
    for (const surface of unlit)
      if (surface && !surfaces.has(surface as StandardMaterial))
        new ShadowFromSurface(surface, this.shade);
    scene.customRenderTargets.push(map);
    scene.onBeforeRenderObservable.add(() => (this.drawing = true));
    scene.onAfterRenderObservable.add(() => (this.drawing = false));
    scene.onDisposeObservable.addOnce(() => {
      generator.dispose();
      light.dispose();
    });
  }

  /** Before each drawing: the map covers what casts, as far as the camera sees shadows. */
  fit(timeline: Timeline, camera: FreeCamera, width: number, height: number): void {
    const { shade, light } = this;
    const map = shade.generator.getShadowMap()!;
    camera.computeWorldMatrix();
    const at = camera.position;
    const forward = camera.getDirection(Vector3.Backward());
    const up = camera.getDirection(Vector3.Up());
    const right = Vector3.Cross(forward, up);
    const still = this.still?.reach(light.direction);
    this.region = fitShadow(
      light.direction,
      [
        ...this.casters.flatMap(({ object, reach }) =>
          timeline.current().get(object)!.opacity > 0
            ? boxPoints(reach, timeline.drawn(object))
            : [],
        ),
        ...(still?.tall ?? []),
      ],
      { at, forward, up, right, tall: Math.tan(camera.fov / 2), wide: width / height },
      MAP,
      still?.low,
    );
    const { region } = this;
    // Nothing that casts is near: the map isn't drawn, and no surface reads it.
    const list = this.scene.customRenderTargets;
    const drawn = list.indexOf(map);
    if (!region) {
      shade.darkness = 0;
      if (drawn >= 0) list.splice(drawn, 1);
      return;
    }
    if (drawn < 0) list.push(map);
    light.position.set(region.eye.x, region.eye.y, region.eye.z);
    const soft = Math.max(SOFT, 1.5 * region.pixel);
    shade.darkness = this.look.darkness;
    shade.softX = soft / region.width;
    shade.softY = soft / region.height;
    shade.lift = soft + region.pixel;
    // Babylon.js draws the map with this same view and projection (`getTransformMatrix`).
    const view = Matrix.LookAtLH(light.position, light.position.add(light.direction), Vector3.Up());
    const projection = Matrix.Identity();
    this.project(projection);
    const half = this.scene.getEngine().isNDCHalfZRange;
    const toShares = Matrix.FromValues(
      ...[0.5, 0, 0, 0, 0, 0.5, 0, 0],
      ...[0, 0, half ? 1 : 0.5, 0, 0.5, 0.5, half ? 0 : 0.5, 1],
    );
    shade.toMap.copyFrom(view.multiply(projection).multiply(toShares));
  }

  private get scene(): Scene {
    return this.light.getScene();
  }

  private project(projection: Matrix): void {
    const { width, height, depth } = this.region ?? { width: 1, height: 1, depth: 1 };
    Matrix.OrthoLHToRef(
      width,
      height,
      0,
      depth,
      projection,
      this.scene.getEngine().isNDCHalfZRange,
    );
  }

  /** Whether a part's shaders for the map are ready: as it is now, and part faded. */
  private partReady(part: SubMesh): boolean {
    const material = part.getMaterial();
    if (!material) return true;
    const engine = this.scene.getEngine();
    const pass = engine.currentRenderPassId;
    const { generator } = this.shade;
    const ask = () =>
      generator.isReady(part, false, material.needAlphaBlendingForMesh(part.getMesh()));
    // The map's own drawing keeps its shaders apart from the picture's by this number.
    engine.currentRenderPassId = generator.getShadowMap()!.renderPassId;
    try {
      const mode = material.transparencyMode;
      if (mode !== null && !this.fadeReady.has(part)) {
        // It's back as it was at once, so Babylon.js needn't go through the whole scene to mark
        // what this material draws, twice for each part: the map's shaders never read the marks
        // (S2, 30 Dec 2026).
        const { scene } = this;
        const held = scene.blockMaterialDirtyMechanism;
        scene._forceBlockMaterialDirtyMechanism(true);
        let ready: boolean;
        try {
          material.transparencyMode = blending(mode);
          ready = ask();
        } finally {
          material.transparencyMode = mode;
          scene._forceBlockMaterialDirtyMechanism(held);
        }
        if (!ready) return false;
        this.fadeReady.add(part);
      }
      return ask();
    } finally {
      engine.currentRenderPassId = pass;
    }
  }
}
