import { expect, spyOn, test } from 'bun:test';
import type { AdbServerInstance } from '../adb/adbControl';
import type { TerminalContext } from '../terminal/context';
import type { WindowView } from '../windows';
import { decodeAttach } from './attach';
import { createPaneSession, type PaneSessionDeps } from './paneSession';

const attach = {
  type: 'attach',
  version: 1,
  build: 'test-build',
  debugPort: 'disabled',
  url: 'https://example.com',
  settings: { overlay: false, design: false, transparent: false, noPaint: false, debugPaint: false },
  size: { width: 800, height: 600, cols: 80, rows: 30 },
  features: { keyboard: true, images: true, loadFrame: true, compositeFrame: true },
};
const companion = { text: 'Hello', layout: 'text-left' as const, columns: { text: 50, media: 50 } };

function fakePage(events: string[], destroy = () => events.push('page.destroy')): WindowView {
  // Only the members this pane touches; the rest of WindowView drives Electron windows.
  return {
    content: { webContents: { id: 1, on: () => {} } },
    toolbar: { webContents: { send: () => {} }, focusOnWebView: () => {} },
    relayout: () => {},
    destroy,
  } as unknown as WindowView;
}

function harness(events: string[], options: { extra?: Record<string, unknown>; destroy?: () => void; createWindow?: PaneSessionDeps['createWindow']; createAdbControl?: PaneSessionDeps['createAdbControl']; resizeKittyWindow?: PaneSessionDeps['resizeKittyWindow']; identity?: { kittyWindowId?: string } } = {}) {
  const request = decodeAttach({ ...attach, ...options.extra }, 'test-build');
  const agentPanes: PaneSessionDeps['agentPanes'] = new Map();
  // The profile session is opaque here; only its presence matters before the window opens.
  const fakeProfileSession = {} as unknown as Awaited<
    ReturnType<PaneSessionDeps['getProfileSession']>
  >;
  const stream = {
    url: 'http://127.0.0.1:1/stream',
    port: 1,
    device: 'phone',
    resolution: () => ({ width: 720, height: 1280 }),
    resize: () => {},
    stop: () => events.push('stream.stop'),
  } as unknown as AdbServerInstance;
  const terminal = {
    id: 'pane',
    identity: options.identity ?? {},
    size: request.size,
    output: {},
    acknowledgeGraphics: () => {},
    dispose: () => events.push('terminal.dispose'),
  };
  const deps: PaneSessionDeps = {
    connectionId: 'pane-1',
    build: 'test-build',
    socket: { destroyed: false, end: () => events.push('socket.end'), destroy: () => events.push('socket.destroy') },
    output: { writeOutput: () => true, writeControl: () => true },
    assetDirectory: '/tmp/lumek-assets',
    getConfig: () => ({ homepage: 'https://example.com' }),
    agentPanes,
    request,
    createTerminal: () => terminal as unknown as TerminalContext,
    createWindow: options.createWindow ?? (async () => fakePage(events, options.destroy)),
    createInputHandler: () => ({
      handleInput: () => false,
      setDismissOverlayHandler: () => {},
      dispose: () => events.push('handle.dispose'),
    }),
    getProfileSession: async () => fakeProfileSession,
    createAdbControl: options.createAdbControl ?? (async () => stream),
    createCompanionFile: () => ({
      filePath: '/tmp/lumek-companion/index.html',
      cleanup: () => events.push('companion.cleanup'),
    }),
    resizeKittyWindow: options.resizeKittyWindow,
  };
  return { session: createPaneSession(deps), agentPanes };
}

