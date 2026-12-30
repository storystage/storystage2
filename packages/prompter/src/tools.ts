/**
 * The Prompter's tools (`docs/spec/04-prompter.md` section 3, WP13.4): their definitions, the
 * check on each call's input, and the result format.
 *
 * The definitions are fixed for a release. Every request sends all of them in this order, the
 * native layer pins their hash (15.2), and thinking blocks are bound to them, so nothing here
 * may depend on the production, the learner or the mode. Names come from the AST and the Story
 * API's catalog, which are fixed for a release too.
 *
 * Strict mode rules out ranges, lengths, unions and recursion, and limits how many optional
 * fields a request's tools may have. So argument values are strings, read by the client by their
 * Story API type; optional fields are few; and `checkToolInput` checks what the schema can't.
 */
import type { Statement } from '@storystage/ast';
import { PLAN_LIMITS, type PlanStepKind } from '@storystage/production';
import { OFFERED_EVENTS } from '@storystage/story-api';
import { VARIABLE_TYPES } from './names.ts';
import { STRICT_TOOLS, TOOL_NAMES, type ToolName } from './tool-names.ts';

export interface JsonSchema {
  readonly type: 'object' | 'array' | 'string' | 'number' | 'integer' | 'boolean';
  readonly description?: string;
  readonly enum?: readonly string[];
  readonly properties?: Readonly<Record<string, JsonSchema>>;
  readonly required?: readonly string[];
  readonly additionalProperties?: false;
  readonly items?: JsonSchema;
}

export interface ToolDefinition {
  readonly name: ToolName;
  readonly description: string;
  /** True for `STRICT_TOOLS`, the most the API compiles together (section 3). */
  readonly strict: boolean;
  readonly eager_input_streaming: true;
  readonly input_schema: JsonSchema;
}

/** Our own budget for optional fields across every tool, inside strict mode's limit. */
export const MAX_OPTIONAL_FIELDS = 20;

/** The AST's control blocks a tool can add. */
export const CONTROL_KINDS = [
  'doInOrder',
  'doTogether',
  'count',
  'while',
  'if',
  'forEach',
  'eachTogether',
] as const satisfies readonly Statement['kind'][];

/**
 * The kinds of step Claude can plan. The Prompter's own list, not the format's `PLAN_STEP_KINDS`,
 * so the format can gain a kind before the plan check and the build know it (spec 04, section
 * 6.13). A kind added here changes what Claude is sent, and moves the tools' pin.
 */
export const OFFERED_STEP_KINDS = [
  'do',
  'add',
  'change',
  'when',
  'stage',
  'repeat',
  'variable',
  'set',
  'if',
  'otherwise',
] as const satisfies readonly PlanStepKind[];
/**
 * How many steps Claude's plan can have: 16 with an if step, as a later plan can't add to an event
 * that's already there, and 12 without (the owner's choice, 27 Dec 2026). A learner can add more.
 */
export const PLAN_STEPS = { plain: 12, deciding: 16 } as const;
export type OfferedStepKind = (typeof OFFERED_STEP_KINDS)[number];

/** The Story API's events a listener can wait for. Every scene already starts its own. */
export const LISTENER_EVENTS: readonly string[] = OFFERED_EVENTS.map((e) => e.name);

// ---- Building blocks -------------------------------------------------------------------------

const text = (description: string): JsonSchema => ({ type: 'string', description });
const number = (description: string): JsonSchema => ({ type: 'number', description });
const whole = (description: string): JsonSchema => ({ type: 'integer', description });
const yesNo = (description: string): JsonSchema => ({ type: 'boolean', description });
const oneOf = (values: readonly string[], description: string): JsonSchema => ({
  type: 'string',
  enum: values,
  description,
});
const list = (items: JsonSchema, description: string): JsonSchema => ({
  type: 'array',
  items,
  description,
});
const object = (
  properties: Readonly<Record<string, JsonSchema>>,
  optional: readonly string[] = [],
  description?: string,
): JsonSchema => ({
  type: 'object',
  ...(description ? { description } : {}),
  properties,
  required: Object.keys(properties).filter((key) => !optional.includes(key)),
  additionalProperties: false,
});

