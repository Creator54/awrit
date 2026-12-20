import { expect, test } from 'bun:test';
import {
  clearCompletedDownloads,
  downloadsFolder,
  getCompletedDownloadPath,
  listDownloads,
  recordDownloadForTest,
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

test('drops directory parts from the suggested name', () => {
  expect(uniqueDownloadPath('/d', '../../etc/passwd', () => false)).toBe('/d/passwd');
  expect(uniqueDownloadPath('/d', '', () => false)).toBe('/d/download');
});

test('download registry tracks entries, guards open paths, and clears only finished items', () => {
  clearCompletedDownloads();
  recordDownloadForTest({
    id: 'dl-active',
    filename: 'video.mp4',
    savePath: '/d/video.mp4',
    url: 'https://example.com/video.mp4',
    totalBytes: 1000,
    receivedBytes: 250,
    state: 'progressing',
    startedAt: 1,
  });
  recordDownloadForTest({
    id: 'dl-done',
    filename: 'notes.pdf',
    savePath: '/d/notes.pdf',
    url: 'https://example.com/notes.pdf',
    totalBytes: 500,
    receivedBytes: 500,
    state: 'completed',
    startedAt: 2,
    completedAt: 3,
  });
  expect(getCompletedDownloadPath('dl-active')).toBeUndefined();
  expect(getCompletedDownloadPath('dl-done')).toBe('/d/notes.pdf');
  expect(getCompletedDownloadPath('unknown')).toBeUndefined();
  expect(listDownloads().length).toBeGreaterThanOrEqual(2);
  const remaining = clearCompletedDownloads();
  expect(remaining.some((item) => item.id === 'dl-done')).toBe(false);
  expect(remaining.some((item) => item.id === 'dl-active')).toBe(true);
});
