/**
 * The improvements, each put on the real stage's scene from outside. Nothing in packages/ changes,
 * so this reaches into the stage's own parts, which only a spike may do.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import '@babylonjs/core/Engines/WebGPU/Extensions/engine.multiRender.js';
import '@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent.js';
import '@babylonjs/core/Materials/Textures/baseTexture.polynomial.js';
import '@babylonjs/core/Rendering/geometryBufferRendererSceneComponent.js';
import '@babylonjs/core/PostProcesses/RenderPipeline/postProcessRenderPipelineManagerSceneComponent.js';
import '@babylonjs/core/Culling/ray.js';
import { Constants } from '@babylonjs/core/Engines/constants.js';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight.js';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight.js';
import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture.js';
import { RawCubeTexture } from '@babylonjs/core/Materials/Textures/rawCubeTexture.js';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder.js';
import { SSAO2RenderingPipeline } from '@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/ssao2RenderingPipeline.js';
import { Scene } from '@babylonjs/core/scene.js';
import type { BabylonStage } from '@storystage/stage/babylon';
import { MODELS, type SceneName, type SceneOptions } from './scenes.ts';

export const inside = (stage: BabylonStage) => stage as any;

/** How much of today's light the key light takes over, and how strong it is. */
const SOFT = 0.62;
const MAIN = 0.68;

/** The way today's shadows fall: 40 degrees to the side, from 55 degrees up. */
const LOW_KEY = [-0.369, -0.819, 0.439] as const;

type ShadowKind = 'ours' | 'pcf' | 'contact';

/**
 * One main light, from where today's shadows already say it is. `lights: 5` turns today's five
 * down beside it; `lights: 1` puts one soft light from above and below in their place.
 */
export function keyLight(
  stage: BabylonStage,
  lights: 5 | 1,
  kind: ShadowKind,
  FILL = SOFT,
  KEY = MAIN,
) {
  const s = inside(stage);
  const scene: Scene = s.scene;
  const named = (n: string) => scene.lights.find((l) => l.name.startsWith(n))!;
  const ambient = named('ambient') as HemisphericLight;
  if (lights === 5)
    for (const l of scene.lights) if (/^(ambient|above|below)/.test(l.name)) l.intensity *= FILL;
  if (lights === 1) {
    const soft = new HemisphericLight('soft', Vector3.Up(), scene);
    soft.specular = Color3.Black();
    soft.diffuse = ambient.diffuse.clone();
    soft.groundColor = (named('below') as any).diffuse.scale(0.6);
    // What the ambient and the three from above gave flat ground, turned down.
    soft.intensity = 1.43 * FILL;
    for (const l of [...scene.lights]) if (/^(ambient|above|below)/.test(l.name)) l.dispose();
  }
  const shadows = s.shadows;
  // At `low` the stage draws soft patches in place of a shadow map: the light is on its own there.
  if (!shadows.shade) {
    const alone = new DirectionalLight('shadows', new Vector3(...LOW_KEY), scene);
    alone.intensity = KEY;
    alone.diffuse = soften(scene);
    alone.specular = Color3.Black();
    return;
  }
  const key = shadows.light;
  key.intensity = KEY;
  key.diffuse = soften(scene);
  key.specular = Color3.Black();
  scene.addLight(key);
  key.setEnabled(true);
  if (kind === 'ours') {
    // The stage draws the shadow map itself; as a scene light's, Babylon.js would draw it again.
    key.shadowEnabled = false;
    return;
  }
  const generator = shadows.shade.generator;
  if (kind === 'contact') {
    generator.useContactHardeningShadow = true;
  }
  generator.normalBias = 0.02;
  generator.bias = 0.0005;
  // Today's own darkening off: the key light's shadow takes away the key light's own light.
  const fit = shadows.fit.bind(shadows);
  shadows.fit = (...a: unknown[]) => {
    fit(...a);
    shadows.shade.darkness = 0;
    // And drawn once: by Babylon.js, as this light's.
    const list = scene.customRenderTargets;
    const at = list.indexOf(generator.getShadowMap());
    if (at >= 0) list.splice(at, 1);
    // How wide the light is, in shares of the map: chosen by eye.
    if (kind === 'contact')
      generator.contactHardeningLightSizeUVRatio = 0.22 / (shadows.region?.width ?? 20);
  };
  for (const mesh of scene.meshes) if (mesh.getTotalVertices() > 0) mesh.receiveShadows = true;
}

