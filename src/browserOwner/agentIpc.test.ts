import { expect, test } from 'bun:test';
import { BATCH_MAX_STEPS, runToolBatch } from './tools/batch';
import { selectPaneWithDiagnostic } from './agentIpc';
import { createDispatcher } from './tools/dispatch';
import { createRegistry } from './tools/registry';

test('failed pane selection logs only sanitized bounded identifiers and rethrows unchanged', () => {
  const panes = Array.from({ length: 10 }, (_, index) => ({
    id: `${'p'.repeat(70)}${index}/https://secret.example/title`,
    sourceWindowId: `source ${index} /home/private`,
  }));
  const target = {
    paneId: `${'requested'.repeat(10)}https://private.example/title`,
    sourceWindowId: 'missing source /private/path',
  };
  const logged: unknown[][] = [];
  expect(() => selectPaneWithDiagnostic(panes, target, (...args) => logged.push(args)))
    .toThrow('No matching active viewer pane');
  expect(logged).toHaveLength(1);
  const payload = JSON.parse(String(logged[0][1]));
  expect(logged[0][0]).toBe('Viewer target selection failed:');
  expect(payload.requestedPaneId).toBe('[invalid]');
  expect(payload.sourceWindowId).toBe('[invalid]');
  expect(payload.paneIds).toHaveLength(8);
  expect(payload.sourceIds).toHaveLength(8);
  expect(payload.paneIds).toEqual(Array(8).fill('[invalid]'));
  expect(payload.sourceIds).toEqual(Array(8).fill('[invalid]'));
  expect(payload.paneCount).toBe(10);
  expect(payload.sourceMatchCount).toBe(0);
  expect(JSON.stringify(logged)).not.toMatch(/https?:|private|title|home/);
  expect(() => selectPaneWithDiagnostic([{ id: 'other' }], { paneId: 'x'.repeat(80) }, (...args) => logged.push(args)))
    .toThrow('No matching active viewer pane');
  const validPayload = JSON.parse(String(logged[1][1]));
  expect(validPayload.requestedPaneId).toBe('x'.repeat(64));
  expect(logged[1][0]).toBe('Viewer target selection failed:');
});

test('empty and source-mismatched selections fail closed without logging unrelated success', () => {
  const logged: unknown[][] = [];
  const pane = { id: 'other-pane', sourceWindowId: 'other-source' };
  for (const panes of [[], [pane]]) {
    const error = expect(() => selectPaneWithDiagnostic(panes, { sourceWindowId: 'requested' }, (...args) => logged.push(args)));
    error.toThrow('No matching active viewer pane');
  }
  expect(logged).toHaveLength(2);
  expect(() => selectPaneWithDiagnostic([pane], { sourceWindowId: 'other-source' }, (...args) => logged.push(args))).not.toThrow();
  expect(logged).toHaveLength(2);
});

test('tools:list returns registry metadata', async () => {
  const registry = createRegistry();
  registry.register({
    name: 'screenshot',
    description: 'Take a screenshot',
    inputSchema: { type: 'object' as const },
    timeoutMs: 5000,
    effect: 'observation',
    handler: async () => ({ ok: true }),
  });

  const list = registry.listTools();
  expect(list).toHaveLength(1);
  expect(list[0].name).toBe('screenshot');
  expect(list[0].description).toBe('Take a screenshot');
  expect(list[0].timeoutMs).toBe(5000);
  expect(list[0].effect).toBe('observation');
});

test('tool:call routes to dispatcher with document pinning', async () => {
  const registry = createRegistry();
  registry.register({
    name: 'test_tool',
    description: 'Test',
    inputSchema: { type: 'object' as const },
    timeoutMs: 5000,
    effect: 'observation',
    handler: async (input) => ({ result: input }),
  });

  const dispatcher = createDispatcher(registry);
  const paneId = 'pane1';
  const doc = { frameUrl: 'http://example.com', navId: 1 };

  dispatcher.updatePaneBinding(paneId, {
    currentDocument: doc,
    clientSocket: 'sock1' as never, webContents: {} as never,
  });

  // Simulate the tool call (dispatcher is already tested separately)
  const result = await dispatcher.call(paneId, 'test_tool', { test: true }, doc, 5000);
  expect(result).toEqual({ ok: true, result: { result: { test: true } } });
});

