/**
 * Rain and snow stop at whatever is over them: a building, a cave, an umbrella or a tree (the
 * owner's choice, 24 Dec 2026, #1242). The scene is looked at from the sky, along the way they
 * fall, and how far down the first solid thing is at each spot is kept as a map. `ParticleCloud`
 * leaves out what would fall below it.
 *
 * The map is drawn again for each frame with rain or snow in it, so it keeps up with what moves
 * and depends on that frame alone. People and animals aren't in it: they'd cost the most to draw,
 * and hide nearly all that would fall through them.
 */
import type { FreeCamera } from '@babylonjs/core/Cameras/freeCamera.js';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight.js';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator.js';
import type { Effect } from '@babylonjs/core/Materials/effect.js';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { boxPoints } from '../editing.ts';
import { fitShadow, type Region } from '../shadow-fit.ts';
import type { Timeline } from '../timeline.ts';
import type { Caster } from './shadows.ts';

const MAP = 1024;
/** The way it falls: between rain's and snow's own slants, so it comes in a little under an eave. */
const FALLS = new Vector3(0.1, -1, 0.04);
/** Fainter than this, a thing no longer keeps anything off. */
const SOLID = 0.5;

export class Roofs {
  /** From the world to the map: across, up, and depth, each 0 to 1. */
  readonly toMap = Matrix.Identity();
  /** Whether the frame has a map to read. */
  on = false;
  private readonly light: DirectionalLight;
  private readonly generator: ShadowGenerator;
  private readonly casters: readonly Caster[];
  private readonly scene: Scene;
  private region: Region | null = null;

  constructor(scene: Scene, casters: readonly Caster[]) {
    this.scene = scene;
    this.casters = casters;
    const light = new DirectionalLight('roofs', FALLS.normalizeToNew(), scene);
    light.setEnabled(false);
    scene.removeLight(light);
    this.light = light;
    const generator = new ShadowGenerator(MAP, light);
    generator.usePercentageCloserFiltering = true;
    generator.bias = 0;
    generator.transparencyShadow = true;
    this.generator = generator;
    generator.onBeforeShadowMapRenderMeshObservable.add(() => scene.getEngine().setState(false));
    light.customProjectionMatrixBuilder = (_view, _list, projection) => this.project(projection);
    scene.onDisposeObservable.addOnce(() => {
      generator.dispose();
      light.dispose();
    });
  }

  /** Before each drawing: covers what can keep rain off, as far as the camera sees. */
  fit(timeline: Timeline, camera: FreeCamera, width: number, height: number, wet: boolean): void {
    const map = this.generator.getShadowMap()!;
    const list = this.scene.customRenderTargets;
    const solid = wet
      ? this.casters.filter((c) => timeline.current().get(c.object)!.opacity >= SOLID)
      : [];
    camera.computeWorldMatrix();
    const forward = camera.getDirection(Vector3.Backward());
    const up = camera.getDirection(Vector3.Up());
    this.region = fitShadow(
      this.light.direction,
      solid.flatMap(({ object, reach }) => boxPoints(reach, timeline.transform(object))),
      {
        at: camera.position,
        forward,
        up,
        right: Vector3.Cross(forward, up),
        tall: Math.tan(camera.fov / 2),
        wide: width / height,
      },
      MAP,
    );
    this.on = this.region !== null;
    const drawn = list.indexOf(map);
    if (!this.region) {
      if (drawn >= 0) list.splice(drawn, 1);
      return;
    }
    if (drawn < 0) list.push(map);
    map.renderList = solid.flatMap((c) => [...c.meshes]);
    const { light } = this;
    light.position.set(this.region.eye.x, this.region.eye.y, this.region.eye.z);
    const view = Matrix.LookAtLH(light.position, light.position.add(light.direction), Vector3.Up());
    const projection = Matrix.Identity();
    this.project(projection);
    const half = this.scene.getEngine().isNDCHalfZRange;
    this.toMap.copyFrom(
      view
        .multiply(projection)
        .multiply(
          Matrix.FromValues(
            ...[0.5, 0, 0, 0, 0, 0.5, 0, 0],
            ...[0, 0, half ? 1 : 0.5, 0, 0.5, 0.5, half ? 0 : 0.5, 1],
          ),
        ),
    );
  }

  bind(effect: Effect): void {
    effect.setDepthStencilTexture('roofs', this.generator.getShadowMap());
    effect.setMatrix('toRoofs', this.toMap);
    effect.setFloat('roofsOn', this.on ? 1 : 0);
  }

  /** Whether everything that keeps rain off can be drawn into the map. */
  ready(): boolean {
    const engine = this.scene.getEngine();
    const pass = engine.currentRenderPassId;
    engine.currentRenderPassId = this.generator.getShadowMap()!.renderPassId;
    try {
      let ready = true;
      for (const { meshes } of this.casters)
        for (const mesh of meshes)
          for (const part of mesh.subMeshes ?? [])
            if (
              !this.generator.isReady(
                part,
                false,
                mesh.material?.needAlphaBlendingForMesh(mesh) ?? false,
              )
            )
              ready = false;
      return ready;
    } finally {
      engine.currentRenderPassId = pass;
    }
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
}
