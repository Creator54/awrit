import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { parseDesignKey } from '../designKey';

const source = readFileSync(new URL('./src/Toolbar.tsx', import.meta.url), 'utf8');

test('formatEditableKey round-trips Meta and Space cleanly through parseDesignKey', () => {
  const start = source.indexOf('function formatEditableKey(');
  const end = source.indexOf('\n\nfunction formatBytes(', start);
  const code = new Bun.Transpiler({ loader: 'ts' }).transformSync(source.slice(start, end));
  const formatEditableKey = new Function(`${code}; return formatEditableKey;`)() as (
    binding: string,
  ) => string;

  expect(formatEditableKey('<M-d>')).toBe('Super/Cmd+D');
  expect(parseDesignKey(formatEditableKey('<M-d>'))).toEqual({ key: '<M-d>' });
  expect(formatEditableKey('<Space>')).toBe('Space');
  expect(parseDesignKey(formatEditableKey('<Space>'), { allowSingleKey: true })).toEqual({
    key: '<Space>',
  });
  expect(formatEditableKey('<C-plus>')).toBe('<C-plus>');
  expect(formatEditableKey('<C-minus>')).toBe('<C-minus>');
});

test('Android key inputs omit maxLength=1 so typing replaces immediately', () => {
  const start = source.indexOf('aria-label={`Android ');
  expect(start).toBeGreaterThan(-1);
  const openTag = source.lastIndexOf('<input', start);
  const closeTag = source.indexOf('/>', start);
  const tag = source.slice(openTag, closeTag + 2);
  expect(tag).not.toContain('maxLength={1}');
});

test('applySettings preserves dirty drafts on live broadcasts and updates forced keys', () => {
  const fmtStart = source.indexOf('function formatEditableKey(');
  const fmtEnd = source.indexOf('\n\nfunction formatBytes(', fmtStart);
  const applyStart = source.indexOf('  const applySettings =');
  const applyEnd = source.indexOf('\n  const stopDownloadsListener =', applyStart);
  const code = new Bun.Transpiler({ loader: 'ts' }).transformSync(
    `${source.slice(fmtStart, fmtEnd)}\n${source.slice(applyStart, applyEnd)}`,
  );

  let saved: Record<string, unknown> | null = {
    searchEngine: 'google',
    homepage: 'https://a.example/',
    modifier: 'alt',
    designKey: '<A-d>',
    leaderKey: '<Space>',
    androidKeys: { controls: 'c', back: 'b', home: 'o', rotate: 'r', screenshot: 's' },
    bindingRemaps: {},
  };
  let homepage = 'https://dirty.example/';
  let design = 'Alt+D';
  let leader = 'Space';
  let android = { controls: 'c', back: 'b', home: 'o', rotate: 'r', screenshot: 's' };
  const applySettings = new Function(
    'settings',
    'setSettings',
    'homepageDraft',
    'setHomepageDraft',
    'designKeyDraft',
    'setDesignKeyDraft',
    'leaderKeyDraft',
    'setLeaderKeyDraft',
    'androidDraft',
    'setAndroidDraft',
    'remapOrigDraft',
    'setRemapOrigDraft',
    'ANDROID_FIELDS',
    'DEFAULT_ANDROID_DRAFT',
    'SEARCH_ENGINE_STORAGE_KEY',
    'localStorage',
    `${code}; return applySettings;`,
  )(
    () => saved,
    (v: Record<string, unknown>) => {
      saved = v;
    },
    () => homepage,
    (v: string) => {
      homepage = v;
    },
    () => design,
    (v: string) => {
      design = v;
    },
    () => leader,
    (v: string) => {
      leader = v;
    },
    () => android,
    (v: typeof android) => {
      android = v;
    },
    () => '',
    () => {},
    [{ key: 'controls' }, { key: 'back' }, { key: 'home' }, { key: 'rotate' }, { key: 'screenshot' }],
    { controls: 'c', back: 'b', home: 'o', rotate: 'r', screenshot: 's' },
    'awrit.searchEngine',
    { setItem() {} },
  ) as (next: Record<string, unknown>, force?: boolean | string[]) => void;

  const next = { ...saved, homepage: 'https://b.example/', designKey: '<C-g>' };
  applySettings(next, false);
  expect(homepage).toBe('https://dirty.example/');
  expect(design).toBe('Ctrl+G');

  applySettings(next, ['homepage']);
  expect(homepage).toBe('https://b.example/');
});

test('leader hint recognizes bracket notation and remaps expose raw notation tooltips', () => {
  expect(source).toContain('!/^<[CASM]-/i.test(leaderKeyDraft().trim())');
  expect(source).toContain('<kbd title={orig}>{shortcutKeyText(orig)}</kbd>');
  expect(source).toContain('<kbd title={repl}>{shortcutKeyText(repl)}</kbd>');
});