/** The attach chain awaits the profile session and the window, so settle microtasks. */
function settle(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

test('initial page creation failure is reported before closing the unregistered pane', async () => {
  const events: string[] = [];
  const failure = new Error('test window creation failed');
  const report = spyOn(console, 'error').mockImplementation(() => { events.push('error.report'); });
  let session: ReturnType<typeof createPaneSession> | undefined;
  try {
    const created = harness(events, { createWindow: async () => { throw failure; } });
    session = created.session;
    await settle();
    expect(report).toHaveBeenCalledWith('Initial viewer creation failed:', failure);
    expect(events).toEqual(['error.report', 'socket.destroy']);
    expect(created.agentPanes.size).toBe(0);
  } finally {
    session?.close();
    report.mockRestore();
  }
});

test('first page calls relayout(true) after becoming active so paints register', async () => {
  const events: string[] = [];
  let isActiveAtCreate: boolean | undefined;
  let isActiveAtRelayout: boolean | undefined;
  let checkActive: (() => boolean) | undefined;
  const { session } = harness(events, {
    createWindow: async (_size, _url, options) => {
      checkActive = options.isActive;
      isActiveAtCreate = options.isActive?.();
      return {
        ...fakePage(events),
        relayout: (force?: boolean) => {
          isActiveAtRelayout = checkActive?.();
          events.push(`relayout:${Boolean(force)}`);
        },
      } as unknown as WindowView;
    },
  });
  await settle();
  expect(isActiveAtCreate).toBe(false);
  expect(isActiveAtRelayout).toBe(true);
  expect(events).toContain('relayout:true');
  session.close();
});

test('close destroys the page, input handler and terminal once, in order', async () => {
  const events: string[] = [];
  const { session, agentPanes } = harness(events);
  await settle();
  expect(agentPanes.size).toBe(1);

  session.close();
  session.close();

  expect(events).toEqual(['handle.dispose', 'page.destroy', 'terminal.dispose']);
  expect(agentPanes.size).toBe(0);
});

test('close stops the Android stream and companion cleanup once', async () => {
  const android: string[] = [];
  const stream = harness(android, { extra: { android: { maxSize: 720 } } });
  await settle();
  stream.session.close();
  stream.session.close();
  expect(android).toEqual(['handle.dispose', 'page.destroy', 'stream.stop', 'terminal.dispose']);

  const files: string[] = [];
  const companionSession = harness(files, { extra: { companion } });
  await settle();
  companionSession.session.close();
  companionSession.session.close();
  expect(files).toEqual(['handle.dispose', 'page.destroy', 'companion.cleanup', 'terminal.dispose']);
});

test('close during asynchronous window creation destroys the late page without registering it', async () => {
  const events: string[] = [];
  let finish!: (page: WindowView) => void;
  const pending = new Promise<WindowView>(resolve => { finish = resolve; });
  const { session, agentPanes } = harness(events, { createWindow: () => pending });
  await settle();
  session.close();
  finish(fakePage(events));
  await settle();
  expect(events).toEqual(['terminal.dispose', 'page.destroy']);
  expect(agentPanes.size).toBe(0);
});

test('close during Android startup stops the late stream without creating a window', async () => {
  const events: string[] = [];
  let finish!: (stream: AdbServerInstance) => void;
  const pending = new Promise<AdbServerInstance>(resolve => { finish = resolve; });
  const { session, agentPanes } = harness(events, {
    extra: { android: { maxSize: 720 } },
    createAdbControl: () => pending,
    createWindow: async () => { throw new Error('closed session must not create a window'); },
  });
  session.close();
  finish({ stop: () => events.push('stream.stop') } as unknown as AdbServerInstance);
  await settle();
  expect(events).toEqual(['terminal.dispose', 'stream.stop']);
  expect(agentPanes.size).toBe(0);
});

test('a throwing teardown step still runs the rest and rethrows', async () => {
  const events: string[] = [];
  const { session } = harness(events, {
    extra: { android: { maxSize: 720 } },
    destroy: () => {
      throw new Error('destroy failed');
    },
  });
  await settle();

  expect(() => session.close()).toThrow('destroy failed');
  expect(events).toEqual(['handle.dispose', 'stream.stop', 'terminal.dispose']);
  expect(() => session.close()).not.toThrow();
});

test('Android split fits pane width to phone aspect ratio and skips overlays', async () => {
  const resizes: Array<{ id: string; increment: number }> = [];
  harness([], {
    extra: { android: { maxSize: 720 }, size: { width: 800, height: 1000, cols: 80, rows: 50 } },
    identity: { kittyWindowId: '42' },
    resizeKittyWindow: async (id, increment) => {
      resizes.push({ id, increment });
      return true;
    },
  });
  await settle();
  expect(resizes).toEqual([{ id: '42', increment: -25 }]);

  harness([], {
    extra: {
      android: { maxSize: 720 },
      size: { width: 800, height: 1000, cols: 80, rows: 50 },
      settings: { ...attach.settings, overlay: true },
    },
    identity: { kittyWindowId: '43' },
    resizeKittyWindow: async (id, increment) => {
      resizes.push({ id, increment });
      return true;
    },
  });
  await settle();
  expect(resizes).toHaveLength(1);
});

test('newWindow closes previous tab overlays, focuses new tab, and updates pane title on switch', async () => {
  const events: string[] = [];
  const titles: string[] = [];
  let pageSeq = 0;
  let capturedTerminal!: TerminalContext;
  const pageState: Array<{
    omniboxVisible: boolean;
    keyHelpVisible: boolean;
    findVisible: boolean;
    title: string;
  }> = [];

  const { session, agentPanes } = harness(events, {
    createWindow: async (_size, _url, options) => {
      const idx = ++pageSeq;
      if (options.terminal) capturedTerminal = options.terminal;
      const state = {
        omniboxVisible: idx === 1,
        keyHelpVisible: idx === 1,
        findVisible: idx === 1,
        title: `Tab ${idx}`,
      };
      pageState.push(state);
      return {
        get omniboxVisible() { return state.omniboxVisible; },
        get keyHelpVisible() { return state.keyHelpVisible; },
        get findVisible() { return state.findVisible; },
        toggleOmnibox: () => { state.omniboxVisible = !state.omniboxVisible; events.push(`p${idx}.toggleOmnibox`); },
        toggleKeyHelp: () => { state.keyHelpVisible = !state.keyHelpVisible; events.push(`p${idx}.toggleKeyHelp`); },
        toggleFind: () => { state.findVisible = !state.findVisible; events.push(`p${idx}.toggleFind`); },
        content: {
          webContents: {
            id: idx,
            on: () => {},
            getTitle: () => state.title,
            getURL: () => `https://tab${idx}.example`,
            isDestroyed: () => false,
          },
        },
        toolbar: { webContents: { send: () => {} }, focusOnWebView: () => {} },
        focusedContent: { focus: () => events.push(`p${idx}.focus`) },
        relayout: () => events.push(`p${idx}.relayout`),
        destroy: () => events.push(`p${idx}.destroy`),
      } as unknown as WindowView;
    },
  });
  await settle();
  capturedTerminal.output.setTitle = (title: string) => titles.push(title);

  // Open a second tab while overlays are open on tab 1.
  capturedTerminal.actions?.newWindow('https://tab2.example');
  await settle();

  expect(pageState[0].omniboxVisible).toBe(false);
  expect(pageState[0].keyHelpVisible).toBe(false);
  expect(pageState[0].findVisible).toBe(false);
  expect(events).toContain('p2.focus');
  expect(agentPanes.get('pane-1')?.view.content.webContents.id).toBe(2);
  expect(titles).toEqual(['Tab 2']);

  // Switching back to tab 1 updates terminal title to Tab 1.
  capturedTerminal.actions?.select(0);
  expect(titles).toEqual(['Tab 2', 'Tab 1']);
  expect(agentPanes.get('pane-1')?.view.content.webContents.id).toBe(1);

  session.close();
});

test('closeTabAt stops only the closed Android tab stream', async () => {
  const events: string[] = [];
  let pageSeq = 0;
  let capturedTerminal!: TerminalContext;

  const { session } = harness(events, {
    extra: { android: { maxSize: 720 } },
    createWindow: async (_size, _url, options) => {
      const idx = ++pageSeq;
      if (options.terminal) capturedTerminal = options.terminal;
      return {
        content: {
          webContents: {
            id: idx,
            on: () => {},
            getTitle: () => `Tab ${idx}`,
            getURL: () => `https://tab${idx}.example`,
            isDestroyed: () => false,
          },
        },
        toolbar: { webContents: { send: () => {} }, focusOnWebView: () => {} },
        focusedContent: { focus: () => {} },
        relayout: () => {},
        destroy: () => events.push(`p${idx}.destroy`),
      } as unknown as WindowView;
    },
  });
  await settle();

  capturedTerminal.actions?.newWindow('https://web.example');
  await settle();

  // Tab 0 is the Android tab (background now); closing it stops its stream immediately
  // and must not push its dead loopback stream URL onto the reopen stack.
  expect(capturedTerminal.actions?.closeTabAt(0)).toBe(true);
  expect(events).toEqual(['stream.stop', 'p1.destroy']);
  expect(capturedTerminal.actions?.reopenClosedTab()).toBe(false);

  // Closing the session destroys only the remaining web tab and does not double-stop the stream.
  events.length = 0;
  session.close();
  expect(events).toEqual(['handle.dispose', 'p2.destroy', 'terminal.dispose']);
});

test('reopenClosedTab restores closed http tabs in LIFO order and ignores blank URLs', async () => {
  const opened: string[] = [];
  let pageSeq = 0;
  let capturedTerminal!: TerminalContext;
  const urls = ['', 'https://first.example/', 'about:blank', 'https://second.example/'];

  const { session } = harness([], {
    createWindow: async (_size, url, options) => {
      const idx = pageSeq++;
      opened.push(url);
      if (options.terminal) capturedTerminal = options.terminal;
      const pageUrl = urls[idx] ?? url;
      return {
        content: {
          webContents: {
            id: idx + 1,
            on: () => {},
            getTitle: () => `Page ${idx + 1}`,
            getURL: () => pageUrl,
            isDestroyed: () => false,
          },
        },
        toolbar: { webContents: { send: () => {} }, focusOnWebView: () => {} },
        focusedContent: { focus: () => {} },
        relayout: () => {},
        destroy: () => {},
      } as unknown as WindowView;
    },
  });
  await settle();
  expect(capturedTerminal.actions?.reopenClosedTab()).toBe(false);

  capturedTerminal.actions?.newWindow('https://first.example/');
  await settle();
  capturedTerminal.actions?.newWindow('about:blank');
  await settle();
  capturedTerminal.actions?.newWindow('https://second.example/');
  await settle();

  // Close second (http), about:blank (ignored), and first (http).
  capturedTerminal.actions?.closeTabAt(3);
  capturedTerminal.actions?.closeTabAt(2);
  capturedTerminal.actions?.closeTabAt(1);

  expect(capturedTerminal.actions?.reopenClosedTab()).toBe(true);
  await settle();
  expect(capturedTerminal.actions?.reopenClosedTab()).toBe(true);
  await settle();
  expect(capturedTerminal.actions?.reopenClosedTab()).toBe(false);

  expect(opened.slice(-2)).toEqual(['https://first.example/', 'https://second.example/']);
  session.close();
});
