import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { LOOPBACK_ADDRESS } from './loopback';
import { resolveSearchEngine, SEARCH_ENGINE_STORAGE_KEY } from './searchEngines';

test('omnibox keeps Delete for editing and Shift+Delete for history', () => {
  const source = readFileSync(new URL('./toolbar/src/Toolbar.tsx', import.meta.url), 'utf8');
  const block = source.slice(
    source.indexOf('  const getUrlOrSearch ='),
    source.indexOf('  // Keep keyboard selection'),
  );
  let history = [{ title: 'Example', url: 'https://example.com/', isSearch: false }];
  const effects: Array<() => void> = [];
  let input = '';
  let currentView = 'tabs';
  let tabs: Array<{ title: string; url: string; current: boolean }> = [];
  let selected = 0;
  let navigated = '';
  let refreshed = false;
  const acted: string[] = [];
  const context = vm.createContext({
    LOOPBACK_ADDRESS,
    resolveSearchEngine,
    SEARCH_ENGINE_STORAGE_KEY,
    url: () => input,
    siteInfoOpen: () => false,
    paletteView: () => currentView,
    setPaletteView: (v: string) => {
      currentView = v;
    },
    PALETTE_ORDER: ['tabs', 'history', 'downloads', 'settings'],
    setSiteInfoOpen: () => {},
    panelQuery: () => '',
    setPanelQuery: () => {},
    historyIndex: () => 0,
    setHistoryIndex: () => {},
    downloadIndex: () => 0,
    setDownloadIndex: () => {},
    setReopenStatus: () => {},
    downloads: [],
    runDownloadAction: (action?: () => Promise<boolean>) => action?.(),
    reopenShortcutLabel: () => 'Alt+Shift+T',
    refreshDownloads: () => {},
    refreshSettings: () => {},
    setDownloadError: () => {},
    setSettings: () => {},
    applySettings: () => {},
    setSettingsSaved: () => {},
    setSettingsError: () => {},
    setConfirmClear: () => {},
    confirmClearTimer: undefined,
    clearTimeout: () => {},
    lastCommittedUrl: () => 'https://current.com/',
    history: () => history,
    openTabs: () => tabs,
    selectedIndex: () => selected,
    setSelectedIndex: (update: number | ((value: number) => number)) => {
      selected = typeof update === 'function' ? update(selected) : update;
    },
    setHistory: (update: (value: typeof history) => typeof history) => {
      history = update(history);
    },
    createMemo: (read: () => unknown) => read,
    createEffect: (effect: () => void) => {
      effects.push(effect);
      effect();
    },
    localStorage: { getItem: () => null, setItem() {} },
    window: {
      ipc: {
        navigateTo: (url: string) => {
          navigated = url;
        },
        refresh: () => {
          refreshed = true;
        },
        openInNewWindow: (url: string) => {
          navigated = url;
        },
        toggleUrlBar() {},
        openDownload: async (id: string) => acted.push(`open ${id}`) > 0,
        revealDownload: async (id: string) => acted.push(`reveal ${id}`) > 0,
        cancelDownload: async (id: string) => acted.push(`cancel ${id}`) > 0,
      },
    },
  });
  vm.runInContext(new Bun.Transpiler({ loader: 'ts' }).transformSync(block), context);
  let prevented = false;
  const key = (key: string, shiftKey = false, isComposing = false, ctrlKey = false) => {
    prevented = false;
    context.event = {
      key,
      shiftKey,
      isComposing,
      ctrlKey,
      preventDefault: () => {
        prevented = true;
      },
    };
    vm.runInContext('handleKeyDown(event)', context);
  };
  selected = -1;
  key('Enter');
  expect(navigated).toBe('');
  key('ArrowDown');
  expect(selected).toBe(0);
  selected = -1;
  key('ArrowUp');
  expect(selected).toBe(0);
  key('Delete');
  expect(history.length).toBe(1);
  expect(prevented).toBe(false);
  key('Enter', false, true);
  expect(navigated).toBe('');
  key('Delete', true);
  expect(history.length).toBe(0);
  expect(prevented).toBe(true);
  // With history empty there is nothing left to select.
  key('ArrowDown');
  expect(selected).toBe(-1);
  selected = 1;
  history = [
    { title: 'First', url: 'https://first.com/', isSearch: false },
    { title: 'Last', url: 'https://last.com/', isSearch: false },
  ];
  vm.runInContext("removeFromHistory('https://last.com/')", context);
  for (const effect of effects) effect();
  // One suggestion remains, so the selection clamps onto it.
  expect(selected).toBe(0);
  selected = 0;
  expect(vm.runInContext('getSuggestions()[selectedIndex()].url', context)).toBe(
    'https://first.com/',
  );
  // Open tabs: other tabs match by title or URL and rank above the search action;
  // the current tab is never offered; picking one switches instead of navigating.
  let switched = -1;
  context.window.ipc.selectTab = (index: number) => {
    switched = index;
  };
  tabs = [
    { title: 'Home', url: 'https://current.com/', current: true },
    { title: 'Docs', url: 'https://docs.example.org/', current: false },
  ];
  input = 'docs';
  expect(vm.runInContext('getSuggestions()[0]', context)).toMatchObject({
    type: 'tab',
    tabIndex: 1,
  });
  input = 'home';
  expect(vm.runInContext('getSuggestions()[0].type', context)).toBe('action');
  input = 'example.org';
  selected = 0;
  key('Enter');
  expect(switched).toBe(1);
  expect(navigated).toBe('');
  tabs = [];
  input = 'testing search';
  key('Enter');
  expect(navigated).toBe('https://www.google.com/search?q=testing%20search');
  input = 'https://current.com/';
  selected = -1;
  key('Enter');
  expect(refreshed).toBe(true);
  expect(history.some((item) => item.title === 'Reload this page')).toBe(false);
  key('Enter', false, false, true);
  expect(navigated).toBe('https://current.com/');
  expect(history.some((item) => item.title === 'Reload this page')).toBe(false);
  // Tab / Shift+Tab cycle palette views relative to the currently active view.
  key('Tab');
  expect(currentView).toBe('history');
  key('Tab');
  expect(currentView).toBe('downloads');
  key('Tab', true);
  expect(currentView).toBe('history');
  key('Tab', true);
  expect(currentView).toBe('tabs');
  key('Tab', true);
  expect(currentView).toBe('settings');
  // Forward Tab stays in Settings so its controls are reachable.
  key('Tab');
  expect(currentView).toBe('settings');
  // Downloads: the reveal and cancel buttons have keyboard equivalents.
  currentView = 'downloads';
  context.downloads = [{ id: 'done', filename: 'a', url: 'u', state: 'completed' }];
  key('Enter');
  key('Enter', true);
  key('Delete', true); // a finished download cannot be cancelled
  context.downloads = [{ id: 'busy', filename: 'b', url: 'u', state: 'progressing' }];
  key('Delete', true);
  expect(acted).toEqual(['open done', 'reveal done', 'cancel busy']);
});

test('Reopen label follows a remapped shortcut, else the modifier default', () => {
  const source = readFileSync(new URL('./toolbar/src/Toolbar.tsx', import.meta.url), 'utf8');
  const start = source.indexOf('  const reopenShortcutLabel =');
  const block = source.slice(start, source.indexOf('  const refreshDownloads', start));
  const shortcuts = [{ key: '<M-S-t>', label: 'Reopen closed tab · Alt+Shift+T' }];
  const label = (current: unknown) =>
    vm.runInNewContext(
      `${new Bun.Transpiler({ loader: 'ts' }).transformSync(`${block}\nglobalThis.out = reopenShortcutLabel();`)}\nout`,
      { settings: () => current, createMemo: (read: () => unknown) => read, shortcutKeyText: (key: string) => `key ${key}` },
    );
  expect(label({ shortcuts, bindingRemaps: { '<M-S-t>': '<C-y>' } })).toBe('key <C-y>');
  expect(label({ shortcuts })).toBe('key <M-S-t>');
  expect(label({ modifier: 'super' })).toBe('Super/Cmd+Shift+T');
});
