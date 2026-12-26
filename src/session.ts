import { app, session as ElectronSession, type Session, type WebContents, ipcMain, shell } from 'electron';
import { legacyPartitionExists, profilePartition } from './browserOwner/profile';
import type { AndroidAction } from './designKey';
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
import { downloadsFolder, getDownloadStore, handleDownloads } from './downloads';
import { permitsFileSystem } from './folderGrants';
import { SEARCH_ENGINES } from './searchEngines';

const sessionConfig = {
  profile: null as string | null,
};

export function loadSessionConfig(config: { profile?: string | null }) {
  if (config.profile) {
    sessionConfig.profile = config.profile;
  }
}

/**
 * lumek uses a clean, transparent session.
 * Sites can detect lumek via window.lumek and use the Secure Auth Bridge
 * to handle authentication in the system browser.
 */
const pendingPermissions = new Map<
  number,
  { callback: (allow: boolean) => void; session: Session; sender: number }
>();
let nextPermId = 1;

const permissionsBySession = new WeakMap<Session, Map<string, Record<string, boolean>>>();
function permissions(session: Session) {
  let values = permissionsBySession.get(session);
  if (!values) {
    values = new Map();
    permissionsBySession.set(session, values);
  }
  return values;
}
// Last certificate Chromium verified per host, for the site-info panel. Chromium may
// reuse a cached verification, so a host can be missing; the panel then omits details.
const certificatesBySession = new WeakMap<
  Session,
  Map<string, { issuer: string; expires: number }>
>();

function senderSession(sender: WebContents): Session {
  const { managedViews } = require('./windows');
  const view = managedViews.find((v: any) => v.toolbar.webContents === sender);
  if (!view) throw new Error('Unknown permission renderer');
  return view.content.webContents.session;
}

function notifyPermissionsChanged(origin: string, session: Session) {
  const sitePermissions = permissions(session);
  const { managedViews } = require('./windows');
  for (const view of managedViews) {
    try {
      if (
        view.content.webContents.session === session &&
        new URL(view.content.webContents.getURL()).origin === origin
      ) {
        view.toolbar.webContents.send(
          'awrit:site-permissions-changed',
          sitePermissions.get(origin) || {},
        );
      }
    } catch {}
  }
}

ipcMain.handle('awrit:get-site-permissions', (event, url: string) => {
  try {
    const sitePermissions = permissions(senderSession(event.sender));
    const origin = new URL(url).origin;
    return sitePermissions.get(origin) || {};
  } catch {
    return {};
  }
});

ipcMain.handle('awrit:get-site-info', async (event, url: string) => {
  try {
    const session = senderSession(event.sender);
    const { protocol, hostname } = new URL(url);
    if (protocol !== 'http:' && protocol !== 'https:') return null;
    const cookies = (await session.cookies.get({ url })).length;
    return { cookies, certificate: certificatesBySession.get(session)?.get(hostname) ?? null };
  } catch {
    return null;
  }
});

ipcMain.handle('awrit:clear-site-cookies', async (event, url: string) => {
  try {
    const session = senderSession(event.sender);
    for (const cookie of await session.cookies.get({ url })) {
      await session.cookies.remove(url, cookie.name);
    }
    return (await session.cookies.get({ url })).length;
  } catch {
    throw new Error('Could not clear cookies');
  }
});

ipcMain.on(
  'awrit:set-site-permission',
  (event, url: string, permission: string, choice: 'ask' | 'allow' | 'block') => {
    try {
      const session = senderSession(event.sender);
      const sitePermissions = permissions(session);
      const origin = new URL(url).origin;
      const perms = sitePermissions.get(origin) ?? {};
      const before =
        perms[permission] === undefined ? 'ask' : perms[permission] ? 'allow' : 'block';
      const changed = before !== choice;
      if (choice === 'ask') delete perms[permission];
      else perms[permission] = choice === 'allow';
      sitePermissions.set(origin, perms);
      notifyPermissionsChanged(origin, session);
      if (!changed) return;
      // Reload pages at this origin so Electron drops its cached decision.
      const { managedViews } = require('./windows');
      for (const view of managedViews) {
        try {
          if (
            view.content.webContents.session === session &&
            new URL(view.content.webContents.getURL()).origin === origin
          ) {
            view.content.webContents.reload();
          }
        } catch {}
      }
    } catch {}
  },
);

