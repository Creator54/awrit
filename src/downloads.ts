import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { DownloadItem, Session } from 'electron';
import { console_ } from './console';

export type DownloadState = 'progressing' | 'completed' | 'cancelled' | 'interrupted';

export interface DownloadEntry {
  id: string;
  filename: string;
  url: string;
  totalBytes: number;
  receivedBytes: number;
  state: DownloadState;
  startedAt: number;
  completedAt?: number;
}

interface StoredDownload extends DownloadEntry {
  savePath: string;
  downloadsDir: string;
}

const MAX_DOWNLOAD_HISTORY = 100;
const PROGRESS_NOTIFY_MS = 150;
const MAX_DOWNLOAD_URL_LENGTH = 512;

export function sanitizeDownloadUrl(rawUrl: string): string {
  if (/^data:/i.test(rawUrl)) return 'data:...';
  return rawUrl.length > MAX_DOWNLOAD_URL_LENGTH
    ? `${rawUrl.slice(0, MAX_DOWNLOAD_URL_LENGTH)}…`
    : rawUrl;
}

function isContainedRegularFile(targetPath: string, rootDir: string): boolean {
  try {
    const stat = fs.lstatSync(targetPath);
    if (!stat.isFile() || stat.isSymbolicLink()) return false;
    const realRoot = fs.realpathSync(rootDir);
    const realTarget = fs.realpathSync(targetPath);
    const rel = path.relative(realRoot, realTarget);
    return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
  } catch {
    return false;
  }
}

export function createDownloadStore() {
  const entries: StoredDownload[] = [];
  const activeItems = new Map<string, DownloadItem>();
  const listeners = new Set<(list: DownloadEntry[]) => void>();
  let lastNotifyAt = 0;

  const snapshot = (): DownloadEntry[] =>
    entries.map(({ savePath: _sp, downloadsDir: _dd, ...publicEntry }) => ({ ...publicEntry }));

  const trim = () => {
    for (let i = entries.length - 1; entries.length > MAX_DOWNLOAD_HISTORY && i >= 0; i--) {
      if (entries[i].state !== 'progressing') entries.splice(i, 1);
    }
  };

  const notify = (force = false) => {
    const now = Date.now();
    if (!force && now - lastNotifyAt < PROGRESS_NOTIFY_MS) return;
    lastNotifyAt = now;
    const current = snapshot();
    for (const listener of listeners) {
      try {
        listener(current);
      } catch {
        // One dead toolbar must not break download tracking.
      }
    }
  };

  return {
    add(entry: StoredDownload, item?: DownloadItem): void {
      entries.unshift(entry);
      trim();
      if (item) activeItems.set(entry.id, item);
      notify(true);
    },
    update(id: string, patch: { totalBytes: number; receivedBytes: number; state: DownloadState }): void {
      const entry = entries.find((item) => item.id === id);
      if (!entry) return;
      const stateChanged = entry.state !== patch.state;
      entry.totalBytes = patch.totalBytes;
      entry.receivedBytes = patch.receivedBytes;
      entry.state = patch.state;
      notify(stateChanged);
    },
    finish(id: string, state: DownloadState, totalBytes: number, receivedBytes: number): void {
      activeItems.delete(id);
      const entry = entries.find((item) => item.id === id);
      if (!entry) return;
      entry.totalBytes = totalBytes;
      entry.receivedBytes = receivedBytes;
      entry.state = state;
      entry.completedAt = Date.now();
      trim();
      notify(true);
    },
    list: snapshot,
    subscribe(listener: (list: DownloadEntry[]) => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    cancel(id: string): boolean {
      const item = activeItems.get(id);
      if (!item) return false;
      item.cancel();
      return true;
    },
    /** Returns the saved path only for a completed regular file inside its download folder. */
    getCompletedPath(id: string): string | undefined {
      const entry = entries.find((item) => item.id === id);
      if (!entry || entry.state !== 'completed' || !entry.savePath) return undefined;
      return isContainedRegularFile(entry.savePath, entry.downloadsDir) ? entry.savePath : undefined;
    },
    clearCompleted(): DownloadEntry[] {
      for (let i = entries.length - 1; i >= 0; i--) {
        if (entries[i].state !== 'progressing') entries.splice(i, 1);
      }
      notify(true);
      return snapshot();
    },
  };
}

export type DownloadStore = ReturnType<typeof createDownloadStore>;
const stores = new WeakMap<Session, DownloadStore>();

export function getDownloadStore(session: Session): DownloadStore {
  let store = stores.get(session);
  if (!store) {
    store = createDownloadStore();
    stores.set(session, store);
  }
  return store;
}

/** Returns `dir/name`, or `dir/name (n).ext` when that file already exists. */
export function uniqueDownloadPath(dir: string, filename: string, exists: (p: string) => boolean): string {
  const raw = path.basename(filename);
  const name = !raw || raw === '.' || raw === '..' ? 'download' : raw;
  const ext = path.extname(name);
  const stem = name.slice(0, name.length - ext.length);
  let candidate = path.join(dir, name);
  for (let n = 1; exists(candidate); n++) {
    candidate = path.join(dir, `${stem} (${n})${ext}`);
  }
  return candidate;
}

/** Electron falls back to the home folder without XDG user dirs; Chrome uses ~/Downloads. */
export function downloadsFolder(electronPath: string, home = os.homedir()): string {
  return path.resolve(electronPath) === path.resolve(home) ? path.join(home, 'Downloads') : electronPath;
}

/** Saves page downloads to the system Downloads folder, as Chrome does by default. */
export function handleDownloads(session: Session, downloadsDir: string): void {
  const store = getDownloadStore(session);
  // Paths still being written; two downloads started together must not share one.
  const pending = new Set<string>();
  session.on('will-download', (_event, item) => {
    try {
      fs.mkdirSync(downloadsDir, { recursive: true });
    } catch (error) {
      console_.error('[Download] Cannot create downloads directory:', error);
      item.cancel();
      return;
    }
    const target = uniqueDownloadPath(downloadsDir, item.getFilename(), p => pending.has(p) || fs.existsSync(p));
    pending.add(target);
    item.setSavePath(target);
    const id = randomUUID();
    store.add(
      {
        id,
        filename: path.basename(target),
        savePath: target,
        downloadsDir,
        url: sanitizeDownloadUrl(item.getURL()),
        totalBytes: item.getTotalBytes(),
        receivedBytes: item.getReceivedBytes(),
        state: 'progressing',
        startedAt: Date.now(),
      },
      item,
    );
    item.on('updated', (_e, state) => {
      store.update(id, {
        totalBytes: item.getTotalBytes(),
        receivedBytes: item.getReceivedBytes(),
        state: state === 'interrupted' ? 'interrupted' : 'progressing',
      });
    });
    item.once('done', (_e, state) => {
      pending.delete(target);
      store.finish(
        id,
        state === 'completed' ? 'completed' : state === 'cancelled' ? 'cancelled' : 'interrupted',
        item.getTotalBytes(),
        item.getReceivedBytes(),
      );
      console_.log(state === 'completed' ? `[Download] Saved ${target}` : `[Download] ${state}: ${target}`);
    });
  });
}