const peopleOf = (stage: BabylonStage) =>
  [...inside(stage).views].filter(([id]) => /^p\d/.test(id)).flatMap(([, v]) => v.meshes);

/** A weak light from beside the camera, on people only, as a film crew's reflector gives. */
export function reflector(stage: BabylonStage, power: number) {
  const { scene, camera } = inside(stage);
  const light = new DirectionalLight('front', Vector3.Forward(), scene);
  light.intensity = power;
  light.diffuse = soften(scene);
  light.specular = Color3.Black();
  light.includedOnlyMeshes = peopleOf(stage);
  scene.onBeforeRenderObservable.add(() =>
    light.direction.copyFrom(
      camera
        .getForwardRay()
        .direction.add(new Vector3(0, -0.15, 0))
        .normalize(),
    ),
  );
}

/** More of the soft light on people than on everything else. */
export function softerPeople(stage: BabylonStage, more: number) {
  const { scene } = inside(stage) as { scene: Scene };
  const soft = scene.lights.find((l) => l.name === 'soft') as HemisphericLight;
  const theirs = soft.clone('soft, people') as HemisphericLight;
  theirs.intensity = soft.intensity * more;
  theirs.includedOnlyMeshes = soft.excludedMeshes = peopleOf(stage);
}

/** The backdrop's own light, as the ambient has it, with a little of the sky's colour. */
function soften(scene: Scene) {
  const given = (scene.lights.find((l) => /^(ambient|soft)$/.test(l.name)) as HemisphericLight)
    .diffuse;
  return Color3.Lerp(Color3.White(), scene.fogColor, 0.12 * Math.min(1, luma(given))).multiply(
    given,
  );
}
const luma = (c: Color3) => 0.3 * c.r + 0.6 * c.g + 0.1 * c.b;

/** Each surface and the glTF one it was made from. */
function* surfaces(
  stage: BabylonStage,
): Generator<{ mesh: any; plain: StandardMaterial; source: PBRMaterial }> {
  const { scene, containers } = inside(stage) as { scene: Scene; containers: any[] };
  const sources = new Map<string, PBRMaterial>();
  for (const c of containers) for (const m of c.materials) sources.set(`${c.study} ${m.name}`, m);
  for (const [object, view] of inside(stage).views)
    for (const mesh of view.meshes) {
      const plain = mesh.material as StandardMaterial;
      const model = scene.metadata.models.get(object);
      const source = sources.get(`${model} ${plain?.name.slice(String(object).length + 1)}`);
      if (source) yield { mesh, plain, source };
    }
}

/** Notes which file each surface came from. Call before `bumps` or `physical`. */
export async function rememberFiles(stage: BabylonStage) {
  const s = inside(stage);
  const loaded = s.library.loaded as Map<string, Promise<any>>;
  s.containers = await Promise.all(
    [...loaded].map(async ([id, l]) => Object.assign((await l).container, { study: id })),
  );
  s.scene.metadata = {
    models: new Map(s.timeline.setup.objects.map((o: any) => [o.id, o.model])),
  };
}

/** Today's plain surface, with the file's own bumps. */
export function bumps(stage: BabylonStage): number {
  let n = 0;
  for (const { plain, source } of surfaces(stage)) {
    if (!source.bumpTexture || plain.bumpTexture) continue;
    plain.bumpTexture = source.bumpTexture;
    plain.invertNormalMapX = source.invertNormalMapX;
    plain.invertNormalMapY = source.invertNormalMapY;
    n++;
  }
  return n;
}