test('tool:call rejects calls to wrong document', async () => {
  const registry = createRegistry();
  registry.register({
    name: 'test',
    description: 'Test',
    inputSchema: { type: 'object' as const },
    timeoutMs: 5000,
    effect: 'observation',
    handler: async () => ({}),
  });

  const dispatcher = createDispatcher(registry);
  const paneId = 'pane1';
  const doc1 = { frameUrl: 'http://example.com/page1', navId: 1 };
  const doc2 = { frameUrl: 'http://example.com/page2', navId: 2 };

  dispatcher.updatePaneBinding(paneId, {
    currentDocument: doc1,
    clientSocket: 'sock1' as never, webContents: {} as never,
  });

  // Navigation changes document
  dispatcher.updatePaneBinding(paneId, {
    currentDocument: doc2,
    clientSocket: 'sock1' as never, webContents: {} as never,
  });

  // Call pinned to old document should be rejected
  const result = await dispatcher.call(paneId, 'test', {}, doc1, 5000);
  expect(result).toEqual({ ok: false, outcome: 'not-started' });
});

test('socket disconnect cleans up dispatcher state', async () => {
  const registry = createRegistry();
  registry.register({
    name: 'test',
    description: 'Test',
    inputSchema: { type: 'object' as const },
    timeoutMs: 5000,
    effect: 'observation',
    handler: async () => ({}),
  });

  const dispatcher = createDispatcher(registry);
  const paneId = 'pane1';
  const doc = { frameUrl: 'http://example.com', navId: 1 };
  const socket = 'sock1' as any;

  dispatcher.updatePaneBinding(paneId, {
    currentDocument: doc,
    clientSocket: socket,
  });

  // Disconnect should clean up bindings
  dispatcher.disconnectSocket(socket);

  // Next call on same paneId should fail (binding removed)
  const result = await dispatcher.call(paneId, 'test', {}, doc, 5000);
  expect(result).toEqual({ ok: false, outcome: 'not-started' });
});

test('runToolBatch runs steps sequentially and stops on first error by default', async () => {
  const seen: string[] = [];
  const okRes = await runToolBatch(
    { steps: [{ name: 'navigate', input: { url: 'https://a.test' } }, { name: 'text' }] },
    async (step) => {
      seen.push(step.name);
      return { ok: true, result: { step: step.name } };
    },
  );
  expect(okRes).toEqual({
    ok: true,
    completed: 2,
    total: 2,
    results: [
      { index: 0, name: 'navigate', ok: true, result: { step: 'navigate' } },
      { index: 1, name: 'text', ok: true, result: { step: 'text' } },
    ],
  });
  expect(seen).toEqual(['navigate', 'text']);

  const stopSeen: string[] = [];
  const failRes = await runToolBatch(
    { steps: [{ name: 'a' }, { name: 'b' }, { name: 'c' }] },
    async (step) => {
      stopSeen.push(step.name);
      if (step.name === 'b') return { ok: false, error: 'missing ref' };
      return { ok: true };
    },
  );
  expect(stopSeen).toEqual(['a', 'b']);
  expect(failRes.ok).toBe(false);
  expect(failRes.completed).toBe(1);
  expect(failRes.failedAt).toBe(1);
  expect(failRes.results).toHaveLength(2);

  const contSeen: string[] = [];
  const contRes = await runToolBatch(
    { steps: [{ name: 'a' }, { name: 'b' }, { name: 'c' }], stopOnError: false },
    async (step) => {
      contSeen.push(step.name);
      if (step.name === 'b') throw new Error('boom');
      return { ok: true };
    },
  );
  expect(contSeen).toEqual(['a', 'b', 'c']);
  expect(contRes.ok).toBe(false);
  expect(contRes.completed).toBe(2);
  expect(contRes.failedAt).toBe(1);
  expect(contRes.results[1]).toEqual({ index: 1, name: 'b', ok: false, result: { ok: false, error: 'boom' } });
});

