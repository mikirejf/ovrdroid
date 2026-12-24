import { subagentLaunchPatches } from '../subagent-launch-patches.ts';
import { subagentModelPatches, TASK_HELPERS } from '../subagent-model-patches.ts';
import { patchNamed, payloadFunction } from './payload.test-support.ts';
import {
  STOCK_DROID_RUN,
  STOCK_LAUNCH,
  STOCK_MODEL_SELECTION,
} from './subagent-launch-stock.test-support.ts';
import { HAIKU, KNOWN, SONNET } from './subagent-model-harness.test-support.ts';

export const HIDDEN = 'TodoWrite';
export const READ_ONLY = ['Read', 'Grep', 'Glob', 'Execute', 'Skill', HIDDEN];
const EVERYTHING = [...READ_ONLY, 'Edit', 'Create', 'ApplyPatch', 'Task'];
export const GPT = 'custom:gpt-5';
const MODELS = [...KNOWN, GPT];
export const DENIED = ['edit-cli', 'create-cli', 'automation-cli'];

type Tools = string[] | 'read-only' | undefined;

export interface FakeDroid {
  metadata: { name: string; tools?: Tools; model?: string; reasoningEffort?: string };
  systemPrompt: string;
  validationResult: { valid: boolean; errors: string[] };
}

interface BuiltIn {
  name: string;
  tools?: Tools;
  defaultComplexity?: string;
}

interface ToolSelection {
  resolved: string[];
  errors: string[];
}

export interface TaskCall {
  subagent_type: string;
  resume?: string;
  readonly?: boolean | undefined;
  model?: string;
  effort?: string;
  complexity?: string;
}

interface Tag {
  name: string;
}

export type Level = 'off' | 'low' | 'medium' | 'high';

const RANK: Record<Level, number> = { off: 0, low: 1, medium: 2, high: 3 };

export function lowerOf(level: Level, cap: Level): Level {
  return RANK[level] <= RANK[cap] ? level : cap;
}

interface Launched {
  type: string;
  resumed: boolean;
  tools: string[] | undefined;
  readOnly: boolean;
  denied: string[];
  modelId: string | undefined;
  reasoningEffort: string | undefined;
  complexity: string | undefined;
  autonomy: Level;
}

interface LaunchError {
  llmError: string;
}

type WaitForStartup = (startup: Promise<void>, signal: AbortSignal | undefined) => Promise<void>;

export class LaunchCancelledError extends Error {
  override name = 'LaunchCancelledError';
}

export interface World {
  droids?: readonly FakeDroid[];
  models?: readonly string[];
  tags?: readonly string[];
  callTags?: readonly string[];
  session?: Level;
  fusion?: boolean;
  events?: string[];
  selections?: readonly ToolSelection[];
  startup?: () => Promise<void>;
  wait?: WaitForStartup;
  abortSignal?: AbortSignal;
}

export function droidNamed(
  name: string,
  metadata: Omit<FakeDroid['metadata'], 'name'> = {},
  errors: string[] = [],
): FakeDroid {
  return {
    metadata: { name, ...metadata },
    systemPrompt: `You are ${name}.`,
    validationResult: { valid: errors.length === 0, errors },
  };
}

export const MISSION_TAG = 'mission';

function builtInsFor(tags: readonly string[] | undefined): BuiltIn[] {
  const open: BuiltIn[] = [
    { name: 'worker', defaultComplexity: 'medium' },
    { name: 'explorer', tools: 'read-only', defaultComplexity: 'light' },
  ];
  return tags?.includes(MISSION_TAG) === true ? [...open, { name: 'mission-worker' }] : open;
}

export const READ_ONLY_CHILD = 'read-only-child';
export const WRITABLE_CHILD = 'writable-child';
export const UNTAGGED_CHILD = 'untagged-child';