/** The file's own PBR surface, lit to match. */
export function physical(stage: BabylonStage, withBumps: boolean, withSky: boolean): number {
  const scene: Scene = inside(stage).scene;
  if (withSky) scene.environmentTexture = skyBox(stage);
  const made = new Map<StandardMaterial, PBRMaterial>();
  for (const { mesh, plain, source } of [...surfaces(stage)]) {
    let own = made.get(plain);
    if (!own) {
      own = source.clone(`${plain.name} own`) as PBRMaterial;
      own.maxSimultaneousLights = 8;
      own.directIntensity = Math.PI * 0.8;
      own.environmentIntensity = 0.25;
      if (!withBumps) own.bumpTexture = null as never;
      made.set(plain, own);
    }
    mesh.material = own;
  }
  // These surfaces add light up as light, not as shades, so the same soft light would wash them
  // out: they get a weaker one of their own.
  const soft = scene.lights.find((l) => l.name === 'soft') as HemisphericLight;
  const theirs = new HemisphericLight('soft, own', Vector3.Up(), scene);
  theirs.diffuse = soft.diffuse;
  theirs.groundColor = soft.groundColor.scale(0.5);
  theirs.intensity = withSky ? 0.12 : 0.34;
  const own = scene.meshes.filter((m) => m.material instanceof PBRMaterial);
  theirs.includedOnlyMeshes = own;
  soft.excludedMeshes = own;
  for (const l of scene.lights) l.specular = l.name === 'shadows' ? Color3.White() : Color3.Black();
  return made.size;
}

/** A small surround made from the backdrop's own sky and ground colours: no file to ship. */
function skyBox(stage: BabylonStage) {
  const scene: Scene = inside(stage).scene;
  const size = 32;
  // Paler than the sky is, or everything takes on its colour.
  const sky = Color3.Lerp(scene.fogColor, Color3.White(), 0.7).toLinearSpace();
  const ground = (scene.getMeshByName('ground')!.material as StandardMaterial).diffuseColor
    .scale(0.5)
    .toLinearSpace();
  // Right, left, up, down, front, back.
  const ways = [
    (a: number, b: number) => [1, -b, -a],
    (a: number, b: number) => [-1, -b, a],
    (a: number, b: number) => [a, 1, b],
    (a: number, b: number) => [a, -1, -b],
    (a: number, b: number) => [a, -b, 1],
    (a: number, b: number) => [-a, -b, -1],
  ];
  const faces = ways.map((way) => {
    const data = new Float32Array(size * size * 4);
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const [dx, dy, dz] = way(((x + 0.5) / size) * 2 - 1, ((y + 0.5) / size) * 2 - 1) as [
          number,
          number,
          number,
        ];
        const up = dy / Math.hypot(dx, dy, dz);
        const mix = Math.min(1, Math.max(0, up * 3 + 0.5));
        const c = Color3.Lerp(ground, sky, mix).scale(up > 0 ? 1 + up * 0.5 : 1);
        data.set([c.r, c.g, c.b, 1], (y * size + x) * 4);
      }
    return data;
  });
  const box = new RawCubeTexture(
    scene,
    faces,
    size,
    Constants.TEXTUREFORMAT_RGBA,
    Constants.TEXTURETYPE_FLOAT,
    true,
    false,
    Constants.TEXTURE_TRILINEAR_SAMPLINGMODE,
  );
  box.gammaSpace = false;
  return box;
}

/** Soft dark where things meet, at half size. With focus blur it's drawn first, so it blurs too. */
export function corners(stage: BabylonStage) {
  const s = inside(stage);
  const camera = s.camera;
  const film = s.film;
  // The stage's own passes go after.
  for (const pass of film?.attached ?? []) camera.detachPostProcess(pass);
  if (film) film.attached = [];
  // Its samples and its grain come from Math.random, so without a seed no two exports match.
  const random = Math.random;
  let seed = 1;
  Math.random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const ao = new SSAO2RenderingPipeline(
    'corners',
    s.scene,
    { ssaoRatio: 0.5, blurRatio: 1 },
    [camera],
    true,
  );
  ao.radius = 0.3;
  ao.totalStrength = 1;
  ao.samples = 12;
  ao.maxZ = 60;
  ao.minZAspect = 0.3;
  ao.expensiveBlur = true;
  Math.random = random;
  const mine = camera._postProcesses.filter(Boolean).length;
  if (s.quality === 'standard' && !s.offscreen) ao.textureSamples = 4;
  const attach = camera.attachPostProcess.bind(camera);
  camera.attachPostProcess = (pass: unknown, at: number | null = null) =>
    attach(pass, at === null ? null : at + mine);
  if (film) {
    // The stage turns passes off when it has no look of its own to draw.
    Object.defineProperty(s.scene, 'postProcessesEnabled', { get: () => true, set: () => {} });
  }
}

