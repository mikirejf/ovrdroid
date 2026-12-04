import { describe, expect, test } from 'bun:test';

import {
  REFUSE_RESUME_FIELDS,
  subagentModelPatches,
  TASK_HELPERS,
} from '../subagent-model-patches.ts';
import { failureOf, patchNamed, payloadFunction } from './payload.test-support.ts';
import { KNOWN, OPUS, SONNET } from './subagent-model-harness.test-support.ts';

interface TaskCall {
  subagent_type: string;
  resume?: string;
  readonly?: boolean;
  model?: string;
  effort?: string;
  complexity?: string;
}

interface Tag {
  name: string;
}

interface SavedSessions {
  findSessionFile: (query: { sessionId: string; searchAllProjects: boolean }) => string | null;
  readSavedSessionTags: (sessionId: string, transcriptPath: string) => readonly Tag[] | undefined;
}

const READ_ONLY_CHILD = 'read-only-child';
const WRITABLE_CHILD = 'writable-child';
const UNTAGGED_CHILD = 'untagged-child';
const MISSING_CHILD = 'missing-child';

const SAVED_TAGS = new Map<string, readonly Tag[] | undefined>([
  [READ_ONLY_CHILD, [{ name: 'task-subagent' }, { name: 'read-only' }]],
  [WRITABLE_CHILD, [{ name: 'task-subagent' }]],
  [UNTAGGED_CHILD, undefined],
]);

const SAVED_SESSIONS: SavedSessions = {
  findSessionFile: ({ sessionId }) =>
    SAVED_TAGS.has(sessionId) ? `/sessions/project/${sessionId}.jsonl` : null,
  readSavedSessionTags: (sessionId, transcriptPath) =>
    transcriptPath === `/sessions/project/${sessionId}.jsonl`
      ? SAVED_TAGS.get(sessionId)
      : undefined,
};

const refuseResumeFields = payloadFunction<[], (call: TaskCall, sessions: SavedSessions) => void>(
  [],
  `${REFUSE_RESUME_FIELDS}return $ODresume`,
)();

const WRITABLE_REFUSAL =
  'This subagent was launched writable, so readonly cannot apply on resume: a resumed subagent keeps the tools it started with. Resume without readonly, or launch a new subagent with readonly: true';

const RESUME_EXTRAS = [
  ['model', { model: OPUS }],
  ['effort', { effort: 'high' }],
  ['complexity', { complexity: 'heavy' }],
] as const;

describe('a resume refuses the fields that only a new launch uses', () => {
  const resumed: TaskCall = { subagent_type: 'poteto-agent', resume: WRITABLE_CHILD };

  test('a resume without them goes through, readonly false included', () => {
    expect(() => {
      refuseResumeFields(resumed, SAVED_SESSIONS);
    }).not.toThrow();
    expect(() => {
      refuseResumeFields({ ...resumed, readonly: false }, SAVED_SESSIONS);
    }).not.toThrow();
  });

  test('readonly true goes through when the resumed child was launched read-only', () => {
    expect(() => {
      refuseResumeFields({ ...resumed, resume: READ_ONLY_CHILD, readonly: true }, SAVED_SESSIONS);
    }).not.toThrow();
  });

  test('readonly true is refused when the resumed child was launched writable', () => {
    expect(() => {
      refuseResumeFields({ ...resumed, readonly: true }, SAVED_SESSIONS);
    }).toThrow(WRITABLE_REFUSAL);
    expect(() => {
      refuseResumeFields({ ...resumed, resume: UNTAGGED_CHILD, readonly: true }, SAVED_SESSIONS);
    }).toThrow(WRITABLE_REFUSAL);
  });

  test('readonly true is refused when the resumed session is not found, and the error names it', () => {
    expect(() => {
      refuseResumeFields({ ...resumed, resume: MISSING_CHILD, readonly: true }, SAVED_SESSIONS);
    }).toThrow(
      `No saved session ${MISSING_CHILD} was found, so readonly cannot be checked against the subagent it resumes. Resume without readonly`,
    );
  });

  test.each(RESUME_EXTRAS)('%s is refused, and the error names it', (field, extra) => {
    const message = `${field} applies only to a new launch, so it cannot be combined with resume. The resumed subagent keeps the model and effort it started with. Resume without ${field}`;
    expect(() => {
      refuseResumeFields({ ...resumed, ...extra }, SAVED_SESSIONS);
    }).toThrow(message);
    expect(() => {
      refuseResumeFields(
        { ...resumed, resume: READ_ONLY_CHILD, readonly: true, ...extra },
        SAVED_SESSIONS,
      );
    }).toThrow(message);
  });

  test('a new launch is never refused', () => {
    expect(() => {
      refuseResumeFields(
        {
          subagent_type: 'poteto-agent',
          readonly: true,
          model: OPUS,
          effort: 'high',
          complexity: 'heavy',
        },
        SAVED_SESSIONS,
      );
    }).not.toThrow();
  });
});

interface Droid {
  metadata: { name: string };
}

interface LaunchResult {
  kind: 'launch' | 'resume';
  droids: readonly Droid[];
  type: string;
}

interface CallContext {
  sessionExecutionContext?: { sessionTags?: readonly string[] };
}

type Launcher = (call: TaskCall, context?: CallContext) => Promise<LaunchResult>;

type StockLauncher = (
  call: TaskCall,
  context: CallContext | undefined,
  launch: { ownerFusionActive?: boolean },
) => Promise<LaunchResult>;

