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

  expect(formatEditableKey('<M-d>')).toBe('Meta+D');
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
    'awrit:searchEngine',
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
  const start = source.indexOf('function captureKeyEvent(');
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
  // Reject characters that break <...> binding syntax.
  expect(captureKeyEvent({ ...base, key: '-', code: 'Minus', ctrlKey: true })).toBeNull();
  expect(captureKeyEvent({ ...base, key: '<', code: 'Comma', ctrlKey: true, shiftKey: true })).toBeNull();
  expect(captureKeyEvent({ ...base, key: '>', code: 'Period', shiftKey: true })).toBeNull();
  // Non-QWERTY layout: ASCII e.key wins over physical e.code.
  expect(captureKeyEvent({ ...base, key: 'a', code: 'KeyQ', ctrlKey: true })).toEqual({
    display: 'Ctrl+A',
    binding: '<C-a>',
  });
});