test('runToolBatch rejects malformed, empty, oversized, and nested inputs before running', async () => {
  let called = 0;
  const run = async () => {
    called++;
    return { ok: true };
  };
  for (const bad of [
    null,
    {},
    { steps: [] },
    { steps: [{ name: ' ' }] },
    { steps: [{ name: 'batch' }] },
    { steps: [{ name: 'x'.repeat(65) }] },
    { steps: [{ name: 'text', input: [] }] },
    { steps: [{ name: 'text' }], stopOnError: 'yes' },
    { steps: Array.from({ length: BATCH_MAX_STEPS + 1 }, () => ({ name: 'text' })) },
  ]) {
    expect(await runToolBatch(bad, run)).toMatchObject({ ok: false });
  }
  const preValidated = await runToolBatch(
    { steps: [{ name: 'text' }, { name: 'nope' }] },
    run,
    {
      validateStep: (step) => {
        if (step.name === 'nope') throw new Error('Unknown tool');
      },
    },
  );
  expect(preValidated).toMatchObject({ ok: false });
  expect(String(preValidated.error)).toContain('batch step 1 (nope)');
  expect(called).toBe(0);
});

test('runToolBatch enforces deadline, cancellation, output budget, and loading navigate stop', async () => {
  const timed = await runToolBatch(
    { steps: [{ name: 'slow' }, { name: 'never' }] },
    async () => {
      await Bun.sleep(60);
      return { ok: true };
    },
    { deadlineMs: 15 },
  );
  expect(timed.ok).toBe(false);
  expect(timed.completed).toBe(0);
  expect(timed.failedAt).toBe(0);
  expect(timed.results).toHaveLength(1);

  const timedCont = await runToolBatch(
    { steps: [{ name: 'slow' }, { name: 'never' }], stopOnError: false },
    async () => {
      await Bun.sleep(60);
      return { ok: true };
    },
    { deadlineMs: 15 },
  );
  expect(timedCont.failedAt).toBe(0);
  expect(timedCont.results).toHaveLength(1);

  const nanBudget = await runToolBatch(
    { steps: [{ name: 'a' }] },
    async () => ({ ok: true }),
    { deadlineMs: Number.NaN },
  );
  expect(nanBudget.ok).toBe(true);

  let afterCancel = 0;
  const cancelled = await runToolBatch(
    { steps: [{ name: 'a' }, { name: 'b' }] },
    async () => {
      afterCancel++;
      return { ok: true };
    },
    { isCancelled: () => afterCancel >= 1 },
  );
  expect(cancelled.ok).toBe(false);
  expect(cancelled.completed).toBe(1);
  expect(cancelled.reason).toBe('Client disconnected');
  expect(afterCancel).toBe(1);

  const oversized = await runToolBatch(
    { steps: [{ name: 'big1' }, { name: 'big2' }] },
    async (step) => ({ ok: true, result: { text: step.name.repeat(100) } }),
    { maxOutputBytes: 600 },
  );
  expect(oversized.ok).toBe(false);
  expect(oversized.completed).toBe(1);
  expect(oversized.failedAt).toBe(1);
  expect(String(oversized.reason)).toContain('output budget');

  let afterNav = 0;
  const loading = await runToolBatch(
    { steps: [{ name: 'navigate' }, { name: 'text' }] },
    async (step) => {
      if (step.name === 'navigate') return { ok: true, result: { url: 'https://x.test', loading: true } };
      afterNav++;
      return { ok: true };
    },
  );
  expect(loading.ok).toBe(false);
  expect(loading.completed).toBe(1);
  expect(String(loading.reason)).toContain('still loading');
  expect(afterNav).toBe(0);
});