/** Leaves some things out of the shadow map. */
export function shadowless(stage: BabylonStage, which: RegExp) {
  const s = inside(stage);
  const map = s.shadows?.shade?.generator.getShadowMap();
  if (!map) return;
  const out = new Set([...s.views].filter(([id]) => which.test(id)).flatMap(([, v]) => v.meshes));
  map.renderList = map.renderList.filter((m: unknown) => !out.has(m));
}

export function hazeFrom(stage: BabylonStage, start: number, end: number) {
  const s = inside(stage);
  const show = s.showSky;
  const set = () => {
    s.scene.fogMode = Scene.FOGMODE_LINEAR;
    s.scene.fogStart = start;
    s.scene.fogEnd = end;
  };
  s.showSky = (...a: unknown[]) => {
    show(...a);
    set();
  };
  set();
}

/** Far mountains as one ring of pictures: 24 by 2 triangles. */
export function ring(stage: BabylonStage) {
  const scene: Scene = inside(stage).scene;
  const [w, h] = [4096, 512];
  const picture = new DynamicTexture('ring', { width: w, height: h }, scene, true);
  const g = picture.getContext() as unknown as CanvasRenderingContext2D;
  for (const [base, tall, colour, k] of [
    [0.55, 0.34, '#9fb4c8', 3],
    [0.3, 0.3, '#6f8798', 7],
  ] as const) {
    g.fillStyle = colour;
    g.beginPath();
    g.moveTo(0, h);
    for (let x = 0; x <= w; x += 8) {
      const a = (x / w) * 2 * Math.PI;
      const up =
        base +
        tall *
          (0.5 * Math.sin(a * k + k) +
            0.3 * Math.sin(a * k * 2.3 * 0 + a * (2 * k + 1)) +
            0.12 * Math.sin(a * (9 * k)));
      g.lineTo(x, h - up * h);
    }
    g.lineTo(w, h);
    g.fill();
  }
  picture.update(true);
  picture.hasAlpha = true;
  const m = new StandardMaterial('ring', scene);
  m.disableLighting = true;
  m.emissiveTexture = picture;
  m.opacityTexture = picture;
  m.diffuseColor = Color3.Black();
  m.specularColor = Color3.Black();
  m.fogEnabled = false;
  m.backFaceCulling = false;
  const mesh = CreateCylinder(
    'ring',
    { height: 50, diameter: 440, tessellation: 24, cap: 0 },
    scene,
  );
  mesh.material = m;
  mesh.position.y = 23;
  mesh.isPickable = false;
}

/** How far a jaw turns to be wide open, in radians. */
const JAW = 0.45;

/** How open a mouth is, 0 to 1, from how loud a made-up line is at `t` seconds. */
const loud = (t: number, who: number) =>
  Math.max(0, 0.55 * Math.sin(t * 17 + who) + 0.35 * Math.sin(t * 7.3 + who * 2) + 0.2);
/** Closed for a tenth of a second, every 3 to 5 seconds, at its own times. */
function blinking(t: number, who: number) {
  const at = (t + who * 1.37) % (3 + (who % 5) * 0.5);
  return at < 0.16 ? 1 - Math.abs(at - 0.08) / 0.08 : 0;
}