ipcMain.on('toolbar:permission-response', (event, { id, allowed, url, permission, mediaTypes, dismissed }) => {
  const pending = pendingPermissions.get(id);
  if (!pending || pending.sender !== event.sender.id) return;
  const session = pending.session;
  const sitePermissions = permissions(session);
  pending.callback(allowed);

  // Escape or a click outside only answers this request; it saves nothing.
  if (!dismissed) try {
    const origin = new URL(url).origin;
    if (!sitePermissions.has(origin)) sitePermissions.set(origin, {});
    if (allowed && permission === 'media' && mediaTypes) {
      // biome-ignore lint/style/noNonNullAssertion: origin is guaranteed present by the `has` check above
      sitePermissions.get(origin)![permission] = mediaTypes.join(',');
    } else {
      // biome-ignore lint/style/noNonNullAssertion: origin is guaranteed present by the `has` check above
      sitePermissions.get(origin)![permission] = allowed;
    }
    notifyPermissionsChanged(origin, session);
  } catch {}
  const { managedViews } = require('./windows');
  const view = managedViews.find((v: any) => v.toolbar.webContents === event.sender);
  if (view) {
    const toolbarOwnsInput = view.omniboxVisible || view.keyHelpVisible || view.findVisible || view.designMode || view.permissionPending;
    view.toolbar.setIgnoreMouseEvents(!toolbarOwnsInput);
    if (toolbarOwnsInput) {
      view.toolbar.focusOnWebView();
    } else {
      view.content.focusOnWebView();
    }
  }
});

