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
  savePath: string;
  url: string;
  totalBytes: number;
  receivedBytes: number;
  state: DownloadState;
  startedAt: number;
  completedAt?: number;
}

const MAX_DOWNLOAD_HISTORY = 100;
const PROGRESS_NOTIFY_MS = 150;

const entries: DownloadEntry[] = [];
const activeItems = new Map<string, DownloadItem>();
const listeners = new Set<(list: DownloadEntry[]) => void>();
let lastNotifyAt = 0;

function snapshot(): DownloadEntry[] {
  return entries.map((entry) => ({ ...entry }));
}

function notify(force = false): void {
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
}

export function listDownloads(): DownloadEntry[] {
  return snapshot();
}

export function subscribeDownloads(listener: (list: DownloadEntry[]) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function cancelDownload(id: string): boolean {
  const item = activeItems.get(id);
  if (!item) return false;
  item.cancel();
  return true;
}

/** Returns the saved path only for a completed download tracked in this session. */
export function getCompletedDownloadPath(id: string): string | undefined {
  const entry = entries.find((item) => item.id === id);
  if (!entry || entry.state !== 'completed' || !entry.savePath) return undefined;
  return entry.savePath;
}

export function clearCompletedDownloads(): DownloadEntry[] {
  for (let i = entries.length - 1; i >= 0; i--) {
    if (entries[i].state !== 'progressing') entries.splice(i, 1);
  }
  notify(true);
  return snapshot();
}

export function recordDownloadForTest(entry: DownloadEntry): void {
  entries.unshift(entry);
  if (entries.length > MAX_DOWNLOAD_HISTORY) entries.length = MAX_DOWNLOAD_HISTORY;
  notify(true);
}

/** Returns `dir/name`, or `dir/name (n).ext` when that file already exists. */
export function uniqueDownloadPath(dir: string, filename: string, exists: (p: string) => boolean): string {
  const name = path.basename(filename) || 'download';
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
  // Paths still being written; two downloads started together must not share one.
  const pending = new Set<string>();
  session.on('will-download', (_event, item) => {
    fs.mkdirSync(downloadsDir, { recursive: true });
    const target = uniqueDownloadPath(downloadsDir, item.getFilename(), p => pending.has(p) || fs.existsSync(p));
    pending.add(target);
    item.setSavePath(target);
    const id = randomUUID();
    const entry: DownloadEntry = {
      id,
      filename: path.basename(target),
      savePath: target,
      url: item.getURL(),
      totalBytes: item.getTotalBytes(),
      receivedBytes: item.getReceivedBytes(),
      state: 'progressing',
      startedAt: Date.now(),
    };
    entries.unshift(entry);
    if (entries.length > MAX_DOWNLOAD_HISTORY) entries.length = MAX_DOWNLOAD_HISTORY;
    activeItems.set(id, item);
    notify(true);
    item.on('updated', (_e, state) => {
      entry.totalBytes = item.getTotalBytes();
      entry.receivedBytes = item.getReceivedBytes();
      if (state === 'interrupted') entry.state = 'interrupted';
      notify(false);
    });
    item.once('done', (_e, state) => {
      pending.delete(target);
      activeItems.delete(id);
      entry.totalBytes = item.getTotalBytes();
      entry.receivedBytes = item.getReceivedBytes();
      entry.state =
        state === 'completed'
          ? 'completed'
          : state === 'cancelled'
            ? 'cancelled'
            : 'interrupted';
      entry.completedAt = Date.now();
      notify(true);
      console_.log(state === 'completed' ? `[Download] Saved ${target}` : `[Download] ${state}: ${target}`);
    });
  });
}