const STOCK_LAUNCHER =
  'static async buildStreamJsonRpcTaskConfig(t,o,{ownerFusionActive:s,fusionWorker:c,previousInvocation:a}){' +
  'if(t.resume){let X=await Do().loadAllDroids(),re=m();return{kind:"resume",droids:X,type:t.subagent_type}}' +
  'let{subagent_type:l}=t,y=await Do().loadAllDroids(),S=o?.sessionExecutionContext;return{kind:"launch",droids:y,type:l}}';

const LAUNCHER_PATCHES = [
  'task-launch-splits-model-and-matches-name',
  'task-launch-reuses-the-loaded-droids',
];

function patchedSource(): string {
  let source = STOCK_LAUNCHER;
  for (const name of LAUNCHER_PATCHES) {
    const patch = patchNamed(subagentModelPatches, name);
    if (!source.includes(patch.find)) {
      throw new TypeError(`${name} does not match the stand-in launcher`);
    }
    source = source.replace(patch.find, () => patch.replace);
  }
  return source;
}

interface Registry {
  loadAllDroids: () => Promise<readonly Droid[]>;
}

interface ModelTools {
  validateModel: (id: string, models: readonly string[]) => { valid: boolean };
}

const MODEL_TOOLS: ModelTools = { validateModel: (id, models) => ({ valid: models.includes(id) }) };

const MISSION_TAG = 'mission';
const SESSION = { getCurrentSessionTags: (): readonly string[] => [], ...SAVED_SESSIONS };

function builtInsFor(tags: readonly string[] | undefined): { name: string }[] {
  return tags?.includes(MISSION_TAG) === true
    ? [{ name: 'worker' }, { name: 'mission-worker' }]
    : [{ name: 'worker' }];
}

const makeLauncher = payloadFunction<
  [() => Registry, ModelTools, () => readonly string[], typeof builtInsFor, () => typeof SESSION],
  { buildStreamJsonRpcTaskConfig: StockLauncher }
>(['Do', 'vi', 'Cs', 'oO', 'm'], `${TASK_HELPERS}return class{${patchedSource()}}`);

function launcherOf(
  counter: { loads: number },
  droids: readonly Droid[],
  models: readonly string[] = KNOWN,
): Launcher {
  const registry: Registry = {
    loadAllDroids: async () => {
      await Promise.resolve();
      counter.loads += 1;
      return droids;
    },
  };
  const launcher = makeLauncher(
    () => registry,
    MODEL_TOOLS,
    () => models,
    builtInsFor,
    () => SESSION,
  );
  return async (task, context) => await launcher.buildStreamJsonRpcTaskConfig(task, context, {});
}

describe('the Task launcher loads the droid registry once per call', () => {
  const droids = [{ metadata: { name: 'poteto-agent' } }];

  test('a new launch loads it once, and the loose name match uses that load', async () => {
    const registry = { loads: 0 };
    const result = await launcherOf(registry, droids)({ subagent_type: 'Poteto Agent' });
    expect(registry.loads).toBe(1);
    expect(result).toMatchObject({ kind: 'launch', type: 'poteto-agent', droids });
  });

  test('a resume loads it once', async () => {
    const registry = { loads: 0 };
    const result = await launcherOf(
      registry,
      droids,
    )({
      subagent_type: 'Poteto Agent',
      resume: 'abc',
    });
    expect(registry.loads).toBe(1);
    expect(result).toMatchObject({ kind: 'resume', type: 'poteto-agent', droids });
  });

  test('a resume with readonly of a read-only child goes on as a plain resume', async () => {
    const registry = { loads: 0 };
    const result = await launcherOf(
      registry,
      droids,
    )({ subagent_type: 'poteto-agent', resume: READ_ONLY_CHILD, readonly: true });
    expect(registry.loads).toBe(1);
    expect(result).toMatchObject({ kind: 'resume', type: 'poteto-agent', droids });
  });

  test('a resume with readonly of a writable child is refused before anything loads', async () => {
    const registry = { loads: 0 };
    const message = await failureOf(
      launcherOf(
        registry,
        droids,
      )({ subagent_type: 'poteto-agent', resume: WRITABLE_CHILD, readonly: true }),
    );
    expect(message).toBe(WRITABLE_REFUSAL);
    expect(registry.loads).toBe(0);
  });

  test.each(RESUME_EXTRAS)('a resume with %s is refused', async (field, extra) => {
    const message = await failureOf(
      launcherOf({ loads: 0 }, droids)({ subagent_type: 'poteto-agent', resume: 'abc', ...extra }),
    );
    expect(message).toContain(`${field} applies only to a new launch`);
  });
});

test('launch validation and the error list use only the models allowed in the session', async () => {
  const launch = launcherOf({ loads: 0 }, [], [SONNET]);
  const result = await launch({ model: `${SONNET}[effort=high]`, subagent_type: 'worker' });
  expect(result.kind).toBe('launch');
  expect(await failureOf(launch({ model: OPUS, subagent_type: 'worker' }))).toBe(
    `Unknown model "${OPUS}". Valid model ids: inherit, ${SONNET}`,
  );
});

function call() {
  return { subagent_type: 'Mission Worker' };
}

describe('the loose name match sees only the built-ins this session can launch', () => {
  test('a built-in hidden from this session is left as given', async () => {
    const result = await launcherOf({ loads: 0 }, [])(call());
    expect(result.type).toBe('Mission Worker');
  });

  test('the call context tags decide which built-ins it sees', async () => {
    const result = await launcherOf({ loads: 0 }, [])(call(), {
      sessionExecutionContext: { sessionTags: [MISSION_TAG] },
    });
    expect(result.type).toBe('mission-worker');
  });
});