const sessions = new Map<string, Promise<Session>>();
export function getProfileSession(profile: string | null): Promise<Session> {
  const partition = profilePartition(profile, legacyPartitionExists(app.getPath('userData')));
  const existing = sessions.get(partition);
  if (existing) return existing;
  const promise = app.whenReady().then(() => {
    const session = ElectronSession.fromPartition(partition);
    const sitePermissions = permissions(session);
    // Clean up the User Agent to be honest but professional
    const rawUserAgent = session.getUserAgent();
    const cleanUA = rawUserAgent
      .replace(/\slumek\/\S+/, '') // Remove internal metadata
      .trim();

    session.setUserAgent(cleanUA);

    // Disable spellchecker to save memory (Hunspell dictionaries ~10MB)
    session.setSpellCheckerEnabled(false);
    handleDownloads(session, downloadsFolder(app.getPath('downloads')));

    // Observe only: -3 keeps Chromium's own verdict.
    const certificates = new Map<string, { issuer: string; expires: number }>();
    certificatesBySession.set(session, certificates);
    session.setCertificateVerifyProc((request, callback) => {
      certificates.set(request.hostname, {
        issuer: request.certificate.issuerName,
        expires: request.certificate.validExpiry,
      });
      callback(-3);
    });

    // Auto-allow media permissions for offscreen rendering
    session.setPermissionCheckHandler((_webContents, permission, requestingOrigin, details) => {
      const autoAllow = ['fullscreen', 'clipboard-sanitized-write'];
      if (autoAllow.includes(permission)) {
        return true;
      }
      if (permission === 'fileSystem') {
        return permitsFileSystem(requestingOrigin, details);
      }
      try {
        const origin = new URL(requestingOrigin).origin;
        const perms = sitePermissions.get(origin);
        if (perms && perms[permission] !== undefined) {
          // If the permission is blocked (false), return false.
          // If it is granted (true or string like 'audio,video'), return true.
          return !!perms[permission];
        }
      } catch {}

      return false;
    });

    session.setPermissionRequestHandler((webContents, permission, callback, details) => {
      const autoAllow = ['mediaDevice', 'fullscreen', 'clipboard-sanitized-write'];
      const promptPermissions = ['media', 'notifications', 'geolocation'];

      if (autoAllow.includes(permission)) {
        return callback(true);
      }

      if (promptPermissions.includes(permission)) {
        try {
          const origin = new URL(details.requestingUrl).origin;
          const perms = sitePermissions.get(origin);
          if (perms && perms[permission] !== undefined) {
            return callback(perms[permission]);
          }
        } catch {}

        const id = nextPermId++;
        const { managedViews } = require('./windows');
        const view = managedViews.find((v: any) => v.content.webContents === webContents);
        if (view) {
          const toolbarContents: WebContents = view.toolbar.webContents;
          const finish = (allowed: boolean) => {
            if (!pendingPermissions.delete(id)) return;
            view.permissionPending = [...pendingPermissions.values()].some(
              (p) => p.sender === toolbarContents.id,
            );
            webContents.removeListener('destroyed', deny);
            toolbarContents.removeListener('destroyed', deny);
            callback(allowed);
          };
          const deny = () => {
            try {
              finish(false);
            } catch {
              /* The requesting renderer may already be gone. */
            }
          };
          // The toolbar shows one prompt at a time; answer an earlier one (without remembering it) so its page does not hang.
          for (const [, earlier] of [...pendingPermissions]) {
            if (earlier.sender === toolbarContents.id) earlier.callback(false);
          }
          pendingPermissions.set(id, { callback: finish, session, sender: toolbarContents.id });
          webContents.once('destroyed', deny);
          toolbarContents.once('destroyed', deny);
          view.permissionPending = true;
          // The toolbar loads lazily; a prompt sent before it loads would be lost.
          view.loadToolbar();
          const send = () =>
            pendingPermissions.has(id) &&
            toolbarContents.send('toolbar:permission-request', {
              id,
              permission,
              url: details.requestingUrl,
              mediaTypes: (details as any).mediaTypes,
            });
          if (toolbarContents.isLoading()) toolbarContents.once('did-stop-loading', send);
          else send();
          view.toolbar.setIgnoreMouseEvents(false);
          view.toolbar.focusOnWebView(); // <-- Crucial: route terminal events to toolbar
        } else {
          pendingPermissions.delete(id);
          callback(false);
        }
      } else {
        callback(false);
      }
    });

    // standard header handling
    session.webRequest.onBeforeSendHeaders((details, callback) => {
      const headers = details.requestHeaders;

      // Force dark mode client hint
      headers['Sec-CH-Prefers-Color-Scheme'] = 'dark';

      callback({ requestHeaders: headers });
    });

    return session;
  });
  sessions.set(partition, promise);
  return promise;
}

export const sessionPromise = app.whenReady().then(() => getProfileSession(sessionConfig.profile));

export async function flushProfileSessions(): Promise<void> {
  for (const pending of sessions.values()) {
    const session = await pending;
    session.flushStorageData();
    await session.cookies.flushStore();
  }
}

function isToolbarSender(event: { sender: WebContents; senderFrame?: unknown }): boolean {
  const { managedViews } = require('./windows');
  return managedViews.some(
    (view: {
      destroyed?: boolean;
      toolbar: { isDestroyed: () => boolean; webContents: WebContents };
    }) =>
      !view.destroyed &&
      !view.toolbar.isDestroyed() &&
      view.toolbar.webContents === event.sender &&
      (event.senderFrame === undefined || event.senderFrame === view.toolbar.webContents.mainFrame),
  );
}

const broadcastSessions = new WeakSet<Session>();
function sessionDownloadStore(event: { sender: WebContents; senderFrame?: unknown }) {
  if (!isToolbarSender(event)) return null;
  const session = senderSession(event.sender);
  const store = getDownloadStore(session);
  if (!broadcastSessions.has(session)) {
    broadcastSessions.add(session);
    store.subscribe((list) => {
      const { managedViews } = require('./windows');
      for (const view of managedViews) {
        try {
          if (
            !view.destroyed &&
            !view.toolbar.isDestroyed() &&
            !view.toolbar.webContents.isDestroyed() &&
            !view.toolbar.webContents.isLoading() &&
            view.content.webContents.session === session
          ) {
            view.toolbar.webContents.send('downloads:updated', list);
          }
        } catch {
          // Ignore views mid-teardown.
        }
      }
    });
  }
  return store;
}

