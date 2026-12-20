import { execFile } from 'node:child_process';

export interface TuiosPaneContext {
  session: string;
  paneId: string;
}

export interface TuiosSplitReceipt {
  backend: 'tuios';
  id: string;
  session: string;
  mode: 'split';
  readiness: 'launched';
}

export interface LaunchTuiosSplitOptions {
  context: TuiosPaneContext;
  launchSpec: { binary: string; argv: string[] };
  ratio?: number;
  execFn?: typeof execFile;
}

export function tuiosPaneContext(env: NodeJS.ProcessEnv = process.env): TuiosPaneContext | null {
  const session = env.TUIOS_SESSION?.trim();
  const paneId = env.TUIOS_PANE_ID?.trim();
  if (!session || !paneId) return null;
  return { session, paneId };
}

export function launchTuiosSplit(options: LaunchTuiosSplitOptions): Promise<TuiosSplitReceipt> {
  const { context, launchSpec, ratio = 50, execFn = execFile } = options;
  const clampedRatio = Math.max(15, Math.min(85, Math.round(ratio)));
  const launchArgv = launchSpec.argv.some((a) => a.startsWith('--source-window-id'))
    ? launchSpec.argv
    : [...launchSpec.argv, `--source-window-id=${context.paneId}`];
  const args = [
    'split-window',
    'right',
    '-s',
    context.session,
    '-w',
    context.paneId,
    '--no-focus',
    '--ratio',
    String(clampedRatio),
    '--json',
    '--',
    launchSpec.binary,
    ...launchArgv,
  ];
  return new Promise((resolve, reject) => {
    execFn('tuios', args, { timeout: 5000 }, (error, stdout, stderr) => {
      if (error) {
        reject(new Error(`tuios split-window failed: ${String(stderr || error.message).trim()}`));
        return;
      }
      try {
        const parsed = JSON.parse(String(stdout)) as {
          success?: boolean;
          window_id?: string;
          error?: string;
        };
        if (!parsed.success || !parsed.window_id) {
          reject(new Error(parsed.error || 'tuios split-window did not return window_id'));
          return;
        }
        resolve({
          backend: 'tuios',
          id: parsed.window_id,
          session: context.session,
          mode: 'split',
          readiness: 'launched',
        });
      } catch (parseErr) {
        reject(new Error(`Invalid tuios split-window response: ${String(parseErr)}`));
      }
    });
  });
}
