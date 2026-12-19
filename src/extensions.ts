import type { ElectronChromeExtensions } from 'electron-chrome-extensions';
import path from 'node:path';
import { sessionPromise } from './session';

const CHROME_WEB_STORE_EXTENSIONS: string[] = [
  // uBlock Origin Lite
  // 'ddkjiahejlhfcafbddmgiahcphecmpfh',
];

const hasExtensions = CHROME_WEB_STORE_EXTENSIONS.length > 0;

// Only load and initialize the extensions system if there are actually extensions to load.
// ElectronChromeExtensions spins up additional IPC handlers and intercepts web requests,
// so skipping it when unused saves memory and startup time.
export const extensionsPromise: Promise<ElectronChromeExtensions | null> = hasExtensions
  ? Promise.all([sessionPromise, import('electron-chrome-extensions')]).then(
      ([session, { ElectronChromeExtensions: Extensions }]) =>
        new Extensions({
          session,
          modulePath: path.join(__dirname, '../node_modules/electron-chrome-extensions'),
        }),
    )
  : Promise.resolve(null);

export const installedExtensionsPromise: Promise<PromiseSettledResult<any>[]> = hasExtensions
  ? Promise.all([sessionPromise, import('electron-chrome-web-store')]).then(
      ([session, { installExtension }]) =>
        Promise.allSettled(
          CHROME_WEB_STORE_EXTENSIONS.map((id) => installExtension(id, { session })),
        ),
    )
  : Promise.resolve([]);
