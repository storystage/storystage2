/**
 * For other packages' tests (`@storystage/a3p-import/testing`): real `.a3p` files, written here,
 * since Alice's own starter worlds can't be committed (they're fetched, spec 19 section 9).
 *
 * `encodeAlice` writes a decoded graph back as Alice's XML, the inverse of `decodeAlice`, and
 * `aliceArchive` packs it as an `.a3p`. `smallAliceWorld` is one small world that imports with a
 * gap of each common kind: a stand-in, a size of 0 and a block left out.
 */
import { writeArchive } from '@storystage/production';
import {
  color,
  constant,
  create,
  field,
  invoke,
  javaMethod,
  javaType,
  make,
  method,
  num,
  on,
  resource,
  statement,
  text,
  userType,
  world,
} from './alice-testing.ts';
import type { AliceNode, AliceValue, JavaRef } from './decode.ts';

const AST = 'org.lgna.project.ast.';

const escape = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** What names one of Alice's own members, as the first child of its `<node>`. */
function javaXml(java: JavaRef): string {
  const params = (names: readonly string[]) =>
    `<parameters>${names.map((p) => `<type name="${escape(p)}"/>`).join('')}</parameters>`;
  const cls = (name: string) => `<declaringClass name="${escape(name)}"/>`;
  switch (java.kind) {
    case 'type':
      return `<type name="${escape(java.name)}"/>`;
    case 'method':
      return `<method name="${escape(java.name)}">${cls(java.declaringClass)}${params(java.parameters)}</method>`;
    case 'field':
      return `<field name="${escape(java.name)}">${cls(java.declaringClass)}</field>`;
    case 'constructor':
      return `<constructor>${cls(java.declaringClass)}${params(java.parameters)}</constructor>`;
  }
}

/**
 * A decoded graph as Alice's XML: each node written in full where it's first met, with a key, and
 * as `<node key="…"/>` after that. `decodeAlice(readXml(encodeAlice(x)))` gives `x` back.
 */
export function encodeAlice(root: AliceNode): string {
  const keys = new Map<AliceNode, string>();

  const valueXml = (v: AliceValue): string => {
    if (v === null) return '<value isNull="true"/>';
    if (typeof v === 'string') return `<value type="java.lang.String">${escape(v)}</value>`;
    if (typeof v === 'number') return `<value type="java.lang.Double">${v}</value>`;
    if (typeof v === 'boolean') return `<value type="java.lang.Boolean">${v}</value>`;
    if (Array.isArray(v))
      return `<collection type="java.util.ArrayList">${v.map(valueXml).join('')}</collection>`;
    return nodeXml(v as AliceNode);
  };

  const nodeXml = (n: AliceNode): string => {
    const known = keys.get(n);
    if (known) return `<node key="${known}"/>`;
    const key = String(keys.size + 1);
    keys.set(n, key);
    const parts: string[] = [];
    if (n.java) parts.push(javaXml(n.java));
    if (n.owner) parts.push(nodeXml(n.owner));
    if (n.index !== undefined) parts.push(`<index>${n.index}</index>`);
    for (const [name, v] of Object.entries(n.props))
      parts.push(`<property name="${escape(name)}">${v === null ? '' : valueXml(v)}</property>`);
    return `<node key="${key}" type="${AST}${escape(n.type)}">${parts.join('')}</node>`;
  };

  return nodeXml(root);
}

/** A picture or sound of the world's own, as `resources.xml` lists it. */
export interface ArchiveResource {
  readonly uuid: string;
  readonly name: string;
  /** Its place, `resources/bark.wav`. */
  readonly path: string;
  readonly kind?: 'Audio' | 'Image';
  /** Left out for one that's listed but isn't there. */
  readonly bytes?: Uint8Array;
}

/** A world's graph as an `.a3p` file's bytes, as Alice `version` would save it (UTF-8). */
export function aliceArchive(
  root: AliceNode,
  version = '3.6.0.0.0',
  resources: readonly ArchiveResource[] = [],
): Uint8Array {
  const encoder = new TextEncoder();
  const listed = resources.map(
    (r) =>
      `<resource className="org.lgna.common.resources.${r.kind ?? 'Audio'}Resource" entryName="${escape(r.path)}" name="${escape(r.name)}" uuid="${r.uuid}"/>`,
  );
  return writeArchive([
    { name: 'version.txt', bytes: encoder.encode(version) },
    {
      name: 'programType.xml',
      bytes: encoder.encode(`<?xml version="1.0" encoding="UTF-8"?>${encodeAlice(root)}`),
    },
    ...(resources.length > 0
      ? [{ name: 'resources.xml', bytes: encoder.encode(`<root>${listed.join('')}</root>`) }]
      : []),
    ...resources.flatMap((r) => (r.bytes ? [{ name: r.path, bytes: r.bytes }] : [])),
  ]);
}

