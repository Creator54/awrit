import { expect, test } from 'bun:test';
import { launchTuiosSplit, tuiosPaneContext } from './tuios';

test('tuiosPaneContext returns session and paneId only when both are set', () => {
  expect(tuiosPaneContext({})).toBeNull();
  expect(tuiosPaneContext({ TUIOS_SESSION: 's1' })).toBeNull();
  expect(tuiosPaneContext({ TUIOS_PANE_ID: 'p1' })).toBeNull();
  expect(tuiosPaneContext({ TUIOS_SESSION: 's1', TUIOS_PANE_ID: 'p1' })).toEqual({
    session: 's1',
    paneId: 'p1',
  });
});

test('launchTuiosSplit passes direct argv and returns a split receipt', async () => {
  let seenBin = '';
  let seenArgs: string[] = [];
  const fakeExec = ((bin: string, args: string[], _opts: unknown, cb: (err: Error | null, stdout: string, stderr: string) => void) => {
    seenBin = bin;
    seenArgs = args;
    cb(null, JSON.stringify({ success: true, window_id: 'win-123' }), '');
  }) as unknown as typeof import('node:child_process').execFile;

  const receipt = await launchTuiosSplit({
    context: { session: 'kitty-1', paneId: 'pane-1' },
    launchSpec: { binary: '/bin/lumek', argv: ['https://example.com'] },
    ratio: 40,
    execFn: fakeExec,
  });

  expect(seenBin).toBe('tuios');
  expect(seenArgs).toEqual([
    'split-window',
    'right',
    '-s',
    'kitty-1',
    '-w',
    'pane-1',
    '--no-focus',
    '--ratio',
    '40',
    '--json',
    '--',
    '/bin/lumek',
    'https://example.com',
    '--source-window-id=pane-1',
  ]);
  expect(receipt).toEqual({
    backend: 'tuios',
    id: 'win-123',
    session: 'kitty-1',
    mode: 'split',
    readiness: 'launched',
  });
});

test('launchTuiosSplit preserves explicit --source-window-id', async () => {
  let seenArgs: string[] = [];
  const fakeExec = ((_bin: string, args: string[], _opts: unknown, cb: (err: Error | null, stdout: string, stderr: string) => void) => {
    seenArgs = args;
    cb(null, JSON.stringify({ success: true, window_id: 'win-456' }), '');
  }) as unknown as typeof import('node:child_process').execFile;

  await launchTuiosSplit({
    context: { session: 'kitty-1', paneId: 'pane-1' },
    launchSpec: { binary: '/bin/lumek', argv: ['https://example.com', '--source-window-id=custom'] },
    execFn: fakeExec,
  });

  expect(seenArgs.slice(-2)).toEqual(['https://example.com', '--source-window-id=custom']);
});
