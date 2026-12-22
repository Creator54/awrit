import { launchArgumentError } from '../args';
import { normalizePaneLaunch } from '../browserOwner/options';
import { ownerBuildIdentity } from '../browserOwner/build';
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import { spawn } from 'node:child_process';
import {
  listenForInput,
  termEnableFeatures,
  termDisableFeatures,
  getWindowSize,
  type SupportedFeatures,
} from 'awrit-native-rs';
import { ownerSocketPath } from '../browserOwner/discovery';
import { FrameDecoder, encodeFrame } from '../browserOwner/protocol';
import { defaultOutput } from '../tty/output';
import { defaultGraphics } from '../tty/kittyGraphics';

// Dedicated testable entry; normal launcher is not switched until compatibility tests pass.
// Last lines this launch wrote to owner.log, so a startup failure (e.g. a Chromium sandbox
// error) is shown to the user instead of only a file path.
function logTail(file: string, from: number): string {
  try {
    const lines = fs.readFileSync(file).subarray(from).toString('utf8').trim().split('\n').slice(-5);
    return lines[0] ? `:\n${lines.join('\n')}` : '';
  } catch {
    return '';
  }
}

async function main(retried = false) {
  const argumentError = launchArgumentError(process.argv.slice(2));
  if (argumentError) {
    console.error(argumentError);
    process.exitCode = 2;
    return;
  }
  if (!process.stdin.isTTY || !process.stdout.isTTY || process.env.TERM === 'dumb') {
    // An agent shell has no terminal: open the viewer beside the caller's own Kitty window,
    // not whichever window has focus.
    const launcher = process.env.AWRIT_LAUNCHER;
    if (launcher) {
      const pendingLaunch = normalizePaneLaunch(
        process.argv.slice(2),
        process.env.AWRIT_CALLER_CWD ?? process.cwd(),
      );
      let aspectRatio: number | undefined;
      if (pendingLaunch.android) {
        aspectRatio = 1080 / 2400;
        try {
          const { loadRegistry } = await import('../adb/registry');
          const target = pendingLaunch.android.target;
          const devices = loadRegistry().devices;
          const profile = target
            ? (devices[target] ??
              Object.values(devices).find(
                (dev) => dev.serial === target || dev.name === target,
              ))
            : undefined;
          if (profile?.resolution && profile.resolution.width > 0 && profile.resolution.height > 0) {
            aspectRatio = profile.resolution.width / profile.resolution.height;
          }
        } catch {}
      }
      const { launchTuiosSplit, tuiosPaneContext } = await import('../presentation/tuios');
      const tuios = tuiosPaneContext();
      if (tuios) {
        const ratio =
          aspectRatio !== undefined ? Math.max(20, Math.min(45, Math.round(aspectRatio * 62))) : 50;
        const receipt = await launchTuiosSplit({
          context: tuios,
          ratio,
          launchSpec: { binary: launcher, argv: process.argv.slice(2) },
        });
        process.stdout.write(`${JSON.stringify(receipt)}\n`);
        return;
      }
      let sourceWindowId: number | string | undefined = process.env.KITTY_WINDOW_ID;
      let endpoint: string | undefined = process.env.KITTY_LISTEN_ON;
      if (!sourceWindowId || !endpoint) {
        const { resolveKittyContext, correlateWindowIdFromLs, getProcessAncestors } = await import(
          '../presentation/kittyDiscovery'
        );
        const ctx = await resolveKittyContext({ timeoutMs: 40 });
        endpoint ??= ctx?.endpoint;
        sourceWindowId ??= ctx?.sourceWindowId;
        if (endpoint && !sourceWindowId) {
          const { queryKittyWindows } = await import('../presentation/kitty');
          const osWindows = await queryKittyWindows({ endpoint }).catch(() => []);
          sourceWindowId =
            correlateWindowIdFromLs(osWindows, getProcessAncestors(), undefined) ?? undefined;
        }
      }
      if (sourceWindowId && endpoint) {
        const { launchKitty } = await import('../presentation/kitty');
        const receipt = await launchKitty({
          sourceWindowId,
          endpoint,
          mode: 'split',
          ...(aspectRatio !== undefined ? { aspectRatio } : {}),
          launchSpec: { binary: launcher, argv: process.argv.slice(2) },
        });
        process.stdout.write(`${JSON.stringify(receipt)}\n`);
        return;
      }
    }
    console.error('Awrit browser panes require an interactive terminal.');
    process.exitCode = 1;
    return;
  }
  const launch = normalizePaneLaunch(
    process.argv.slice(2),
    process.env.AWRIT_CALLER_CWD ?? process.cwd(),
  );
  const socketPath = ownerSocketPath();
  const entry =
    process.env.AWRIT_OWNER_ENTRY ??
    path.resolve(path.dirname(process.argv[1]), '../browserOwner/main.js');
  const build = ownerBuildIdentity(entry);
  let socket: net.Socket | undefined;
  let features: SupportedFeatures | undefined;
  let stop: (() => void) | undefined;
  let closed = false;
  let terminalStarted = false;
  const cleanup = () => {
    if (closed) return;
    closed = true;
    stop?.();
    if (features) {
      defaultGraphics.clearPlacements();
      termDisableFeatures(features);
    }
    if (terminalStarted) defaultOutput.cleanup();
    socket?.destroy();
  };
  process.on('SIGTERM', cleanup);
  process.on('SIGINT', cleanup);
  try {
    const connect = () =>
      new Promise<net.Socket>((resolve, reject) => {
        const candidate = net.createConnection(socketPath);
        candidate.once('error', reject);
        candidate.once('connect', () => {
          candidate.removeListener('error', reject);
          resolve(candidate);
        });
      });
    try {
      socket = await connect();
    } catch {
      const electron = process.env.AWRIT_ELECTRON;
      if (!electron) throw new Error('AWRIT_ELECTRON is required for the terminal client');
      const log = path.join(path.dirname(socketPath), 'owner.log');
      let logStart = 0;
      let spawnError: Error | undefined;
      let earlyExit: string | undefined;
      let lostLock = false;
      let startedAt = 0;
      if (typeof process.geteuid === 'function' && process.geteuid() === 0) {
        throw new Error(
          'Cannot start Awrit browser owner as root (UID 0); Electron requires a non-root user. Run Awrit from a normal user shell (or outside a --map-root-user namespace).',
        );
      }
      const startOwner = () => {
        startedAt = Date.now();
        const fd = fs.openSync(log, 'a', 0o600);
        logStart = fs.fstatSync(fd).size;
        lostLock = false;
        // Ozone must be selected before Electron starts; changing it in JS mixes native surfaces.
        const graphicsArgs = process.platform === 'linux' && process.env.DISPLAY ? ['--ozone-platform=x11'] : [];
        const child = spawn(electron, [entry, ...graphicsArgs, `--debug-port=${launch.debugPort}`, '--high-dpi-support=1'], {
          detached: true,
          stdio: ['ignore', fd, fd],
        });
        child.once('exit', (code, signal) => {
          // Code 1 is the loser of the single-instance lock race.
          if (code === 1) lostLock = true;
          else if (signal || (code !== null && code !== 0)) {
            earlyExit = signal ? `signal ${signal}` : `code ${code}`;
          }
        });
        child.on('error', (error) => {
          spawnError = error;
        });
        child.unref();
        fs.closeSync(fd);
      };
      startOwner();
      const deadline = Date.now() + 10000;
      let pollMs = 5;
      while (!socket && Date.now() < deadline) {
        if (closed) return;
        if (spawnError) throw spawnError;
        // A retiring owner can still hold the lock without serving; start again once it lets go.
        if (lostLock && Date.now() - startedAt > 500) startOwner();
        await new Promise((resolve) => setTimeout(resolve, pollMs));
        pollMs = Math.min(40, pollMs + 5);
        try {
          socket = await connect();
        } catch {
          if (earlyExit) {
            throw new Error(`Awrit browser owner exited with ${earlyExit}; see ${log}${logTail(log, logStart)}`);
          }
          /* Lock winner may still be starting. */
        }
      }
      if (!socket)
        throw new Error('Awrit browser owner did not become ready; close incompatible old viewers');
    }
    if (closed) {
      socket.destroy();
      return;
    }
    const connection = socket;
    const send = (value: unknown) => {
      if (closed) return;
      if (connection.writableLength > 1024 * 1024) {
        cleanup();
        return;
      }
      connection.write(encodeFrame('control', Buffer.from(JSON.stringify(value))));
    };
    terminalStarted = true;
    defaultOutput.setup();
    features = termEnableFeatures();
    if (!features.keyboard || !features.images)
      throw new Error(
        'This terminal lacks Kitty keyboard and graphics support. Run awrit in Kitty.',
      );
    const size = getWindowSize();
    let sourceWindowId = launch.sourceWindowId ?? process.env.AWRIT_SOURCE_WINDOW_ID;
    if (!sourceWindowId && process.env.KITTY_WINDOW_ID) {
      try {
        const { findKittyNeighborWindowId } = await import('../presentation/kittyDiscovery');
        sourceWindowId = await findKittyNeighborWindowId(process.env.KITTY_WINDOW_ID);
      } catch {}
    }
    send({
      type: 'attach',
      terminalScheme: process.env.AWRIT_TERMINAL_SCHEME === 'light' ? 'light' : 'dark',
      ...(process.env.AWRIT_TERMINAL_BACKGROUND && /^#[0-9a-f]{6}$/.test(process.env.AWRIT_TERMINAL_BACKGROUND)
        ? { terminalBackground: process.env.AWRIT_TERMINAL_BACKGROUND }
        : {}),
      version: 1,
      build,
      debugPort: launch.debugPort,
      ...(sourceWindowId ? { sourceWindowId } : {}),
      ...(process.env.KITTY_WINDOW_ID ? { kittyWindowId: process.env.KITTY_WINDOW_ID } : {}),
      url: launch.url ?? '',
      settings: launch.settings,
      ...(launch.android ? { android: launch.android } : {}),
      ...(launch.companion ? { companion: launch.companion } : {}),
      ...(process.env.AWRIT_PROFILE
        ? {
            profile: path.resolve(
              process.env.AWRIT_CALLER_CWD ?? process.cwd(),
              process.env.AWRIT_PROFILE,
            ),
          }
        : {}),
      size,
      features,
    });
    const decoder = new FrameDecoder();
    connection.on('data', (chunk) => {
      try {
        for (const frame of decoder.push(chunk)) {
          if (frame.kind === 'control') {
            const control: unknown = JSON.parse(frame.payload.toString());
            if (!control || typeof control !== 'object' || !('type' in control))
              throw new Error('Invalid owner response');
            if (control.type === 'error') {
              cleanup();
              // An idle owner from an older build retires instead of serving; start the current one.
              if ('retry' in control && control.retry === true && !retried) {
                void main(true);
                return;
              }
              process.exitCode = 1;
              console.error(
                'message' in control && typeof control.message === 'string'
                  ? control.message
                  : 'Owner rejected attach',
              );
              return;
            }
            if (control.type !== 'attached' || !('build' in control) || control.build !== build)
              throw new Error('Incompatible Awrit owner');
          }
          if (frame.kind === 'output' && !process.stdout.write(frame.payload)) {
            connection.pause();
            process.stdout.once('drain', () => connection.resume());
          }
        }
      } catch (error) {
        process.exitCode = 1;
        cleanup();
        console.error(error instanceof Error ? error.message : String(error));
      }
    });
    connection.on('error', (error) => {
      process.exitCode = 1;
      cleanup();
      console.error(error.message);
    });
    connection.on('close', cleanup);
    stop = listenForInput((event) => {
      if (event.eventType === 'resize') send({ type: 'resize', size: getWindowSize() });
      else send({ type: 'input', event });
    }, 10);
    process.on('SIGWINCH', () => send({ type: 'resize', size: getWindowSize() }));
  } catch (error) {
    cleanup();
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
void main();
