/**
 * An `.a3w`'s Tweedle as the same graph Alice's XML decodes to (spec 19, section 10), so that
 * `importSetUp`, `buildProgram` and the report are shared by both kinds of file.
 *
 * Tweedle says less than the XML. A call names its method but not the class it comes from, so
 * that's worked out from what the call is on; a value isn't marked as a detail or not; and
 * nothing says which methods Alice wrote, so those are told by their shape. The exporter's own
 * changes are undone here: `u_` before the learner's names, `WholeNumber` for `Integer`, and
 * `new Duration(seconds: 2)` round a number.
 */
import { CLASS_MAP, DETAILS, DROPPED, ENTRIES, EVENTS } from '@storystage/story-api';
import type { AliceNode, AliceValue, JavaRef } from './decode.ts';
import { jointGetter } from './joints.ts';
import {
  TWEEDLE_MAX_DEPTH,
  TweedleRefused,
  type TweedleArgument,
  type TweedleClass,
  type TweedleConstructor,
  type TweedleExpression,
  type TweedleMethod,
  type TweedleParameter,
  type TweedleStatement,
  type TweedleType,
} from './tweedle.ts';

const STORY = 'org.lgna.story.';

// ---- Alice's own names ----

/** What the exporter calls Java's types. */
const JAVA_TYPES: Readonly<Record<string, string>> = {
  void: 'void',
  DecimalNumber: 'java.lang.Double',
  WholeNumber: 'java.lang.Integer',
  Number: 'java.lang.Number',
  Boolean: 'java.lang.Boolean',
  TextString: 'java.lang.String',
  OverlappingEventPolicy: `${STORY}MultipleEventPolicy`,
};

/** What each of Alice's classes extends, as far as `SThing`. */
const EXTENDS: Readonly<Record<string, string>> = {
  STurnable: 'SThing',
  SMovableTurnable: 'STurnable',
  SScene: 'SThing',
  SGround: 'SThing',
  SSun: 'STurnable',
  SCamera: 'SMovableTurnable',
  SJoint: 'SMovableTurnable',
  SMarker: 'SMovableTurnable',
  SCameraMarker: 'SMarker',
  SThingMarker: 'SMarker',
  STarget: 'SMovableTurnable',
  SVRUser: 'SMovableTurnable',
  SVRHand: 'SThing',
  SVRHeadset: 'SThing',
  SModel: 'SMovableTurnable',
  SBillboard: 'SModel',
  STextModel: 'SModel',
  SShape: 'SModel',
  SAxes: 'SShape',
  SBox: 'SShape',
  SCone: 'SShape',
  SCylinder: 'SShape',
  SDisc: 'SShape',
  SSphere: 'SShape',
  STorus: 'SShape',
  SJointedModel: 'SModel',
  SProp: 'SJointedModel',
  STransport: 'SJointedModel',
  SBiped: 'SJointedModel',
  SQuadruped: 'SJointedModel',
  SFlyer: 'SJointedModel',
  SSwimmer: 'SJointedModel',
  SSlitherer: 'SJointedModel',
};

/** The exporter's new names for members, back to Java's. */
const MEMBERS: Readonly<Record<string, string>> = {
  round: 'rint',
  ceiling: 'ceil',
  wholeNumberFromAToBExclusive: 'nextIntegerFromAToBExclusive',
  wholeNumberFromAToBInclusive: 'nextIntegerFromAToBInclusive',
  wholeNumberFrom0ToNExclusive: 'nextIntegerFrom0ToNExclusive',
  decimalNumberInRange: 'nextDoubleInRange',
};

/** Tweedle's modules for Java's static methods. */
const MODULES: Readonly<Record<string, string>> = {
  $Random: 'org.lgna.common.RandomUtilities',
  $WholeNumber: 'java.lang.Math',
  $DecimalNumber: 'java.lang.Math',
  $Angle: 'java.lang.Math',
};

/** A name the file gives, in one of the lists above, and never JavaScript's own `constructor`. */
const listed = (list: Readonly<Record<string, string>>, name: string): string | undefined =>
  Object.hasOwn(list, name) ? list[name] : undefined;

/** `u_mushroom` is the learner's `mushroom`; `camera` and `event` are Alice's. */
const named = (name: string) => (name.startsWith('u_') ? name.slice(2) : name);