test('Find resets stale match count on edit and Settings Escape cancels blur-save', () => {
  const findStart = source.indexOf('  const handleFindInput =');
  const findEnd = source.indexOf('\n  const navigateFind =', findStart);
  const findCode = source.slice(findStart, findEnd);
  expect(findCode.indexOf('setTotalMatches(null)')).toBeLessThan(findCode.indexOf('if (val)'));
  expect(source).toContain('let cancelBlurSave = false;');
  expect(source).toContain('let settingsReqSeq = 0;');
  expect(source).toContain('aria-label="Find in page"');
});

test('captureKeyEvent records combos, ignores bare modifiers, and round-trips parseDesignKey', () => {
  const start = source.indexOf('function isUnsupportedBindingKey(');
  const end = source.indexOf('\n\nfunction formatEditableKey(', start);
  const code = new Bun.Transpiler({ loader: 'ts' }).transformSync(source.slice(start, end));
  const captureKeyEvent = new Function(`${code}; return captureKeyEvent;`)() as (
    e: Record<string, unknown>,
  ) => { display: string; binding: string } | null;

  const base = { isComposing: false, keyCode: 0, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false };
  expect(captureKeyEvent({ ...base, key: 'Shift', code: 'ShiftLeft', shiftKey: true })).toBeNull();
  expect(captureKeyEvent({ ...base, key: 'Escape', code: 'Escape' })).toBeNull();
  expect(captureKeyEvent({ ...base, key: 'Tab', code: 'Tab' })).toBeNull();
  expect(captureKeyEvent({ ...base, key: ' ', code: 'Space' })).toEqual({
    display: 'Space',
    binding: '<Space>',
  });
  expect(parseDesignKey('<Space>', { allowSingleKey: true })).toEqual({ key: '<Space>' });
  const altD = captureKeyEvent({ ...base, key: '∂', code: 'KeyD', altKey: true });
  expect(altD).toEqual({ display: 'Alt+D', binding: '<A-d>' });
  expect(parseDesignKey(altD?.binding ?? '')).toEqual({ key: '<A-d>' });
  const ctrlShiftF = captureKeyEvent({ ...base, key: 'F', code: 'KeyF', ctrlKey: true, shiftKey: true });
  expect(ctrlShiftF).toEqual({ display: 'Ctrl+Shift+F', binding: '<C-S-f>' });
  expect(parseDesignKey(ctrlShiftF?.binding ?? '')).toEqual({ key: '<C-S-f>' });
  expect(captureKeyEvent({ ...base, key: 'F9', code: 'F9' })).toEqual({
    display: 'F9',
    binding: '<F9>',
  });
  expect(captureKeyEvent({ ...base, key: 'F9', code: 'F9', altKey: true })).toEqual({
    display: 'Alt+F9',
    binding: '<A-F9>',
  });
  // Reject characters that break <...> binding syntax and macOS Option+- dashes,
  // without blocking Shift+- ('_') or non-US letters on physical Minus.
  expect(captureKeyEvent({ ...base, key: '-', code: 'Minus', ctrlKey: true })).toBeNull();
  expect(captureKeyEvent({ ...base, key: '-', code: 'NumpadSubtract', ctrlKey: true })).toBeNull();
  expect(captureKeyEvent({ ...base, key: '–', code: 'Minus', altKey: true })).toBeNull();
  expect(captureKeyEvent({ ...base, key: '—', code: 'Minus', altKey: true, shiftKey: true })).toBeNull();
  expect(captureKeyEvent({ ...base, key: '_', code: 'Minus', ctrlKey: true, shiftKey: true })).toEqual({
    display: 'Ctrl+Shift+_',
    binding: '<C-S-_>',
  });
  expect(captureKeyEvent({ ...base, key: '<', code: 'Comma', ctrlKey: true, shiftKey: true })).toBeNull();
  expect(captureKeyEvent({ ...base, key: '>', code: 'Period', shiftKey: true })).toBeNull();
  // Dead / Unidentified keys must not fall back to physical e.code.
  expect(captureKeyEvent({ ...base, key: 'Dead', code: 'KeyQ', altKey: true })).toBeNull();
  expect(captureKeyEvent({ ...base, key: 'Unidentified', code: 'Digit1', ctrlKey: true })).toBeNull();
  // Non-QWERTY layout: ASCII e.key wins over physical e.code.
  expect(captureKeyEvent({ ...base, key: 'a', code: 'KeyQ', ctrlKey: true })).toEqual({
    display: 'Ctrl+A',
    binding: '<C-a>',
  });
});

