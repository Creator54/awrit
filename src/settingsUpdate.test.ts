import { afterEach, describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import vm from 'node:vm';
import { validateBindingRemap } from './browserShortcutSettings';
import { getAdbHtml } from './adb/template';
import { groupShortcuts, shortcutKeyText } from './shortcutReference';
import {
  ANDROID_ACTIONS,
  normalizeHomepage,
  parseDesignKey,
  readAndroidKeys,
  readBindingRemaps,
  readDesignKey,
  readHomepageSetting,
  readLeaderKey,
  readModifier,
  readSearchEngineSetting,
  saveSearchEngineSetting,
  saveSettings,
} from './designKey';
import { SEARCH_ENGINES } from './searchEngines';

const tempDirs: string[] = [];
afterEach(() => {
  for (const dir of tempDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

function createSessionHarness() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'awrit-settings-'));
  tempDirs.push(dir);
  const settingsFile = path.join(dir, 'settings.json');
  const startUrl = pathToFileURL(path.join(dir, 'start.html')).href;
  const handles = new Map<string, (...args: unknown[]) => unknown>();
  const listeners = new Map<string, (...args: unknown[]) => unknown>();
  const sent: Array<{ channel: string; payload: unknown }> = [];
  let reloadCalls = 0;
  const mainFrame = { id: 'main' };
  let pageUrl = startUrl;
  const toolbarWebContents = {
    isDestroyed: () => false,
    send: (channel: string, payload: unknown) => sent.push({ channel, payload }),
  };
  const contentWebContents = {
    isDestroyed: () => false,
    mainFrame,
    getURL: () => pageUrl,
    executeJavaScript: async () => {},
  };
  const view = {
    destroyed: false,
    adbMode: false,
    keyHelpVisible: false,
    toolbar: { isDestroyed: () => false, webContents: toolbarWebContents },
    content: { isDestroyed: () => false, webContents: contentWebContents },
  };
  const baseBindings: Record<string, () => void> = {
    '<C-r>': Object.assign(() => {}, { displayName: 'refreshPage', primaryKey: '<C-r>' }),
    '<M-r>': Object.assign(() => {}, { displayName: 'refreshPage', primaryKey: '<C-r>' }),
    '<A-t>': Object.assign(() => {}, { displayName: 'newTab', primaryKey: '<A-t>' }),
    '<A-1>': Object.assign(() => {}, { displayName: 'Go to tab 1', primaryKey: '<A-1>' }),
    '<Mouse4>': Object.assign(() => {}, { displayName: 'back' }),
  };

  const source = fs.readFileSync(path.join(import.meta.dir, 'session.ts'), 'utf8');
  const start = source.indexOf('const ANDROID_KEY_POOL =');
  const code = new Bun.Transpiler({ loader: 'ts', target: 'node' }).transformSync(
    source.slice(start),
  );
  const context = vm.createContext({
    require: (name: string) => {
      if (name === 'node:path') return path;
      if (name === 'node:url') return { pathToFileURL };
      if (name === './paths') return { getAppDataPath: () => dir };
      if (name === './windows') return { managedViews: [view] };
      if (name === './browserShortcutSettings') return { validateBindingRemap };
      if (name === './browserConfig') {
        return {
          getBaseBrowserBindings: () => ({ ...baseBindings }),
          reloadKeyBindings: () => {
            reloadCalls++;
          },
        };
      }
      if (name === './keybindings') return { getAllKeyBindings: () => [] };
      if (name === './shortcutReference') return { groupShortcuts, shortcutKeyText };
      throw new Error(`Unexpected require: ${name}`);
    },
    ipcMain: {
      handle: (channel: string, fn: (...args: unknown[]) => unknown) => handles.set(channel, fn),
      on: (channel: string, fn: (...args: unknown[]) => unknown) => listeners.set(channel, fn),
    },
    isToolbarSender: (event: { sender?: unknown }) => event.sender === toolbarWebContents,
    SEARCH_ENGINES,
    ANDROID_ACTIONS,
    normalizeHomepage,
    parseDesignKey,
    readAndroidKeys: () => readAndroidKeys(settingsFile),
    readBindingRemaps: () => readBindingRemaps(settingsFile),
    readDesignKey: () => readDesignKey(settingsFile),
    readHomepageSetting: () => readHomepageSetting(settingsFile),
    readLeaderKey: () => readLeaderKey(settingsFile),
    readModifier: () => readModifier(settingsFile),
    readSearchEngineSetting: () => readSearchEngineSetting(settingsFile),
    saveSearchEngineSetting: (id: string) => saveSearchEngineSetting(id, settingsFile),
    saveSettings: (patch: Record<string, unknown>) => saveSettings(patch, settingsFile),
  });
  vm.runInContext(code, context);

  return {
    settingsFile,
    startUrl,
    sent,
    toolbarEvent: { sender: toolbarWebContents },
    setPageUrl: (next: string) => {
      pageUrl = next;
    },
    contentEvent: (senderFrame: unknown) => ({ sender: contentWebContents, senderFrame }),
    mainFrame,
    getReloadCalls: () => reloadCalls,
    update: (patch: unknown, event: unknown = { sender: toolbarWebContents }) =>
      handles.get('awrit:update-settings')?.(event, patch) as {
        settings: Record<string, unknown> | null;
        error?: string;
      },
    setEngine: (id: unknown, event: unknown) =>
      listeners.get('awrit:set-search-engine')?.(event, id),
  };
}

describe('settings IPC validation and trust boundary', () => {
  test('rejects non-object patches and unauthorized senders', () => {
    const h = createSessionHarness();
    expect(h.update(null).error).toBe('Invalid settings update');
    expect(h.update([]).error).toBe('Invalid settings update');
    expect(h.update('bad').error).toBe('Invalid settings update');
    expect(h.update({ modifier: 'ctrl' }, { sender: {} }).error).toBe('Unauthorized sender');
  });

  test('validates atomically and rejects same-patch designKey/leaderKey collision', () => {
    const h = createSessionHarness();
    const bad = h.update({ searchEngine: 'kagi', designKey: 'd' });
    expect(bad.error).toBeDefined();
    expect(fs.existsSync(h.settingsFile)).toBe(false);
    expect(h.sent).toHaveLength(0);

    const collide = h.update({ designKey: '<A-b>', leaderKey: '<A-b>' });
    expect(collide.error).toBe('Feedback key and leader key must differ');
    expect(fs.existsSync(h.settingsFile)).toBe(false);
    expect(h.getReloadCalls()).toBe(0);
  });

  test('validates bindingRemaps against base bindings and reloads on valid save', () => {
    const h = createSessionHarness();
    expect(h.update({ bindingRemaps: { '<C-z>': '<A-F9>' } }).error).toContain('Unknown shortcut');
    expect(h.update({ bindingRemaps: { '<C-r>': 'bad syntax' } }).error).toBeDefined();
    expect(h.update({ bindingRemaps: { '<C-r>': '<A-t>' } }).error).toContain('already used');

    const ok = h.update({ bindingRemaps: { '<C-r>': '<A-F9>' } });
    expect(ok.error).toBeUndefined();
    expect(ok.settings?.bindingRemaps).toEqual({ '<C-r>': '<A-F9>' });
    expect(ok.settings?.shortcuts).toEqual([
      { key: '<A-1>', label: 'Go to tab 1 · Alt+1' },
      { key: '<A-t>', label: 'New tab · Alt+T' },
      { key: '<C-r>', label: 'Reload · Ctrl+R' },
    ]);
    expect(h.getReloadCalls()).toBe(1);
    expect(h.sent.some((m) => m.channel === 'settings:updated')).toBe(true);
  });

  test('awrit:set-search-engine accepts only canonical start.html from mainFrame', () => {
    const h = createSessionHarness();
    h.setPageUrl('file:///home/user/Downloads/start.html');
    h.setEngine('kagi', h.contentEvent(h.mainFrame));
    expect(readSearchEngineSetting(h.settingsFile)).toBeUndefined();

    h.setPageUrl(h.startUrl);
    h.setEngine('kagi', h.contentEvent({ id: 'iframe' }));
    expect(readSearchEngineSetting(h.settingsFile)).toBeUndefined();

    h.setEngine('kagi', h.contentEvent(h.mainFrame));
    expect(readSearchEngineSetting(h.settingsFile)).toBe('kagi');
    expect(h.sent.some((m) => m.channel === 'settings:updated')).toBe(true);
  });

  test('Android template applyAndroidKeys replaces leader and action lookup live', () => {
    const html = getAdbHtml(1080, 2400);
    const match = html.match(/function applyAndroidKeys\(cfg\) \{([\s\S]*?)\n\}/);
    if (!match) throw new Error('applyAndroidKeys missing');
    const ANDROID: { leader: string; keys: Record<string, string> } = {
      leader: '<Space>',
      keys: { controls: 'c' },
    };
    const LEADER_ACTIONS: Record<string, string> = { c: 'controls' };
    new Function('ANDROID', 'LEADER_ACTIONS', 'cfg', match[1])(ANDROID, LEADER_ACTIONS, {
      leader: '<A-b>',
      keys: { controls: 'z', back: 'x', home: 'h', rotate: 'r', screenshot: 's' },
    });
    expect(ANDROID.leader).toBe('<A-b>');
    expect(LEADER_ACTIONS.c).toBeUndefined();
    expect(LEADER_ACTIONS.z).toBe('controls');
    expect(LEADER_ACTIONS.x).toBe('back');
  });
});
