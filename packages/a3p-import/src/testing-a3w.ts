/**
 * For tests (`@storystage/a3p-import/testing-a3w`): made-up Alice Player exports, laid out as
 * Alice 3.9 writes them. No real `.a3w` or Alice model is ever committed (decision 0095): the
 * models are S4's boxes and plain figures, and the code is written here.
 */
import { aliceModel, aliceModelEntries } from '@storystage/backstage-import/testing';
import { writeArchive } from '@storystage/production';

/** One second of silence, as a WAV file. */
export function silentWav(seconds = 1, rate = 8000): Uint8Array {
  const size = Math.round(seconds * rate) * 2;
  const bytes = new Uint8Array(44 + size);
  const view = new DataView(bytes.buffer);
  const ascii = (at: number, s: string) => bytes.set(new TextEncoder().encode(s), at);
  ascii(0, 'RIFF');
  view.setUint32(4, 36 + size, true);
  ascii(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  ascii(36, 'data');
  view.setUint32(40, size, true);
  return bytes;
}

/** A gallery or own model's class, as Alice exports one: `BoulderResource`. */
export const resourceClass = (name: string, folder: string, variants = ['DEFAULT']) =>
  `class ${name}Resource extends ${folder}Resource {
  ${name}Resource(TextString name) {
    super(name: name);
  }
${variants.map((v) => `  static ${name}Resource ${v} <- new ${name}Resource(name: "${name}/${v}");`).join('\n')}
}
`;

/** The class of an object with that model: `Boulder`. */
export const modelClass = (name: string, superName: string, members = '') =>
  `class ${name} extends ${superName} models ${name} {
  ${name}(${name}Resource resource) {
    super(resource: resource);
  }
${members}}
`;

export interface SceneText {
  /** The scene's own objects: `Cat u_cat <- new Cat();`. */
  readonly fields?: string;
  readonly setUp?: string;
  /** `myFirstMethod`'s statements. */
  readonly code?: string;
  readonly listeners?: string;
  readonly methods?: string;
}

/** `Scene.twe`, with Alice's camera and ground. */
export const sceneClass = (scene: SceneText = {}) => `class Scene extends SScene models Scene {
  Scene() {
    super();
  }

  void initializeEventListeners() {
${scene.listeners ?? ''}
  }

  void myFirstMethod() {
${scene.code ?? ''}
  }
${scene.methods ?? ''}
  SGround ground <- new SGround();
  SCamera camera <- new SCamera();
${scene.fields ?? ''}

  void performGeneratedSetUp() {
    // DO NOT EDIT
    this.camera.setVehicle(vehicle: this);
${scene.setUp ?? ''}
  }
}
`;

export interface PlayerWorld {
  readonly scene?: SceneText;
  /** The world's other classes, by name: each is `src/<name>.twe`. */
  readonly classes?: Readonly<Record<string, string>>;
  /** Models and any other entries, by their place in the file. */
  readonly entries?: ReadonlyMap<string, Uint8Array>;
  /** The main manifest's list: classes, models, sounds and pictures. */
  readonly resources?: readonly Readonly<Record<string, unknown>>[];
  readonly version?: string;
  /** What the manifest says the file is. `null` leaves it out, as Alice 3.7 does. */
  readonly fileType?: string | null;
}

/** An `.a3w` file's bytes. */
export function playerArchive(world: PlayerWorld = {}): Uint8Array {
  const text = (s: string) => new TextEncoder().encode(s);
  const program = `class Program extends SProgram models Program {
  Program() {
    super();
  }
  Scene myScene <- new Scene();
}
`;
  const manifest = {
    description: { name: 'Program' },
    provenance: { aliceVersion: '3.9.1.0+build1492', creator: 'Anonymous' },
    metadata: {
      ...(world.fileType === null ? {} : { fileType: world.fileType ?? 'a3w' }),
      formatVersion: '0.1',
      identifier: { name: 'x', type: 'World' },
    },
    prerequisites: [{ name: 'SceneGraphLibrary', version: '0.16', type: 'Library' }],
    resources: world.resources ?? [],
  };
  return writeArchive([
    { name: 'version.txt', bytes: text(world.version ?? '3.9.1.0+build1492') },
    { name: 'src/Program.twe', bytes: text(program) },
    { name: 'src/Scene.twe', bytes: text(sceneClass(world.scene)) },
    ...Object.entries(world.classes ?? {}).map(([name, code]) => ({
      name: `src/${name}.twe`,
      bytes: text(code),
    })),
    ...[...(world.entries ?? [])].map(([name, bytes]) => ({ name, bytes })),
    { name: 'manifest.json', bytes: text(JSON.stringify(manifest)) },
  ]);
}

/**
 * A small export: a tiger from Alice's gallery and a robot a learner brought into Alice, each
 * with its model, and a sound. The robot says "Hello", turns its head, and the tiger barks.
 * Imported, it reports nothing.
 */
export async function smallPlayerWorld(): Promise<Uint8Array> {
  const models = await Promise.all([
    aliceModel({ name: 'Tiger', parentClass: 'Quadruped' }),
    aliceModel({ name: 'Robot', parentClass: 'Biped', creator: 'Sam', variants: ['BlueRobot'] }),
  ]);
  return playerArchive({
    scene: {
      fields: `  Tiger u_tiger <- new Tiger();
  Robot u_robot <- new Robot();`,
      setUp: `    this.u_tiger.setVehicle(vehicle: this);
    this.u_tiger.setPositionRelativeToVehicle(position: new Position(x: 2.0, y: 0.0, z: 0.0));
    this.u_robot.setVehicle(vehicle: this);`,
      code: `    this.u_robot.say(text: "Hello", duration: new Duration(seconds: 2.0));
    this.u_robot.getHead().turn(direction: TurnDirection.LEFT, amount: new Angle(revolutions: 0.125));
    this.u_tiger.playAudio(audioSource: new AudioSource(audioResource: "dog bark", volume: 1.0, startTime: 0.25, stopTime: 0.75));`,
    },
    classes: {
      Biped: modelClass('Biped', 'SBiped'),
      Quadruped: modelClass('Quadruped', 'SQuadruped'),
      Tiger: `class Tiger extends Quadruped models Tiger {
  Tiger() {
    super(resource: TigerResource.DEFAULT);
  }
}
`,
      Robot: `class Robot extends Biped models Robot {
  Robot() {
    super(resource: BlueRobotResource.DEFAULT);
  }
}
`,
      TigerResource: resourceClass('Tiger', 'Quadruped'),
      BlueRobotResource: resourceClass('BlueRobot', 'Biped'),
    },
    entries: new Map([...aliceModelEntries(models), ['resources/bark.wav', silentWav()]]),
    resources: [
      { name: 'dog bark', format: 'audio.x_wav', file: 'resources/bark.wav', type: 'audio' },
    ],
  });
}