/**
 * A world to check rides with, on a real stage: a hat on a cat on a cart. The cart is at Alice's
 * (5, 0, 0), turned a quarter to its left, so its forward is -x; the cat is 2 m in front of the cart
 * and turned a quarter more; the hat is 1 m up and 1 m in front of the cat. The camera rides on the
 * cart, 3 m behind it.
 */
export function ridingAliceWorld(): Uint8Array {
  const type = userType('Thing', javaType('SProp'));
  const thing = (name: string, model: string) => field(name, type, create(resource('prop', model)));
  const [cart, cat, hat] = [thing('cart', 'Cart'), thing('cat', 'Cat'), thing('hat', 'Hat')];
  const camera = field('camera', javaType('SCamera'));
  const at = (o: AliceNode, x: number, y: number, z: number) =>
    statement(
      invoke(on(o), javaMethod('SMovableTurnable', 'setPositionRelativeToVehicle'), [
        make('Position', x, y, z),
      ]),
    );
  const quarter = (o: AliceNode) =>
    statement(
      invoke(on(o), javaMethod('STurnable', 'setOrientationRelativeToVehicle'), [
        make('Orientation', 0, Math.SQRT1_2, 0, Math.SQRT1_2),
      ]),
    );
  const rides = (o: AliceNode, cls: string, vehicle: AliceNode) =>
    statement(invoke(on(o), javaMethod(cls, 'setVehicle'), [on(vehicle)]));
  const setUp = [
    rides(hat, 'SModel', cat),
    at(hat, 0, 1, -1),
    rides(cat, 'SModel', cart),
    at(cat, 0, 0, -2),
    quarter(cat),
    at(cart, 5, 0, 0),
    quarter(cart),
    rides(camera, 'SCamera', cart),
    at(camera, 0, 0, 3),
  ];
  return aliceArchive(world([camera, cart, cat, hat], setUp, [method('myFirstMethod', [])]));
}

/**
 * A small Alice world, `Scene`: a camera, the ground and a cat, sized in the set-up, and a
 * `myFirstMethod` where the cat says "Hello", turns left a quarter, moves forward 2 m and is
 * painted a colour Alice mixed, which comes in as it is, then resized to 0.
 * Imported with no Backstage models it reports three gaps: the cat as a stand-in (`model`), the
 * size of 0, which StoryStage has none of (`value`), and Alice's set color id, left out (`block`).
 */
export function smallAliceWorld(): Uint8Array {
  const catType = userType('Cat', javaType('SQuadruped'));
  const cat = field('cat', catType, create(resource('quadruped', 'AbyssinianCat')));
  const camera = field('camera', javaType('SCamera'));
  const ground = field('ground', javaType('SGround'));
  const setUp = [
    statement(invoke(on(cat), javaMethod('SModel', 'setSize'), [make('Size', 0.5, 0.6, 1.2)])),
  ];
  const script = [
    statement(invoke(on(cat), javaMethod('SModel', 'say'), [text('Hello')])),
    statement(
      invoke(on(cat), javaMethod('STurnable', 'turn'), [
        constant('TurnDirection', 'LEFT'),
        num(0.25),
      ]),
    ),
    statement(
      invoke(on(cat), javaMethod('SMovableTurnable', 'move'), [
        constant('MoveDirection', 'FORWARD'),
        num(2),
      ]),
    ),
    statement(invoke(on(cat), javaMethod('SModel', 'setPaint'), [color(0.3, 0.6, 0.2)])),
    statement(invoke(on(cat), javaMethod('SModel', 'resize'), [num(0)])),
    statement(invoke(on(cat), javaMethod('SMarker', 'setColorId'), [num(1)])),
  ];
  return aliceArchive(world([camera, ground, cat], setUp, [method('myFirstMethod', script)]));
}