test('refreshSettings and updateSetting ignore stale responses without dropping valid updates', async () => {
  const refStart = source.indexOf('  let settingsReqSeq = 0;');
  const refEnd = source.indexOf('\n  const submitRemap =', refStart);
  const updStart = source.indexOf('  const updateSetting =');
  const updEnd = source.indexOf('\n  const switchPaletteView =', updStart);
  const code = new Bun.Transpiler({ loader: 'ts' }).transformSync(
    `${source.slice(refStart, refEnd)}\n${source.slice(updStart, updEnd)}`,
  );

  type Deferred<T> = { promise: Promise<T>; resolve: (v: T) => void };
  const defer = <T,>(): Deferred<T> => {
    let resolve!: (v: T) => void;
    const promise = new Promise<T>((r) => {
      resolve = r;
    });
    return { promise, resolve };
  };

  const getD = defer<Record<string, unknown>>();
  const p1 = defer<{ settings?: Record<string, unknown>; error?: string }>();
  const p2 = defer<{ settings?: Record<string, unknown>; error?: string }>();
  const patchQueue = [p1, p2];
  const applied: Array<{ next: Record<string, unknown>; force: unknown }> = [];
  let savedMsg = '';
  let errMsg = '';
  let current: Record<string, unknown> | null = null;

  const { refreshSettings, updateSetting } = new Function(
    'window',
    'applySettings',
    'setSettings',
    'setSettingsSaved',
    'setSettingsError',
    `${code}; return { refreshSettings, updateSetting };`,
  )(
    {
      ipc: {
        getSettings: () => getD.promise,
        updateSettings: () => patchQueue.shift()?.promise ?? Promise.resolve({}),
      },
    },
    (next: Record<string, unknown>, force: unknown) => {
      current = next;
      applied.push({ next, force });
    },
    (next: Record<string, unknown>) => {
      current = next;
    },
    (v: string) => {
      savedMsg = v;
    },
    (v: string) => {
      errMsg = v;
    },
  ) as {
    refreshSettings: () => void;
    updateSetting: (patch: Record<string, unknown>) => Promise<boolean>;
  };

  refreshSettings();
  const r1 = updateSetting({ homepage: 'example.com' });
  const r2 = updateSetting({ designKey: 'd' });

  // Stale GET resolves after both PATCHes start; must be ignored.
  getD.resolve({ homepage: 'https://stale.example/' });
  await Promise.resolve();
  await Promise.resolve();
  expect(applied).toHaveLength(0);

  // req 2 fails first with error + server snapshot (real session.ts contract);
  // req 1 succeeds afterwards with normalized homepage and must still force-sync it.
  p2.resolve({
    settings: { homepage: 'https://example.com/' },
    error: 'Add Ctrl, Alt or Meta',
  });
  expect(await r2).toBe(false);
  expect(errMsg).toBe('Add Ctrl, Alt or Meta');

  p1.resolve({ settings: { homepage: 'https://example.com/' } });
  expect(await r1).toBe(true);
  expect(current).toEqual({ homepage: 'https://example.com/' });
  expect(applied).toEqual([
    {
      next: { homepage: 'https://example.com/' },
      force: ['homepage'],
    },
  ]);
  expect(errMsg).toBe('Add Ctrl, Alt or Meta');
  expect(savedMsg).toBe('');
});

test('requestConfirmClear ignores rapid double-click within 250ms', () => {
  const start = source.indexOf('  let confirmClearTimer:');
  const end = source.indexOf('\n  const leaderNeedsModifier =', start);
  const code = new Bun.Transpiler({ loader: 'ts' }).transformSync(source.slice(start, end));
  let confirm: 'history' | 'downloads' | null = null;
  let cleared = 0;
  let now = 1000;
  const origNow = Date.now;
  Date.now = () => now;
  try {
    const requestConfirmClear = new Function(
      'confirmClear',
      'setConfirmClear',
      'onCleanup',
      `${code}; return requestConfirmClear;`,
    )(
      () => confirm,
      (v: typeof confirm) => {
        confirm = v;
      },
      () => {},
    ) as (target: 'history' | 'downloads', action: () => void) => void;

    requestConfirmClear('history', () => {
      cleared++;
    });
    expect(confirm).toBe('history');
    now = 1100;
    requestConfirmClear('history', () => {
      cleared++;
    });
    expect(cleared).toBe(0);
    expect(confirm).toBe('history');
    now = 1300;
    requestConfirmClear('history', () => {
      cleared++;
    });
    expect(cleared).toBe(1);
    expect(confirm).toBeNull();
  } finally {
    Date.now = origNow;
  }
});