ipcMain.handle('awrit:list-downloads', (event) => sessionDownloadStore(event)?.list() ?? []);

ipcMain.handle('awrit:cancel-download', (event, id: unknown) => {
  if (typeof id !== 'string') return false;
  return sessionDownloadStore(event)?.cancel(id) ?? false;
});

ipcMain.handle('awrit:open-download', async (event, id: unknown) => {
  if (typeof id !== 'string') return false;
  const saved = sessionDownloadStore(event)?.getCompletedPath(id);
  if (!saved) return false;
  const err = await shell.openPath(saved);
  return err === '';
});

ipcMain.handle('awrit:reveal-download', (event, id: unknown) => {
  if (typeof id !== 'string') return false;
  const saved = sessionDownloadStore(event)?.getCompletedPath(id);
  if (!saved) return false;
  shell.showItemInFolder(saved);
  return true;
});

ipcMain.handle('awrit:clear-downloads', (event) => sessionDownloadStore(event)?.clearCompleted() ?? []);

const ANDROID_KEY_POOL = 'abcdefghijklmnopqrstuvwxyz0123456789';

function canonicalStartPageHref(): string {
  const nodePath = require('node:path');
  const { pathToFileURL } = require('node:url');
  const { getAppDataPath } = require('./paths');
  return pathToFileURL(nodePath.join(getAppDataPath(), 'start.html')).href;
}

function isCanonicalStartPageUrl(rawUrl: string): boolean {
  if (!rawUrl.startsWith('file://')) return false;
  return rawUrl.split(/[?#]/, 1)[0] === canonicalStartPageHref();
}

function listEditableShortcuts(): Array<{ key: string; label: string }> {
  try {
    const base = require('./browserConfig').getBaseBrowserBindings();
    if (!base) return [];
    const { groupShortcuts, shortcutKeyText } = require('./shortcutReference');
    const seen = new Set<string>();
    const entries: Array<{ key: string; label: string; isPrimary: boolean }> = [];
    for (const [key, action] of Object.entries(base)) {
      if (typeof action !== 'function' || /^<Mouse/i.test(key)) continue;
      const fn = action as { displayName?: string; name?: string; primaryKey?: string };
      const rawName = fn.displayName || fn.name || key;
      const label = /^Go to tab [1-9]$/i.test(rawName)
        ? rawName
        : (groupShortcuts([{ action: rawName, keys: [key] }])[0]?.items[0]?.action ?? rawName);
      entries.push({ key, label, isPrimary: fn.primaryKey === key });
    }
    // Prefer primary binding per action label so the dropdown stays concise.
    entries.sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary));
    const unique: Array<{ key: string; label: string }> = [];
    for (const entry of entries) {
      if (seen.has(entry.label)) continue;
      seen.add(entry.label);
      unique.push({ key: entry.key, label: `${entry.label} · ${shortcutKeyText(entry.key)}` });
    }
    unique.sort((a, b) => a.label.localeCompare(b.label));
    return unique;
  } catch {
    return [];
  }
}

function currentSettings() {
  const searchEngine = readSearchEngineSetting();
  const homepage = readHomepageSetting();
  return {
    ...(searchEngine ? { searchEngine } : {}),
    ...(homepage ? { homepage } : {}),
    modifier: readModifier(),
    designKey: readDesignKey(),
    leaderKey: readLeaderKey(),
    androidKeys: readAndroidKeys(),
    bindingRemaps: readBindingRemaps(),
    shortcuts: listEditableShortcuts(),
  };
}

