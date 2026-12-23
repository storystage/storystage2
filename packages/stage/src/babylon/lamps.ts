/**
 * A scene's placed lights (WP26.5, spec 21 section 5), as Babylon.js draws them. Each is matt, as
 * every surface is, casts no shadow, and fades to nothing at its reach. They're made as a scene
 * loads and only changed after that, a light at brightness 0 included: a surface needs a new
 * shader for each light more or fewer, which would hold the film up.
 */
import { PointLight } from '@babylonjs/core/Lights/pointLight.js';
import { SpotLight } from '@babylonjs/core/Lights/spotLight.js';
import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { Scene } from '@babylonjs/core/scene.js';
import type { LampOn } from '../lamps.ts';
import { rotate, v } from '../math.ts';
import { color3 } from './materials.ts';

/** How bright a spotlight's cone is at its edge, of its middle: soft, with an edge to see. */
const EDGE = 0.25;
/**
 * How strong a light at brightness 1 is, beside the backdrop's own. Its light falls evenly to
 * nothing at its reach, so at 1 a surface half-way there got little of it. The owner chose 2, from
 * 1, 2 and 3 (23 December 2026). Close to a light, a flat-coloured surface such as the ground is
 * drawn brighter than its own colour.
 */
const STRENGTH = 2;

export class SceneLamps {
  private readonly lights: readonly (PointLight | SpotLight)[];

  constructor(scene: Scene, lamps: readonly LampOn[]) {
    this.lights = lamps.map(({ object, kind }) => {
      const light =
        kind === 'spot'
          ? new SpotLight(object, Vector3.Zero(), new Vector3(0, 0, 1), 1, 1, scene)
          : new PointLight(object, Vector3.Zero(), scene);
      light.specular = Color3.Black();
      return light;
    });
    this.show(lamps);
  }

  /** The same lamps as they are now, in the same order. */
  show(lamps: readonly LampOn[]): void {
    lamps.forEach((lamp, i) => {
      const light = this.lights[i]!;
      const { x, y, z } = lamp.position;
      light.position.set(x, y, z);
      light.diffuse = color3(lamp.colour);
      light.intensity = lamp.brightness * STRENGTH;
      light.range = lamp.reach;
      if (!(light instanceof SpotLight)) return;
      const way = rotate(lamp.rotation, v(0, 0, 1));
      light.direction.set(way.x, way.y, way.z);
      const angle = (lamp.coneDegrees * Math.PI) / 180;
      if (light.angle !== angle) light.angle = angle;
      light.exponent = Math.log(EDGE) / Math.log(Math.cos(angle / 2));
    });
  }
}
