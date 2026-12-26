import { expect, test } from 'bun:test';
import path from 'node:path';

const entry = path.join(import.meta.dir, 'main.ts');
const hostIsolatedEnv = (env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv => {
  const isolated = { ...env };
  delete isolated.TUIOS_SESSION;
  delete isolated.TUIOS_PANE_ID;
  return isolated;
};
async function run(args: string[], env?: NodeJS.ProcessEnv) {
  const child = Bun.spawn([process.execPath, entry, ...args], {
    env: env ? hostIsolatedEnv(env) : hostIsolatedEnv(),
    stdout: 'pipe',
    stderr: 'pipe',
  });
  const [stdout, stderr, code] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  return { stdout, stderr, code };
}

test('captured capabilities stdout stays JSON and unverified', async () => {
  const result = await run(['capabilities', '--json']);
  expect(result.code).toBe(0);
  const report = JSON.parse(result.stdout);
  expect(report.schemaVersion).toBe(1);
  expect(report.stdout.isTTY).toBe(false);
  expect(report.modes.inline.supported).toBe(false);
  expect(report.detected.verifiedGraphics).toBe(false);
  expect(result.stdout).not.toContain('\x1b');
});
test('command help and invalid JSON requests do not launch Electron', async () => {
  expect((await run(['show', '--help'])).stdout).toContain('Usage: lumek show');
  expect((await run(['video', '--help'])).stdout).toContain('Usage: lumek video PATH');
  const missingVideo = await run(['video', '--json']);
  expect(missingVideo.code).toBe(2);
  expect(JSON.parse(missingVideo.stdout).error).toContain('local recording path');
  const bad = await run(['snapshot', '--json']);
  expect(bad.code).toBe(2);
  expect(JSON.parse(bad.stdout).error).toContain('requires TARGET');
  expect(bad.stderr).toBe('');
});

test.skipIf(!Bun.which('ffmpeg') || !Bun.which('ffprobe'))('video JSON can render prepared frames without another decode', async () => {
  const { mkdtempSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const dir = mkdtempSync(path.join(tmpdir(), 'lumek-video-cli-'));
  try {
    const source = path.join(dir, 'clip.mp4');
    const encode = Bun.spawn(['ffmpeg', '-v', 'error', '-f', 'lavfi', '-i', 'color=c=red:s=32x32:d=1', '-y', source], { stdout: 'ignore', stderr: 'pipe' });
    expect(await encode.exited).toBe(0);
    const result = await run(['video', '--json', source], {
      ...hostIsolatedEnv(),
      HOME: dir,
      XDG_DATA_HOME: dir,
    });
    expect(result.code).toBe(0);
    const receipt = JSON.parse(result.stdout);
    const prepared = JSON.parse(receipt.marker.slice('lumek-video:'.length));
    expect(receipt.marker).toStartWith('lumek-video:');
    expect(prepared.id).toBe(receipt.id);
    expect(prepared.dir).toBe(receipt.dir);
    expect(prepared.count).toBeGreaterThan(0);
    expect(receipt.next_step).toContain('not playing');
    expect(receipt.next_step).toContain('do not call the video tool again');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('plain Node bundle supports capabilities without Electron dependencies', async () => {
  const { mkdtempSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const dir = mkdtempSync(path.join(tmpdir(), 'lumek-presentation-node-'));
  try {
    const output = path.join(dir, 'cli.cjs');
    const build = await Bun.build({
      entrypoints: [entry],
      target: 'node',
      format: 'cjs',
      external: ['awrit-native-rs'],
    });
    expect(build.success).toBe(true);
    await Bun.write(output, build.outputs[0]);
    const node = Bun.spawn(['node', output, 'capabilities', '--json'], {
      stdout: 'pipe',
      stderr: 'pipe',
    });
    const [text, code] = await Promise.all([new Response(node.stdout).text(), node.exited]);
    expect(code).toBe(0);
    expect(JSON.parse(text).schemaVersion).toBe(1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('show returns source-targeted launch receipt under captured stdout', async () => {
  const { mkdtempSync, writeFileSync, chmodSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const dir = mkdtempSync(path.join(tmpdir(), 'lumek-cli-launch-'));
  try {
    const binary = path.join(dir, 'kitten');
    writeFileSync(
      binary,
      `#!/usr/bin/env node\nconst args=process.argv.slice(2); if(args.includes('ls')) console.log(JSON.stringify([{tabs:[{layout:'splits',windows:[{id:7}]}]}])); else if(args.includes('launch')) console.log('8'); else process.exit(1);\n`,
    );
    chmodSync(binary, 0o755);
    const child = Bun.spawn([process.execPath, entry, 'show', 'https://example.com', '--json'], {
      env: {
        ...hostIsolatedEnv(),
        PATH: dir + path.delimiter + process.env.PATH,
        KITTY_WINDOW_ID: '7',
        KITTY_LISTEN_ON: 'unix:/test-socket',
        LUMEK_LAUNCHER: '/fake/lumek',
        LUMEK_IPC_SOCKET: path.join(dir, 'test.sock'),
      },
      stdout: 'pipe',
      stderr: 'pipe',
    });
    const [text, stderr, code] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
      child.exited,
    ]);
    expect(code).toBe(0);
    expect(stderr).toBe('');
    expect(JSON.parse(text)).toEqual({ id: 8, source: 7, mode: 'split', readiness: 'launched' });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('show reclaims and navigates existing viewer session via IPC when socket is alive', async () => {
  const { mkdtempSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const net = await import('node:net');
  const dir = mkdtempSync(path.join(tmpdir(), 'lumek-cli-nav-'));
  const testSock = path.join(dir, 'nav.sock');

  const server = net.createServer((sock) => {
    let buf = '';
    sock.on('data', (d) => {
      buf += d.toString();
      const lines = buf.split(String.fromCharCode(10));
      buf = lines.pop() || '';
      for (const line of lines) {
        if (!line.trim()) continue;
        const msg = JSON.parse(line);
        if (msg.type === 'viewer:navigate') {
          sock.write(
            JSON.stringify({
              type: 'viewer:navigate:response',
              requestId: msg.requestId,
              ok: true,
              data: { navigated: true, url: msg.target, kittyWindowId: '42' },
            }) + String.fromCharCode(10),
          );
        }
      }
    });
  });

  await new Promise((resolve) => server.listen(testSock, () => resolve(undefined)));

  try {
    const child = Bun.spawn([process.execPath, entry, 'show', 'https://example.com', '--json'], {
      env: {
        ...hostIsolatedEnv(),
        KITTY_WINDOW_ID: '7',
        KITTY_LISTEN_ON: 'unix:/test-socket',
        LUMEK_LAUNCHER: '/fake/lumek',
        LUMEK_IPC_SOCKET: testSock,
      },
      stdout: 'pipe',
      stderr: 'pipe',
    });
    const [text, stderr, code] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
      child.exited,
    ]);
    expect(code).toBe(0);
    expect(stderr).toBe('');
    expect(JSON.parse(text)).toEqual({
      id: 42,
      source: 7,
      mode: 'split',
      readiness: 'navigated',
      url: 'https://example.com/',
    });
  } finally {
    server.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('show --mode tab does not reuse the open viewer', async () => {
  const { mkdtempSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const net = await import('node:net');
  const dir = mkdtempSync(path.join(tmpdir(), 'lumek-cli-nav-'));
  const testSock = path.join(dir, 'nav.sock');
  const logFile = path.join(dir, 'kitten.log');
  createFakeKittenHarness(dir, logFile); // a new tab must never reach the real Kitty

  const server = net.createServer((sock) => {
    let buf = '';
    sock.on('data', (d) => {
      buf += d.toString();
      const lines = buf.split(String.fromCharCode(10));
      buf = lines.pop() || '';
      for (const line of lines) {
        if (!line.trim()) continue;
        const msg = JSON.parse(line);
        if (msg.type === 'viewer:navigate') {
          sock.write(
            JSON.stringify({
              type: 'viewer:navigate:response',
              requestId: msg.requestId,
              ok: true,
              data: { navigated: true, url: msg.target, kittyWindowId: '42' },
            }) + String.fromCharCode(10),
          );
        }
      }
    });
  });

  await new Promise((resolve) => server.listen(testSock, () => resolve(undefined)));

  try {
    const child = Bun.spawn([process.execPath, entry, 'show', 'https://example.com', '--mode', 'tab', '--json'], {
      env: {
        ...hostIsolatedEnv(),
        PATH: dir + path.delimiter + process.env.PATH,
        KITTY_WINDOW_ID: '7',
        KITTY_LISTEN_ON: 'unix:/test-socket',
        LUMEK_LAUNCHER: '/fake/lumek',
        LUMEK_IPC_SOCKET: testSock,
      },
      stdout: 'pipe',
      stderr: 'pipe',
    });
    const [text, stderr] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
    ]);
    expect(`${text}${stderr}`).not.toContain('"navigated"');
    expect(`${text}${stderr}`).not.toContain('"mode":"split"');
    expect(getKittenLaunches(logFile).length).toBe(1);
  } finally {
    server.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

function createFakeKittenHarness(dir: string, logFile: string) {
  const { writeFileSync, chmodSync } = require('node:fs');
  const binary = path.join(dir, 'kitten');
  writeFileSync(
    binary,
    `#!/usr/bin/env node
const fs = require('node:fs');
const args = process.argv.slice(2);
fs.appendFileSync(${JSON.stringify(logFile)}, JSON.stringify(args) + '\\n');
if (args.includes('ls')) {
  console.log(JSON.stringify([{ tabs: [{ layout: 'splits', windows: [{ id: 7 }] }] }]));
} else if (args.includes('launch')) {
  console.log('88');
} else {
  process.exit(1);
}
`,
  );
  chmodSync(binary, 0o755);
}

function getKittenLaunches(logFile: string): string[] {
  const { existsSync, readFileSync } = require('node:fs');
  if (!existsSync(logFile)) return [];
  return readFileSync(logFile, 'utf8')
    .trim()
    .split('\n')
    .filter(Boolean)
    .filter((line: string) => line.includes('"launch"'));
}

test('show navigation delayed 1100ms succeeds with 0 launches', async () => {
  const { mkdtempSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const net = await import('node:net');
  const dir = mkdtempSync(path.join(tmpdir(), 'lumek-cli-nav-delayed-'));
  const testSock = path.join(dir, 'nav.sock');
  const logFile = path.join(dir, 'kitten.log');
  createFakeKittenHarness(dir, logFile);

  const server = net.createServer((sock) => {
    let buf = '';
    sock.on('data', (d) => {
      buf += d.toString();
      const lines = buf.split('\n');
      buf = lines.pop() || '';
      for (const line of lines) {
        if (!line.trim()) continue;
        const msg = JSON.parse(line);
        if (msg.type === 'viewer:navigate') {
          setTimeout(() => {
            if (!sock.destroyed && sock.writable) {
              sock.write(
                JSON.stringify({
                  type: 'viewer:navigate:response',
                  requestId: msg.requestId,
                  ok: true,
                  data: { navigated: true, url: msg.target, kittyWindowId: '42' },
                }) + '\n',
              );
            }
          }, 1100);
        }
      }
    });
  });

  await new Promise((resolve) => server.listen(testSock, () => resolve(undefined)));

  try {
    const child = Bun.spawn([process.execPath, entry, 'show', 'https://example.com', '--json'], {
      env: {
        ...hostIsolatedEnv(),
        PATH: dir + path.delimiter + process.env.PATH,
        KITTY_WINDOW_ID: '7',
        KITTY_LISTEN_ON: 'unix:/test-socket',
        LUMEK_LAUNCHER: '/fake/lumek',
        LUMEK_IPC_SOCKET: testSock,
      },
      stdout: 'pipe',
      stderr: 'pipe',
    });
    const [text, stderr, code] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
      child.exited,
    ]);
    expect(code).toBe(0);
    expect(stderr).toBe('');
    const receipt = JSON.parse(text);
    expect(receipt.readiness).toBe('navigated');
    expect(receipt.id).toBe(42);
    expect(getKittenLaunches(logFile).length).toBe(0);
  } finally {
    server.close();
    rmSync(dir, { recursive: true, force: true });
  }
}, 15000);

test('show navigation refusal, server-error, invalid response, or disconnect exits nonzero with 0 launches', async () => {
  const { mkdtempSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const net = await import('node:net');

  type FailureMode =
    | 'design-mode'
    | 'server-error'
    | 'invalid-response'
    | 'disconnect'
    | 'missing-ok'
    | 'nonboolean-ok'
    | 'timeout';
  const modes: FailureMode[] = [
    'design-mode',
    'server-error',
    'invalid-response',
    'disconnect',
    'missing-ok',
    'nonboolean-ok',
    'timeout',
  ];

  for (const mode of modes) {
    const dir = mkdtempSync(path.join(tmpdir(), `lumek-cli-nav-${mode}-`));
    const testSock = path.join(dir, 'nav.sock');
    const logFile = path.join(dir, 'kitten.log');
    createFakeKittenHarness(dir, logFile);

    const server = net.createServer((sock) => {
      let buf = '';
      sock.on('data', (d) => {
        buf += d.toString();
        const lines = buf.split('\n');
        buf = lines.pop() || '';
        for (const line of lines) {
          if (!line.trim()) continue;
          const msg = JSON.parse(line);
          if (msg.type === 'viewer:navigate') {
            if (mode === 'design-mode') {
              sock.write(
                JSON.stringify({
                  type: 'viewer:navigate:response',
                  requestId: msg.requestId,
                  ok: true,
                  data: { navigated: false, reason: 'design-mode-active', url: msg.target },
                }) + '\n',
              );
            } else if (mode === 'server-error') {
              sock.write(
                JSON.stringify({
                  type: 'viewer:navigate:response',
                  requestId: msg.requestId,
                  ok: false,
                  error: 'internal viewer failure',
                }) + '\n',
              );
            } else if (mode === 'invalid-response') {
              sock.write(
                JSON.stringify({
                  type: 'viewer:navigate:response',
                  requestId: msg.requestId,
                  ok: true,
                  data: { unexpected: 'malformed structure' },
                }) + '\n',
              );
            } else if (mode === 'missing-ok') {
              sock.write(
                JSON.stringify({
                  type: 'viewer:navigate:response',
                  requestId: msg.requestId,
                  data: { navigated: false, reason: 'no-matching-viewer' },
                }) + '\n',
              );
            } else if (mode === 'nonboolean-ok') {
              sock.write(
                JSON.stringify({
                  type: 'viewer:navigate:response',
                  requestId: msg.requestId,
                  ok: 'true',
                  data: { navigated: false, reason: 'no-matching-viewer' },
                }) + '\n',
              );
            } else if (mode === 'disconnect') {
              sock.destroy();
            }
          }
        }
      });
    });

    await new Promise((resolve) => server.listen(testSock, () => resolve(undefined)));

    try {
      const child = Bun.spawn([process.execPath, entry, 'show', 'https://example.com', '--json'], {
        env: {
          ...hostIsolatedEnv(),
          PATH: dir + path.delimiter + process.env.PATH,
          KITTY_WINDOW_ID: '7',
          KITTY_LISTEN_ON: 'unix:/test-socket',
          LUMEK_LAUNCHER: '/fake/lumek',
          LUMEK_IPC_SOCKET: testSock,
        },
        stdout: 'pipe',
        stderr: 'pipe',
      });
      const [text, _stderr, code] = await Promise.all([
        new Response(child.stdout).text(),
        new Response(child.stderr).text(),
        child.exited,
      ]);
      expect(code).not.toBe(0);
      expect(getKittenLaunches(logFile).length).toBe(0);
      const parsed = JSON.parse(text);
      expect(parsed.error).toBeString();
      if (mode === 'timeout') expect(parsed.error).toContain('outcome unknown');
    } finally {
      server.close();
      rmSync(dir, { recursive: true, force: true });
    }
  }
}, 25000);

test('show explicit no-matching-viewer response permits fallback to launch', async () => {
  const { mkdtempSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const net = await import('node:net');
  const dir = mkdtempSync(path.join(tmpdir(), 'lumek-cli-nav-nomatch-'));
  const testSock = path.join(dir, 'nav.sock');
  const logFile = path.join(dir, 'kitten.log');
  createFakeKittenHarness(dir, logFile);

  const server = net.createServer((sock) => {
    let buf = '';
    sock.on('data', (d) => {
      buf += d.toString();
      const lines = buf.split('\n');
      buf = lines.pop() || '';
      for (const line of lines) {
        if (!line.trim()) continue;
        const msg = JSON.parse(line);
        if (msg.type === 'viewer:navigate') {
          sock.write(
            JSON.stringify({
              type: 'viewer:navigate:response',
              requestId: msg.requestId,
              ok: true,
              data: { navigated: false, reason: 'no-matching-viewer' },
            }) + '\n',
          );
        }
      }
    });
  });

  await new Promise((resolve) => server.listen(testSock, () => resolve(undefined)));

  try {
    const child = Bun.spawn([process.execPath, entry, 'show', 'https://example.com', '--json'], {
      env: {
        ...hostIsolatedEnv(),
        PATH: dir + path.delimiter + process.env.PATH,
        KITTY_WINDOW_ID: '7',
        KITTY_LISTEN_ON: 'unix:/test-socket',
        LUMEK_LAUNCHER: '/fake/lumek',
        LUMEK_IPC_SOCKET: testSock,
      },
      stdout: 'pipe',
      stderr: 'pipe',
    });
    const [text, stderr, code] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
      child.exited,
    ]);
    expect(code).toBe(0);
    expect(stderr).toBe('');
    const receipt = JSON.parse(text);
    expect(receipt.readiness).toBe('launched');
    expect(receipt.id).toBe(88);
    expect(getKittenLaunches(logFile).length).toBe(1);
  } finally {
    server.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('show missing socket falls back to launch as existing behavior', async () => {
  const { mkdtempSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const dir = mkdtempSync(path.join(tmpdir(), 'lumek-cli-nav-missing-'));
  const testSock = path.join(dir, 'nonexistent.sock');
  const logFile = path.join(dir, 'kitten.log');
  createFakeKittenHarness(dir, logFile);

  try {
    const child = Bun.spawn([process.execPath, entry, 'show', 'https://example.com', '--json'], {
      env: {
        ...hostIsolatedEnv(),
        PATH: dir + path.delimiter + process.env.PATH,
        KITTY_WINDOW_ID: '7',
        KITTY_LISTEN_ON: 'unix:/test-socket',
        LUMEK_LAUNCHER: '/fake/lumek',
        LUMEK_IPC_SOCKET: testSock,
      },
      stdout: 'pipe',
      stderr: 'pipe',
    });
    const [text, stderr, code] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
      child.exited,
    ]);
    expect(code).toBe(0);
    expect(stderr).toBe('');
    const receipt = JSON.parse(text);
    expect(receipt.readiness).toBe('launched');
    expect(receipt.id).toBe(88);
    expect(getKittenLaunches(logFile).length).toBe(1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('removed --adb refuses before terminal or device access', async () => {
  const result = await run(['show', '--mode=inline', '--adb=explicit-phone']);
  expect(result.code).toBe(2);
  expect(result.stdout).toBe('');
  expect(result.stderr).toContain('Unknown presentation option: --adb');
});

async function context(args: string[], env: Record<string, string>) {
  const child = Bun.spawn([process.execPath, entry, 'context', ...args], {
    env: {
      ...hostIsolatedEnv(),
      KITTY_WINDOW_ID: '',
      KITTY_LISTEN_ON: '',
      TUIOS_SESSION: '',
      TUIOS_PANE_ID: '',
      ...env,
    },
    stdout: 'pipe',
    stderr: 'pipe',
  });
  const [text, code] = await Promise.all([new Response(child.stdout).text(), child.exited]);
  return { text, code };
}
const kitty = { KITTY_WINDOW_ID: '1', KITTY_LISTEN_ON: 'unix:/tmp/lumek-test-sock' };

test('Claude context uses SessionStart envelope and the inline marker guidance', async () => {
  const { text, code } = await context(['--claude'], kitty);
  expect(code).toBe(0);
  const envelope = JSON.parse(text).hookSpecificOutput;
  expect(envelope.hookEventName).toBe('SessionStart');
  expect(envelope.additionalContext).toContain('lumek capture TARGET --json');
  expect(envelope.additionalContext).toContain('marker` on its own line');
  expect(envelope.additionalContext).toContain('lumek tool snapshot');
  expect(envelope.additionalContext).toContain('lumek overlay TARGET --json');
});

test('context --hook emits compact live card without duplicating AGENTS.md rules', async () => {
  const { mkdtempSync, writeFileSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const bin = mkdtempSync(path.join(tmpdir(), 'lumek-ctx-adb-'));
  try {
    writeFileSync(
      path.join(bin, 'adb'),
      "#!/bin/sh\nif [ \"$1\" = devices ]; then printf 'List of devices attached\\n172.17.183.47:5555\\tdevice\\n'; fi\n",
      { mode: 0o700 },
    );
    const env = { ...kitty, PATH: `${bin}${path.delimiter}${process.env.PATH ?? ''}` };

    const agy = await context(['--harness', 'agy', '--hook'], env);
    expect(agy.code).toBe(0);
    const agyText = JSON.parse(agy.text).injectSteps[0].systemMessage.systemMessage;
    expect(agyText).toContain('Lumek live:');
    expect(agyText).toContain('android: ready=[172.17.183.47:5555]');
    expect(agyText).toContain('skip emulator');
    expect(agyText).not.toContain('Lumek is a browser');
    expect(agyText.length).toBeLessThan(500);

    const codex = await context(['--harness', 'codex', '--hook'], env);
    expect(codex.code).toBe(0);
    const codexEnv = JSON.parse(codex.text).hookSpecificOutput;
    expect(codexEnv.hookEventName).toBe('SessionStart');
    expect(codexEnv.additionalContext).toContain('android: ready=[172.17.183.47:5555]');
    expect(codexEnv.additionalContext).not.toContain('Lumek is a browser');

    writeFileSync(
      path.join(bin, 'adb'),
      "#!/bin/sh\nif [ \"$1\" = devices ]; then printf 'List of devices attached\\nabc123\\tunauthorized\\noff1\\toffline\\n'; fi\n",
      { mode: 0o700 },
    );
    const unauth = await context(['--harness', 'agy', '--hook'], env);
    const unauthText = JSON.parse(unauth.text).injectSteps[0].systemMessage.systemMessage;
    expect(unauthText).toContain('android: unauthorized=[abc123]');
    expect(unauthText).toContain('android: offline=[off1]');
  } finally {
    rmSync(bin, { recursive: true, force: true });
  }
});

test('non-Claude harness context prioritizes split and shares the path', async () => {
  for (const harness of ['codex', 'opencode', 'generic']) {
    const { text } = await context(['--harness', harness], kitty);
    expect(text).toContain('lumek show TARGET --mode split --json');
    expect(text).toContain('lumek capture TARGET --json');
    expect(text).not.toContain('chat renders it inline');
  }
});

test('context works inside TUIOS without KITTY_WINDOW_ID', async () => {
  const { text, code } = await context(['--harness', 'agy', '--hook'], {
    TUIOS_SESSION: 'kitty-999',
    TUIOS_PANE_ID: 'pane-abc',
  });
  expect(code).toBe(0);
  const body = JSON.parse(text).injectSteps[0].systemMessage.systemMessage;
  expect(body).toContain('terminal: tuios session=kitty-999 pane=pane-abc');
  expect(body).toContain('tuios close-window -s kitty-999 ID');
});

test('context is empty outside Kitty', async () => {
  const { text, code } = await context(['--claude'], { KITTY_LISTEN_ON: kitty.KITTY_LISTEN_ON });
  expect(code).toBe(0);
  expect(text).toBe('');
  const json = await context(['--json'], { KITTY_LISTEN_ON: kitty.KITTY_LISTEN_ON });
  expect(json.code).toBe(0);
  expect(JSON.parse(json.text).guidance).toBe('');
});

test('visualization guide is available without an open viewer and errors on a missing bundle', async () => {
  const skill = path.resolve('skills/lumek/SKILL.md');
  const result = await context(['--visualize', '--json'], { LUMEK_SKILL_PATH: skill });
  expect(result.code).toBe(0);
  expect(JSON.parse(result.text).guidance).toContain('Create → show → inspect → revise');
  const missing = await context(['--visualize'], { LUMEK_SKILL_PATH: '/nonexistent/SKILL.md' });
  expect(missing.code).not.toBe(0);
  const setupMissing = await run(['setup', 'agents', '--claude', '--dry-run'], {
    ...hostIsolatedEnv(),
    HOME: '/nonexistent-lumek-home',
    LUMEK_LAUNCHER: '/fake/lumek',
    LUMEK_SKILL_PATH: '/nonexistent/SKILL.md',
  });
  expect(setupMissing.code).not.toBe(0);
  expect(setupMissing.stderr).toContain('Missing visualization asset: GUIDE.md');
});

test('context rejects an unknown harness', async () => {
  expect((await context(['--harness', 'nope'], kitty)).code).toBe(2);
});

test('status rejects extra arguments and unknown options', async () => {
  for (const args of [['bogus'], ['--bogus']]) {
    const result = await run(['status', ...args], { ...hostIsolatedEnv(), KITTY_WINDOW_ID: '' });
    expect(result.code).toBe(2);
    expect(result.stderr).toContain('Usage: lumek status [--json]');
    expect(result.stdout).toBe('');
  }
  const asJson = await run(['status', 'bogus', '--json'], { ...hostIsolatedEnv(), KITTY_WINDOW_ID: '' });
  expect(asJson.code).toBe(2);
  expect(JSON.parse(asJson.stdout).error).toContain('Usage: lumek status [--json]');
});

test('status --json prints the viewer state as before', async () => {
  const result = await run(['status', '--json'], { ...hostIsolatedEnv(), KITTY_WINDOW_ID: '' });
  expect(result.code).toBe(0);
  expect(JSON.parse(result.stdout)).toMatchObject({ viewer: false, viewers: [] });
});

test('status and tool do not treat --help after values or -- as help', async () => {
  const statusAfterArg = await run(['status', 'bogus', '--help'], {
    ...hostIsolatedEnv(),
    KITTY_WINDOW_ID: '',
  });
  expect(statusAfterArg.code).toBe(2);
  expect(statusAfterArg.stderr).toContain('Unexpected argument: bogus');

  const toolPaneVal = await run(['tool', '--pane', '--help'], {
    ...hostIsolatedEnv(),
    KITTY_WINDOW_ID: '',
  });
  expect(toolPaneVal.code).toBe(2);
  expect(toolPaneVal.stderr).toContain('Missing value for --pane');

  const toolAfterDash = await run(['tool', 'click', '--', '--help'], {
    ...hostIsolatedEnv(),
    KITTY_WINDOW_ID: '',
  });
  expect(toolAfterDash.code).toBe(2);
  expect(toolAfterDash.stderr).toContain('Unknown option: --');
});

test('show navigated receipt preserves non-numeric TUIOS pane IDs', async () => {
  const { mkdtempSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const net = await import('node:net');
  const dir = mkdtempSync(path.join(tmpdir(), 'lumek-cli-tuios-nav-'));
  const testSock = path.join(dir, 'nav.sock');
  const sourcePane = '7a43ee45-a646-4619-9a51-a57c9e96d9be';
  const viewerPane = '9b11ff22-1234-5678-9abc-def012345678';
  const server = net.createServer((sock) => {
    let buf = '';
    sock.on('data', (d) => {
      buf += d.toString();
      const lines = buf.split('\n');
      buf = lines.pop() || '';
      for (const line of lines) {
        if (!line.trim()) continue;
        const msg = JSON.parse(line);
        if (msg.type === 'viewer:navigate') {
          sock.write(
            JSON.stringify({
              type: 'viewer:navigate:response',
              requestId: msg.requestId,
              ok: true,
              data: { navigated: true, url: msg.target, kittyWindowId: viewerPane },
            }) + '\n',
          );
        }
      }
    });
  });
  await new Promise((resolve) => server.listen(testSock, () => resolve(undefined)));
  try {
    const child = Bun.spawn([process.execPath, entry, 'show', 'https://example.com', '--json'], {
      env: {
        ...hostIsolatedEnv(),
        TUIOS_SESSION: 's1',
        TUIOS_PANE_ID: sourcePane,
        LUMEK_LAUNCHER: '/fake/lumek',
        LUMEK_IPC_SOCKET: testSock,
      },
      stdout: 'pipe',
      stderr: 'pipe',
    });
    const [text, code] = await Promise.all([new Response(child.stdout).text(), child.exited]);
    expect(code).toBe(0);
    expect(JSON.parse(text)).toEqual({
      id: viewerPane,
      source: sourcePane,
      mode: 'split',
      readiness: 'navigated',
      url: 'https://example.com/',
    });
  } finally {
    server.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('capture preserves TUIOS_PANE_ID instead of overriding with outer Kitty discovery', async () => {
  const { mkdtempSync, writeFileSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const net = await import('node:net');
  const dir = mkdtempSync(path.join(tmpdir(), 'lumek-cli-tuios-capture-'));
  const testSock = path.join(dir, 'cap.sock');
  const preload = path.join(dir, 'mock-discovery.ts');
  writeFileSync(
    preload,
    `import { mock } from 'bun:test'; mock.module(${JSON.stringify(path.join(import.meta.dir, 'kittyDiscovery.ts'))}, () => ({ resolveKittyContext: async () => ({ sourceWindowId: 7, endpoint: 'unix:/test-socket' }) }));\n`,
  );
  const sourcePane = '7a43ee45-a646-4619-9a51-a57c9e96d9be';
  const viewerPane = '9b11ff22-1234-5678-9abc-def012345678';
  const pngBase64 =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  const seenSourceIds: unknown[] = [];
  const server = net.createServer((sock) => {
    let buf = '';
    sock.on('data', (d) => {
      buf += d.toString();
      const lines = buf.split('\n');
      buf = lines.pop() || '';
      for (const line of lines) {
        if (!line.trim()) continue;
        const msg = JSON.parse(line);
        seenSourceIds.push([msg.type, msg.sourceWindowId]);
        if (msg.type === 'viewer:status') {
          const viewers =
            msg.sourceWindowId === sourcePane
              ? [{ paneId: viewerPane, url: 'https://example.com/', loading: false, designMode: false }]
              : [];
          sock.write(
            JSON.stringify({
              type: 'viewer:status:response',
              requestId: msg.requestId,
              ok: true,
              data: { viewers },
            }) + '\n',
          );
        } else if (msg.type === 'capture:request') {
          sock.write(
            JSON.stringify({
              type: 'capture:request:response',
              requestId: msg.requestId,
              ok: msg.sourceWindowId === sourcePane,
              data: { base64: pngBase64, url: 'https://example.com/', paneId: viewerPane },
            }) + '\n',
          );
        }
      }
    });
  });
  await new Promise((resolve) => server.listen(testSock, () => resolve(undefined)));
  try {
    const child = Bun.spawn([process.execPath, '--preload', preload, entry, 'capture', '--json'], {
      env: {
        ...hostIsolatedEnv(),
        TUIOS_SESSION: 's1',
        TUIOS_PANE_ID: sourcePane,
        LUMEK_IPC_SOCKET: testSock,
        XDG_DATA_HOME: dir,
      },
      stdout: 'pipe',
      stderr: 'pipe',
    });
    const [stdout, stderr, code] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
      child.exited,
    ]);
    expect({ code, stderr }).toEqual({ code: 0, stderr: '' });
    expect(JSON.parse(stdout).captureOrigin).toEqual({ kind: 'live-viewer', paneId: viewerPane });
    expect(seenSourceIds).toEqual([
      ['viewer:status', sourcePane],
      ['capture:request', sourcePane],
    ]);
  } finally {
    server.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('show video rejects unsupported layout flags instead of dropping them', async () => {
  const { mkdtempSync, writeFileSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const dir = mkdtempSync(path.join(tmpdir(), 'lumek-cli-video-flags-'));
  const source = path.join(dir, 'clip.mp4');
  writeFileSync(source, 'fixture');
  try {
    for (const extra of [
      ['--text', 'hi', '--columns', '40:40'],
      ['--text', 'hi', '--layout', 'media-left'],
      ['--width', '40'],
      ['--height', '20'],
    ]) {
      const res = await run(['show', source, ...extra, '--json']);
      expect(res.code).toBe(2);
      expect(JSON.parse(res.stdout).error).toContain('do not apply to a video overlay');
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('video --mode overlay resolves Kitty context when KITTY_WINDOW_ID is unset', async () => {
  const { mkdtempSync, writeFileSync, chmodSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const dir = mkdtempSync(path.join(tmpdir(), 'lumek-cli-video-ctx-'));
  const source = path.join(dir, 'clip.mp4');
  writeFileSync(source, 'fixture');
  const preload = path.join(dir, 'mock-discovery.ts');
  writeFileSync(
    preload,
    `import { mock } from 'bun:test'; mock.module(${JSON.stringify(path.join(import.meta.dir, 'kittyDiscovery.ts'))}, () => ({ resolveKittyContext: async () => ({ sourceWindowId: 7, endpoint: 'unix:/test-socket' }) }));\n`,
  );
  const binary = path.join(dir, 'kitten');
  writeFileSync(
    binary,
    `#!/usr/bin/env node\nconst args=process.argv.slice(2); if(args.includes('ls')) console.log(JSON.stringify([{tabs:[{windows:[{id:7,columns:120},{id:8,foreground_processes:[{cmdline:['/x/lumek','show']}]}]}]}])); else if(args.includes('launch')) console.log('8'); else process.exit(0);\n`,
  );
  chmodSync(binary, 0o755);
  try {
    const env = hostIsolatedEnv();
    delete env.KITTY_WINDOW_ID;
    const child = Bun.spawn(
      [process.execPath, '--preload', preload, entry, 'video', source, '--mode', 'overlay', '--json'],
      {
        env: {
          ...env,
          PATH: dir + path.delimiter + process.env.PATH,
          KITTY_LISTEN_ON: 'unix:/test-socket',
          LUMEK_LAUNCHER: '/fake/lumek',
          LUMEK_IPC_SOCKET: path.join(dir, 'missing.sock'),
          XDG_DATA_HOME: dir,
        },
        stdout: 'pipe',
        stderr: 'pipe',
      },
    );
    const [text, code] = await Promise.all([new Response(child.stdout).text(), child.exited]);
    expect(code).toBe(0);
    expect(JSON.parse(text)).toMatchObject({ action: 'opened', source: 7, id: 8 });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('runtime failures exit 1, not 2', async () => {
  const result = await run(['snapshot', 'page.html', '--out', 'shot.png', '--json'], {
    ...hostIsolatedEnv(),
    LUMEK_CAPTURE_ENTRY: '',
  });
  expect(result.code).toBe(1);
  expect(JSON.parse(result.stdout).error).toContain('Snapshot entry is missing');
});

test('a target that is not a usable file is misuse', async () => {
  const result = await run(['show', './no-such-file.png', '--json'], {
    ...hostIsolatedEnv(),
    KITTY_WINDOW_ID: '',
  });
  expect(result.code).toBe(2);
  expect(JSON.parse(result.stdout).error).toContain('does not exist');
});

test('forward misuse is usage error; missing consent terminal is a runtime failure', async () => {
  const target = 'http://127.0.0.1:5599/';
  const nonLoopback = await run(['show', 'http://example.com:5599/', '--host', 'somehost', '--forward', '5599']);
  expect(nonLoopback.code).toBe(2);
  expect(nonLoopback.stderr).toContain('--forward requires localhost or 127.0.0.1');
  const mismatch = await run(['show', 'http://127.0.0.1:1234/', '--host', 'somehost', '--forward', '5599']);
  expect(mismatch.code).toBe(2);
  expect(mismatch.stderr).toContain('does not match the URL port');
  const nonTty = await run(['show', target, '--host', 'somehost', '--forward', '5599']);
  expect(nonTty.code).toBe(1);
  expect(nonTty.stderr).toContain('interactive terminal');
});

test('source presentation resolves local targets in the caller directory', async () => {
  const { mkdtempSync, writeFileSync, chmodSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const dir = mkdtempSync(path.join(tmpdir(), 'lumek-source-cwd-'));
  try {
    writeFileSync(path.join(dir, 'page.html'), '<p>hello</p>');
    const binary = path.join(dir, 'kitten');
    writeFileSync(
      binary,
      `#!/usr/bin/env node\nconst args=process.argv.slice(2);if(args.includes('ls'))console.log(JSON.stringify([{tabs:[{layout:'splits',windows:[{id:7}]}]}]));else console.log('8');\n`,
    );
    chmodSync(binary, 0o755);
    const child = Bun.spawn(
      [
        process.execPath,
        path.join(import.meta.dir, '../runner/index.ts'),
        'show',
        'page.html',
        '--json',
      ],
      {
        env: {
          ...hostIsolatedEnv(),
          LUMEK_CALLER_CWD: dir,
          PATH: dir + path.delimiter + process.env.PATH,
          KITTY_WINDOW_ID: '7',
          KITTY_LISTEN_ON: 'unix:/fake',
          LUMEK_IPC_SOCKET: path.join(dir, 'test.sock'),
        },
        stdout: 'pipe',
        stderr: 'pipe',
      },
    );
    const [text, code] = await Promise.all([new Response(child.stdout).text(), child.exited]);
    expect(code).toBe(0);
    expect(JSON.parse(text).id).toBe(8);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('show split converts a local video to an escaped page and launches it', async () => {
  const { mkdtempSync, writeFileSync, readFileSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const dir = mkdtempSync(path.join(tmpdir(), 'lumek-cli-video-split-'));
  const source = path.join(dir, 'clip.mp4');
  const logFile = path.join(dir, 'kitten.log');
  writeFileSync(source, 'fixture');
  createFakeKittenHarness(dir, logFile);
  try {
    const result = await run(['show', source, '--mode', 'split', '--text', '<script>alert("x")</script>', '--json'], {
      ...hostIsolatedEnv(), PATH: dir + path.delimiter + process.env.PATH,
      KITTY_WINDOW_ID: '7', KITTY_LISTEN_ON: 'unix:/test-socket', LUMEK_LAUNCHER: '/fake/lumek',
      LUMEK_IPC_SOCKET: path.join(dir, 'missing.sock'), XDG_DATA_HOME: dir,
    });
    expect(result.code).toBe(0);
    const receipt = JSON.parse(result.stdout);
    expect(receipt).toMatchObject({ id: 88, source: 7, mode: 'split', readiness: 'launched' });
    const launch = getKittenLaunches(logFile).join(' ');
    const target = launch.match(/file:\/\/[^" ]+\.html/);
    expect(target).not.toBeNull();
    const htmlPath = decodeURIComponent(new URL(target?.[0] ?? '').pathname);
    const html = readFileSync(htmlPath, 'utf8');
    expect(html).toContain('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;');
    expect(html).not.toContain('<script>alert("x")</script>');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('source shell preserves caller cwd through Nix re-execution', async () => {
  const { mkdtempSync, realpathSync, writeFileSync, chmodSync, rmSync, readFileSync, readdirSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const dir = realpathSync(mkdtempSync(path.join(tmpdir(), 'lumek-reexec-')));
  try {
    const fakeNix = path.join(dir, 'nix-shell');
    writeFileSync(fakeNix, '#!/usr/bin/env bash\nexport IN_NIX_SHELL=1\nexec bash -c "$3"\n');
    chmodSync(fakeNix, 0o755);
    const fakeBun = path.join(dir, 'bun');
    writeFileSync(fakeBun, '#!/usr/bin/env bash\nprintf "%s\\n" "$LUMEK_CALLER_CWD"\n');
    chmodSync(fakeBun, 0o755);
    // No usable `nix`: the launcher falls back to entering nix-shell.
    const fakeNixCli = path.join(dir, 'nix');
    writeFileSync(fakeNixCli, '#!/usr/bin/env bash\nexit 1\n');
    chmodSync(fakeNixCli, 0o755);
    const env = { ...hostIsolatedEnv(), PATH: dir + path.delimiter + process.env.PATH, XDG_CACHE_HOME: path.join(dir, 'cache') };
    delete env.IN_NIX_SHELL;
    delete env.LUMEK_CALLER_CWD;
    const run = async () => {
      const child = Bun.spawn(['bash', path.join(import.meta.dir, '../../lumek'), 'capabilities'], {
        cwd: dir,
        env,
        stdout: 'pipe',
        stderr: 'pipe',
      });
      const [text, code] = await Promise.all([new Response(child.stdout).text(), child.exited]);
      expect(code).toBe(0);
      return text.trim();
    };
    expect(await run()).toBe(dir);

    // A saved environment is reused, and its build directory is removed.
    const calls = path.join(dir, 'calls');
    writeFileSync(
      fakeNixCli,
      `#!/usr/bin/env bash\necho >> ${calls}\nprintf '%s\\n' 'IN_NIX_SHELL=impure; export IN_NIX_SHELL' 'export NIX_BUILD_TOP="$(mktemp -d ${dir}/build.XXXXXX)"'\n`,
    );
    writeFileSync(fakeBun, '#!/usr/bin/env bash\nprintf "%s %s\\n" "$LUMEK_CALLER_CWD" "$NIX_BUILD_TOP"\n');
    expect(await run()).toBe(dir);
    expect(await run()).toBe(dir);
    expect(readFileSync(calls, 'utf8')).toBe('\n');
    expect(readdirSync(dir).filter((name) => name.startsWith('build.'))).toEqual([]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('overlay command fails gracefully without KITTY_WINDOW_ID and supports status query', async () => {
  const { mkdtempSync, writeFileSync, chmodSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const dir = mkdtempSync(path.join(tmpdir(), 'lumek-cli-overlay-'));
  const preload = path.join(dir, 'mock-discovery.ts');
  writeFileSync(preload, `import { mock } from 'bun:test'; mock.module(${JSON.stringify(path.join(import.meta.dir, 'kittyDiscovery.ts'))}, () => ({ resolveKittyContext: async () => null }));\n`);
  const envNoKitty = hostIsolatedEnv();
  delete envNoKitty.KITTY_WINDOW_ID;
  const childBad = Bun.spawn([process.execPath, '--preload', preload, entry, 'overlay', 'status', '--json'], {
    env: envNoKitty,
    stdout: 'pipe',
    stderr: 'pipe',
  });
  const [badText, badCode] = await Promise.all([
    new Response(childBad.stdout).text(),
    childBad.exited,
  ]);
  // No Kitty window is an environment failure, not argument misuse.
  expect(badCode).toBe(1);
  expect(JSON.parse(badText).error).toContain('KITTY_WINDOW_ID');

  try {
    const binary = path.join(dir, 'kitten');
    writeFileSync(
      binary,
      `#!/usr/bin/env node\nconst args=process.argv.slice(2); if(args.includes('ls')) console.log(JSON.stringify([{tabs:[{windows:[{id:7}]}]}])); else process.exit(1);\n`,
    );
    chmodSync(binary, 0o755);
    const child = Bun.spawn([process.execPath, '--preload', preload, entry, 'overlay', 'status', '--json'], {
      env: {
        ...hostIsolatedEnv(),
        PATH: dir + path.delimiter + process.env.PATH,
        KITTY_WINDOW_ID: '7',
        KITTY_LISTEN_ON: 'unix:/test-socket',
        LUMEK_LAUNCHER: '/fake/lumek',
        LUMEK_IPC_SOCKET: path.join(dir, 'test.sock'),
        XDG_DATA_HOME: dir,
      },
      stdout: 'pipe',
      stderr: 'pipe',
    });
    const [text, stderr, code] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
      child.exited,
    ]);
    expect(code).toBe(0);
    expect(stderr).toBe('');
    expect(JSON.parse(text)).toMatchObject({ action: 'status', open: false, source: 7 });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('capture command validates region format', async () => {
  const bad = await run(['capture', '--region=invalid', '--json']);
  expect(bad.code).toBe(2);
  expect(JSON.parse(bad.stdout).error).toContain('--region must be formatted as X,Y,WIDTH,HEIGHT');
});

test('capture --region rejects empty parts instead of reading them as zero', async () => {
  const bad = await run(['capture', '--region=,,,', '--json']);
  expect(bad.code).toBe(2);
});

test('show --mode overlay routes through toggleOverlay and records session state', async () => {
  const { mkdtempSync, writeFileSync, chmodSync, rmSync, existsSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const dir = mkdtempSync(path.join(tmpdir(), 'lumek-cli-overlay-'));
  try {
    const preload = path.join(dir, 'mock-discovery.ts');
    writeFileSync(preload, `import { mock } from 'bun:test'; mock.module(${JSON.stringify(path.join(import.meta.dir, 'kittyDiscovery.ts'))}, () => ({ resolveKittyContext: async () => ({ sourceWindowId: 7, endpoint: 'unix:/test-socket' }) }));\n`);
    const binary = path.join(dir, 'kitten');
    writeFileSync(
      binary,
      `#!/usr/bin/env node\nconst args=process.argv.slice(2); if(args.includes('ls')) console.log(JSON.stringify([{tabs:[{windows:[{id:7,columns:120},{id:8,foreground_processes:[{cmdline:['/x/lumek','show']}]}]}]}])); else if(args.includes('launch')) console.log('8'); else process.exit(0);\n`,
    );
    chmodSync(binary, 0o755);
    const run = async () => {
      const child = Bun.spawn(
        [process.execPath, '--preload', preload, entry, 'show', 'https://example.com', '--mode', 'overlay', '--json'],
        {
          env: {
            ...hostIsolatedEnv(),
            PATH: dir + path.delimiter + process.env.PATH,
            KITTY_WINDOW_ID: '7',
            KITTY_LISTEN_ON: 'unix:/test-socket',
            LUMEK_LAUNCHER: '/fake/lumek',
        LUMEK_IPC_SOCKET: path.join(dir, 'test.sock'),
            XDG_DATA_HOME: dir,
          },
          stdout: 'pipe',
          stderr: 'pipe',
        },
      );
      const text = await new Response(child.stdout).text();
      await child.exited;
      return JSON.parse(text);
    };
    expect(await run()).toMatchObject({ action: 'opened', id: 8, viewerRunning: true });
    expect(await run()).toMatchObject({ action: 'already-open', id: 8 });
    expect(existsSync(dir)).toBe(true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('unified setup prints a readable dry run and preserves JSON output', async () => {
  const { mkdtempSync, mkdirSync, rmSync, readdirSync, realpathSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  // Kitty setup refuses symlinked parents, and macOS temp dirs sit under the /var symlink.
  const dir = realpathSync(mkdtempSync(path.join(tmpdir(), 'lumek-setup-summary-')));
  try {
    mkdirSync(path.join(dir, '.codex'));
    mkdirSync(path.join(dir, '.config', 'opencode'), { recursive: true });
    const env = {
      HOME: dir,
      PATH: dir,
      CODEX_HOME: path.join(dir, '.codex'),
      XDG_CONFIG_HOME: path.join(dir, '.config'),
      LUMEK_LAUNCHER: process.execPath,
      LUMEK_KITTEN_PATH: path.join(import.meta.dir, '../../kittens/lumek.py'),
      LUMEK_IPC_SOCKET: path.join(dir, 'test.sock'),
      LUMEK_SKILL_PATH: path.join(import.meta.dir, '../../skills/lumek/SKILL.md'),
    };
    for (const json of [false, true]) {
      const child = Bun.spawn(
        [process.execPath, entry, 'setup', '--dry-run', '--yes', ...(json ? ['--json'] : [])],
        {
          env,
          stdout: 'pipe',
          stderr: 'pipe',
        },
      );
      const [text, stderr, code] = await Promise.all([
        new Response(child.stdout).text(),
        new Response(child.stderr).text(),
        child.exited,
      ]);
      expect(code).toBe(0);
      expect(stderr).toBe('');
      if (json) {
        expect(JSON.parse(text)).toMatchObject({ dryRun: true, selected: ['codex', 'opencode'] });
      } else {
        expect(text).toContain('Dry run. No changes made.');
        expect(text).toContain('Codex: instructions would install');
        expect(text).toContain('<!-- lumek:begin');
        expect(text.startsWith('{')).toBe(false);
      }
    }
    expect(readdirSync(path.join(dir, '.codex'))).toEqual([]);
    expect(readdirSync(path.join(dir, '.config', 'opencode'))).toEqual([]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