function broadcastSettings(
  settings: ReturnType<typeof currentSettings>,
  flags: {
    searchEngine?: string;
    skipContent?: WebContents;
    reloadKeys?: boolean;
    reloadAndroid?: boolean;
  } = {},
) {
  if (flags.reloadKeys) {
    require('./browserConfig').reloadKeyBindings();
  }
  const { managedViews } = require('./windows');
  const bindings = flags.reloadKeys ? require('./keybindings').getAllKeyBindings() : undefined;
  const engineJson = flags.searchEngine ? JSON.stringify(flags.searchEngine) : undefined;
  const androidJson = flags.reloadAndroid
    ? JSON.stringify({ leader: settings.leaderKey, keys: settings.androidKeys })
    : undefined;
  for (const view of managedViews) {
    try {
      if (view.destroyed) continue;
      if (!view.toolbar.isDestroyed() && !view.toolbar.webContents.isDestroyed()) {
        view.toolbar.webContents.send('settings:updated', settings);
        if (bindings && view.keyHelpVisible) {
          view.toolbar.webContents.send('awrit:set-key-help-visible', {
            visible: true,
            bindings,
          });
        }
      }
      if (
        engineJson &&
        view.content.webContents !== flags.skipContent &&
        !view.content.isDestroyed() &&
        !view.content.webContents.isDestroyed() &&
        isCanonicalStartPageUrl(view.content.webContents.getURL())
      ) {
        void view.content.webContents
          .executeJavaScript(`window.__lumekSetEngine?.(${engineJson})`)
          .catch(() => {});
      }
      if (
        androidJson &&
        view.adbMode &&
        !view.content.isDestroyed() &&
        !view.content.webContents.isDestroyed()
      ) {
        void view.content.webContents
          .executeJavaScript(`window.__lumekSetAndroidKeys?.(${androidJson})`)
          .catch(() => {});
      }
    } catch {
      // Ignore views mid-teardown.
    }
  }
}

ipcMain.handle('awrit:get-settings', (event) => {
  if (!isToolbarSender(event)) return null;
  return currentSettings();
});