const VALUE =
  'The value as text, read by its type in the Story API catalog: a number as digits ("2.5"), a name ("left", "cat"), words ("Hello"), a position as "x, y, z" in metres, or a list as its items separated by commas ("owl, cat").';
const nameValue = object({
  name: text(
    "The parameter or detail name from the Story API catalog, or an input's name of one of the learner's own procedures.",
  ),
  value: text(VALUE),
});
const vector = object(
  {
    x: number('Metres, + is left.'),
    y: number('Metres, up; 0 is the ground.'),
    z: number('Metres, + is forward.'),
  },
  [],
  'A position in the scene, in metres.',
);

/** Every tool that changes the production has these (spec 04, sections 3 and 6.4). */
const CHANGE_FIELDS = {
  narration: text(
    'One sentence under 25 words, in plain words for a child, saying what visibly changes. It is shown as a caption and may be read aloud.',
  ),
  plan_step: whole(
    'The number of the agreed plan step this call builds, from 1. A supporting block names the step it serves.',
  ),
};

const METHOD = text('The method to add to, by its name in the program text.');
const PARENT = text(
  'The id of a control block, or of a listener from add_event_listener, to add inside, from an earlier result. For an if block, the then id for the steps it holds, and the else id for an otherwise step or its steps. Leave it out to add to the method itself.',
);
const POSITION = text(
  "\"end\", or a whole number as text for the place among the blocks there, from 0. Each step's block goes straight after the previous step's; only the plan's first block may go anywhere. A step's words go above its block as a comment, which takes a place too: after step 1's comment and block at 0 and 1, step 2 goes at 2.",
);

const PLAN_STEP = object({
  words: text('The step in plain words for a child, under 20 words: "The owl walks to the tree."'),
  kind: oneOf(
    OFFERED_STEP_KINDS,
    'do: a Story API block. add: add a model. change: how something starts. when: an event. stage: set the scene from the storyboard. repeat: run the steps right after it several times, as a count block holds blocks. variable: make a variable for this scene, or for the whole film. set: change one, or ask the viewer and keep the answer in one. if: run the steps right after it only if a question has the answer it says. otherwise: the steps for when it does not, straight after the steps the if holds.',
  ),
  actor: text(
    'The object that acts, by its name in the scene, or one of its joints as object.joint ("penguin.head"), the joint as its model\'s joint set lists it; "scene" for stage; "this" for variable and set; for if, who or what the question is about, or a name in braces ("{score}"); "" for repeat and a plain otherwise. In an event, whoever it gives can act ("{model}").',
  ),
  action: text(
    'For do, a Story API procedure, or one of the learner\'s own procedures by its exact name in the program text. For add, a Backstage id. For change, a property. For when, an event. For stage, a scene id. For variable and set, the variable\'s name. For if, a Story API function ("isFacing"), or "" to ask about a name in braces. For repeat and a plain otherwise, "".',
  ),
  target: text(
    'Another object, marker or track the block acts on, such as the one to turn to face or move toward; "" for none. Never the actor itself.',
  ),
  details: list(
    nameValue,
    'For do, every setting the block needs, with the value to build, and any details, as name and value pairs. The target and line fill in the object and the words. For when, the number an event needs, and its settings: a key event gives keys, the keys it is for by Key name ("space", or "w, up"), or none for any key, and buttonPress gives button, button1 or button2. For variable: type (WholeNumber, Number, Text or Boolean) and value, what it starts as; for, film to keep its value from scene to scene, or left out for one of this scene only; and shown, only if the viewer should see it on the screen: the words beside it, or "" for its name in words. For set, one of: to, its new value; by, a number to add; lowest and highest, for a random whole number; or ask, a question for the viewer, with choice1, choice2 and so on to give them 2 to 6 choices. For if, the function\'s settings, then is (true, false, equal, notEqual, less, lessOrEqual, greater or greaterOrEqual, or between words only, sameWord, which ignores capitals) and, except for true or false, value, what to compare with. An otherwise with a question has the same; a plain one, none.',
  ),
  line: text('The script line id this step says or follows, or "" for none.'),
  sketch: text('The placed sketch id this step comes from, or "" for none.'),
  together: yesNo('True if it runs at the same time as the step before it.'),
  repeat: whole(
    'How many times it runs; 1 for once, and for variable, set, if and otherwise. For a repeat step, how many times the steps it holds run, from 2.',
  ),
  holds: whole(
    'For a repeat, if or otherwise step, how many of the steps right after it are inside, from 1; 0 for every other step.',
  ),
  why: text('One sentence under 25 words saying why this step is there, for "Why this step?"'),
});
const STEPS = list(
  PLAN_STEP,
  `The plan, in order: 1 to ${PLAN_STEPS.plain} steps, or up to ${PLAN_STEPS.deciding} if one is an if step.`,
);

