import { createEffect, createMemo, createSignal, For, onCleanup, onMount, Show } from 'solid-js';
import { createStore, reconcile } from 'solid-js/store';
import { debounce } from '../../debounce';
import { LOOPBACK_ADDRESS } from '../../loopback';
import { resolveSearchEngine, SEARCH_ENGINES, SEARCH_ENGINE_STORAGE_KEY } from '../../searchEngines';
import { groupShortcuts, type ShortcutBinding, shortcutKeyText } from '../../shortcutReference';
import { DesignModeOverlay } from './DesignModeOverlay';
import type { ReviewContext } from './DesignModeOverlay';
import { Icon } from './Icon';
import type { AwritSettings, DownloadEntry, OpenTab, SiteInfo, SitePermissionValue } from './ipc';

import { connectionOf, PERMISSION_LABELS, permissionChoice } from './siteInfo';

type PaletteView = 'tabs' | 'history' | 'downloads' | 'settings';
const PALETTE_ORDER: readonly PaletteView[] = ['tabs', 'history', 'downloads', 'settings'];

type CommandId = 'history' | 'downloads' | 'settings' | 'reopen' | 'new';

interface HistoryItem {
  title: string;
  url: string;
  isSearch: boolean;
}

interface Suggestion extends HistoryItem {
  type: 'history' | 'action' | 'tab' | 'command';
  /** Position in the pane's tab list; set for `tab` suggestions. */
  tabIndex?: number;
  command?: CommandId;
}

const PALETTE_COMMANDS: ReadonlyArray<{ id: CommandId; title: string; subtitle: string }> = [
  { id: 'new', title: 'New tab', subtitle: 'Open a new tab' },
  { id: 'reopen', title: 'Reopen closed tab', subtitle: '' },
  { id: 'history', title: 'History', subtitle: 'Browse and search visited pages' },
  { id: 'downloads', title: 'Downloads', subtitle: 'View and manage saved files' },
  { id: 'settings', title: 'Settings', subtitle: 'Search engine and shortcuts' },
];

const ANDROID_FIELDS: ReadonlyArray<{
  key: keyof AwritSettings['androidKeys'];
  label: string;
}> = [
  { key: 'controls', label: 'Controls' },
  { key: 'back', label: 'Back' },
  { key: 'home', label: 'Home' },
  { key: 'rotate', label: 'Rotate' },
  { key: 'screenshot', label: 'Screenshot' },
];

const DEFAULT_ANDROID_DRAFT: AwritSettings['androidKeys'] = {
  controls: 'c',
  back: 'b',
  home: 'o',
  rotate: 'r',
  screenshot: 's',
};

function isUnsupportedBindingKey(e: KeyboardEvent, hasMod: boolean, key = e.key): boolean {
  if (key === '<' || key === '>') return true;
  if (!hasMod) return false;
  return key === '-' || (e.code === 'Minus' && (key === '–' || key === '—'));
}

function captureKeyEvent(e: KeyboardEvent): { display: string; binding: string } | null {
  if (e.isComposing || e.keyCode === 229) return null;
  if (['Control', 'Alt', 'Shift', 'Meta', 'Tab', 'Escape', 'Enter'].includes(e.key)) return null;
  const mods: Array<[boolean, string, string]> = [
    [e.ctrlKey, 'Ctrl', 'C'],
    [e.altKey, 'Alt', 'A'],
    [e.shiftKey, 'Shift', 'S'],
    [e.metaKey, 'Super/Cmd', 'M'],
  ];
  const active = mods.filter(([on]) => on);
  const code = e.code;
  let key = e.key;
  if (key === ' ' || code === 'Space') {
    return active.length
      ? {
          display: [...active.map((m) => m[1]), 'Space'].join('+'),
          binding: `<${[...active.map((m) => m[2]), 'Space'].join('-')}>`,
        }
      : { display: 'Space', binding: '<Space>' };
  }
  if (/^F([1-9]|1[0-2])$/i.test(key)) {
    const fk = key.toUpperCase();
    return active.length
      ? {
          display: [...active.map((m) => m[1]), fk].join('+'),
          binding: `<${[...active.map((m) => m[2]), fk].join('-')}>`,
        }
      : { display: fk, binding: `<${fk}>` };
  }
  if (/^Key[A-Z]$/.test(code) && key.length === 1 && !/^[\x20-\x7e]$/.test(key))
    key = code.slice(3).toLowerCase();
  else if (/^Digit[0-9]$/.test(code) && key.length === 1 && !/^[\x20-\x7e]$/.test(key))
    key = code.slice(5);
  else if (key.length !== 1) return null;
  if (isUnsupportedBindingKey(e, active.length > 0, key)) return null;
  if (active.length === 0) return { display: key, binding: key };
  return {
    display: [...active.map((m) => m[1]), key.toUpperCase()].join('+'),
    binding: `<${[...active.map((m) => m[2]), key.toLowerCase()].join('-')}>`,
  };
}

function formatEditableKey(binding: string): string {
  if (binding === '<Space>' || binding === ' ') return 'Space';
  if (!binding.startsWith('<') || !binding.endsWith('>')) return binding;
  const parts = binding.slice(1, -1).split('-');
  const last = parts.pop() ?? '';
  if (last === 'plus' || last === 'minus') return binding;
  const mods: Record<string, string> = { C: 'Ctrl', A: 'Alt', S: 'Shift', M: 'Super/Cmd' };
  return [...parts.map((m) => mods[m] ?? m), last.length === 1 ? last.toUpperCase() : last].join(
    '+',
  );
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB'];
  let value = bytes / 1024;
  let idx = 0;
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024;
    idx++;
  }
  return `${value >= 10 ? Math.round(value) : value.toFixed(1)} ${units[idx]}`;
}