const SAVED_TAGS = new Map<string, readonly Tag[] | undefined>([
  [READ_ONLY_CHILD, [{ name: 'task-subagent' }, { name: 'read-only' }]],
  [WRITABLE_CHILD, [{ name: 'task-subagent' }]],
  [UNTAGGED_CHILD, undefined],
]);

const SAVED_SESSIONS = {
  findSessionFile: ({ sessionId }: { sessionId: string }) =>
    SAVED_TAGS.has(sessionId) ? `/sessions/project/${sessionId}.jsonl` : null,
  readSavedSessionTags: (sessionId: string, transcriptPath: string) =>
    transcriptPath === `/sessions/project/${sessionId}.jsonl`
      ? SAVED_TAGS.get(sessionId)
      : undefined,
};

const EDIT_TOOLS = new Set(['Edit', 'Create', 'ApplyPatch']);

function listFor(tools: Tools): string[] {
  if (tools === 'read-only') {
    return READ_ONLY;
  }
  return tools === undefined ? EVERYTHING : [...new Set([...tools, HIDDEN])];
}

function expandedFor(tools: Tools, model: string): string[] {
  const base = listFor(tools);
  if (!base.some((id) => EDIT_TOOLS.has(id)) || (model !== GPT && model !== SONNET)) {
    return base;
  }
  const rest = base.filter((id) => !EDIT_TOOLS.has(id));
  return model === GPT ? [...rest, 'ApplyPatch'] : [...rest, 'Edit', 'Create'];
}

function validatorFor(world: World) {
  const { events = [], selections = [], models = MODELS } = world;
  const expandTools = ({ tools, model }: { tools: Tools; model: string }): ToolSelection => {
    events.push(`expand:${model}`);
    return { resolved: expandedFor(tools, model), errors: [] };
  };
  let attempt = 0;
  return {
    expandTools,
    $ODdroidTools: (droid: FakeDroid, model: string): ToolSelection => {
      const selection = selections[attempt];
      attempt += 1;
      const expanded = expandTools({ tools: droid.metadata.tools, model });
      return selection ?? expanded;
    },
    $ODmodelIds: () => models,
    resolveLatestModel: (id: string | undefined) => id,
    validateModel: (id: string, known: readonly string[]) => ({ valid: known.includes(id) }),
    usesReadOnlyPolicy: (tools: Tools) => tools === 'read-only',
  };
}

export const PARENT = { modelId: HAIKU, reasoningEffort: 'medium' };
export const FUSION_MODEL = 'fusion-worker';

interface EffortRequest {
  complexity?: string;
  inherited?: string;
  $ODclamp?: boolean;
}

function effortFor({ complexity, inherited, $ODclamp }: EffortRequest): string | undefined {
  if ($ODclamp === true) {
    return inherited;
  }
  return complexity === 'light' ? 'off' : inherited;
}

function bindingsFor(world: World) {
  const { droids = [], models = MODELS, tags = [], session = 'high', startup } = world;
  return {
    Ra: validatorFor(world),
    T: () => ({
      ...SAVED_SESSIONS,
      getCurrentSessionTags: () => tags,
      getInheritableActiveModelSelection: () => PARENT,
      isSpecMode: () => false,
    }),
    eC: () => ({
      loadAllDroids: async () => {
        await Promise.resolve();
        return droids;
      },
    }),
    mX: async () => {
      await Promise.resolve();
      return droids.filter((droid) => droid.validationResult.valid);
    },
    vve: builtInsFor,
    Ive: (name: string, sessionTags: readonly string[]) =>
      builtInsFor(sessionTags).find((entry) => entry.name === name),
    re: (config: BuiltIn) => droidNamed(config.name, { tools: config.tools, model: 'inherit' }),
    cC: () => models,
    Tde: () => models,
    E: () => ({
      resolveModelWithFallback: (id: string | undefined) => id,
      hasExplicitSubagentModelForComplexity: () => false,
    }),
    $e: ({ model }: { model: string }) => ({ llmError: `${model} is not available` }),
    Hd: () => (startup === undefined ? undefined : { whenStartupSettles: startup }),
    pd:
      world.wait ??
      (async (promise: Promise<void>) => {
        await promise;
      }),
    ae: LaunchCancelledError,
    jv: DENIED.slice(0, 2),
    kge: DENIED.slice(2),
    $yt: () => ({ modelId: FUSION_MODEL }),
    H9e: effortFor,
    lw: effortFor,
    Rs: lowerOf,
    vT: async () => {
      await Promise.resolve();
      return [];
    },
    Lt: (name: string) => name,
    readOnlyCap: lowerOf,
    sessionLevel: session,
  };
}