const tool = (
  name: ToolName,
  description: string,
  properties: Readonly<Record<string, JsonSchema>>,
  optional: readonly string[] = [],
): ToolDefinition => ({
  name,
  description,
  strict: STRICT_TOOLS.includes(name),
  eager_input_streaming: true,
  input_schema: object(properties, optional),
});

const BUILDING =
  'Call it only while building an agreed plan, and only for the step it names in plan_step.';

const DEFINITIONS: Readonly<Record<ToolName, ToolDefinition>> = {
  explain: tool(
    'explain',
    'Answer the learner in words, without changing anything. The text is shown in the panel and may be read aloud.',
    {
      text: text('Under 120 words, in plain words for a child.'),
      highlight: list(
        text('A block id or an object name.'),
        'Blocks or objects to flash while the learner reads.',
      ),
    },
    ['highlight'],
  ),
  read_project: tool(
    'read_project',
    'Get the latest production and storyboard data, after several changes. Changes nothing.',
    {},
  ),
  find_models: tool(
    'find_models',
    "Get the full Backstage lines, with their joints, of the shipped models that best match some words: for a model in the Backstage index whose full line isn't in <backstage_data>, or one of Alice 3's own, which the index leaves out. Imported models aren't searched; they're in <production_data>. Changes nothing.",
    {
      query: text('What to look for, under 10 words: "oak tree", "rocket", "girl with a hat".'),
      section: oneOf(
        ['', 'cast', 'props', 'set', 'backdrops'],
        'The Backstage section to search, or "" for every section.',
      ),
    },
  ),
  check_frame: tool(
    'check_frame',
    "Get the latest result of the automatic check for a frame: where what happened differs from the storyboard. Each thing it found is shown as a flag on the frame, so a flag is one of these notes, never a model. It doesn't run the check. Use it to explain a flag in the learner's words. Changes nothing.",
    { frame: text('A frame id.') },
  ),
  script_check: tool(
    'script_check',
    'Get facts about how the script and storyboard line up: lines on no frame, frames with no line, characters not in the cast, cast never named, frames too short for their lines. Explain them and ask about them; never suggest replacement words. Changes nothing.',
    { scene: text('A scene id. Leave it out for the whole production.') },
    ['scene'],
  ),
  propose_plan: tool(
    'propose_plan',
    "Show the learner a short numbered plan before anything changes. Make it from the frame's sketches, script lines and shot where there is a frame. After a successful result, end your turn and wait: the learner edits the plan and presses Build these steps.",
    { frame: text('The frame id it is for. Leave it out if it is for no frame.'), steps: STEPS },
    ['frame'],
  ),
  revise_plan: tool(
    'revise_plan',
    'Replace the plan on show when the learner asks for changes in words. End your turn afterwards.',
    { plan: text('The plan id from propose_plan.'), steps: STEPS },
  ),
  add_model: tool(
    'add_model',
    `Add a model to the scene, as Backstage's Add does. Use only ids in the Backstage catalogue or the production's imported models. A light given y 0 goes 2 m up, and a spotlight points 45 degrees down, the way it turns. ${BUILDING}`,
    {
      backstage_item: text('A Backstage id: "Quadruped/Cat/AbyssinianCat".'),
      name: text('Its name in the scene. Made unique if taken; the result says the final name.'),
      position: vector,
      turn_degrees: number(
        'Turn about the vertical axis, in degrees. 0 faces +z; a positive turn is to its left: 90 faces +x, -90 faces -x, 180 faces -z.',
      ),
      scale: number('Resize, 0.05 to 20; 1 is its usual size.'),
      ...CHANGE_FIELDS,
    },
    ['turn_degrees', 'scale'],
  ),
  add_variable: tool(
    'add_variable',
    `Make a variable, for a variable step. A scene's starts the scene with this value every time; the film's starts the film with it, and then keeps what it holds from scene to scene. ${BUILDING}`,
    {
      name: text('Its name, from the step.'),
      type: oneOf(VARIABLE_TYPES, 'What it holds, from the step.'),
      value: text('What it starts as, from the step.'),
      for: oneOf(['scene', 'film'], "The step's for, or scene if it has none."),
      shown: text("The step's shown, exactly, only if it has one."),
      ...CHANGE_FIELDS,
    },
    ['shown'],
  ),
  set_property: tool('set_property', `Change how an object starts in the scene. ${BUILDING}`, {
    object: text('A name in the scene: "cat", or "camera".'),
    property: oneOf(
      [
        'position',
        'turn_degrees',
        'scale',
        'paint',
        'opacity',
        'vehicle',
        'brightness',
        'colour',
        'reach',
      ],
      'Which property. A light has brightness, colour and reach instead of scale, paint and opacity; turning keeps any tilt.',
    ),
    value: text(
      'As text: a position as "x, y, z" in metres; degrees (as turn_degrees in add_model) or a scale as a number; a paint name or #rrggbb; opacity from 0 to 1; the name of the object it rides on; or for a light, brightness from 0 to 1, a colour as a paint name or #rrggbb, or reach from 0.1 to 100 metres.',
    ),
    ...CHANGE_FIELDS,
  }),
  insert_statement: tool(
    'insert_statement',
    `Add one procedure block to a method: the Story API's, or one of the learner's own. Words a character says, on-screen text (setValue) and every text input of a learner's procedure must be a script line's exact words, given in line, or come from the learner's own request. ${BUILDING}`,
    {
      method: METHOD,
      parent_block: PARENT,
      position: POSITION,
      target: text(
        'An object name, "this" for the scene, or one of its joints as object.joint ("penguin.head"), the joint as its model\'s joint set lists it. For a set step, the variable in braces ("{score}"); in an event, whoever it gives ("{model}").',
      ),
      procedure: text(
        'A Story API procedure on the target\'s class ("move", "turn", "say"), or one of the learner\'s own by its exact name in the program text. For a set step, "set".',
      ),
      arguments: list(
        nameValue,
        "The required parameters; for one of the learner's own, every input; for a set step, the step's details.",
      ),
      details: list(
        nameValue,
        "Optional details: duration, animationStyle and so on. The learner's own take none.",
      ),
      line: text('The script line id whose words this block says.'),
      ...CHANGE_FIELDS,
    },
    ['parent_block', 'details', 'line'],
  ),
  insert_control: tool(
    'insert_control',
    `Add a control block that later blocks can go inside. The result gives its id, for parent_block. ${BUILDING}`,
    {
      method: METHOD,
      parent_block: PARENT,
      position: POSITION,
      kind: oneOf(CONTROL_KINDS, 'Which control block.'),
      count: whole('For count: how many times, from 1.'),
      condition: object(
        {
          target: text(
            'The object the function asks about, a name in braces ("{score}"), or "" for a plain true or false.',
          ),
          function: text(
            'A Story API function, "true" or "false", or "" to ask about a name in braces.',
          ),
          arguments: list(nameValue, "The function's parameters."),
          is: text("An if step's is: true, false, equal, less and so on. Left out, true."),
          value: text("An if step's value, for one that compares."),
        },
        ['is', 'value'],
        'For while and if.',
      ),
      items: list(
        text('An object name.'),
        'For forEach and eachTogether: the objects to go through.',
      ),
      ...CHANGE_FIELDS,
    },
    ['parent_block', 'count', 'condition', 'items'],
  ),
  add_event_listener: tool(
    'add_event_listener',
    `Add a block that runs when something happens. The result gives its id: pass it as parent_block to put blocks in its handler. ${BUILDING}`,
    {
      event: oneOf(LISTENER_EVENTS, 'Which event, from the Story API catalog.'),
      objects: list(
        text('An object name.'),
        'The objects it is about: what is clicked (none for any), what the arrow keys or the viewer can move, what is dropped, or the first group.',
      ),
      other_objects: list(
        text('An object name.'),
        'The second group, for collisions and proximity, or what it is dropped on; otherwise none.',
      ),
      number: number('Seconds between runs for timer; metres for proximity.'),
      ...CHANGE_FIELDS,
    },
    ['number'],
  ),
  stage_scene: tool(
    'stage_scene',
    `Place a scene's cast, props, set, backdrop and camera as its first storyboard frame shows them, as Set the stage from the storyboard does. Cast who appear only in later frames wait just off stage. It places only what the storyboard has and the stage doesn't; stand-ins stay stand-ins. ${BUILDING}`,
    {
      scene: text('A scene id.'),
      ...CHANGE_FIELDS,
    },
  ),
  code_frame: tool(
    'code_frame',
    'Start building the agreed plan for a frame. The result says which method and block to build in; blocks built after it in this request are linked to the frame. Refused if the learner has not pressed Build these steps.',
    { frame: text('A frame id with an agreed plan.') },
  ),
};