/** Every member the Story API knows of, by name: the classes that have one so called. */
const CLASSES_WITH = new Map<string, string[]>();
const KNOWN = new Set<string>();
const know = (member: string) => {
  if (KNOWN.has(member)) return;
  KNOWN.add(member);
  const dot = member.indexOf('.');
  const name = member.slice(dot + 1);
  CLASSES_WITH.set(name, [...(CLASSES_WITH.get(name) ?? []), member.slice(0, dot)]);
};
/** How many of a call's values its method asks for; the rest are details. */
const ASKED = new Map<string, readonly string[]>();
/** The type a call gives back, as Alice's class, where the Story API says. */
const GIVES = new Map<string, string>();
const aliceTypeOf = (type: string): string | null => {
  switch (type) {
    case 'Number':
      return 'java.lang.Double';
    case 'WholeNumber':
      return 'java.lang.Integer';
    case 'Boolean':
      return 'java.lang.Boolean';
    case 'Text':
      return 'java.lang.String';
    default:
      return `S${type}` in CLASS_MAP ? `${STORY}S${type}` : null;
  }
};
for (const entry of ENTRIES)
  for (const member of entry.alice) {
    know(member);
    if (!ASKED.has(member))
      ASKED.set(
        member,
        entry.params.map((p) => p.name),
      );
    const gives = entry.kind === 'function' ? aliceTypeOf(entry.returns) : null;
    if (gives && !GIVES.has(member)) GIVES.set(member, gives);
  }
for (const event of EVENTS) {
  for (const member of event.alice) {
    know(member);
    // What happens comes first, then what the event asks for.
    ASKED.set(member, ['listener', ...event.args.map((a) => a.name)]);
  }
  for (const value of event.gives)
    for (const member of value.alice ?? []) {
      know(member);
      const gives = aliceTypeOf(value.type);
      if (gives) GIVES.set(member, gives);
    }
}
for (const group of DROPPED) for (const member of group.members) know(member);

/** The infix signs, as Alice's XML names them, by what kind of expression each makes. */
const INFIX: Readonly<Record<string, readonly [type: string, operator: string]>> = {
  '+': ['ArithmeticInfixExpression', 'PLUS'],
  '-': ['ArithmeticInfixExpression', 'MINUS'],
  '*': ['ArithmeticInfixExpression', 'TIMES'],
  '/': ['ArithmeticInfixExpression', 'REAL_DIVIDE'],
  '%': ['ArithmeticInfixExpression', 'REAL_REMAINDER'],
  '==': ['RelationalInfixExpression', 'EQUALS'],
  '!=': ['RelationalInfixExpression', 'NOT_EQUALS'],
  '<': ['RelationalInfixExpression', 'LESS'],
  '<=': ['RelationalInfixExpression', 'LESS_EQUALS'],
  '>': ['RelationalInfixExpression', 'GREATER'],
  '>=': ['RelationalInfixExpression', 'GREATER_EQUALS'],
  '&&': ['ConditionalInfixExpression', 'AND'],
  '||': ['ConditionalInfixExpression', 'OR'],
};

/** The exporter's wrappers round a plain number, and what each holds. */
const WRAPPERS = new Set(['Duration', 'Angle', 'Portion']);

// ---- The decoder ----

/** A node still being filled in. */
interface Building {
  type: string;
  key: null;
  props: Record<string, AliceValue>;
  java?: JavaRef;
}
const make = (type: string, props: Record<string, AliceValue> = {}, java?: JavaRef): Building => ({
  type,
  key: null,
  props,
  ...(java ? { java } : {}),
});

/** A value, and the type it has, where that can be told. */
interface Typed {
  readonly node: AliceNode;
  readonly type: AliceNode | null;
}

/** Names in reach: a method's inputs, and the locals and loop items made so far. */
interface Scope {
  readonly names: Map<string, { node: AliceNode; access: string; prop: string; type: AliceNode }>;
  readonly outer: Scope | null;
}
const scopeIn = (outer: Scope | null): Scope => ({ names: new Map(), outer });
const lookUp = (scope: Scope | null, name: string) => {
  for (let s = scope; s; s = s.outer) {
    const found = s.names.get(name);
    if (found) return found;
  }
  return null;
};

