export const BATCH_MAX_STEPS = 20;
export const BATCH_DEADLINE_MS = 30_000;
const BATCH_MAX_NAME_LENGTH = 64;
const BATCH_MAX_OUTPUT_BYTES = 56_000; // safely below encodeToolResult's 65_536-byte cap
const BATCH_TIMEOUT_ERROR = 'Batch timeout exceeded';

export const BATCH_TOOL_METADATA = {
  name: 'batch',
  description:
    'Run 1–20 deterministic tool steps sequentially over one connection; stops on first error (or still-loading navigate) by default. Do not chain across actions that need fresh refs from a snapshot.',
  inputSchema: {
    type: 'object' as const,
    properties: {
      steps: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            name: { type: 'string', maxLength: BATCH_MAX_NAME_LENGTH },
            input: { type: 'object' },
          },
          required: ['name'],
        },
      },
      stopOnError: { type: 'boolean' },
    },
    required: ['steps'],
  },
  timeoutMs: BATCH_DEADLINE_MS,
  effect: 'mutation' as const,
};

export interface BatchStep {
  name: string;
  input: Record<string, unknown>;
}

export interface BatchOptions {
  deadlineMs?: number;
  maxOutputBytes?: number;
  validateStep?: (step: BatchStep) => Promise<void> | void;
  isCancelled?: () => boolean;
}

function own(obj: object, key: string): unknown {
  return Object.hasOwn(obj, key) ? (obj as Record<string, unknown>)[key] : undefined;
}

function parseBatchInput(raw: unknown): { steps: BatchStep[]; stopOnError: boolean } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw))
    throw new Error('batch input must be an object with a steps array');
  const rawSteps = own(raw, 'steps');
  if (!Array.isArray(rawSteps) || rawSteps.length === 0 || rawSteps.length > BATCH_MAX_STEPS)
    throw new Error(`batch steps must be an array of 1–${BATCH_MAX_STEPS} items`);
  const rawStop = own(raw, 'stopOnError');
  if (rawStop !== undefined && typeof rawStop !== 'boolean')
    throw new Error('batch stopOnError must be a boolean');
  const steps = rawSteps.map((entry, index): BatchStep => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry))
      throw new Error(`batch step ${index} must be an object`);
    const rawName = own(entry, 'name');
    if (typeof rawName !== 'string')
      throw new Error(`batch step ${index} requires a non-empty name`);
    const name = rawName.trim();
    if (!name || name.length > BATCH_MAX_NAME_LENGTH)
      throw new Error(`batch step ${index} name must be 1–${BATCH_MAX_NAME_LENGTH} characters`);
    if (name === 'batch') throw new Error('batch steps cannot nest batch');
    const stepInput = own(entry, 'input');
    if (
      stepInput !== undefined &&
      (!stepInput || typeof stepInput !== 'object' || Array.isArray(stepInput))
    )
      throw new Error(`batch step ${index} input must be an object`);
    return { name, input: (stepInput as Record<string, unknown> | undefined) ?? {} };
  });
  return { steps, stopOnError: rawStop ?? true };
}

function unwrapStepResult(raw: unknown): unknown {
  if (
    raw &&
    typeof raw === 'object' &&
    !Array.isArray(raw) &&
    own(raw, 'ok') === true &&
    Object.hasOwn(raw, 'result') &&
    Object.keys(raw).length === 2
  ) {
    return own(raw, 'result');
  }
  return raw;
}

function raceTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(BATCH_TIMEOUT_ERROR)), ms);
    timer.unref?.();
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

export async function runToolBatch(
  rawInput: unknown,
  runStep: (step: BatchStep, remainingMs: number) => Promise<unknown>,
  options: BatchOptions = {},
) {
  let parsed: { steps: BatchStep[]; stopOnError: boolean };
  try {
    parsed = parseBatchInput(rawInput);
    if (options.validateStep) {
      for (let i = 0; i < parsed.steps.length; i++) {
        try {
          await options.validateStep(parsed.steps[i]);
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          throw new Error(`batch step ${i} (${parsed.steps[i].name}): ${msg}`);
        }
      }
    }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }

  const { steps, stopOnError } = parsed;
  const rawDeadline = options.deadlineMs;
  const budgetMs =
    typeof rawDeadline === 'number' && Number.isFinite(rawDeadline)
      ? Math.min(BATCH_DEADLINE_MS, Math.max(1, rawDeadline))
      : BATCH_DEADLINE_MS;
  const maxOutputBytes = options.maxOutputBytes ?? BATCH_MAX_OUTPUT_BYTES;
  const deadline = Date.now() + budgetMs;

  const results: { index: number; name: string; ok: boolean; result: unknown }[] = [];
  let completed = 0;
  let failedAt: number | undefined;
  let stoppedReason: string | undefined;

  for (let i = 0; i < steps.length; i++) {
    const step = steps[i];
    if (options.isCancelled?.()) {
      stoppedReason = 'Client disconnected';
      break;
    }
    const remainingMs = deadline - Date.now();
    if (remainingMs <= 0) {
      results.push({
        index: i,
        name: step.name,
        ok: false,
        result: { ok: false, error: BATCH_TIMEOUT_ERROR },
      });
      if (failedAt === undefined) failedAt = i;
      break;
    }
    let rawResult: unknown;
    try {
      rawResult = await raceTimeout(Promise.resolve().then(() => runStep(step, remainingMs)), remainingMs);
    } catch (err) {
      rawResult = { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
    const ok = !(
      typeof rawResult === 'object' &&
      rawResult !== null &&
      own(rawResult, 'ok') === false
    );
    const result = unwrapStepResult(rawResult);
    const entry = { index: i, name: step.name, ok, result };
    const candidate = {
      ok: failedAt === undefined && ok,
      completed: completed + (ok ? 1 : 0),
      total: steps.length,
      ...(failedAt !== undefined || !ok ? { failedAt: failedAt ?? i } : {}),
      results: [...results, entry],
    };
    if (Buffer.byteLength(JSON.stringify(candidate), 'utf8') > maxOutputBytes) {
      stoppedReason = 'Batch output budget exceeded; run remaining step standalone';
      results.push({
        index: i,
        name: step.name,
        ok: false,
        result: { ok: false, error: stoppedReason },
      });
      if (failedAt === undefined) failedAt = i;
      break;
    }
    results.push(entry);
    if (ok) {
      completed++;
      if (
        stopOnError &&
        step.name === 'navigate' &&
        i < steps.length - 1 &&
        result &&
        typeof result === 'object' &&
        own(result, 'loading') === true
      ) {
        stoppedReason = 'Page is still loading; wait or snapshot before running remaining steps';
        break;
      }
    } else {
      if (failedAt === undefined) failedAt = i;
      if (
        stopOnError ||
        Date.now() >= deadline ||
        (result && typeof result === 'object' && own(result, 'error') === BATCH_TIMEOUT_ERROR)
      ) {
        break;
      }
    }
  }
  return {
    ok: failedAt === undefined && stoppedReason === undefined,
    completed,
    total: steps.length,
    ...(failedAt !== undefined ? { failedAt } : {}),
    ...(stoppedReason !== undefined ? { reason: stoppedReason } : {}),
    results,
  };
}