/** Every tool, in a fixed order. */
export const TOOLS: readonly ToolDefinition[] = TOOL_NAMES.map((name) => DEFINITIONS[name]);

// ---- Checking a call's input (spec 04, section 1.6) ------------------------------------------

const wordCount = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;
const wholeFrom1 = (v: unknown) =>
  typeof v === 'number' && (!Number.isInteger(v) || v < 1)
    ? 'should be a whole number from 1'
    : null;
const upToWords = (most: number) => (v: unknown) =>
  typeof v === 'string' && wordCount(v) > most ? `should be under ${most + 1} words` : null;
/** A plan step's text, kept with its frame, stays within the format's limits (section 6.7). */
const planText =
  (also?: (v: unknown) => string | null) =>
  (v: unknown): string | null =>
    typeof v === 'string' && v.length > PLAN_LIMITS.text
      ? `should be at most ${PLAN_LIMITS.text} characters`
      : (also?.(v) ?? null);
const nameValues = (v: unknown) =>
  Array.isArray(v) &&
  (v.length > PLAN_LIMITS.details ||
    v.some(
      (d: { name?: unknown; value?: unknown }) =>
        (typeof d?.name === 'string' && d.name.length > PLAN_LIMITS.detailName) ||
        (typeof d?.value === 'string' && d.value.length > PLAN_LIMITS.detailValue),
    ))
    ? `should hold at most ${PLAN_LIMITS.details}, with names up to ${PLAN_LIMITS.detailName} characters and values up to ${PLAN_LIMITS.detailValue}`
    : null;