/** Mouths, and with `eyes` blinking and small eye movements too, on everyone at once. */
export function faces(stage: BabylonStage, eyes: boolean, held?: number) {
  const s = inside(stage);
  const scene: Scene = s.scene;
  const people = [...s.views.keys()].map((object: string) => {
    const view = s.views.get(object);
    const id = s.scene.metadata.models.get(object) as string;
    const { mouth, blink } = MODELS[id]!;
    const shapes = (list: typeof mouth) =>
      (list ?? []).flatMap(({ node, index, weight }) =>
        view.root
          .getChildMeshes()
          .filter((m: any) => m.name === node || m.name.startsWith(`${node}_primitive`))
          .flatMap((m: any) => {
            const target = m.morphTargetManager?.getTarget(index);
            if (target)
              m.morphTargetManager.numMaxInfluencers = Math.max(
                m.morphTargetManager.numMaxInfluencers,
                4,
              );
            return target ? [{ target, weight: weight || 1 }] : [];
          }),
      );
    const joint = (name: string) => {
      const node = view.jointNodes.get(name);
      return node ? { node, rest: node.rotationQuaternion.clone() } : null;
    };
    return {
      mouth: shapes(mouth),
      blink: shapes(blink),
      jaw: joint('jaw'),
      eyes: ['leftEye', 'rightEye'].map(joint),
      lids: ['leftEyelid', 'rightEyelid'].map(joint),
    };
  });
  const turn = (j: { node: any; rest: Quaternion } | null, x: number, y = 0) => {
    if (j) j.rest.multiplyToRef(Quaternion.FromEulerAngles(x, y, 0), j.node.rotationQuaternion);
  };
  scene.onBeforeRenderObservable.add(() => {
    const t = s.timeline.time() / 1e6;
    people.forEach((p, i) => {
      const open = held === undefined ? loud(t, i) : Math.abs(held);
      for (const { target, weight } of p.mouth) target.influence = open * weight;
      turn(p.jaw, -open * JAW);
      if (!eyes) return;
      const shut = held === undefined ? blinking(t, i) : i % 2;
      for (const { target, weight } of p.blink) target.influence = shut * weight;
      for (const lid of p.lids) turn(lid, shut * 1.2);
      const look = Math.round(Math.sin(Math.floor(t * 1.3 + i) * 12.9898) * 2) * 0.05;
      for (const eye of p.eyes) turn(eye, 0, look);
    });
  });
  return people.map(
    (p, i) =>
      `${i}: ${p.jaw ? 'jaw' : ''}${p.mouth.length ? 'shape' : ''}${p.blink.length || p.lids[0] ? ' blink' : ''}`,
  );
}

export interface Variant {
  name: string;
  scene: SceneName;
  options?: SceneOptions;
  put?: (stage: BabylonStage) => unknown;
}

const WAYS: [string, Variant['put']?][] = [
  ['today'],
  ['main light as measured', (s) => keyLight(s, 1, 'pcf')],
  ['softer main light', (s) => keyLight(s, 1, 'pcf', 0.8, 0.45)],
  ['more soft light on people', (s) => (keyLight(s, 1, 'pcf'), softerPeople(s, 1.35))],
  ['a reflector for people', (s) => (keyLight(s, 1, 'pcf'), reflector(s, 0.3))],
];
/** The same with each model's own surfaces. */
const OWN: [string, Variant['put']?][] = [
  ['today'],
  ['main light, own surfaces', (s) => (keyLight(s, 1, 'pcf'), physical(s, true, true))],
  ...[0.2, 0.3, 0.45].map((power): [string, Variant['put']] => [
    `own surfaces, reflector ${power}`,
    (s) => (keyLight(s, 1, 'pcf'), physical(s, true, true), reflector(s, power)),
  ]),
];
/** Each way of lighting, with people looking at the camera, towards the light and away from it. */
const skins = (ways: typeof WAYS, backdrop?: string): Variant[] =>
  [0.5, 0.62, 0.38].flatMap((facing) =>
    ways.map(([name, put]) => ({
      name: `${name}, ${facing}`,
      scene: 'skins' as const,
      options: { facing, ...(backdrop ? { backdrop } : {}) },
      ...(put ? { put } : {}),
    })),
  );