export function Toolbar() {
  const [loadingProgress, setLoadingProgress] = createSignal(0);
  const [url, setUrl] = createSignal('');
  const [hoveredUrl, setHoveredUrl] = createSignal('');
  const [keyHelp, setKeyHelp] = createSignal<{
    visible: boolean;
    bindings: ShortcutBinding[];
  }>({
    visible: false,
    bindings: [],
  });
  const [shortcutQuery, setShortcutQuery] = createSignal('');
  const shortcutGroups = createMemo(() => groupShortcuts(keyHelp().bindings, shortcutQuery()));
  let shortcutSearch: HTMLInputElement | undefined;
  let helpReturnFocus: HTMLElement | null = null;
  window.ipc.onSetKeyHelpVisible((data) => {
    if (data.visible) {
      helpReturnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setShortcutQuery('');
    }
    setKeyHelp({ visible: data.visible, bindings: data.bindings ?? [] });
    queueMicrotask(() => {
      if (permissionReq()) return;
      if (data.visible) shortcutSearch?.focus();
      else if (helpReturnFocus?.isConnected) helpReturnFocus.focus();
    });
  });
  const [loadingUrl, setLoadingUrl] = createSignal('');
  const [lastCommittedUrl, setLastCommittedUrl] = createSignal('');
  const [omniboxVisible, setOmniboxVisible] = createSignal(false);
  const [openTabs, setOpenTabs] = createSignal<OpenTab[]>([]);
  window.ipc.onSetTabs((tabs) => setOpenTabs(tabs));
  const [paletteView, setPaletteView] = createSignal<PaletteView>('tabs');
  const [panelQuery, setPanelQuery] = createSignal('');
  const [historyIndex, setHistoryIndex] = createSignal(0);
  const [downloadIndex, setDownloadIndex] = createSignal(0);
  const [reopenStatus, setReopenStatus] = createSignal('');
  const [downloads, setDownloadsStore] = createStore<DownloadEntry[]>([]);
  const setDownloads = (list: DownloadEntry[]) => setDownloadsStore(reconcile(list, { key: 'id' }));
  const activeDownloadCount = createMemo(
    () => downloads.filter((d) => d.state === 'progressing').length,
  );
  const [downloadError, setDownloadError] = createSignal('');
  const [settings, setSettings] = createSignal<AwritSettings | null>(null);
  const [settingsSaved, setSettingsSaved] = createSignal('');
  const [settingsError, setSettingsError] = createSignal('');
  const [homepageDraft, setHomepageDraft] = createSignal('');
  const [designKeyDraft, setDesignKeyDraft] = createSignal('Alt+D');
  const [leaderKeyDraft, setLeaderKeyDraft] = createSignal('Space');
  const [androidDraft, setAndroidDraft] = createSignal<AwritSettings['androidKeys']>({
    ...DEFAULT_ANDROID_DRAFT,
  });
  const [remapOrigDraft, setRemapOrigDraft] = createSignal('');
  const [remapNewDraft, setRemapNewDraft] = createSignal('');
  const [remapNewBinding, setRemapNewBinding] = createSignal('');
  const [confirmClear, setConfirmClear] = createSignal<'history' | 'downloads' | null>(null);
  let confirmClearTimer: ReturnType<typeof setTimeout> | undefined;
  let confirmClearArmedAt = 0;
  onCleanup(() => clearTimeout(confirmClearTimer));
  const requestConfirmClear = (target: 'history' | 'downloads', action: () => void) => {
    if (confirmClear() === target) {
      if (Date.now() - confirmClearArmedAt < 250) return;
      clearTimeout(confirmClearTimer);
      setConfirmClear(null);
      action();
      return;
    }
    confirmClearArmedAt = Date.now();
    setConfirmClear(target);
    clearTimeout(confirmClearTimer);
    confirmClearTimer = setTimeout(() => setConfirmClear(null), 3000);
  };
  const leaderNeedsModifier = () =>
    !leaderKeyDraft().includes('+') &&
    !/^F([1-9]|1[0-2])$/i.test(leaderKeyDraft().trim()) &&
    !/^<[CASM]-/i.test(leaderKeyDraft().trim()) &&
    !/^<F([1-9]|1[0-2])>$/i.test(leaderKeyDraft().trim());
  const applySettings = (next: AwritSettings, force: boolean | readonly string[] = false) => {
    const prev = settings();
    const shouldSync = (key: string, draft: string, prevValue: string) =>
      force === true || (Array.isArray(force) && force.includes(key)) || !prev || draft === prevValue;
    const prevHomepage = prev?.homepage ?? '';
    const prevDesign = prev ? formatEditableKey(prev.designKey) : 'Alt+D';
    const prevLeader = prev ? formatEditableKey(prev.leaderKey) : 'Space';
    const prevAndroid = { ...DEFAULT_ANDROID_DRAFT, ...(prev?.androidKeys ?? {}) };
    setSettings(next);
    if (next.shortcuts?.length && !next.shortcuts.some((s) => s.key === remapOrigDraft())) {
      setRemapOrigDraft(next.shortcuts[0].key);
    }
    if (shouldSync('homepage', homepageDraft(), prevHomepage)) {
      setHomepageDraft(next.homepage ?? '');
    }
    if (shouldSync('designKey', designKeyDraft(), prevDesign)) {
      setDesignKeyDraft(formatEditableKey(next.designKey));
    }
    if (shouldSync('leaderKey', leaderKeyDraft(), prevLeader)) {
      setLeaderKeyDraft(formatEditableKey(next.leaderKey));
    }
    if (
      force === true ||
      (Array.isArray(force) && force.includes('androidKeys')) ||
      !prev ||
      ANDROID_FIELDS.every(({ key }) => androidDraft()[key] === prevAndroid[key])
    ) {
      setAndroidDraft({ ...DEFAULT_ANDROID_DRAFT, ...(next.androidKeys ?? {}) });
    }
    if (next.searchEngine) {
      try {
        localStorage.setItem(SEARCH_ENGINE_STORAGE_KEY, next.searchEngine);
      } catch {}
    }
  };
  const stopDownloadsListener = window.ipc.onDownloadsUpdated?.((list) => setDownloads(list));
  const stopSettingsListener = window.ipc.onSettingsUpdated?.((next) => applySettings(next, false));
  const stopReopenListener = window.ipc.onReopenResult?.((ok) => {
    if (ok) {
      setReopenStatus('');
      window.ipc.toggleUrlBar();
    } else {
      setReopenStatus('No closed tab');
    }
  });
  onCleanup(() => {
    stopDownloadsListener?.();
    stopSettingsListener?.();
    stopReopenListener?.();
  });
  const reopenShortcutLabel = createMemo(() => {
    const current = settings();
    const key = current?.shortcuts?.find((s) => s.label.startsWith('Reopen closed tab ·'))?.key;
    if (key) return shortcutKeyText(current?.bindingRemaps?.[key] ?? key);
    const mod = current?.modifier ?? 'alt';
    return `${mod === 'ctrl' ? 'Ctrl' : mod === 'super' ? 'Super/Cmd' : 'Alt'}+Shift+T`;
  });
  const refreshDownloads = () => {
    setDownloadError('');
    window.ipc
      .listDownloads?.()
      .then(setDownloads)
      .catch(() => setDownloadError('Could not load downloads'));
  };
  let settingsReqSeq = 0;
  let settingsAppliedSeq = 0;
  const refreshSettings = () => {
    const seq = ++settingsReqSeq;
    setSettingsError('');
    window.ipc
      .getSettings?.()
      .then((next) => {
        if (seq !== settingsReqSeq) return;
        if (next) {
          settingsAppliedSeq = seq;
          applySettings(next, true);
        }
      })
      .catch(() => {
        if (seq === settingsReqSeq) setSettingsError('Could not load settings');
      });
  };
  const submitRemap = async () => {
    const orig = remapOrigDraft().trim();
    const repl = (remapNewBinding() || remapNewDraft()).trim();
    if (!orig || !repl) {
      setSettingsError('Pick a shortcut and press a new key.');
      return;
    }
    const ok = await updateSetting({
      bindingRemaps: { ...(settings()?.bindingRemaps ?? {}), [orig]: repl },
    });
    if (ok) {
      setRemapNewDraft('');
      setRemapNewBinding('');
    }
  };
  const handleKeyCapture = (
    e: KeyboardEvent,
    onCaptured: (cap: { display: string; binding: string }) => void,
    onCancel?: () => void,
  ) => {
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === 'Tab') return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onCancel?.();
      inputRef?.focus();
      return;
    }
    const cap = captureKeyEvent(e);
    if (!cap) {
      const hasMod = e.ctrlKey || e.altKey || e.shiftKey || e.metaKey;
      if (isUnsupportedBindingKey(e, hasMod)) {
        e.preventDefault();
        e.stopPropagation();
        setSettingsError('Keys -, < and > cannot be bound here.');
      }
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    onCaptured(cap);
  };
  let cancelBlurSave = false;
  const saveOnBlur = (fn: () => void) => {
    if (cancelBlurSave) return;
    fn();
  };
  const handleSettingsInputKeyDown = (
    e: KeyboardEvent,
    onSave: () => void,
    onCancel?: () => void,
  ) => {
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      cancelBlurSave = true;
      onSave();
      queueMicrotask(() => {
        cancelBlurSave = false;
      });
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      cancelBlurSave = true;
      onCancel?.();
      inputRef?.focus();
      cancelBlurSave = false;
      return;
    }
    e.stopPropagation();
  };
  const clearFinishedDownloads = () => {
    setDownloadError('');
    window.ipc
      .clearCompletedDownloads?.()
      .then((list) => {
        setDownloads(list);
      })
      .catch(() => setDownloadError('Could not clear downloads'));
  };
  const runDownloadAction = (
    action: (() => Promise<boolean>) | undefined,
    errorMessage: string,
  ) => {
    if (!action) return;
    setDownloadError('');
    action()
      .then((ok) => {
        if (!ok) setDownloadError(errorMessage);
      })
      .catch(() => setDownloadError(errorMessage));
  };
  const [history, setHistory] = createSignal<HistoryItem[]>([]);
  const [selectedIndex, setSelectedIndex] = createSignal(-1);
  const [permissionReq, setPermissionReq] = createSignal<{
    id: number;
    permission: string;
    url: string;
    mediaTypes?: string[];
  } | null>(null);
  const [siteInfoOpen, setSiteInfoOpen] = createSignal(false);
  const [siteInfo, setSiteInfo] = createSignal<SiteInfo | null>(null);
  const [cookieError, setCookieError] = createSignal('');
  const [sitePerms, setSitePerms] = createSignal<Record<string, SitePermissionValue>>({});

  const [findVisible, setFindVisible] = createSignal(false);
  const [findText, setFindText] = createSignal('');
  const [activeMatch, setActiveMatch] = createSignal(0);
  // null until the page answers the current search.
  const [totalMatches, setTotalMatches] = createSignal<number | null>(null);
  const [zoom, setZoom] = createSignal(1);
  const [designModeActive, setDesignModeActive] = createSignal(false);
  const [reviewContext, setReviewContext] = createSignal<ReviewContext | null>(null);

  let inputRef: HTMLInputElement | undefined;
  let findInputRef: HTMLInputElement | undefined;
  let suggestionsContainerRef: HTMLDivElement | undefined;
  let palettePanelRef: HTMLDivElement | undefined;
  let siteInfoPanelRef: HTMLDivElement | undefined;
  let shortcutResultsRef: HTMLDivElement | undefined;
  let leavingReview = false;

  // IPC Listeners
  window.ipc.onUrlChanged((newUrl: string) => {
    setLastCommittedUrl(newUrl);
    // Reset the zoom indicator; the main process re-applies the per-origin
    // saved zoom on navigation and sends content:zoom-changed back.
    setZoom(1);
    if (!omniboxVisible()) {
      setUrl(newUrl);
    }
  });

  window.ipc.onUpdateTargetUrl((hoverUrl: string) => {
    setHoveredUrl(hoverUrl);
  });

  window.ipc.onDesignModeChanged((active: boolean) => {
    setDesignModeActive(active);
  });
  window.ipc.onZoomChanged((factor: number) => setZoom(factor));
  window.ipc.onLoadingProgress((p) => setLoadingProgress(p));
  window.ipc.onLoadingUrl((lUrl) => setLoadingUrl(lUrl));
  window.ipc.onLoadingStopped(() => setLoadingProgress(0));

  // "Site info open" also covers History, Downloads and Settings: Escape backs out of them first.
  createEffect(() => window.ipc.setSiteInfoOpen(siteInfoOpen() || (omniboxVisible() && paletteView() !== 'tabs')));
  window.ipc.onCloseSiteInfo(() => { if (siteInfoOpen()) setSiteInfoOpen(false); else switchPaletteView('tabs'); if (omniboxVisible()) inputRef?.focus(); });
  let urlFocusTimer: ReturnType<typeof setTimeout> | undefined;
  onCleanup(() => clearTimeout(urlFocusTimer));
  window.ipc.onSetUrlBarVisible((visible: boolean) => {
    clearTimeout(urlFocusTimer);
    setOmniboxVisible(visible);
    setSiteInfoOpen(false);
    if (visible) {
      setPaletteView('tabs');
      setPanelQuery('');
      setHistoryIndex(0);
      setDownloadIndex(0);
      setReopenStatus('');
      setSettingsSaved('');
      setDownloadError('');
      // Restore URL to the current page when opening; clear on local start.html.
      const committed = lastCommittedUrl();
      const isLocalStart = committed.startsWith('file://') && /\/start\.html(?:[?#]|$)/.test(committed);
      setUrl(isLocalStart ? '' : committed);
      setSelectedIndex(-1);
      refreshDownloads();
      refreshSettings();
      urlFocusTimer = setTimeout(() => {
        if (!omniboxVisible() || permissionReq()) return;
        inputRef?.focus();
        inputRef?.select();
      }, 0);
    }
  });
  createEffect(() => {
    if (!omniboxVisible()) {
      clearTimeout(urlFocusTimer);
      setConfirmClear(null);
      clearTimeout(confirmClearTimer);
    }
  });

  let permissionReturnFocus: HTMLElement | null = null;
  window.ipc.onPermissionRequest((req) => {
    if (!permissionReq()) {
      const active = document.activeElement;
      permissionReturnFocus = active instanceof HTMLElement && active !== document.body ? active : null;
    }
    setPermissionReq(req);
  });

  const dismissPermissionPrompt = () => {
    setPermissionReq(null);
    if (permissionReturnFocus?.isConnected) permissionReturnFocus.focus();
    else if (keyHelp().visible) shortcutSearch?.focus();
    else if (findVisible()) findInputRef?.focus();
    else if (omniboxVisible()) inputRef?.focus();
    permissionReturnFocus = null;
  };

  window.ipc.onSitePermissionsChanged((perms) => {
    setSitePerms(perms || {});
  });

  // Scroll the suggestion dropdown in response to a terminal mouse-wheel
  // event forwarded from the main process (offscreen webviews don't reliably
  // scroll from synthetic mouseWheel sendInputEvent).
  window.ipc.onScrollSuggestions((deltaY: number) => {
    const el = keyHelp().visible
      ? shortcutResultsRef
      : siteInfoOpen()
        ? siteInfoPanelRef
        : paletteView() === 'tabs'
          ? suggestionsContainerRef
          : palettePanelRef;
    if (el) {
      // Pure scroll only — do NOT move the keyboard selection or call
      // scrollIntoView, otherwise the list snaps back to keep the selected
      // row in view and you can never reach the top/bottom of a long list.
      el.scrollTop += deltaY;
    }
  });

  let findFocusTimer: ReturnType<typeof setTimeout> | undefined;
  onCleanup(() => clearTimeout(findFocusTimer));
  window.ipc.onToggleFind((visible?: boolean) => {
    clearTimeout(findFocusTimer);
    const isVisible = visible !== undefined ? visible : !findVisible();
    setFindVisible(isVisible);
    if (!isVisible) debouncedFindInPage.cancel();
    setActiveMatch(0);
    setTotalMatches(null);
    if (isVisible) {
      setOmniboxVisible(false);
      findFocusTimer = setTimeout(() => {
        if (!findVisible() || permissionReq()) return;
        findInputRef?.focus();
        findInputRef?.select();
      }, 0);
    }
  });

  window.ipc.onFindResult((result) => {
    setActiveMatch(result.activeMatchOrdinal);
    setTotalMatches(result.matches);
  });

  createEffect(() => {
    let current = true;
    onCleanup(() => { current = false; });
    setSitePerms({});
    if (lastCommittedUrl()) {
      window.ipc.getSitePermissions(lastCommittedUrl()).then((perms) => {
        if (current) setSitePerms(perms || {});
      });
    }
  });

  createEffect(() => {
    let current = true;
    onCleanup(() => { current = false; });
    setSiteInfo(null);
    setCookieError('');
    if (siteInfoOpen() && lastCommittedUrl()) {
      window.ipc.getSiteInfo(lastCommittedUrl()).then((info) => {
        if (current) setSiteInfo(info);
      });
    }
  });

  const toggleSiteInfo = () => {
    const open = !siteInfoOpen();
    setSiteInfoOpen(open);
    if (!open) inputRef?.focus();
  };

  const performSearch = (text: string, options?: any) => {
    if (!text) return;
    window.ipc.findInPage(text, options);
  };

  const debouncedFindInPage = debounce(120, (text: string) => {
    if (findVisible()) performSearch(text);
  });
  onCleanup(() => debouncedFindInPage.cancel());

  const handleFindInput = (e: InputEvent) => {
    const val = (e.currentTarget as HTMLInputElement).value;
    setFindText(val);
    setActiveMatch(0);
    setTotalMatches(null);
    if (val) {
      debouncedFindInPage(val);
    } else {
      debouncedFindInPage.cancel();
      window.ipc.stopFindInPage();
    }
  };

  const navigateFind = (forward: boolean) => {
    debouncedFindInPage.cancel();
    if (findText()) performSearch(findText(), { findNext: true, forward });
  };

  const handleFindKeyDown = (e: KeyboardEvent) => {
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === 'Enter') {
      navigateFind(!e.shiftKey);
      e.stopPropagation();
    } else if (e.key === 'Escape') {
      window.ipc.toggleFind();
      e.stopPropagation();
    }
  };

  const getUrlOrSearch = (input: string): { url: string; title: string; isSearch: boolean } => {
    const trimmed = input.trim();
    if (!trimmed) return { url: '', title: '', isSearch: false };
    if (/^[a-z]+:\/\//i.test(trimmed))
      return { url: trimmed, title: `Go to ${trimmed}`, isSearch: false };
    if (/^data:[^,]*,/i.test(trimmed) && !trimmed.includes('\n'))
      return { url: trimmed, title: 'Open data URL', isSearch: false };
    if (LOOPBACK_ADDRESS.test(trimmed) && !/\s/.test(trimmed)) {
      try {
        new URL(`http://${trimmed}`);
        return { url: `http://${trimmed}`, title: `Go to http://${trimmed}`, isSearch: false };
      } catch {
        // Invalid ports are search text, not navigable development addresses.
      }
    }
    const hasDot = trimmed.includes('.');
    if (hasDot && !trimmed.includes(' ')) {
      const url = `https://${trimmed}`;
      return { url, title: `Go to ${url}`, isSearch: false };
    }
    let engineId: string | null = null;
    try {
      engineId = localStorage.getItem(SEARCH_ENGINE_STORAGE_KEY);
    } catch {}
    const engine = resolveSearchEngine(engineId);
    return {
      url: engine.template.replace('%s', encodeURIComponent(trimmed)),
      title: `Search ${engine.label} for "${trimmed}"`,
      isSearch: true,
    };
  };

  const persistHistory = (items: HistoryItem[]) => {
    try {
      localStorage.setItem('awrit:history', JSON.stringify(items));
    } catch (error) {
      console.warn('Could not save URL history', error);
    }
  };

  const addToHistory = (title: string, url: string, isSearch: boolean) => {
    if (/^data:/i.test(url)) return;
    setHistory((prev) => {
      const filtered = prev.filter((item) => item.url !== url);
      const newHistory = [{ title, url, isSearch }, ...filtered].slice(0, 50);
      persistHistory(newHistory);
      return newHistory;
    });
  };

  const removeFromHistory = (url: string) => {
    setHistory((prev) => {
      const newHistory = prev.filter((item) => item.url !== url);
      persistHistory(newHistory);
      return newHistory;
    });
  };

  const runPaletteCommand = (cmd: CommandId) => {
    if (cmd === 'history' || cmd === 'downloads' || cmd === 'settings') {
      switchPaletteView(cmd);
      return;
    }
    if (cmd === 'reopen') {
      setReopenStatus('');
      window.ipc.reopenClosedTab?.();
      if (!window.ipc.onReopenResult) window.ipc.toggleUrlBar();
      return;
    }
    if (cmd === 'new') {
      window.ipc.openInNewWindow('');
      window.ipc.toggleUrlBar();
    }
  };

  const getSuggestions = createMemo<Suggestion[]>(() => {
    const currentInput = url().trim();
    const committed = lastCommittedUrl().trim();

    if (currentInput.startsWith('>')) {
      const cmdNeedle = currentInput.slice(1).trim().toLowerCase();
      return PALETTE_COMMANDS.filter(
        (c) => !cmdNeedle || c.title.toLowerCase().includes(cmdNeedle) || c.id.includes(cmdNeedle),
      ).map((c) => ({
        title: c.title,
        url: c.id === 'reopen' ? reopenShortcutLabel() : c.subtitle,
        isSearch: false,
        type: 'command' as const,
        command: c.id,
      }));
    }

    // Other open tabs come first, so going back to one beats opening a duplicate.
    // An empty box or the untouched current address lists them all; typing narrows them.
    const browsing = !currentInput || currentInput === committed;
    const needle = currentInput.toLowerCase();
    const tabSuggestions: Suggestion[] = openTabs().flatMap((tab, tabIndex) =>
      !tab.current &&
      (browsing ||
        tab.title.toLowerCase().includes(needle) ||
        tab.url.toLowerCase().includes(needle))
        ? [
            {
              title: tab.title || tab.url,
              url: tab.url,
              isSearch: false,
              type: 'tab' as const,
              tabIndex,
            },
          ]
        : [],
    );

    // If input is empty, show open tabs then full history
    if (!currentInput) {
      return [
        ...tabSuggestions,
        ...history().map((h) => ({ ...h, type: 'history' as const })),
      ];
    }

    const action =
      currentInput === committed
        ? { url: committed, title: 'Reload this page', isSearch: false }
        : getUrlOrSearch(currentInput);

    const query = currentInput.toLowerCase();
    const filteredHistory =
      currentInput === committed
        ? history()
        : history().filter(
            (h) => h.title.toLowerCase().includes(query) || h.url.toLowerCase().includes(query),
          );

    const suggestions: Suggestion[] = browsing
      ? [{ ...action, type: 'action' }, ...tabSuggestions]
      : [...tabSuggestions, { ...action, type: 'action' }];
    for (const h of filteredHistory) {
      if (h.url !== action.url) suggestions.push({ ...h, type: 'history' });
    }
    return suggestions;
  });

  const historyTitleOf = (item: Suggestion) =>
    item.isSearch
      ? item.title.replace(/^Search .+ for "/, '').replace(/"$/, '')
      : item.title.startsWith('Go to ')
        ? item.title.slice(6)
        : item.title;

  const openSuggestion = (item: Suggestion) => {
    if (item.type === 'command' && item.command) {
      runPaletteCommand(item.command);
      return;
    }
    if (item.type === 'tab' && item.tabIndex !== undefined) {
      window.ipc.selectTab(item.tabIndex);
      return;
    }
    if (item.type === 'action' && item.url === lastCommittedUrl()) {
      window.ipc.refresh();
    } else {
      window.ipc.navigateTo(item.url);
      addToHistory(historyTitleOf(item), item.url, item.isSearch);
    }
    window.ipc.toggleUrlBar();
  };

  const filteredHistoryItems = createMemo(() => {
    const q = panelQuery().trim().toLowerCase();
    const list = history();
    if (!q) return list;
    return list.filter((h) => h.title.toLowerCase().includes(q) || h.url.toLowerCase().includes(q));
  });

  const filteredDownloads = createMemo(() => {
    const q = panelQuery().trim().toLowerCase();
    if (!q) return downloads;
    return downloads.filter(
      (d) => d.filename.toLowerCase().includes(q) || d.url.toLowerCase().includes(q),
    );
  });

  const clearAllHistory = () => {
    setHistory([]);
    try {
      localStorage.removeItem('awrit:history');
    } catch {}
  };

  const updateSetting = async (patch: Partial<AwritSettings>): Promise<boolean> => {
    if (!window.ipc.updateSettings) return false;
    const seq = ++settingsReqSeq;
    setSettingsError('');
    setSettingsSaved('');
    try {
      const result = await window.ipc.updateSettings(patch);
      if (result?.error) {
        if (seq !== settingsReqSeq) return false;
        if (result.settings && seq > settingsAppliedSeq) setSettings(result.settings);
        setSettingsError(result.error);
        return false;
      }
      if (result?.settings && seq >= settingsAppliedSeq) {
        settingsAppliedSeq = seq;
        applySettings(result.settings, Object.keys(patch));
      }
      if (seq === settingsReqSeq) {
        setSettingsSaved(patch.searchEngine ? 'Saved · synced live' : 'Saved · applied live');
      }
      return true;
    } catch {
      if (seq === settingsReqSeq) setSettingsError('Save failed');
      return false;
    }
  };

  const switchPaletteView = (next: PaletteView) => {
    setSiteInfoOpen(false);
    setPaletteView(next);
    setReopenStatus('');
    setSettingsSaved('');
    setSettingsError('');
    setConfirmClear(null);
    clearTimeout(confirmClearTimer);
    setDownloadError('');
    setHistoryIndex(0);
    setDownloadIndex(0);
    if (next !== 'tabs') setPanelQuery('');
    setSelectedIndex(-1);
    if (next === 'downloads') refreshDownloads();
    if (next === 'settings') refreshSettings();
  };

  let keyboardPanelNav = false;
  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === 'Tab' && !e.ctrlKey && !e.altKey && !e.metaKey) {
      // Forward Tab enters an open Settings or site-info panel; Shift+Tab still switches views.
      if (!e.shiftKey && (paletteView() === 'settings' || siteInfoOpen())) return;
      const i = PALETTE_ORDER.indexOf(paletteView());
      const step = e.shiftKey ? PALETTE_ORDER.length - 1 : 1;
      switchPaletteView(PALETTE_ORDER[(i + step) % PALETTE_ORDER.length]);
      e.preventDefault();
      return;
    }
    if (paletteView() !== 'tabs') {
      if (e.key === 'Escape') {
        if (siteInfoOpen()) toggleSiteInfo();
        else switchPaletteView('tabs');
        e.preventDefault();
      } else if (
        paletteView() === 'history' &&
        (e.key === 'ArrowDown' || (e.ctrlKey && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'n'))
      ) {
        const len = filteredHistoryItems().length;
        if (len) {
          keyboardPanelNav = true;
          setHistoryIndex((prev) => (prev + 1) % len);
        }
        e.preventDefault();
      } else if (
        paletteView() === 'history' &&
        (e.key === 'ArrowUp' || (e.ctrlKey && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'p'))
      ) {
        const len = filteredHistoryItems().length;
        if (len) {
          keyboardPanelNav = true;
          setHistoryIndex((prev) => (prev - 1 + len) % len);
        }
        e.preventDefault();
      } else if (e.key === 'Delete' && e.shiftKey && paletteView() === 'history') {
        const items = filteredHistoryItems();
        const idx = Math.min(historyIndex(), Math.max(0, items.length - 1));
        const picked = items[idx];
        if (picked) removeFromHistory(picked.url);
        e.preventDefault();
      } else if (e.key === 'Enter' && paletteView() === 'history') {
        const items = filteredHistoryItems();
        const picked = items[Math.min(historyIndex(), Math.max(0, items.length - 1))];
        if (picked) {
          addToHistory(picked.title, picked.url, picked.isSearch);
          if (e.ctrlKey) window.ipc.openInNewWindow(picked.url);
          else {
            window.ipc.navigateTo(picked.url);
            window.ipc.toggleUrlBar();
          }
        }
        e.preventDefault();
      } else if (
        paletteView() === 'downloads' &&
        (e.key === 'ArrowDown' || (e.ctrlKey && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'n'))
      ) {
        const len = filteredDownloads().length;
        if (len) {
          keyboardPanelNav = true;
          setDownloadIndex((prev) => (prev + 1) % len);
        }
        e.preventDefault();
      } else if (
        paletteView() === 'downloads' &&
        (e.key === 'ArrowUp' || (e.ctrlKey && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'p'))
      ) {
        const len = filteredDownloads().length;
        if (len) {
          keyboardPanelNav = true;
          setDownloadIndex((prev) => (prev - 1 + len) % len);
        }
        e.preventDefault();
      } else if (e.key === 'Delete' && e.shiftKey && paletteView() === 'downloads') {
        const items = filteredDownloads();
        const picked = items[Math.min(downloadIndex(), Math.max(0, items.length - 1))];
        if (picked?.state === 'progressing') {
          runDownloadAction(
            window.ipc.cancelDownload ? () => window.ipc.cancelDownload(picked.id) : undefined,
            'Could not cancel download',
          );
        }
        e.preventDefault();
      } else if (e.key === 'Enter' && paletteView() === 'downloads') {
        const items = filteredDownloads();
        const picked = items[Math.min(downloadIndex(), Math.max(0, items.length - 1))];
        if (picked?.state === 'completed' && e.shiftKey) {
          runDownloadAction(
            window.ipc.revealDownload ? () => window.ipc.revealDownload(picked.id) : undefined,
            'Could not reveal file',
          );
        } else if (picked?.state === 'completed') {
          runDownloadAction(
            window.ipc.openDownload ? () => window.ipc.openDownload(picked.id) : undefined,
            'Could not open file',
          );
        }
        e.preventDefault();
      } else if (e.key === 'Enter') {
        e.preventDefault();
      } else if (e.ctrlKey && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'u') {
        setPanelQuery('');
        setHistoryIndex(0);
        setDownloadIndex(0);
        e.preventDefault();
      }
      return;
    }
    const suggestions = getSuggestions();
    const selected = suggestions[selectedIndex()] ?? (url().trim() ? suggestions[0] : undefined);
    if (e.key === 'Enter') {
      if (e.ctrlKey) {
        // Ctrl+Enter opens in a new browser window without closing the omnibox
        if (selected?.type === 'tab' || selected?.type === 'command') {
          openSuggestion(selected);
        } else if (selected) {
          if (selected.type !== 'action' || selected.url !== lastCommittedUrl()) {
            addToHistory(historyTitleOf(selected), selected.url, selected.isSearch);
          }
          window.ipc.openInNewWindow(selected.url);
        }
        e.preventDefault();
        return;
      }
      if (selected) openSuggestion(selected);
    } else if (e.key === 'ArrowDown' || (e.ctrlKey && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'n')) {
      setSelectedIndex((prev) =>
        suggestions.length ? (prev >= suggestions.length - 1 ? 0 : prev + 1) : -1,
      );
      e.preventDefault();
    } else if (e.key === 'ArrowUp' || (e.ctrlKey && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'p')) {
      setSelectedIndex((prev) =>
        suggestions.length ? (prev <= 0 ? suggestions.length - 1 : prev - 1) : -1,
      );
      e.preventDefault();
    } else if (e.ctrlKey && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'u') {
      setUrl('');
      setSelectedIndex(-1);
      e.preventDefault();
    } else if (e.key === 'Escape') {
      if (siteInfoOpen()) toggleSiteInfo();
      else window.ipc.toggleUrlBar();
    } else if (e.key === 'Delete' && e.shiftKey) {
      // Remove the highlighted history entry from the list (Chrome-like).
      if (selected && selected.type === 'history') {
        removeFromHistory(selected.url);
        e.preventDefault();
      } else if (selected?.type === 'tab' && selected.tabIndex !== undefined) {
        window.ipc.closeTabAt(selected.tabIndex);
        e.preventDefault();
      }
    } else if ((e.ctrlKey || e.metaKey) && (e.key === '+' || e.key === '=')) {
      const next = Math.min(3, Math.round((zoom() + 0.1) * 10) / 10);
      setZoom(next);
      window.ipc.setZoom(next);
      e.preventDefault();
    } else if ((e.ctrlKey || e.metaKey) && (e.key === '-' || e.key === '_')) {
      const next = Math.max(0.5, Math.round((zoom() - 0.1) * 10) / 10);
      setZoom(next);
      window.ipc.setZoom(next);
      e.preventDefault();
    } else if ((e.ctrlKey || e.metaKey) && e.key === '0') {
      setZoom(1);
      window.ipc.setZoom(1);
      e.preventDefault();
    }
  };

  createEffect(() => {
    const count = getSuggestions().length;
    const index = selectedIndex();
    const clamped = Math.max(-1, Math.min(index, count - 1));
    if (index !== clamped) setSelectedIndex(() => clamped);
  });

  // Keep keyboard selection visible when the results change.
  createEffect(() => {
    const index = selectedIndex();
    getSuggestions();
    if (suggestionsContainerRef) {
      const selectedElement = suggestionsContainerRef.children[index] as HTMLElement;
      if (selectedElement) {
        selectedElement.scrollIntoView({ block: 'nearest' });
      }
    }
  });

  createEffect(() => {
    const count = filteredHistoryItems().length;
    const index = historyIndex();
    const clamped = Math.max(0, Math.min(index, Math.max(0, count - 1)));
    if (index !== clamped) setHistoryIndex(clamped);
  });

  createEffect(() => {
    const count = filteredDownloads().length;
    const index = downloadIndex();
    const clamped = Math.max(0, Math.min(index, Math.max(0, count - 1)));
    if (index !== clamped) setDownloadIndex(clamped);
  });

  createEffect(() => {
    const view = paletteView();
    if (!omniboxVisible() || siteInfoOpen() || (view !== 'history' && view !== 'downloads')) return;
    const index = view === 'history' ? historyIndex() : downloadIndex();
    if (view === 'history') filteredHistoryItems();
    else filteredDownloads();
    if (!keyboardPanelNav) return;
    keyboardPanelNav = false;
    const row = palettePanelRef?.querySelectorAll<HTMLElement>('.palette-row')[index];
    row?.scrollIntoView({ block: 'nearest' });
  });

  // Global Escape handler for permission popup
  createEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229) return;
      const req = permissionReq();
      if (req && e.key === 'Escape') {
        window.ipc.resolvePermission(req.id, false, req.url, req.permission, req.mediaTypes, true);
        dismissPermissionPrompt();
      } else if (keyHelp().visible && e.key === 'Escape') {
        window.ipc.toggleKeyHelp();
      } else if (findVisible() && e.key === 'Escape') {
        window.ipc.toggleFind();
      }
    };
    window.addEventListener('keydown', handleGlobalKeyDown);
    onCleanup(() => window.removeEventListener('keydown', handleGlobalKeyDown));
  });

  onMount(() => {
    let parsed: unknown;
    try {
      const stored = localStorage.getItem('awrit:history');
      if (!stored) return;
      parsed = JSON.parse(stored);
    } catch {
      return; // Unavailable or invalid history must not prevent the toolbar from opening.
    }
    if (!Array.isArray(parsed)) return;
    setHistory(parsed.filter((item): item is HistoryItem =>
      item !== null && typeof item === 'object' &&
      typeof item.title === 'string' && typeof item.url === 'string' &&
      typeof item.isSearch === 'boolean',
    ));
  });

  return (
    <>
      <Show when={loadingProgress() !== 0}>
        <div
          class={`loading-bar${loadingProgress() < 0 ? ' indeterminate' : ''}`}
          style={{
            transform: loadingProgress() < 0 ? undefined : `scaleX(${loadingProgress() / 100})`,
          }}
        />
      </Show>

      {/* Find in Page Popup (top-right floating bar aligned with palette theme) */}
      <Show when={findVisible()}>
        <div
          role="search"
          aria-label="Find in page"
          class="fixed top-3 right-3 w-max max-w-[calc(100%-24px)] z-[2500] pointer-events-auto [@media(max-height:100px)]:top-1 [@media(max-height:100px)]:right-2 [@media(max-height:100px)]:max-w-[calc(100%-16px)]"
        >
          <div
            class="find-bar [@media(max-height:100px)]:gap-y-1 [@media(max-height:100px)]:px-2 [@media(max-height:100px)]:py-1"
            onClick={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div class="flex min-w-0 flex-[1_1_6.5rem] items-center gap-2 sm:basis-[13rem]">
              <Icon name="search" class="w-3.5 h-3.5 shrink-0 text-[var(--text-muted)]" />
              <input
                ref={findInputRef}
                type="text"
                aria-label="Find in page"
                class="min-w-0 w-20 grow bg-transparent text-[13px] text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none sm:w-48"
                value={findText()}
                onInput={handleFindInput}
                onKeyDown={handleFindKeyDown}
                placeholder="Find in page"
                spellcheck={false}
                autocomplete="off"
                autocorrect="off"
                autocapitalize="off"
              />
            </div>

            <div class="flex max-w-full flex-wrap justify-end items-center gap-1 ml-auto [@media(max-height:100px)]:gap-y-0.5">
              <span
                class="find-count"
                classList={{
                  empty: findText().length > 0 && totalMatches() === 0,
                  'sr-only': !(findText() && totalMatches() !== null),
                }}
                role="status"
              >
                {findText() && totalMatches() !== null
                  ? totalMatches()
                    ? `${activeMatch()}/${totalMatches()}`
                    : 'No matches'
                  : ''}
              </span>

              <button
                type="button"
                disabled={!findText() || totalMatches() === 0}
                onClick={() => navigateFind(false)}
                class="find-btn"
                title="Previous (Shift+Enter)"
                aria-label="Previous match"
              >
                <Icon name="chevron-up" class="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={!findText() || totalMatches() === 0}
                onClick={() => navigateFind(true)}
                class="find-btn"
                title="Next (Enter)"
                aria-label="Next match"
              >
                <Icon name="chevron-down" class="w-3.5 h-3.5" />
              </button>

              <div class="w-px h-3.5 bg-[var(--palette-border)] mx-0.5" aria-hidden="true" />

              <button
                type="button"
                onClick={() => {
                  window.ipc.toggleFind();
                }}
                class="find-btn"
                title="Close (Escape)"
                aria-label="Close find"
              >
                <Icon name="clear" class="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </Show>

      <Show when={omniboxVisible()}>
        <div class="zen-fixed-wrapper">
          {/* Transparent layer to catch clicks outside the palette */}
          <div class="zen-backdrop" onMouseDown={() => window.ipc.toggleUrlBar()} />

          <div
            class="floating-palette"
            onClick={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
          >
            {/* Input Row */}
            <div class="input-container">
              <Show
                when={paletteView() === 'tabs' && connectionOf(lastCommittedUrl()) !== 'local'}
                fallback={
                  <div class="suggestion-icon flex items-center">
                    <Icon name="search" class="w-4 h-4" />
                  </div>
                }
              >
                <button
                  type="button"
                  class="site-info-btn flex items-center"
                  classList={{
                    insecure: connectionOf(lastCommittedUrl()) === 'insecure',
                    open: siteInfoOpen(),
                  }}
                  onClick={toggleSiteInfo}
                  aria-expanded={siteInfoOpen()}
                  aria-controls="awrit-site-info"
                  title={
                    connectionOf(lastCommittedUrl()) === 'secure'
                      ? 'Connection is secure'
                      : 'Connection is not secure'
                  }
                  aria-label={`Site information: ${connectionOf(lastCommittedUrl()) === 'secure' ? 'connection is secure' : 'connection is not secure'}`}
                >
                  <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      stroke-width="2"
                      d={
                        connectionOf(lastCommittedUrl()) === 'secure'
                          ? 'M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z'
                          : 'M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.008v.008H12v-.008z'
                      }
                    />
                  </svg>
                </button>
              </Show>

              <input
                ref={inputRef}
                type="text"
                class="palette-input"
                role="combobox"
                aria-label="Search or enter address"
                aria-autocomplete="list"
                aria-expanded={omniboxVisible() && !siteInfoOpen() && paletteView() === 'tabs'}
                aria-controls={
                  siteInfoOpen()
                    ? 'awrit-site-info'
                    : paletteView() === 'tabs'
                      ? 'awrit-suggestions'
                      : `awrit-panel-${paletteView()}`
                }
                aria-activedescendant={
                  siteInfoOpen()
                    ? undefined
                    : paletteView() === 'tabs' && selectedIndex() >= 0 && getSuggestions().length
                      ? `awrit-suggestion-${selectedIndex()}`
                      : paletteView() === 'history' && filteredHistoryItems().length
                        ? `awrit-history-row-${Math.min(historyIndex(), filteredHistoryItems().length - 1)}`
                        : paletteView() === 'downloads' && filteredDownloads().length
                          ? `awrit-download-row-${Math.min(downloadIndex(), filteredDownloads().length - 1)}`
                          : undefined
                }
                value={paletteView() === 'tabs' ? url() : panelQuery()}
                onInput={(e) => {
                  const val = e.currentTarget.value;
                  if (paletteView() === 'tabs') {
                    setUrl(val);
                    setSelectedIndex(val.trim() ? 0 : -1);
                  } else if (paletteView() === 'settings') {
                    switchPaletteView('tabs');
                    setUrl(val);
                    setSelectedIndex(val.trim() ? 0 : -1);
                  } else {
                    setPanelQuery(val);
                    setHistoryIndex(0);
                    setDownloadIndex(0);
                  }
                }}
                onKeyDown={handleKeyDown}
                placeholder={
                  paletteView() === 'history'
                    ? 'Search history'
                    : paletteView() === 'downloads'
                      ? 'Search downloads'
                      : paletteView() === 'settings'
                        ? 'Type to search or enter address'
                        : 'Search, enter address, or type > for commands'
                }
                spellcheck={false}
                autocomplete="off"
                autocorrect="off"
                autocapitalize="off"
              />
              <Show when={paletteView() === 'tabs' ? url() : panelQuery()}>
                <button
                  type="button"
                  class="omnibox-clear-btn"
                  title="Clear input"
                  aria-label={paletteView() === 'tabs' ? 'Clear address' : 'Clear search'}
                  tabindex={-1}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    if (paletteView() === 'tabs') {
                      setUrl('');
                      setSelectedIndex(-1);
                    } else {
                      setPanelQuery('');
                    }
                    inputRef?.focus();
                  }}
                >
                  <Icon name="clear" class="w-3.5 h-3.5" />
                </button>
              </Show>
              <Show when={Math.round(zoom() * 100) !== 100}>
                <button
                  type="button"
                  class="zoom-chip"
                  title="Reset zoom to 100% (Ctrl+0)"
                  aria-label={`Page zoom ${Math.round(zoom() * 100)} percent, reset to 100 percent`}
                  onClick={() => {
                    setZoom(1);
                    window.ipc.setZoom(1);
                    inputRef?.focus();
                  }}
                >
                  {Math.round(zoom() * 100)}%
                </button>
              </Show>
            </div>

            <div class="palette-tabs">
              <div
                class="flex flex-wrap items-center gap-1"
                role="tablist"
                aria-label="Browser views"
                onKeyDown={(e) => {
                  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
                  const i = PALETTE_ORDER.indexOf(paletteView());
                  const next = PALETTE_ORDER[(i + (e.key === 'ArrowRight' ? 1 : PALETTE_ORDER.length - 1)) % PALETTE_ORDER.length];
                  e.preventDefault();
                  switchPaletteView(next);
                  const btns = e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]');
                  btns[PALETTE_ORDER.indexOf(next)]?.focus();
                }}
              >
                <For each={PALETTE_ORDER}>
                  {(tab) => (
                    <button
                      id={`awrit-tab-${tab}`}
                      type="button"
                      role="tab"
                      aria-selected={!siteInfoOpen() && paletteView() === tab}
                      aria-controls={`awrit-panel-${tab}`}
                      class="palette-tab-btn"
                      classList={{ active: !siteInfoOpen() && paletteView() === tab }}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        switchPaletteView(tab);
                        inputRef?.focus();
                      }}
                    >
                      {tab === 'tabs'
                        ? `Tabs${openTabs().length ? ` (${openTabs().length})` : ''}`
                        : tab === 'history'
                          ? 'History'
                          : tab === 'downloads'
                            ? `Downloads${activeDownloadCount() ? ` (${activeDownloadCount()})` : ''}`
                            : 'Settings'}
                    </button>
                  )}
                </For>
              </div>
              <Show when={!siteInfoOpen() && paletteView() === 'tabs'}>
                <button
                  type="button"
                  class="palette-tab-btn palette-tab-action"
                  title={`Reopen closed tab (${reopenShortcutLabel()})`}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => runPaletteCommand('reopen')}
                >
                  {reopenStatus() || 'Reopen'}
                </button>
              </Show>
            </div>

            <Show when={siteInfoOpen() || paletteView() !== 'tabs' || getSuggestions().length > 0}>
              <div class="palette-divider" />
            </Show>

            <Show when={siteInfoOpen()}>
              <div
                ref={siteInfoPanelRef}
                id="awrit-site-info"
                class="site-info-panel"
                role="dialog"
                aria-label="Site information"
              >
                <div class="site-info-host">{getHost(lastCommittedUrl())}</div>
                <div
                  class="site-info-row"
                  classList={{ insecure: connectionOf(lastCommittedUrl()) === 'insecure' }}
                >
                  <span>
                    {connectionOf(lastCommittedUrl()) === 'secure'
                      ? 'Connection is secure'
                      : 'Connection is not secure'}
                  </span>
                </div>
                <Show when={siteInfo()?.certificate}>
                  {(cert) => (
                    <div class="site-info-row muted">
                      Issued by {cert().issuer} · expires{' '}
                      {new Date(cert().expires * 1000).toLocaleDateString()}
                    </div>
                  )}
                </Show>
                <Show when={(siteInfo()?.cookies ?? 0) > 0}>
                  <div class="site-info-row">
                    <span>Cookies: {siteInfo()?.cookies}</span>
                    <button
                      type="button"
                      class="site-info-action"
                      onClick={() => {
                        const target = siteInfo();
                        setCookieError('');
                        window.ipc
                          .clearSiteCookies(lastCommittedUrl())
                          .then((cookies) =>
                            setSiteInfo((info) => (info && info === target ? { ...info, cookies } : info)),
                          )
                          .catch(() => {
                            if (siteInfo() === target) setCookieError('Could not clear cookies. Some may already be removed.');
                          });
                      }}
                    >
                      Clear
                    </button>
                  </div>
                </Show>
                <Show when={cookieError()}><div class="site-info-row" role="alert">{cookieError()}</div></Show>
                <For each={Object.entries(PERMISSION_LABELS)}>
                  {([key, label]) => (
                    <div class="site-info-row">
                      <span>{label}</span>
                      <div class="site-info-choice" role="group" aria-label={label}>
                        <For each={['ask', 'allow', 'block'] as const}>
                          {(choice) => (
                            <button
                              type="button"
                              aria-pressed={permissionChoice(sitePerms()[key]) === choice}
                              classList={{ active: permissionChoice(sitePerms()[key]) === choice }}
                              onClick={() =>
                                window.ipc.setSitePermission(lastCommittedUrl(), key, choice)
                              }
                            >
                              {choice === 'ask' ? 'Ask' : choice === 'allow' ? 'Allow' : 'Block'}
                            </button>
                          )}
                        </For>
                      </div>
                    </div>
                  )}
                </For>
              </div>
            </Show>

            {/* History Panel */}
            <Show when={!siteInfoOpen() && paletteView() === 'history'}>
              <div
                ref={palettePanelRef}
                id="awrit-panel-history"
                aria-labelledby="awrit-tab-history"
                class="palette-panel"
                role="tabpanel"
                onWheel={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                }}
              >
                <Show when={history().length > 0}>
                  <div class="palette-panel-header">
                    <span>
                      {filteredHistoryItems().length}{' '}
                      {filteredHistoryItems().length === 1 ? 'item' : 'items'}
                    </span>
                    <button
                      type="button"
                      class="palette-link-btn"
                      classList={{ confirm: confirmClear() === 'history' }}
                      aria-label={
                        confirmClear() === 'history' ? 'Confirm clearing history' : 'Clear all history'
                      }
                      onClick={() => requestConfirmClear('history', clearAllHistory)}
                    >
                      {confirmClear() === 'history' ? 'Confirm?' : 'Clear all'}
                    </button>
                  </div>
                </Show>
                <Show
                  when={filteredHistoryItems().length > 0}
                  fallback={
                    <div class="palette-empty">
                      {history().length ? 'No matching history.' : 'No history entries.'}
                    </div>
                  }
                >
                  <For each={filteredHistoryItems()}>
                    {(item, idx) => (
                      <div
                        id={`awrit-history-row-${idx()}`}
                        class="palette-row"
                        classList={{ selected: idx() === historyIndex() }}
                        onMouseEnter={() => {
                          keyboardPanelNav = false;
                          setHistoryIndex(idx());
                        }}
                      >
                        <button
                          type="button"
                          class="palette-row-main"
                          onClick={() => {
                            window.ipc.navigateTo(item.url);
                            addToHistory(item.title, item.url, item.isSearch);
                            window.ipc.toggleUrlBar();
                          }}
                        >
                          <span class="palette-row-title truncate">{item.title || item.url}</span>
                          <span class="palette-row-sub truncate">{item.url}</span>
                        </button>
                        <button
                          type="button"
                          class="suggestion-remove-btn"
                          title="Remove"
                          aria-label={`Remove ${item.title || item.url}`}
                          onClick={() => removeFromHistory(item.url)}
                        >
                          <Icon name="clear" class="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </For>
                </Show>
              </div>
            </Show>

            {/* Downloads Panel */}
            <Show when={!siteInfoOpen() && paletteView() === 'downloads'}>
              <div
                ref={palettePanelRef}
                id="awrit-panel-downloads"
                aria-labelledby="awrit-tab-downloads"
                class="palette-panel"
                role="tabpanel"
                onWheel={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                }}
              >
                <Show when={downloads.length > 0 || downloadError()}>
                  <div class="palette-panel-header">
                    <Show when={!downloadError() || downloads.length > 0}>
                      <span>
                        {filteredDownloads().length}{' '}
                        {filteredDownloads().length === 1 ? 'file' : 'files'}
                      </span>
                    </Show>
                    <Show when={downloadError()}>
                      <span class="download-error" role="alert">
                        {downloadError()}
                      </span>
                    </Show>
                    <Show when={downloads.some((d) => d.state !== 'progressing')}>
                      <button
                        type="button"
                        class="palette-link-btn"
                        classList={{ confirm: confirmClear() === 'downloads' }}
                        aria-label={
                          confirmClear() === 'downloads'
                            ? 'Confirm clearing finished downloads'
                            : 'Clear finished downloads'
                        }
                        onClick={() => requestConfirmClear('downloads', clearFinishedDownloads)}
                      >
                        {confirmClear() === 'downloads' ? 'Confirm?' : 'Clear finished'}
                      </button>
                    </Show>
                  </div>
                </Show>
                <Show
                  when={filteredDownloads().length > 0}
                  fallback={
                    <Show when={downloads.length > 0 || !downloadError()}>
                      <div class="palette-empty">
                        {downloads.length ? 'No matching downloads.' : 'No downloads yet.'}
                      </div>
                    </Show>
                  }
                >
                  <For each={filteredDownloads()}>
                    {(item, idx) => {
                      const pct = () =>
                        item.totalBytes > 0
                          ? Math.min(100, Math.round((item.receivedBytes / item.totalBytes) * 100))
                          : 0;
                      return (
                        <div
                          id={`awrit-download-row-${idx()}`}
                          class="palette-row"
                          classList={{ selected: idx() === downloadIndex() }}
                          onMouseEnter={() => {
                            keyboardPanelNav = false;
                            setDownloadIndex(idx());
                          }}
                        >
                          <div class="palette-row-main">
                            <span class="palette-row-title truncate">{item.filename}</span>
                            <span class="palette-row-sub truncate">
                              {item.state === 'progressing'
                                ? `${formatBytes(item.receivedBytes)}${item.totalBytes > 0 ? ` / ${formatBytes(item.totalBytes)} (${pct()}%)` : ' · downloading'}`
                                : `${item.state[0].toUpperCase()}${item.state.slice(1)} · ${formatBytes(item.receivedBytes || item.totalBytes)}`}
                            </span>
                            <Show when={item.state === 'progressing'}>
                              <div
                                class="download-progress"
                                role="progressbar"
                                aria-label={item.filename}
                                aria-valuemin={0}
                                aria-valuemax={100}
                                aria-valuenow={item.totalBytes > 0 ? pct() : undefined}
                              >
                                <div
                                  class="download-progress-bar"
                                  classList={{ indeterminate: item.totalBytes <= 0 }}
                                  style={item.totalBytes > 0 ? { width: `${pct()}%` } : undefined}
                                />
                              </div>
                            </Show>
                          </div>
                          <div class="palette-row-actions">
                            <Show when={item.state === 'progressing'}>
                              <button
                                type="button"
                                class="palette-row-action"
                                title="Cancel (Shift+Delete)"
                                onClick={() =>
                                  runDownloadAction(
                                    window.ipc.cancelDownload
                                      ? () => window.ipc.cancelDownload(item.id)
                                      : undefined,
                                    'Could not cancel download',
                                  )
                                }
                              >
                                Cancel
                              </button>
                            </Show>
                            <Show when={item.state === 'completed'}>
                              <button
                                type="button"
                                class="palette-row-action"
                                onClick={() =>
                                  runDownloadAction(
                                    window.ipc.openDownload
                                      ? () => window.ipc.openDownload(item.id)
                                      : undefined,
                                    'Could not open file',
                                  )
                                }
                              >
                                Open
                              </button>
                              <button
                                type="button"
                                class="palette-row-action"
                                title="Show in folder (Shift+Enter)"
                                onClick={() =>
                                  runDownloadAction(
                                    window.ipc.revealDownload
                                      ? () => window.ipc.revealDownload(item.id)
                                      : undefined,
                                    'Could not reveal file',
                                  )
                                }
                              >
                                Folder
                              </button>
                            </Show>
                          </div>
                        </div>
                      );
                    }}
                  </For>
                </Show>
              </div>
            </Show>

            {/* Settings Panel */}
            <Show when={!siteInfoOpen() && paletteView() === 'settings'}>
              <div
                ref={palettePanelRef}
                id="awrit-panel-settings"
                aria-labelledby="awrit-tab-settings"
                class="palette-panel settings-panel"
                role="tabpanel"
                onWheel={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                }}
              >
                <div class="settings-row half">
                  <span class="settings-label">Search engine</span>
                  <div class="settings-controls">
                    <select
                      class="settings-select"
                      aria-label="Search engine"
                      value={
                        settings()?.searchEngine ??
                        (() => {
                          try {
                            return localStorage.getItem(SEARCH_ENGINE_STORAGE_KEY);
                          } catch {
                            return null;
                          }
                        })() ??
                        SEARCH_ENGINES[0].id
                      }
                      onChange={(e) =>
                        updateSetting({
                          searchEngine: e.currentTarget.value as (typeof SEARCH_ENGINES)[number]['id'],
                        })
                      }
                      onKeyDown={(e) => e.key !== 'Tab' && e.stopPropagation()}
                    >
                      <For each={SEARCH_ENGINES}>
                        {(engine) => <option value={engine.id}>{engine.label}</option>}
                      </For>
                    </select>
                  </div>
                </div>
                <div class="settings-row half">
                  <span class="settings-label">Homepage</span>
                  <div class="settings-controls expand justify-end">
                    <input
                      type="text"
                      class="settings-input url"
                      aria-label="Homepage URL"
                      placeholder="awrit://start"
                      value={homepageDraft()}
                      onInput={(e) => setHomepageDraft(e.currentTarget.value)}
                      onBlur={() =>
                        saveOnBlur(() => {
                          const next = homepageDraft().trim();
                          if (next !== (settings()?.homepage ?? '')) {
                            void updateSetting({ homepage: next });
                          }
                        })
                      }
                      onKeyDown={(e) =>
                        handleSettingsInputKeyDown(
                          e,
                          () => updateSetting({ homepage: homepageDraft().trim() }),
                          () => setHomepageDraft(settings()?.homepage ?? ''),
                        )
                      }
                      spellcheck={false}
                    />
                    <Show when={settings()?.homepage}>
                      <button
                        type="button"
                        class="settings-link"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => updateSetting({ homepage: '' })}
                      >
                        Reset
                      </button>
                    </Show>
                  </div>
                </div>
                <div class="settings-divider" />
                <div class="settings-row">
                  <span class="settings-label">Modifier key</span>
                  <div class="site-info-choice" role="group" aria-label="Modifier key">
                    <For each={(['alt', 'ctrl', 'super'] as const)}>
                      {(mod) => (
                        <button
                          type="button"
                          aria-pressed={settings()?.modifier === mod}
                          classList={{ active: settings()?.modifier === mod }}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => updateSetting({ modifier: mod })}
                        >
                          {mod === 'alt' ? 'Alt' : mod === 'ctrl' ? 'Ctrl' : 'Super/Cmd'}
                        </button>
                      )}
                    </For>
                  </div>
                </div>
                <div class="settings-row half">
                  <span class="settings-label">Feedback key</span>
                  <div class="settings-controls">
                      <input
                        type="text"
                        readOnly
                        class="settings-input key capture"
                        aria-label="Feedback key"
                        title="Click and press a key combination"
                        placeholder="Press key"
                        value={designKeyDraft()}
                        onKeyDown={(e) =>
                          handleKeyCapture(
                            e,
                            (cap) => {
                              void updateSetting({ designKey: cap.binding });
                            },
                            () =>
                              setDesignKeyDraft(
                                formatEditableKey(settings()?.designKey ?? '<A-d>'),
                              ),
                          )
                        }
                      />
                  </div>
                </div>
                <div class="settings-row half">
                  <span class="settings-label">Leader key</span>
                  <div class="settings-controls">
                      <input
                        type="text"
                        readOnly
                        class="settings-input key capture"
                        aria-label="Leader key"
                        title={
                          leaderNeedsModifier()
                            ? 'Android view needs a modifier or F-key as the leader key.'
                            : 'Click and press a key'
                        }
                        placeholder="Press key"
                        value={leaderKeyDraft()}
                        onKeyDown={(e) =>
                          handleKeyCapture(
                            e,
                            (cap) => {
                              void updateSetting({ leaderKey: cap.binding });
                            },
                            () =>
                              setLeaderKeyDraft(
                                formatEditableKey(settings()?.leaderKey ?? '<Space>'),
                              ),
                          )
                        }
                      />
                  </div>
                </div>
                <details class="settings-details">
                  <summary>Android keys (after leader key)</summary>
                  <div class="settings-controls android">
                    <For each={ANDROID_FIELDS}>
                      {({ key, label }) => (
                        <label class="settings-keycap">
                          <span>{label}</span>
                          <input
                            type="text"
                            aria-label={`Android ${label} key`}
                            value={androidDraft()[key]}
                            onInput={(e) => {
                              const typed = (e as InputEvent).data;
                              const nextChar = (
                                typed && typed.length === 1
                                  ? typed
                                  : e.currentTarget.value.slice(-1)
                              ).toLowerCase();
                              const next = { ...androidDraft(), [key]: nextChar };
                              setAndroidDraft(next);
                              e.currentTarget.value = nextChar;
                              const vals = ANDROID_FIELDS.map((f) => next[f.key]);
                              if (vals.every((v) => /^[a-z0-9]$/.test(v))) {
                                if (new Set(vals).size === vals.length) {
                                  void updateSetting({ androidKeys: next });
                                } else {
                                  setSettingsError('Android keys must be unique.');
                                }
                              }
                            }}
                            onKeyDown={(e) =>
                              handleSettingsInputKeyDown(
                                e,
                                () => updateSetting({ androidKeys: androidDraft() }),
                                () =>
                                  setAndroidDraft({
                                    ...DEFAULT_ANDROID_DRAFT,
                                    ...(settings()?.androidKeys ?? {}),
                                  }),
                              )
                            }
                            spellcheck={false}
                          />
                        </label>
                      )}
                    </For>
                  </div>
                </details>
                <div class="settings-row">
                  <span class="settings-label">Change a shortcut</span>
                  <div class="settings-controls">
                    <select
                      class="settings-select"
                      aria-label="Original shortcut"
                      value={remapOrigDraft()}
                      onChange={(e) => setRemapOrigDraft(e.currentTarget.value)}
                      onKeyDown={(e) => e.stopPropagation()}
                    >
                      <For each={settings()?.shortcuts ?? []}>
                        {(item) => <option value={item.key}>{item.label}</option>}
                      </For>
                    </select>
                    <span class="palette-row-sub">→</span>
                    <input
                      type="text"
                      readOnly
                      class="settings-input key capture"
                      aria-label="New shortcut"
                      title="Click and press the new shortcut"
                      placeholder="Press key"
                      value={remapNewDraft()}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          e.stopPropagation();
                          void submitRemap();
                          return;
                        }
                        if (e.key === 'Backspace' || e.key === 'Delete') {
                          e.preventDefault();
                          e.stopPropagation();
                          setRemapNewDraft('');
                          setRemapNewBinding('');
                          return;
                        }
                        handleKeyCapture(
                          e,
                          (cap) => {
                            setSettingsError('');
                            setRemapNewDraft(cap.display);
                            setRemapNewBinding(cap.binding);
                          },
                          () => {
                            setRemapNewDraft('');
                            setRemapNewBinding('');
                          },
                        );
                      }}
                    />
                    <button
                      type="button"
                      class="settings-btn"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={submitRemap}
                    >
                      Save
                    </button>
                  </div>
                </div>
                <Show when={Object.keys(settings()?.bindingRemaps ?? {}).length > 0}>
                  <div class="settings-remap-list">
                    <For each={Object.entries(settings()?.bindingRemaps ?? {})}>
                      {([orig, repl]) => (
                        <div class="settings-remap-row">
                          <span>
                            <kbd title={orig}>{shortcutKeyText(orig)}</kbd> →{' '}
                            <kbd title={repl}>{shortcutKeyText(repl)}</kbd>
                          </span>
                          <button
                            type="button"
                            class="settings-link"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => {
                              const next = { ...(settings()?.bindingRemaps ?? {}) };
                              delete next[orig];
                              void updateSetting({ bindingRemaps: next });
                            }}
                          >
                            Reset
                          </button>
                        </div>
                      )}
                    </For>
                    <Show when={Object.keys(settings()?.bindingRemaps ?? {}).length > 1}>
                      <div class="settings-remap-footer">
                        <button
                          type="button"
                          class="settings-link"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => updateSetting({ bindingRemaps: {} })}
                        >
                          Reset all
                        </button>
                      </div>
                    </Show>
                  </div>
                </Show>
              </div>
              <Show when={settingsError() || settingsSaved()}>
                <div class="settings-status-bar">
                  <span class="download-error" role="alert">
                    {settingsError()}
                  </span>
                  <span class="palette-row-sub" role="status">
                    {settingsError() ? '' : settingsSaved()}
                  </span>
                </div>
              </Show>
            </Show>

            {/* Suggestions Dropdown */}
            <div
              ref={suggestionsContainerRef}
              hidden={siteInfoOpen() || paletteView() !== 'tabs'}
              id="awrit-suggestions"
              role="listbox"
              aria-label="Address suggestions"
              class="suggestions-container"
              onWheel={(e) => {
                e.preventDefault();
                e.stopPropagation();
              }} // Fully contain scrolling inside the dropdown
            >
              <Show
                when={getSuggestions().length > 0}
                fallback={
                  <div class="palette-empty">
                    No other tabs or history. Type a URL, search, or &gt; for commands.
                  </div>
                }
              >
                <For each={getSuggestions()}>
                {(item, index) => (
                  <div
                    id={`awrit-suggestion-${index()}`}
                    role="option"
                    aria-selected={index() === selectedIndex()}
                    class="suggestion-item"
                    classList={{ selected: index() === selectedIndex() }}
                    onMouseEnter={() => setSelectedIndex(index())}
                    onClick={() => openSuggestion(item)}
                  >
                    <div class="suggestion-icon flex-shrink-0">
                      {item.isSearch ? (
                        <svg
                          class="w-4 h-4"
                          fill="none"
                          stroke="currentColor"
                          stroke-width="1.5"
                          stroke-linecap="round"
                          stroke-linejoin="round"
                          viewBox="0 0 24 24"
                        >
                          <path
                            stroke-linecap="round"
                            stroke-linejoin="round"
                            stroke-width="2.5"
                            d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
                          />
                        </svg>
                      ) : item.type === 'command' ? (
                        <svg
                          class="w-4 h-4"
                          fill="none"
                          stroke="currentColor"
                          stroke-width="1.5"
                          stroke-linecap="round"
                          stroke-linejoin="round"
                          viewBox="0 0 24 24"
                        >
                          <path d="M4 17l6-6-6-6M12 19h8" />
                        </svg>
                      ) : (
                        <svg
                          class="w-4 h-4"
                          fill="none"
                          stroke="currentColor"
                          stroke-width="1.5"
                          stroke-linecap="round"
                          stroke-linejoin="round"
                          viewBox="0 0 24 24"
                        >
                          <Show
                            when={item.type === 'action'}
                            fallback={
                              item.type === 'tab' ? (
                                <>
                                  <rect x="3" y="5" width="18" height="14" rx="2" />
                                  <path d="M3 9h18" />
                                </>
                              ) : (
                                <>
                                  <circle cx="12" cy="12" r="9" />
                                  <path d="M12 7v5l3 2" />
                                </>
                              )
                            }
                          >
                            <Show
                              when={item.url === lastCommittedUrl()}
                              fallback={<path d="M7 17 17 7M7 7h10v10" />}
                            >
                              <path d="M20 7v5h-5M19 12a7 7 0 1 0-2 5" />
                            </Show>
                          </Show>
                        </svg>
                      )}
                    </div>
                    <div class="flex items-center gap-2 overflow-hidden flex-1">
                      <span class="suggestion-title truncate">
                        {formatSuggestionTitle(item.title)}
                      </span>
                      <Show
                        when={
                          !item.isSearch &&
                          !item.title.includes(item.url) &&
                          Boolean(getDomain(item.url))
                        }
                      >
                        <span class="suggestion-domain text-[12px] truncate">
                          — {getDomain(item.url)}
                        </span>
                      </Show>
                    </div>
                    <Show when={item.type === 'tab'}>
                      <Show when={index() === selectedIndex()}>
                        <button
                          type="button"
                          title="Close tab (Shift+Delete)"
                          aria-label={`Close tab ${item.title}`}
                          tabindex={-1}
                          class="suggestion-remove-btn"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (item.tabIndex !== undefined) window.ipc.closeTabAt(item.tabIndex);
                          }}
                        >
                          <Icon name="clear" class="w-3.5 h-3.5" />
                        </button>
                      </Show>
                    </Show>
                    {/* Remove-from-history control, shown only on the highlighted row */}
                    <Show when={item.type === 'history' && index() === selectedIndex()}>
                      <button
                        type="button"
                        title="Remove from history (Shift+Delete)"
                        aria-label={`Remove ${item.title} from history`}
                        tabindex={-1}
                        class="suggestion-remove-btn"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={(e) => {
                          e.stopPropagation();
                          removeFromHistory(item.url);
                        }}
                      >
                        <svg
                          class="w-3.5 h-3.5"
                          fill="none"
                          stroke="currentColor"
                          viewBox="0 0 24 24"
                        >
                          <path
                            stroke-linecap="round"
                            stroke-linejoin="round"
                            stroke-width="2.5"
                            d="M6 18L18 6M6 6l12 12"
                          />
                        </svg>
                      </button>
                    </Show>
                  </div>
                )}
              </For>
              </Show>
            </div>
          </div>
        </div>
      </Show>

      {/* Hover Link Indicator */}
      <Show when={loadingUrl() || hoveredUrl()}>
        <div class="hover-link-indicator">{loadingUrl() || hoveredUrl()}</div>
      </Show>

      <Show when={keyHelp().visible}>
        <div
          class="h-screen w-screen flex items-center justify-center bg-[light-dark(rgba(0,0,0,0.18),rgba(0,0,0,0.6))] pointer-events-auto"
          onClick={() => window.ipc.toggleKeyHelp()}
        >
          <div
            class="shortcut-dialog w-[520px] max-w-[calc(100vw-24px)] max-h-[calc(100dvh-24px)] flex flex-col overflow-hidden bg-[var(--palette-bg)] border border-[var(--palette-border)] rounded-[var(--palette-radius)] p-4 [@media(max-height:200px)]:p-2"
            role="dialog"
            aria-modal="true"
            aria-label="Keyboard shortcuts"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key !== 'Tab') return;
              const controls = [...e.currentTarget.querySelectorAll<HTMLElement>('input, select, button, summary, [tabindex="0"]')].filter(el => el.checkVisibility());
              if (!controls.length) return;
              const index = controls.indexOf(document.activeElement as HTMLElement);
              if ((e.shiftKey && index <= 0) || (!e.shiftKey && index === controls.length - 1)) {
                e.preventDefault();
                controls[e.shiftKey ? controls.length - 1 : 0]?.focus();
              }
            }}
          >
            <div class="shortcut-heading flex shrink-0 items-center justify-between mb-4 [@media(max-height:200px)]:mb-1">
              <h2 class="text-[var(--text-primary)] text-lg font-semibold">Keyboard shortcuts</h2>
              <button type="button" class="p-1 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--row-hover-bg)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]" title="Close (Escape)" aria-label="Close keyboard shortcuts" onClick={() => window.ipc.toggleKeyHelp()}>
                <Icon name="clear" />
              </button>
            </div>
            <input ref={shortcutSearch} type="search" value={shortcutQuery()} onInput={e => setShortcutQuery(e.currentTarget.value)} aria-label="Search shortcuts" placeholder="Search shortcuts" class="w-full shrink-0 bg-[var(--palette-field)] border border-[var(--field-border)] rounded-lg px-3 py-2 mb-3 [@media(max-height:200px)]:mb-1 [@media(max-height:200px)]:py-1 text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]" />
            <div ref={shortcutResultsRef} class="shortcut-results min-h-0 overflow-y-auto overscroll-contain max-h-[60vh] pr-2 pb-6 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--accent)]" role="region" aria-label="Shortcut results" tabIndex={0}>
              <Show when={shortcutGroups().length} fallback={<p class="palette-empty">No matching shortcuts</p>}>
                <For each={shortcutGroups()}>
                  {group => (
                    <section class="mb-5 last:mb-0" aria-label={group.name}>
                      <h3 class="text-xs font-semibold text-[var(--text-muted)] mb-2">{group.name}</h3>
                      <Show when={group.name === 'Advanced'}><p class="text-xs text-[var(--text-muted)] mb-2">Plain navigation keys apply outside text inputs.</p></Show>
                      <For each={group.items}>
                        {item => (
                          <div class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-1.5">
                            <span class="text-[var(--text-primary)] text-sm">{item.action}</span>
                            <div class="min-w-0 max-w-full text-right">
                              <kbd class="inline-block max-w-full break-words px-2 py-0.5 bg-[var(--palette-field)] border border-[var(--palette-border)] rounded-md text-[var(--text-primary)] text-xs font-mono">{item.keys[0]}</kbd>

                            </div>
                          </div>
                        )}
                      </For>
                    </section>
                  )}
                </For>
                <Show when={shortcutGroups().some(group => group.items.some(item => item.keys.length > 1))}>
                  <details class="text-xs text-[var(--text-muted)]">
                    <summary class="cursor-pointer py-2 focus-visible:outline-2 focus-visible:outline-[var(--accent)]">Additional shortcuts</summary>
                    <For each={shortcutGroups().flatMap(group => group.items).filter(item => item.keys.length > 1)}>
                      {item => <div class="flex flex-wrap justify-between gap-2 py-1.5"><span>{item.action}</span><div class="flex flex-wrap gap-2"><For each={item.keys.slice(1)}>{key => <kbd class="break-words">{key}</kbd>}</For></div></div>}
                    </For>
                  </details>
                </Show>
              </Show>
            </div>
          </div>
        </div>
      </Show>

      <Show when={permissionReq()}>
        {(req) => (
          <div class="zen-fixed-wrapper" style={{ 'z-index': 3000, 'pointer-events': 'auto' }}>
            <div
              class="zen-backdrop"
              onMouseDown={() => {
                window.ipc.resolvePermission(
                  req().id,
                  false,
                  req().url,
                  req().permission,
                  req().mediaTypes,
                  true,
                );
                dismissPermissionPrompt();
              }}
            />
            <div
              class="permission-palette"
              role="alertdialog"
              aria-label={`${getDomain(req().url)} permission request`}
              aria-describedby="awrit-permission-desc"
              onMouseDown={(e) => e.stopPropagation()}
              onKeyDown={(e) => {
                if (e.key === 'Tab') {
                  const buttons = [...e.currentTarget.querySelectorAll('button')];
                  const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
                  const next = e.shiftKey ? index - 1 : index + 1;
                  e.preventDefault();
                  buttons[(next + buttons.length) % buttons.length]?.focus();
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  e.stopPropagation();
                  window.ipc.resolvePermission(
                    req().id,
                    false,
                    req().url,
                    req().permission,
                    req().mediaTypes,
                    true,
                  );
                  dismissPermissionPrompt();
                }
              }}
            >
              <div class="permission-body">
                <div class="permission-host">{getDomain(req().url)}</div>
                <div id="awrit-permission-desc" class="permission-text">
                  Wants to use your{' '}
                  <span class="permission-what">
                    {req().permission === 'media'
                      ? req().mediaTypes?.includes('video') && req().mediaTypes?.includes('audio')
                        ? 'camera and microphone'
                        : req().mediaTypes?.includes('video')
                          ? 'camera'
                          : req().mediaTypes?.includes('audio')
                            ? 'microphone'
                            : 'camera or microphone'
                      : req().permission === 'geolocation'
                        ? 'location'
                        : req().permission === 'notifications'
                          ? 'notifications'
                          : req().permission}
                  </span>
                </div>
              </div>
              <div class="permission-actions">
                <button
                  ref={(el) => queueMicrotask(() => el.focus())}
                  class="permission-btn"
                  onClick={() => {
                    window.ipc.resolvePermission(
                      req().id,
                      false,
                      req().url,
                      req().permission,
                      req().mediaTypes,
                    );
                    dismissPermissionPrompt();
                  }}
                >
                  Block
                </button>
                <button
                  class="permission-btn primary"
                  onClick={() => {
                    window.ipc.resolvePermission(
                      req().id,
                      true,
                      req().url,
                      req().permission,
                      req().mediaTypes,
                    );
                    dismissPermissionPrompt();
                  }}
                >
                  Allow
                </button>
              </div>
            </div>
          </div>
        )}
      </Show>

      {/* Design Mode Overlay */}
      <DesignModeOverlay
        active={designModeActive()}
        onReviewContextChange={setReviewContext}
        onExit={async () => {
          if (leavingReview) return;
          leavingReview = true;
          try {
            await reviewContext()?.saveBeforeLeave?.();
          } catch (error) {
            // The review reports save errors; keep it open so edits can be recovered.
            console.error('Could not leave review:', error);
            return;
          } finally {
            leavingReview = false;
          }
          setDesignModeActive(false);
          window.ipc.exitDesignMode();
        }}
      />

    </>
  );
}

function formatSuggestionTitle(title: string): string {
  const clean = title.startsWith('Go to ') ? title.slice(6) : title;
  return clean.replace(/^https?:\/\//i, '').replace(/\/$/, '');
}

function getDomain(urlStr: string): string {
  try {
    return new URL(urlStr).hostname;
  } catch {
    return urlStr;
  }
}

function getHost(urlStr: string): string {
  try {
    return new URL(urlStr).host;
  } catch {
    return urlStr;
  }
}