/** What the schema can't say, by field name. */
const RULES: Readonly<Record<string, (value: unknown) => string | null>> = {
  plan_step: wholeFrom1,
  repeat: (v) =>
    typeof v === 'number' && (!Number.isInteger(v) || v < 1 || v > PLAN_LIMITS.repeat)
      ? `should be a whole number from 1 to ${PLAN_LIMITS.repeat}`
      : null,
  count: wholeFrom1,
  holds: (v) =>
    typeof v === 'number' && (!Number.isInteger(v) || v < 0 || v >= PLAN_LIMITS.steps)
      ? `should be a whole number from 0 to ${PLAN_LIMITS.steps - 1}`
      : null,
  details: nameValues,
  actor: planText(),
  action: planText(),
  target: planText(),
  line: planText(),
  sketch: planText(),
  scale: (v) =>
    typeof v === 'number' && (v < 0.05 || v > 20) ? 'should be from 0.05 to 20' : null,
  position: (v) =>
    typeof v === 'string' && !/^(end|\d+)$/.test(v) ? 'should be "end" or a whole number' : null,
  narration: upToWords(24),
  text: upToWords(119),
  words: planText(upToWords(19)),
  why: planText(upToWords(24)),
  query: planText(upToWords(9)),
  steps: (v) =>
    Array.isArray(v) && (v.length < 1 || v.length > PLAN_STEPS.deciding)
      ? `should have 1 to ${PLAN_STEPS.deciding} steps`
      : null,
};