export const STUDY: Record<string, Variant[]> = {
  skins: skins(WAYS),
  'skins own': skins(OWN),
  'skins at night': skins(WAYS, 'night'),
  'skins own at night': skins(OWN, 'night'),
  light: [
    { name: 'today', scene: 'yard' },
    {
      name: 'main light, today’s five turned down, our shadows',
      scene: 'yard',
      put: (s) => keyLight(s, 5, 'ours'),
    },
    {
      name: 'main light and one soft light, our shadows',
      scene: 'yard',
      put: (s) => keyLight(s, 1, 'ours'),
    },
    {
      name: 'main light and one soft light, its own shadow',
      scene: 'yard',
      put: (s) => keyLight(s, 1, 'pcf'),
    },
    {
      name: 'main light and one soft light, contact-hardening',
      scene: 'yard',
      put: (s) => keyLight(s, 1, 'contact'),
    },
  ],
  lamps: [
    { name: 'today, 3 lamps', scene: 'yard', options: { lamps: 3 } },
    {
      name: 'main light and today’s five, 3 lamps (9 lights)',
      scene: 'yard',
      options: { lamps: 3 },
      put: (s) => keyLight(s, 5, 'ours'),
    },
    {
      name: 'main light and one soft light, contact-hardening, 3 lamps',
      scene: 'yard',
      options: { lamps: 3 },
      put: (s) => keyLight(s, 1, 'contact'),
    },
  ],
  surfaces: [
    { name: 'today', scene: 'close' },
    { name: 'today’s light, with bumps', scene: 'close', put: bumps },
    { name: 'main light, plain', scene: 'close', put: (s) => keyLight(s, 1, 'pcf') },
    {
      name: 'main light, plain with bumps',
      scene: 'close',
      put: (s) => (keyLight(s, 1, 'pcf'), bumps(s)),
    },
    {
      name: 'main light, own surfaces, no bumps',
      scene: 'close',
      put: (s) => (keyLight(s, 1, 'pcf'), physical(s, false, true)),
    },
    {
      name: 'main light, own surfaces and bumps, no surround',
      scene: 'close',
      put: (s) => (keyLight(s, 1, 'pcf'), physical(s, true, false)),
    },
    {
      name: 'main light, own surfaces, bumps and surround',
      scene: 'close',
      put: (s) => (keyLight(s, 1, 'pcf'), physical(s, true, true)),
    },
  ],
  corners: [
    { name: 'today', scene: 'yard' },
    { name: 'dark corners', scene: 'yard', put: corners },
    { name: 'focus blur', scene: 'yard', options: { blur: true } },
    { name: 'dark corners and focus blur', scene: 'yard', options: { blur: true }, put: corners },
  ],
  distance: [
    { name: 'no mountains', scene: 'plain', options: { backdrop: 'lake' } },
    { name: 'ten mountains, as S4 had them', scene: 'firs', options: { backdrop: 'lake' } },
    {
      name: 'ten mountains, haze from 30 m',
      scene: 'firs',
      options: { backdrop: 'lake' },
      put: (s) => hazeFrom(s, 30, 160),
    },
    {
      name: 'ten mountains, kept out of the shadows',
      scene: 'firs',
      options: { backdrop: 'lake' },
      put: (s) => shadowless(s, /^m\d/),
    },
    {
      name: 'ten heavier mountains (Alice’s ice mountain)',
      scene: 'hills',
      options: { backdrop: 'lake' },
    },
    { name: 'a ring of pictures', scene: 'plain', options: { backdrop: 'lake' }, put: ring },
  ],
  mouths: [
    { name: 'still', scene: 'four' },
    { name: 'mouths open, two with eyes shut', scene: 'four', put: (s) => faces(s, true, 1) },
  ],
  faces: [
    { name: '20 people, still faces', scene: 'talkers' },
    { name: '20 people talking', scene: 'talkers', put: (s) => faces(s, false) },
    {
      name: '20 people talking, blinking and glancing',
      scene: 'talkers',
      put: (s) => faces(s, true),
    },
  ],
};

const lit = (kind: ShadowKind) => (s: BabylonStage) => (keyLight(s, 1, kind), reflector(s, 0.3));
const own = (kind: ShadowKind) => (s: BabylonStage) => (
  keyLight(s, 1, kind),
  physical(s, true, true),
  reflector(s, 0.2)
);
/** What the device page times, in turn. The first comes again last, to show a device slowing. */
export const DEVICE: Variant[] = [
  { name: 'today', scene: 'yard' },
  { name: 'main light', scene: 'yard', put: (s) => keyLight(s, 1, 'pcf') },
  { name: 'main light, reflector for people', scene: 'yard', put: lit('pcf') },
  { name: 'main light, reflector, soft-edged shadow', scene: 'yard', put: lit('contact') },
  { name: 'main light, reflector, own surfaces', scene: 'yard', put: own('pcf') },
  { name: 'dark corners alone', scene: 'yard', put: corners },
  { name: 'all of it', scene: 'yard', put: (s) => (own('contact')(s), corners(s)) },
  { name: 'a lake', scene: 'plain', options: { backdrop: 'lake' } },
  { name: 'a lake, ten mountains', scene: 'firs', options: { backdrop: 'lake' } },
  { name: '20 people, still faces', scene: 'talkers' },
  { name: '20 people, faces moving', scene: 'talkers', put: (s) => faces(s, true) },
  { name: 'today, again', scene: 'yard' },
];
