import { expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  createDownloadStore,
  downloadsFolder,
  sanitizeDownloadUrl,
  uniqueDownloadPath,
} from './downloads';

test('uses ~/Downloads when Electron falls back to home', () => {
  expect(downloadsFolder('/home/u', '/home/u')).toBe('/home/u/Downloads');
  expect(downloadsFolder('/home/u/Dl', '/home/u')).toBe('/home/u/Dl');
});

test('never overwrites an existing download', () => {
  const taken = new Set(['/d/scene.blend', '/d/scene (1).blend']);
  expect(uniqueDownloadPath('/d', 'scene.blend', p => taken.has(p))).toBe('/d/scene (2).blend');
  expect(uniqueDownloadPath('/d', 'new.txt', p => taken.has(p))).toBe('/d/new.txt');
});

test('drops directory parts and dot segments from the suggested name', () => {
  expect(uniqueDownloadPath('/d', '../../etc/passwd', () => false)).toBe('/d/passwd');
  expect(uniqueDownloadPath('/d', '..', () => false)).toBe('/d/download');
  expect(uniqueDownloadPath('/d', '.', () => false)).toBe('/d/download');
  expect(uniqueDownloadPath('/d', '', () => false)).toBe('/d/download');
});

test('sanitizeDownloadUrl redacts data URLs and caps length', () => {
  expect(sanitizeDownloadUrl('data:text/html,secret')).toBe('data:...');
  expect(sanitizeDownloadUrl(`https://example.com/${'a'.repeat(600)}`).length).toBeLessThanOrEqual(513);
});

test('download store isolates entries, guards symlinks, preserves active on trim, and transitions resume', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lumek-dl-test-'));
  try {
    const file = path.join(dir, 'notes.pdf');
    fs.writeFileSync(file, 'ok');
    const symlink = path.join(dir, 'link.pdf');
    fs.symlinkSync(file, symlink);

    const store = createDownloadStore();
    store.add({
      id: 'dl-active',
      filename: 'video.mp4',
      savePath: path.join(dir, 'video.mp4'),
      downloadsDir: dir,
      url: 'https://example.com/video.mp4',
      totalBytes: 1000,
      receivedBytes: 250,
      state: 'progressing',
      startedAt: 1,
    });
    store.update('dl-active', { totalBytes: 1000, receivedBytes: 300, state: 'interrupted' });
    expect(store.list().find((d) => d.id === 'dl-active')?.state).toBe('interrupted');
    store.update('dl-active', { totalBytes: 1000, receivedBytes: 400, state: 'progressing' });
    expect(store.list().find((d) => d.id === 'dl-active')?.state).toBe('progressing');

    store.add({
      id: 'dl-done',
      filename: 'notes.pdf',
      savePath: file,
      downloadsDir: dir,
      url: 'https://example.com/notes.pdf',
      totalBytes: 2,
      receivedBytes: 2,
      state: 'completed',
      startedAt: 2,
      completedAt: 3,
    });
    store.add({
      id: 'dl-link',
      filename: 'link.pdf',
      savePath: symlink,
      downloadsDir: dir,
      url: 'https://example.com/link.pdf',
      totalBytes: 2,
      receivedBytes: 2,
      state: 'completed',
      startedAt: 2,
      completedAt: 3,
    });

    // Public snapshot strips internal savePath
    expect('savePath' in store.list()[0]).toBe(false);
    expect(store.getCompletedPath('dl-active')).toBeUndefined();
    expect(store.getCompletedPath('dl-done')).toBe(file);
    expect(store.getCompletedPath('dl-link')).toBeUndefined();
    expect(store.getCompletedPath('unknown')).toBeUndefined();

    // Fill past cap with completed items; active download must stay
    for (let i = 0; i < 105; i++) {
      store.add({
        id: `done-${i}`,
        filename: `f-${i}.txt`,
        savePath: file,
        downloadsDir: dir,
        url: 'https://example.com/f',
        totalBytes: 1,
        receivedBytes: 1,
        state: 'completed',
        startedAt: 10 + i,
      });
    }
    expect(store.list().some((d) => d.id === 'dl-active')).toBe(true);

    const remaining = store.clearCompleted();
    expect(remaining.map((item) => item.id)).toEqual(['dl-active']);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