/** Strings that may be empty: "" means none. A repeat step (6.8) has no actor or action. */
const MAY_BE_EMPTY = [
  'target',
  'line',
  'sketch',
  'value',
  'section',
  'actor',
  'action',
  'function',
  // A variable's: the words nobody gave, and its own name in words (section 6.13).
  'shown',
];

const TYPE_WORDS = {
  object: 'an object',
  array: 'a list',
  string: 'text',
  number: 'a number',
  integer: 'a whole number',
  boolean: 'true or false',
} as const;

const fits = (schema: JsonSchema, value: unknown): boolean => {
  switch (schema.type) {
    case 'object':
      return typeof value === 'object' && value !== null && !Array.isArray(value);
    case 'array':
      return Array.isArray(value);
    case 'string':
      return typeof value === 'string';
    case 'number':
      return typeof value === 'number' && Number.isFinite(value);
    case 'integer':
      return Number.isInteger(value);
    case 'boolean':
      return typeof value === 'boolean';
  }
};

function problem(schema: JsonSchema, value: unknown, path: string, key: string): string | null {
  const where = path || 'The input';
  if (!fits(schema, value)) return `${where} should be ${TYPE_WORDS[schema.type]}.`;
  if (schema.enum && !schema.enum.includes(value as string))
    return `${where} should be one of ${schema.enum.join(', ')}.`;
  if (schema.type === 'string' && value === '' && !MAY_BE_EMPTY.includes(key))
    return `${where} is empty.`;
  const rule = RULES[key]?.(value);
  if (rule) return `${where} ${rule}.`;

  if (schema.type === 'array' && schema.items)
    for (const [i, item] of (value as unknown[]).entries()) {
      const found = problem(schema.items, item, `${path}[${i}]`, key);
      if (found) return found;
    }

  if (schema.type === 'object') {
    const record = value as Record<string, unknown>;
    const properties = schema.properties ?? {};
    const at = (name: string) => (path ? `${path}.${name}` : name);
    for (const name of Object.keys(record))
      if (!(name in properties)) return `${at(name)} isn't allowed.`;
    for (const name of schema.required ?? [])
      if (!(name in record)) return `${at(name)} is missing.`;
    for (const [name, sub] of Object.entries(properties))
      if (name in record) {
        const found = problem(sub, record[name], at(name), name);
        if (found) return found;
      }
  }
  return null;
}

export type InputCheck = { readonly ok: true } | { readonly ok: false; readonly message: string };

/**
 * Checks a call's input against its tool, before it runs. A failure answers `bad_argument` with
 * the message, and nothing runs. Streamed input can arrive cut off, so this is never skipped.
 */
export function checkToolInput(name: string, input: unknown): InputCheck {
  const definition = TOOLS.find((t) => t.name === name);
  if (!definition) return { ok: false, message: `There is no tool called ${name}.` };
  const found = problem(definition.input_schema, input, '', '');
  return found ? { ok: false, message: found } : { ok: true };
}

// ---- Results (spec 04, section 3) ------------------------------------------------------------

export const TOOL_ERROR_CODES = [
  'unknown_object',
  'unknown_block',
  'unknown_method',
  'unknown_frame',
  'unknown_line',
  'bad_argument',
  'not_allowed_here',
  'would_break_program',
  'limit_reached',
  'no_agreed_plan',
  'not_in_plan',
  'not_in_script',
] as const;
export type ToolErrorCode = (typeof TOOL_ERROR_CODES)[number];

export type ToolOutcome =
  | {
      readonly ok: true;
      readonly ids: Readonly<Record<string, string>>;
      readonly summary: string;
      /** The step a change was built for, when it isn't the one the call named (section 6.4). */
      readonly step?: number;
      /** `find_models`: the full Backstage lines found, and their sets' joints (section 2.7). */
      readonly models?: readonly string[];
      readonly joints?: Readonly<Record<string, readonly string[]>>;
    }
  | { readonly ok: false; readonly error: ToolErrorCode; readonly message: string };

/** The `tool_result` block for a call, marked as an error when it failed. */
export function toolResult(toolUseId: string, outcome: ToolOutcome) {
  return {
    type: 'tool_result',
    tool_use_id: toolUseId,
    content: JSON.stringify(outcome),
    ...(outcome.ok ? {} : { is_error: true }),
  } as const;
}