interface Class {
  readonly tweedle: TweedleClass;
  readonly node: Building;
  /** The class it extends, if that's the world's too. */
  parent: Class | null;
  readonly fields: Map<string, Building>;
  readonly methods: Map<string, Building>;
  readonly constructors: { readonly tweedle: TweedleConstructor; readonly node: Building }[];
  /** Alice's getters and setters for its fields: `getMushroom` gives the field `mushroom`. */
  readonly getters: Map<string, string>;
  readonly setters: Map<string, string>;
}

export interface TweedleWorld {
  readonly classes: readonly TweedleClass[];
  /** The gallery folder of each resource class the file has: `MushroomResource` is in `Prop`. */
  readonly folders: ReadonlyMap<string, string>;
}

/** One of the gallery's models, as the code names it: `MushroomResource`, `SHORT_RED`. */
export interface ModelUse {
  readonly resource: string;
  readonly variant: string;
}

export interface DecodedTweedle {
  /** The world's `Program`, as `decodeAlice` gives it. */
  readonly program: AliceNode;
  /** Every model and variant the code names, once each. */
  readonly uses: readonly ModelUse[];
}

/** Turns a world's classes into Alice's graph, or throws `TweedleRefused`. */
export function decodeTweedle(world: TweedleWorld): DecodedTweedle {
  const damaged = (detail: string): never => {
    throw new TweedleRefused('badCode', detail);
  };
  const uses = new Map<string, ModelUse>();

  // ---- Types ----
  const javaTypes = new Map<string, AliceNode>();
  const javaType = (name: string): AliceNode => {
    let node = javaTypes.get(name);
    if (!node) {
      node = make('JavaType', {}, { kind: 'type', name });
      javaTypes.set(name, node);
    }
    return node;
  };
  /** Alice's full name for a class the file only names shortly. */
  const fullName = (name: string): string => {
    const known = Object.hasOwn(JAVA_TYPES, name) ? JAVA_TYPES[name] : undefined;
    if (known) return known;
    if (name.endsWith('Event')) return `${STORY}event.${name}`;
    if (name.endsWith('Resource')) {
      const folder = world.folders.get(name);
      return `${STORY}resources.${folder ? `${folder.toLowerCase()}.` : ''}${name}`;
    }
    return STORY + name;
  };

  const classes = new Map<string, Class>();
  for (const tweedle of world.classes) {
    if (classes.has(tweedle.name)) damaged('a class written twice');
    classes.set(tweedle.name, {
      tweedle,
      node: make('NamedUserType', { name: tweedle.name }),
      parent: null,
      fields: new Map(),
      methods: new Map(),
      constructors: [],
      getters: new Map(),
      setters: new Map(),
    });
  }
  const classOf = new Map<AliceNode, Class>();
  for (const c of classes.values()) {
    classOf.set(c.node, c);
    c.parent = classes.get(c.tweedle.superName) ?? null;
    c.node.props['superType'] = c.parent?.node ?? javaType(fullName(c.tweedle.superName));
  }
  // A class can't be its own grandparent, or following what it extends would never end.
  const sound = new Set<Class>();
  for (const start of classes.values()) {
    const path = new Set<Class>();
    for (let c: Class | null = start; c && !sound.has(c); c = c.parent) {
      if (path.has(c)) damaged('a class that extends itself');
      path.add(c);
      if (path.size > TWEEDLE_MAX_DEPTH)
        throw new TweedleRefused('tooDeep', 'a class with too many parents');
    }
    for (const c of path) sound.add(c);
  }

  const typeNode = (type: TweedleType): AliceNode => {
    const own = classes.get(type.name);
    if (own)
      return type.arrays === 0
        ? own.node
        : make('UserArrayType', { leafType: own.node, dimensionCount: type.arrays });
    const name = fullName(type.name);
    return javaType(type.arrays === 0 ? name : `${'['.repeat(type.arrays)}L${name};`);
  };
  /** The type of one item of a list. */
  const itemType = (list: AliceNode | null): AliceNode | null => {
    if (list?.type === 'UserArrayType') {
      const leaf = list.props['leafType'] as AliceNode;
      const count = list.props['dimensionCount'] as number;
      return count === 1
        ? leaf
        : make('UserArrayType', { leafType: leaf, dimensionCount: count - 1 });
    }
    const name = list?.java?.kind === 'type' ? list.java.name : '';
    if (!name.startsWith('[')) return null;
    return javaType(name.startsWith('[[') ? name.slice(1) : name.slice(2, -1));
  };
  const isList = (type: AliceNode | null) => itemType(type) !== null;

  /** Alice's class a type is or ends in, and what that extends: `SProp`, `SJointedModel`… */
  const lineage = (type: AliceNode | null): string[] => {
    let node = type;
    while (node?.type === 'NamedUserType') node = node.props['superType'] as AliceNode;
    const name = node?.java?.kind === 'type' ? node.java.name : '';
    if (name === '' || name.startsWith('[')) return [];
    const line: string[] = [];
    for (
      let c: string | undefined = name.slice(name.lastIndexOf('.') + 1);
      c !== undefined;
      c = Object.hasOwn(EXTENDS, c) ? EXTENDS[c] : undefined
    )
      line.push(c);
    return line;
  };

  /** Which of Alice's classes a member comes from, which Tweedle doesn't say. */
  const declaring = (type: AliceNode | null, name: string): string => {
    const line = lineage(type);
    const known = line.find((c) => KNOWN.has(`${c}.${name}`));
    if (known) return known;
    if (line[0] !== undefined && jointGetter(line[0], name)) return line[0];
    const only = CLASSES_WITH.get(name);
    if (only?.length === 1) return only[0]!;
    return line[0] ?? 'SThing';
  };

  // ---- Members ----
  const parameter = (p: TweedleParameter): Building =>
    make('UserParameter', { name: named(p.name), valueType: typeNode(p.type) });

  /** `return this.u_mushroom;`, or null. */
  const returned = (m: TweedleMethod): TweedleExpression | null =>
    m.body.length === 1 && m.body[0]!.kind === 'return' ? m.body[0]!.value : null;
  const ownField = (e: TweedleExpression | null): string | null =>
    e?.kind === 'member' && e.target.kind === 'this' ? e.name : null;
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

  /** Alice's getter for a field, or for one item of it: the field's name in the file. */
  const getterOf = (m: TweedleMethod): string | null => {
    const value = returned(m);
    const field = m.params.length === 0 ? ownField(value) : null;
    return field !== null && m.name === `get${cap(named(field))}` ? field : null;
  };
  const setterOf = (m: TweedleMethod): string | null => {
    const only = m.body.length === 1 ? m.body[0]! : null;
    if (m.params.length !== 1 || only?.kind !== 'assign') return null;
    const field = ownField(only.target);
    return field !== null &&
      only.value.kind === 'name' &&
      only.value.name === field &&
      m.name === `set${cap(named(field))}`
      ? field
      : null;
  };
  /** `SJoint getChestLid() { return this.getJoint(…); }`, which Alice writes for a model's joints. */
  const isJointGetter = (m: TweedleMethod): boolean => {
    const value = returned(m);
    return (
      m.returns?.name === 'SJoint' &&
      m.params.length === 0 &&
      value?.kind === 'call' &&
      value.target.kind === 'this' &&
      (value.name === 'getJoint' || value.name === 'getJointArray')
    );
  };

  for (const c of classes.values()) {
    const isScene = lineage(c.node)[0] === 'SScene';
    for (const f of c.tweedle.fields) {
      if (c.fields.has(f.name)) damaged('a field written twice');
      const valueType = typeNode(f.type);
      // The scene's objects are Alice's to manage; anything else is the learner's own.
      const managed = isScene && lineage(valueType)[0]! in CLASS_MAP;
      c.fields.set(
        f.name,
        make('UserField', {
          name: named(f.name),
          valueType,
          initializer: null,
          managementLevel: managed ? 'MANAGED' : 'NONE',
        }),
      );
    }
    for (const m of c.tweedle.methods) {
      const got = getterOf(m);
      if (got !== null && c.fields.has(got)) {
        c.getters.set(m.name, got);
        continue;
      }
      const set = setterOf(m);
      if (set !== null && c.fields.has(set)) {
        c.setters.set(m.name, set);
        continue;
      }
      if (c.methods.has(m.name)) damaged('a method written twice');
      c.methods.set(
        m.name,
        make('UserMethod', {
          name: m.name,
          managementLevel:
            m.name === 'performGeneratedSetUp' || isJointGetter(m) ? 'GENERATED' : 'NONE',
          requiredParameters: m.params.map(parameter),
          returnType: m.returns ? typeNode(m.returns) : javaType('void'),
          body: null,
        }),
      );
    }
    for (const tweedle of c.tweedle.constructors)
      c.constructors.push({
        tweedle,
        node: make('NamedUserConstructor', {
          requiredParameters: tweedle.params.map(parameter),
          body: null,
        }),
      });
    c.node.props['fields'] = [...c.fields.values()];
    c.node.props['methods'] = [...c.methods.values()];
    c.node.props['constructors'] = c.constructors.map((k) => k.node);
  }

  /** Something of the world's own a class has, or gets from a class it extends. */
  const find = <T>(type: AliceNode | null, get: (c: Class) => T | undefined): T | null => {
    for (let c = type ? (classOf.get(type) ?? null) : null; c; c = c.parent) {
      const found = get(c);
      if (found !== undefined) return found;
    }
    return null;
  };
  const fieldOf = (type: AliceNode | null, name: string) => find(type, (c) => c.fields.get(name));
  const constructorOf = (c: Class | null, values: number): AliceNode | null =>
    (c?.constructors.find((k) => k.tweedle.params.length === values) ?? c?.constructors[0])?.node ??
    null;

  // ---- Expressions ----
  const simple = (expression: AliceNode, param: AliceNode | null = null): AliceNode =>
    make('SimpleArgument', { expression, ...(param ? { parameter: param } : {}) });
  const NOTHING: Typed = { node: make('NullLiteral'), type: null };
  /** Something StoryStage can't hold, which the mapping reports as a value to choose again. */
  const unknown = (what: string): Typed => ({ node: make(what), type: null });

  const constant = (owner: string, name: string): Typed => {
    if (owner === 'Integer' && (name === 'MAX_VALUE' || name === 'MIN_VALUE'))
      return {
        node: make('IntegerLiteral', { value: name === 'MAX_VALUE' ? 2147483647 : -2147483648 }),
        type: javaType('java.lang.Integer'),
      };
    // `Double.NaN` and infinity: no block can hold them.
    if (owner === 'Double' || owner === 'Float') return unknown('NotANumber');
    if (owner.endsWith('Resource') && world.folders.has(owner))
      uses.set(`${owner}.${name}`, { resource: owner, variant: name });
    const declaringClass = listed(MODULES, owner) ?? fullName(owner);
    const java: JavaRef = {
      kind: 'field',
      name: owner === 'OverlappingEventPolicy' && name === 'OVERLAP' ? 'COMBINE' : name,
      declaringClass,
    };
    return {
      node: make('FieldAccess', {
        expression: make('TypeExpression'),
        field: make('JavaField', {}, java),
      }),
      type: javaType(declaringClass),
    };
  };

  const access = (target: Typed, name: string): Typed => {
    const field = fieldOf(target.type, name);
    if (field)
      return {
        node: make('FieldAccess', { expression: target.node, field }),
        type: field.props['valueType'] as AliceNode,
      };
    if (name === 'length' && isList(target.type))
      return {
        node: make('ArrayLength', { array: target.node }),
        type: javaType('java.lang.Integer'),
      };
    return unknown('UnknownField');
  };

  const call = (
    e: Extract<TweedleExpression, { kind: 'call' }>,
    self: AliceNode | null,
    scope: Scope | null,
  ): Typed => {
    const values = () => e.args.map((a) => expression(a.value, self, scope));
    // `$Random.decimalNumberInRange(…)`: a method of Alice's that isn't on an object.
    if (e.target.kind === 'name' && !lookUp(scope, e.target.name)) {
      const owner = e.target.name;
      const args = values();
      if (owner === '$DecimalNumber' && e.name === 'from')
        return {
          node: make('InstanceCreation', {
            constructor: make(
              'JavaConstructor',
              {},
              { kind: 'constructor', declaringClass: 'java.lang.Double', parameters: [] },
            ),
            requiredArguments: args.map((a) => simple(a.node)),
          }),
          type: javaType('java.lang.Double'),
        };
      return {
        node: make('MethodInvocation', {
          expression: make('TypeExpression'),
          method: make(
            'JavaMethod',
            {},
            {
              kind: 'method',
              name: listed(MEMBERS, e.name) ?? e.name,
              declaringClass: listed(MODULES, owner) ?? fullName(owner),
              parameters: [],
            },
          ),
          requiredArguments: args.map((a) => simple(a.node)),
        }),
        type: null,
      };
    }

    const target = expression(e.target, self, scope);
    const getter = find(target.type, (c) => c.getters.get(e.name));
    if (getter !== null && e.args.length === 0) return access(target, getter);
    const setter = find(target.type, (c) => c.setters.get(e.name));
    if (setter !== null && e.args.length === 1)
      return {
        node: make('AssignmentExpression', {
          operator: 'ASSIGN',
          leftHandSide: access(target, setter).node,
          rightHandSide: expression(e.args[0]!.value, self, scope).node,
        }),
        type: null,
      };

    const own = find(target.type, (c) => c.methods.get(e.name));
    if (own) {
      const params = own.props['requiredParameters'] as readonly AliceNode[];
      const args = values();
      return {
        node: make('MethodInvocation', {
          expression: target.node,
          method: own,
          requiredArguments: e.args.map((a, i) => {
            const byName =
              a.label === null
                ? undefined
                : params.find((p) => p.props['name'] === named(a.label!));
            return simple(args[i]!.node, byName ?? params[i] ?? null);
          }),
        }),
        type: own.props['returnType'] as AliceNode,
      };
    }

    // One of Alice's own.
    const cls = declaring(target.type, e.name);
    const member = `${cls}.${e.name}`;
    const asked = ASKED.get(member);
    const required: AliceNode[] = [];
    const keyed: AliceNode[] = [];
    e.args.forEach((a, i) => {
      const value = argument(a, self, scope);
      const label = a.label === 'overlappingEventPolicy' ? 'multipleEventPolicy' : a.label;
      const isDetail =
        asked !== undefined &&
        label !== null &&
        (i >= asked.length || (Object.hasOwn(DETAILS, label) && !asked.includes(label)));
      if (!isDetail) {
        required.push(simple(value));
        return;
      }
      keyed.push(
        make('JavaKeyedArgument', {
          expression: make('MethodInvocation', {
            method: make(
              'JavaMethod',
              {},
              { kind: 'method', name: label, declaringClass: STORY + cap(label), parameters: [] },
            ),
            requiredArguments: [simple(value)],
          }),
        }),
      );
    });
    const event = CLASSES_WITH.has(e.name) && cls.endsWith('Event');
    return {
      node: make('MethodInvocation', {
        expression: target.node,
        method: make(
          'JavaMethod',
          {},
          {
            kind: 'method',
            name: e.name,
            declaringClass: `${STORY}${event ? 'event.' : ''}${cls}`,
            parameters: [],
          },
        ),
        requiredArguments: required,
        keyedArguments: keyed,
      }),
      type: givenBy(member, cls, e.name),
    };
  };

  const givenBy = (member: string, cls: string, name: string): AliceNode | null => {
    const gives = GIVES.get(member);
    if (gives) return javaType(gives);
    if (name === 'getJoint') return javaType(`${STORY}SJoint`);
    const joint = jointGetter(cls, name);
    if (!joint) return null;
    return javaType(joint.kind === 'chain' ? `[L${STORY}SJoint;` : `${STORY}SJoint`);
  };

  /** A call's value: a listener's handler, or an expression. */
  const argument = (a: TweedleArgument, self: AliceNode | null, scope: Scope | null): AliceNode => {
    if (a.value.kind !== 'lambda') return expression(a.value, self, scope).node;
    const inner = scopeIn(scope);
    const params = a.value.params.map((p) => declare(inner, p));
    return make('LambdaExpression', {
      value: make('UserLambda', {
        requiredParameters: params,
        body: block(a.value.body, self, inner),
      }),
    });
  };

  const declare = (scope: Scope, p: TweedleParameter, node: AliceNode = parameter(p)) => {
    scope.names.set(p.name, {
      node,
      access: 'ParameterAccess',
      prop: 'parameter',
      type: node.props['valueType'] as AliceNode,
    });
    return node;
  };
  const declareLocal = (scope: Scope, name: string, type: AliceNode): AliceNode => {
    const node = make('UserLocal', { name: named(name), valueType: type, isFinal: false });
    scope.names.set(name, { node, access: 'LocalAccess', prop: 'local', type });
    return node;
  };

  const expression = (e: TweedleExpression, self: AliceNode | null, scope: Scope | null): Typed => {
    const DOUBLE = javaType('java.lang.Double');
    switch (e.kind) {
      case 'number':
        return {
          node: make(e.whole ? 'IntegerLiteral' : 'DoubleLiteral', { value: e.value }),
          type: e.whole ? javaType('java.lang.Integer') : DOUBLE,
        };
      case 'text':
        return {
          node: make('StringLiteral', { value: e.value }),
          type: javaType('java.lang.String'),
        };
      case 'boolean':
        return {
          node: make('BooleanLiteral', { value: e.value }),
          type: javaType('java.lang.Boolean'),
        };
      case 'null':
        return NOTHING;
      case 'this':
        return { node: make('ThisExpression'), type: self };
      case 'super':
        return { node: make('SuperExpression'), type: self };
      case 'name': {
        const found = lookUp(scope, e.name);
        return found
          ? { node: make(found.access, { [found.prop]: found.node }), type: found.type }
          : unknown('UnknownName');
      }
      case 'member':
        // `MushroomResource.SHORT_RED`, `TurnDirection.LEFT`: a class's own value.
        if (e.target.kind === 'name' && !lookUp(scope, e.target.name))
          return constant(e.target.name, e.name);
        return access(expression(e.target, self, scope), e.name);
      case 'call':
        return call(e, self, scope);
      case 'new': {
        if (WRAPPERS.has(e.type) && e.args.length === 1)
          return expression(e.args[0]!.value, self, scope);
        const own = classes.get(e.type) ?? null;
        // A person is made where it's used, with its own values: `new AdultPersonResource(…)`.
        if (!own && e.type.endsWith('Resource'))
          uses.set(`${e.type}.`, { resource: e.type, variant: '' });
        const args = e.args.map((a) => simple(expression(a.value, self, scope).node));
        return {
          node: make('InstanceCreation', {
            constructor: own
              ? (constructorOf(own, e.args.length) ?? make('NamedUserConstructor'))
              : make(
                  'JavaConstructor',
                  {},
                  { kind: 'constructor', declaringClass: fullName(e.type), parameters: [] },
                ),
            requiredArguments: args,
          }),
          type: typeNode({ name: e.type, arrays: 0 }),
        };
      }
      case 'list': {
        const type = typeNode({ name: e.of.name, arrays: e.of.arrays + 1 });
        return {
          node: make('ArrayInstanceCreation', {
            arrayType: type,
            expressions: e.items.map((x) => expression(x, self, scope).node),
          }),
          type,
        };
      }
      case 'item': {
        const list = expression(e.list, self, scope);
        return {
          node: make('ArrayAccess', {
            array: list.node,
            index: expression(e.index, self, scope).node,
          }),
          type: itemType(list.type),
        };
      }
      case 'not':
        return {
          node: make('LogicalComplement', { operand: expression(e.value, self, scope).node }),
          type: javaType('java.lang.Boolean'),
        };
      case 'negative':
        // Alice has no "minus this", but its exporter could write one: 0 - x.
        return {
          node: make('ArithmeticInfixExpression', {
            operator: 'MINUS',
            leftOperand: make('IntegerLiteral', { value: 0 }),
            rightOperand: expression(e.value, self, scope).node,
          }),
          type: DOUBLE,
        };
      case 'infix': {
        const leftOperand = expression(e.left, self, scope).node;
        const rightOperand = expression(e.right, self, scope).node;
        if (e.op === '..')
          return {
            node: make('StringConcatenation', { leftOperand, rightOperand }),
            type: javaType('java.lang.String'),
          };
        const [type, operator] = INFIX[e.op]!;
        return {
          node: make(type, { operator, leftOperand, rightOperand }),
          type: type === 'ArithmeticInfixExpression' ? DOUBLE : javaType('java.lang.Boolean'),
        };
      }
      case 'lambda':
        return unknown('UnknownLambda');
    }
  };

  // ---- Statements ----
  const block = (
    statements: readonly TweedleStatement[],
    self: AliceNode | null,
    outer: Scope | null,
  ): AliceNode => {
    const scope = scopeIn(outer);
    return make('BlockStatement', { statements: statements.map((s) => statement(s, self, scope)) });
  };

  const statement = (s: TweedleStatement, self: AliceNode | null, scope: Scope): AliceNode => {
    const isEnabled = s.enabled;
    switch (s.kind) {
      case 'expression':
        return make('ExpressionStatement', {
          isEnabled,
          expression: expression(s.value, self, scope).node,
        });
      case 'assign':
        return make('ExpressionStatement', {
          isEnabled,
          expression: make('AssignmentExpression', {
            operator: 'ASSIGN',
            leftHandSide: expression(s.target, self, scope).node,
            rightHandSide: expression(s.value, self, scope).node,
          }),
        });
      case 'local': {
        const initializer = expression(s.value, self, scope).node;
        const local = declareLocal(scope, s.name, typeNode(s.type));
        return make('LocalDeclarationStatement', { isEnabled, local, initializer });
      }
      case 'if':
        return make('ConditionalStatement', {
          isEnabled,
          booleanExpressionBodyPairs: s.branches.map((b) =>
            make('BooleanExpressionBodyPair', {
              expression: expression(b.test, self, scope).node,
              body: block(b.body, self, scope),
            }),
          ),
          elseBody: block(s.otherwise, self, scope),
        });
      case 'count': {
        const count = expression(s.times, self, scope).node;
        const inner = scopeIn(scope);
        declareLocal(inner, s.name, javaType('java.lang.Integer'));
        return make('CountLoop', { isEnabled, count, body: block(s.body, self, inner) });
      }
      case 'while':
        return make('WhileLoop', {
          isEnabled,
          conditional: expression(s.test, self, scope).node,
          body: block(s.body, self, scope),
        });
      case 'forEach':
      case 'eachTogether': {
        const array = expression(s.items, self, scope).node;
        const inner = scopeIn(scope);
        const item = declareLocal(inner, s.name, typeNode(s.type));
        return make(s.kind === 'forEach' ? 'ForEachInArrayLoop' : 'EachInArrayTogether', {
          isEnabled,
          item,
          array,
          body: block(s.body, self, inner),
        });
      }
      case 'doInOrder':
      case 'doTogether':
        return make(s.kind === 'doInOrder' ? 'DoInOrder' : 'DoTogether', {
          isEnabled,
          body: block(s.body, self, scope),
        });
      case 'return':
        return make('ReturnStatement', {
          isEnabled,
          expression: s.value ? expression(s.value, self, scope).node : null,
        });
      case 'comment':
        return make('Comment', { isEnabled, text: s.text });
      case 'construct':
        return damaged('a constructor’s call somewhere else');
    }
  };

  // ---- Bodies ----
  for (const c of classes.values()) {
    for (const f of c.tweedle.fields)
      c.fields.get(f.name)!.props['initializer'] = f.value
        ? expression(f.value, c.node, null).node
        : null;
    for (const m of c.tweedle.methods) {
      const node = c.methods.get(m.name);
      if (!node) continue;
      const scope = scopeIn(null);
      const params = node.props['requiredParameters'] as readonly AliceNode[];
      m.params.forEach((p, i) => declare(scope, p, params[i]!));
      node.props['body'] = block(m.body, c.node, scope);
    }
    for (const { tweedle, node } of c.constructors) {
      const [first, ...rest] = tweedle.body;
      const scope = scopeIn(null);
      const params = node.props['requiredParameters'] as readonly AliceNode[];
      tweedle.params.forEach((p, i) => declare(scope, p, params[i]!));
      const chained = first?.kind === 'construct' ? first : null;
      const body = chained ? rest : tweedle.body;
      const parent = chained?.of === 'this' ? c : c.parent;
      node.props['body'] = make('ConstructorBlockStatement', {
        constructorInvocationStatement: chained
          ? make('SuperConstructorInvocationStatement', {
              constructor: constructorOf(parent, chained.args.length),
              requiredArguments: chained.args.map((a) =>
                simple(expression(a.value, c.node, scope).node),
              ),
            })
          : null,
        statements: body.map((s) => statement(s, c.node, scope)),
      });
    }
  }

  const program = [...classes.values()].find((c) => c.tweedle.superName === 'SProgram');
  if (!program) return damaged('no program');
  return { program: program.node, uses: [...uses.values()] };
}