const LAUNCH_SITES = [
  'droid-run-takes-the-task-launch',
  'task-launch-expands-tools-for-its-model',
  'task-readonly-applies-read-only-policy',
  'task-readonly-restricts-enabled-tools',
  'droid-skills-load-into-system-prompt',
  'task-launch-passes-model-and-readonly',
  'task-readonly-launch-gets-medium-autonomy',
];

const MODEL_SITES = [
  'task-launch-splits-model-and-matches-name',
  'task-launch-refuses-invalid-droid',
  'task-launch-picks-model',
];

const LAUNCH_PATCHES = [
  ...MODEL_SITES.map((name) => patchNamed(subagentModelPatches, name)),
  ...LAUNCH_SITES.map((name) => patchNamed(subagentLaunchPatches, name)),
];

const STOCK_LAUNCHER =
  `${STOCK_DROID_RUN}class Ke{${STOCK_MODEL_SELECTION}` +
  'static resolveSubagentAutonomyLevel(t,o=!1){return o?readOnlyCap(sessionLevel,"low"):sessionLevel}' +
  'static async buildStreamJsonRpcTaskConfig(t,o,{ownerFusionActive:l,fusionWorker:d,' +
  'previousInvocation:a}){if(t.resume){return{type:t.subagent_type,resumed:!0}}' +
  `${STOCK_LAUNCH};return{type:t.subagent_type,resumed:!1,tools:x,readOnly:_,denied:I.deniedToolIds,` +
  'modelId:G,reasoningEffort:H,complexity:j,autonomy:N}}}';

function patchedLauncher(): string {
  let source = STOCK_LAUNCHER;
  for (const { name, find, replace } of LAUNCH_PATCHES) {
    if (source.split(find).length !== 2) {
      throw new TypeError(`${name} does not match the stock launcher once`);
    }
    source = source.replace(find, () => replace);
  }
  return `${TASK_HELPERS}${source}return Ke`;
}

interface Launcher {
  buildStreamJsonRpcTaskConfig: (
    call: TaskCall,
    context: { abortSignal?: AbortSignal; sessionExecutionContext?: object },
    launch: { ownerFusionActive: boolean },
  ) => Promise<Launched | LaunchError | null>;
}

const LAUNCHER_SOURCE = patchedLauncher();

export async function launch(call: TaskCall, world: World = {}): Promise<Launched> {
  const bindings = bindingsFor(world);
  const launcher = payloadFunction<unknown[], Launcher>(
    Object.keys(bindings),
    LAUNCHER_SOURCE,
  )(...Object.values(bindings));
  const context = {
    topLevelModel: { id: PARENT.modelId, reasoningEffort: PARENT.reasoningEffort },
    ...(world.callTags !== undefined && {
      sessionExecutionContext: { sessionTags: world.callTags },
    }),
    ...(world.abortSignal !== undefined && { abortSignal: world.abortSignal }),
  };
  const result = await launcher.buildStreamJsonRpcTaskConfig({ ...call }, context, {
    ownerFusionActive: world.fusion ?? false,
  });
  if (result === null) {
    throw new Error(`no subagent is called ${call.subagent_type}`);
  }
  if ('llmError' in result) {
    throw new Error(result.llmError);
  }
  return result;
}