ipcMain.handle('awrit:update-settings', (event, patch: unknown) => {
  if (!isToolbarSender(event)) return { settings: null, error: 'Unauthorized sender' };
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
    return { settings: currentSettings(), error: 'Invalid settings update' };
  }
  const rec = patch as Record<string, unknown>;
  const staged: Record<string, unknown> = {};
  let searchEngine: string | undefined;
  let reloadKeys = false;
  let reloadAndroid = false;
  let nextDesignKey = readDesignKey();
  let nextLeaderKey = readLeaderKey();

  if (rec.searchEngine !== undefined) {
    if (
      typeof rec.searchEngine !== 'string' ||
      !SEARCH_ENGINES.some((e) => e.id === rec.searchEngine)
    ) {
      return { settings: currentSettings(), error: 'Unknown search engine' };
    }
    staged.searchEngine = rec.searchEngine;
    searchEngine = rec.searchEngine;
  }
  if (rec.homepage !== undefined) {
    if (rec.homepage === null || (typeof rec.homepage === 'string' && !rec.homepage.trim())) {
      staged.homepage = undefined;
    } else if (typeof rec.homepage === 'string') {
      const normalized = normalizeHomepage(rec.homepage);
      if (!normalized) {
        return { settings: currentSettings(), error: 'Use lumek://start, http(s)://, or data: URL' };
      }
      staged.homepage = normalized;
    } else {
      return { settings: currentSettings(), error: 'Invalid homepage URL' };
    }
  }
  if (rec.modifier !== undefined) {
    if (rec.modifier !== 'alt' && rec.modifier !== 'ctrl' && rec.modifier !== 'super') {
      return { settings: currentSettings(), error: 'Invalid modifier key' };
    }
    staged.modifier = rec.modifier;
    reloadKeys = true;
  }
  if (rec.designKey !== undefined) {
    if (typeof rec.designKey !== 'string') {
      return { settings: currentSettings(), error: 'Invalid feedback key' };
    }
    const parsed = parseDesignKey(rec.designKey);
    if ('error' in parsed) {
      return { settings: currentSettings(), error: parsed.error };
    }
    staged.designKey = parsed.key;
    nextDesignKey = parsed.key;
    reloadKeys = true;
  }
  if (rec.leaderKey !== undefined) {
    if (typeof rec.leaderKey !== 'string') {
      return { settings: currentSettings(), error: 'Invalid leader key' };
    }
    const parsed = parseDesignKey(rec.leaderKey, { allowSingleKey: true });
    if ('error' in parsed) {
      return { settings: currentSettings(), error: parsed.error };
    }
    staged.leaderKey = parsed.key;
    nextLeaderKey = parsed.key;
    reloadKeys = true;
    reloadAndroid = true;
  }
  if ((rec.designKey !== undefined || rec.leaderKey !== undefined) && nextDesignKey === nextLeaderKey) {
    return { settings: currentSettings(), error: 'Feedback key and leader key must differ' };
  }
  if (rec.androidKeys !== undefined) {
    if (!rec.androidKeys || typeof rec.androidKeys !== 'object' || Array.isArray(rec.androidKeys)) {
      return { settings: currentSettings(), error: 'Invalid Android keys' };
    }
    const input = rec.androidKeys as Record<string, unknown>;
    const used = new Set<string>();
    const next = {} as Record<AndroidAction, string>;
    for (const action of ANDROID_ACTIONS) {
      const raw = input[action];
      const ch = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
      if (ch.length !== 1 || !ANDROID_KEY_POOL.includes(ch)) {
        return { settings: currentSettings(), error: `Use one letter or digit for Android ${action}` };
      }
      if (used.has(ch)) {
        return { settings: currentSettings(), error: `Android key "${ch}" is used more than once` };
      }
      used.add(ch);
      next[action] = ch;
    }
    staged.androidKeys = next;
    reloadAndroid = true;
  }
  if (rec.bindingRemaps !== undefined) {
    if (
      !rec.bindingRemaps ||
      typeof rec.bindingRemaps !== 'object' ||
      Array.isArray(rec.bindingRemaps)
    ) {
      return { settings: currentSettings(), error: 'Invalid key remaps' };
    }
    const { validateBindingRemap } = require('./browserShortcutSettings');
    const baseBindings = require('./browserConfig').getBaseBrowserBindings(
      undefined,
      staged.modifier,
    );
    const effective = baseBindings ? { ...baseBindings } : {};
    const clean: Record<string, string> = {};
    for (const [orig, repl] of Object.entries(rec.bindingRemaps as Record<string, unknown>)) {
      if (
        !orig.trim() ||
        orig === '__proto__' ||
        orig === 'constructor' ||
        orig === 'prototype' ||
        typeof repl !== 'string' ||
        !repl.trim()
      ) {
        return { settings: currentSettings(), error: 'Invalid key remap entry' };
      }
      const trimmedOrig = orig.trim();
      const trimmedRepl = repl.trim();
      if (baseBindings && !Object.hasOwn(baseBindings, trimmedOrig)) {
        return { settings: currentSettings(), error: `Unknown shortcut "${trimmedOrig}"` };
      }
      const err = validateBindingRemap(effective, trimmedOrig, trimmedRepl);
      if (err) {
        return { settings: currentSettings(), error: err };
      }
      if (baseBindings && trimmedOrig !== trimmedRepl) {
        const action = effective[trimmedOrig];
        delete effective[trimmedOrig];
        effective[trimmedRepl] = action;
      }
      if (trimmedOrig !== trimmedRepl) clean[trimmedOrig] = trimmedRepl;
    }
    staged.bindingRemaps = clean;
    reloadKeys = true;
  }

  const changed = Object.keys(staged).length > 0;
  if (changed) saveSettings(staged);
  const settings = currentSettings();
  if (changed) broadcastSettings(settings, { searchEngine, reloadKeys, reloadAndroid });
  return { settings };
});

ipcMain.on('awrit:set-search-engine', (event, id: unknown) => {
  if (typeof id !== 'string' || !SEARCH_ENGINES.some((e) => e.id === id)) return;
  const { managedViews } = require('./windows');
  const view = managedViews.find(
    (v: any) =>
      !v.destroyed &&
      !v.content.isDestroyed() &&
      v.content.webContents === event.sender &&
      event.senderFrame === v.content.webContents.mainFrame &&
      isCanonicalStartPageUrl(v.content.webContents.getURL()),
  );
  if (!view) return;
  saveSearchEngineSetting(id);
  broadcastSettings(currentSettings(), { searchEngine: id, skipContent: event.sender });
});
