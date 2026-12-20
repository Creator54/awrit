import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

function paintFixture(noPaint: boolean, freshName = (_write: number) => true) {
  const source = readFileSync(new URL('./paint.ts', import.meta.url), 'utf8');
  // Run the real registration functions without starting Electron or a terminal.
  const functions = source.slice(source.indexOf('const weakPaintedContents_'));
  const javascript = new Bun.Transpiler({ loader: 'ts' }).transformSync(
    functions.replaceAll('export function', 'function'),
  );
  const counts = { allocations: 0, bitmaps: 0, publications: 0 };
  const composites: boolean[] = [];
  const compositeRects: { width: number; height: number }[] = [];
  const compositedNames: string[] = [];
  const overlayHandlers = new Map<string, (...args: unknown[]) => void>();
  const cleanup = { listeners: 0, images: 0 };
  const transfers = { writes: 0, names: [] as string[], sizes: [] as number[] };
  const placement = (buffer: { nameBase64: string }) => {
    counts.publications++;
    transfers.names.push(buffer.nameBase64);
    return {
      free() {
        cleanup.images++;
      },
      replace() {},
      replacePlacement: placement,
    };
  };
  const handlers = new Map<string, (...args: unknown[]) => void>();
  const context = vm.createContext({
    Buffer,
    Uint8Array,
    options: { 'no-paint': noPaint },
    rememberTabThumbnail() {},
    features: { current: {} },
    ShmGraphicBuffer: class {
      nameBase64: string;
      constructor(size: number) {
        counts.allocations++;
        transfers.sizes.push(size);
        this.nameBase64 = `buffer-${counts.allocations}`;
      }
      write() {
        transfers.writes++;
        if (freshName(transfers.writes)) this.nameBase64 = `transfer-${transfers.writes}`;
      }
      writeFull() {
        transfers.writes++;
        if (freshName(transfers.writes)) this.nameBase64 = `transfer-${transfers.writes}`;
      }
      writeSolid() {
        transfers.writes++;
        if (freshName(transfers.writes)) this.nameBase64 = `transfer-${transfers.writes}`;
      }
      writeRect() {
        transfers.writes++;
        if (freshName(transfers.writes)) this.nameBase64 = `transfer-${transfers.writes}`;
      }
    },
    getWindowSize: () => ({ cols: 10, rows: 10, width: 10, height: 10 }),
    defaultOutput: { setModes() {}, startBatch() {}, endBatch() {} },
    defaultGraphics: { paintImage: placement },
    setModes() {},
    startBatch() {},
    endBatch() {},
    Mode: { pendingUpdate: 2026 },
    frameTrace: { now: () => 0, record() {}, skip() {} },
    paintImage: placement,
    window: {
      webContents: {
        on(event: string, handler: (...args: unknown[]) => void) {
          handlers.set(event, handler);
        },
        off(event: string, handler: (...args: unknown[]) => void) {
          if (handlers.get(event) === handler) handlers.delete(event);
          cleanup.listeners++;
        },
      },
    },
    overlay: {
      webContents: {
        on(event: string, handler: (...args: unknown[]) => void) {
          overlayHandlers.set(event, handler);
        },
        off(event: string, handler: (...args: unknown[]) => void) {
          if (overlayHandlers.get(event) === handler) overlayHandlers.delete(event);
        },
      },
    },
    container: {
      paintedContent: 0,
      loadFrame(_frame: number, buffer: { nameBase64: string }) {
        transfers.names.push(buffer.nameBase64);
        counts.publications++;
        return {
          composite(rect: { width: number; height: number }, blend = false) {
            compositeRects.push({ ...rect });
            composites.push(blend);
            compositedNames.push(buffer.nameBase64);
          },
          delete() {},
        };
      },
    },
    layout: { deviceLayout: { x: 0, y: 0, width: 10, height: 10 } },
  });
  vm.runInContext(`'use strict';\n${javascript}`, context);
  const image = {
    getSize: () => ({ width: 10, height: 10 }),
    toBitmap() {
      counts.bitmaps++;
      return Buffer.alloc(400);
    },
  };
  const opaqueImage = {
    getSize: () => ({ width: 10, height: 10 }),
    toBitmap() {
      counts.bitmaps++;
      const buf = Buffer.alloc(400);
      for (let i = 3; i < buf.length; i += 4) buf[i] = 255;
      return buf;
    },
  };
  return {
    context,
    counts,
    cleanup,
    handlers,
    overlayHandlers,
    composites,
    compositedNames,
    compositeRects,
    image,
    opaqueImage,
    transfers,
  };
}

test('remote toolbar submits a surface without allocating local graphics', () => {
  const fixture = paintFixture(false);
  const frames: { surface: string; width: number; height: number; z: number }[] = [];
  fixture.context.sink = { submit: (frame: (typeof frames)[number]) => frames.push(frame) };
  vm.runInContext(
    'painted = registerPaintedContent(container, window, layout, undefined, undefined, sink, {window: overlay, layout})',
    fixture.context,
  );
  fixture.overlayHandlers.get('paint')?.({}, {}, fixture.image);
  expect(frames).toHaveLength(1);
  expect(frames[0]).toMatchObject({ surface: 'toolbar', width: 10, height: 10, z: 1 });
  expect(fixture.counts.allocations).toBe(0);
  expect(fixture.counts.publications).toBe(0);
  vm.runInContext('layout.deviceLayout.x = 2; painted.refresh()', fixture.context);
  expect(frames).toHaveLength(2);
  expect(frames[1]).toMatchObject({ surface: 'toolbar', x: 2, z: 1 });
  expect(fixture.counts.bitmaps).toBe(1);
  vm.runInContext('painted.destroy()', fixture.context);
  expect(fixture.overlayHandlers.has('paint')).toBe(false);
});

test('toolbar blends into the restored page on every update and removes its listener', async () => {
  const fixture = paintFixture(false);
  vm.runInContext(
    'painted = registerPaintedContent(container, window, layout, undefined, undefined, undefined, {window: overlay, layout})',
    fixture.context,
  );
  await fixture.handlers.get('paint')?.({}, {}, fixture.image);
  const pubsBeforeOverlay = fixture.counts.publications;
  fixture.overlayHandlers.get('paint')?.({}, {}, fixture.opaqueImage);
  // Only the overlay frame is uploaded; the already-loaded full page frame is reused.
  expect(fixture.counts.publications).toBe(pubsBeforeOverlay + 1);
  expect(fixture.composites).toEqual([false, false, true]);
  const allocations = fixture.counts.allocations;
  fixture.overlayHandlers.get('paint')?.({}, {}, fixture.opaqueImage);
  expect(fixture.counts.allocations).toBe(allocations);
  expect(fixture.counts.publications).toBe(pubsBeforeOverlay + 2);
  await fixture.handlers.get('paint')?.({}, {}, fixture.image);
  expect(fixture.composites.slice(-2)).toEqual([false, true]);
  vm.runInContext('painted.refresh(); painted.refresh(); painted.destroy()', fixture.context);
  expect(fixture.composites.slice(-4)).toEqual([false, true, false, true]);
  expect(fixture.overlayHandlers.size).toBe(0);
  // Kitty consumes SHM names on upload; refresh must compose loaded frames, not upload again.
  expect(new Set(fixture.transfers.names).size).toBe(fixture.transfers.names.length);
});

test('fallback reuses wrappers only while native writes publish fresh names', async () => {
  for (const [freshName, allocations, writes] of [
    [() => true, 1, 3],
    [() => false, 3, 3],
    [(write: number) => write === 1, 3, 4],
  ] as const) {
    const fixture = paintFixture(false, freshName);
    vm.runInContext(
      'registerPaintedContentFallback(window, layout, undefined, {replacePlacement:true})',
      fixture.context,
    );
    const paint = fixture.handlers.get('paint');
    if (!paint) throw new Error('Paint listener was not registered');
    for (let frame = 0; frame < 3; frame++) await paint({}, {}, fixture.image);
    expect(fixture.counts.allocations).toBe(allocations);
    expect(fixture.transfers.writes).toBe(writes);
    expect(new Set(fixture.transfers.names).size).toBe(3);
  }
});

test('fallback replacement republishes retained pixels before another paint', async () => {
  const fixture = paintFixture(false);
  vm.runInContext('painted = registerPaintedContentFallback(window, layout);', fixture.context);
  await fixture.handlers.get('paint')?.({}, {}, fixture.image);
  const publications = fixture.counts.publications;
  vm.runInContext('replacement = registerPaintedContentFallback(window, layout); painted.destroy();', fixture.context);
  expect(fixture.counts.publications).toBeGreaterThan(publications);
  expect(fixture.handlers.has('paint')).toBe(true);
});

test('fallback allocates the new size before reusing a resized buffer', async () => {
  const fixture = paintFixture(false);
  vm.runInContext(
    'registerPaintedContentFallback(window, layout, undefined, {replacePlacement:true})',
    fixture.context,
  );
  const paint = fixture.handlers.get('paint');
  if (!paint) throw new Error('Paint listener was not registered');
  await paint({}, {}, fixture.image);
  const resized = { getSize: () => ({ width: 20, height: 10 }), toBitmap: () => Buffer.alloc(800) };
  await paint({}, {}, resized);
  await paint({}, {}, resized);
  expect(fixture.transfers.sizes).toEqual([400, 800]);
  expect(new Set(fixture.transfers.names).size).toBe(3);
});

test('no-paint skips conversion, allocation and publication in both paint paths', async () => {
  for (const animation of [true, false]) {
    const fixture = paintFixture(true);
    vm.runInContext(
      animation
        ? 'registerPaintedContent(container, window, layout)'
        : 'registerPaintedContentFallback(window, layout)',
      fixture.context,
    );
    const paint = fixture.handlers.get('paint');
    expect(paint).toBeFunction();
    if (!paint) throw new Error('Paint listener was not registered');
    await paint({}, {}, fixture.image);
    expect(fixture.counts).toEqual({ allocations: 0, bitmaps: 0, publications: 0 });
  }
});

test('inactive pages cannot allocate or publish frames into the selected page', async () => {
  for (const animation of [true, false]) {
    const fixture = paintFixture(false);
    vm.runInContext(
      animation
        ? 'registerPaintedContent(container, window, layout, undefined, () => false)'
        : 'registerPaintedContentFallback(window, layout, undefined, undefined, undefined, () => false)',
      fixture.context,
    );
    const paint = fixture.handlers.get('paint');
    if (!paint) throw new Error('Paint listener was not registered');
    await paint({}, {}, fixture.image);
    expect(fixture.counts).toEqual({ allocations: 0, bitmaps: 0, publications: 0 });
  }
});

test('enabled painting still converts and publishes in both paint paths', async () => {
  for (const animation of [true, false]) {
    const fixture = paintFixture(false);
    vm.runInContext(
      animation
        ? 'registerPaintedContent(container, window, layout)'
        : 'registerPaintedContentFallback(window, layout)',
      fixture.context,
    );
    const paint = fixture.handlers.get('paint');
    expect(paint).toBeFunction();
    if (!paint) throw new Error('Paint listener was not registered');
    await paint({}, {}, fixture.image);
    expect(fixture.counts).toEqual({ allocations: 1, bitmaps: 1, publications: 1 });
  }
});

test('no-paint skips initial images and listener registration', () => {
  const source = readFileSync(new URL('./windows.ts', import.meta.url), 'utf8');
  const block = source.slice(
    source.indexOf('  function registerPaints('),
    source.indexOf('  registerPaints(size);'),
  );
  const javascript = new Bun.Transpiler({ loader: 'ts' }).transformSync(block);
  const destructors = [() => {}];
  const refreshers = [() => {}];
  const context = vm.createContext({ noPaint: true, destructors, refreshers });
  vm.runInContext(`${javascript}\nregisterPaints({width:10,height:10});`, context);
  expect(destructors).toEqual([]);
  expect(refreshers).toEqual([]);
});

test('paint cleanup works when invoked as an unbound callback', async () => {
  for (const animation of [true, false]) {
    const fixture = paintFixture(false);
    const result = vm.runInContext(
      animation
        ? 'registerPaintedContent(container, window, layout)'
        : 'registerPaintedContentFallback(window, layout)',
      fixture.context,
    );
    const paint = fixture.handlers.get('paint');
    if (!paint) throw new Error('Paint listener was not registered');
    await paint({}, {}, fixture.image);
    expect(result.buffer).toBeDefined();
    const destroy = result.destroy;
    destroy();
    expect(result.buffer).toBeUndefined();
    expect(fixture.handlers.has('paint')).toBe(false);
    expect(fixture.cleanup.images).toBe(animation ? 0 : 1);
    destroy();
    expect(fixture.cleanup.images).toBe(animation ? 0 : 1);
    await paint({}, {}, fixture.image);
    expect(result.buffer).toBeUndefined();
    expect(fixture.counts).toEqual({ allocations: 1, bitmaps: 1, publications: 1 });
    expect(fixture.cleanup.images).toBe(animation ? 0 : 1);
  }
});

test('replacement painter restores page and review before the next Chromium paint', async () => {
  const fixture = paintFixture(false);
  vm.runInContext('painted = registerPaintedContent(container, window, layout, undefined, undefined, undefined, {window: overlay, layout});', fixture.context);
  await fixture.handlers.get('paint')?.({}, {}, fixture.image);
  fixture.overlayHandlers.get('paint')?.({}, {}, fixture.opaqueImage);
  const publications = fixture.counts.publications;
  vm.runInContext('layout.deviceLayout.width = 20; replacement = registerPaintedContent(container, window, layout, undefined, undefined, undefined, {window: overlay, layout}); painted.destroy();', fixture.context);
  expect(fixture.counts.publications).toBeGreaterThan(publications);
  expect(fixture.composites.at(-1)).toBe(true);
  // Kitty composition copies pixels; asking for the new width would exceed
  // the retained 10px source frame until Chromium paints at 20px.
  expect(fixture.compositeRects.at(-1)?.width).toBe(10);
  expect(fixture.overlayHandlers.has('paint')).toBe(true);
});

test('old-size toolbar frames are ignored after layout resize', () => {
  const fixture = paintFixture(false);
  vm.runInContext('registerPaintedContent(container, window, layout, undefined, undefined, undefined, {window: overlay, layout}); layout.deviceLayout.width = 20;', fixture.context);
  fixture.overlayHandlers.get('paint')?.({}, {}, fixture.image);
  expect(fixture.counts.publications).toBe(0);
});

test('toolbar repaint composites without waiting for a page paint after resize', () => {
  const fixture = paintFixture(false);
  vm.runInContext(
    'globalThis.result = registerPaintedContent(container, window, layout, undefined, undefined, undefined, {window: overlay, layout});',
    fixture.context,
  );
  fixture.overlayHandlers.get('paint')?.({}, {}, fixture.opaqueImage);
  // 1 loadFrame for cover + 1 loadFrame for overlay (no duplicate drawCover upload).
  expect(fixture.counts.publications).toBe(2);
  expect(fixture.composites).toEqual([false, true]);
  expect(fixture.handlers.has('paint')).toBe(true);
});

test('thumbnail caching can be disabled and fallback flash killer retires on dark frames', async () => {
  const animated = paintFixture(false);
  let thumbnails = 0;
  animated.context.rememberTabThumbnail = () => {
    thumbnails++;
  };
  vm.runInContext(
    'registerPaintedContent(container, window, layout, undefined, undefined, undefined, undefined, false);',
    animated.context,
  );
  await animated.handlers.get('paint')?.({}, {}, animated.image);
  expect(thumbnails).toBe(0);

  const fallback = paintFixture(false);
  let whiteChecks = 0;
  fallback.context.window.paintCount = 5;
  fallback.context.isMostlyWhite = () => {
    whiteChecks++;
    return false;
  };
  vm.runInContext(
    'registerPaintedContentFallback(window, layout, undefined, {replacePlacement:true}, undefined, undefined, false);',
    fallback.context,
  );
  const paint = fallback.handlers.get('paint');
  if (!paint) throw new Error('Paint listener was not registered');
  for (let i = 0; i < 65; i++) {
    await paint({}, {}, fallback.image);
  }
  expect(whiteChecks).toBe(55);
  expect(fallback.context.window.paintCount).toBe(60);
});

test('credit drop triggers catch-up invalidate on next ACK for animated, fallback, and overlay paths', async () => {
  for (const animation of [true, false]) {
    const fixture = paintFixture(false);
    let canPaint = false;
    let invalidates = 0;
    let overlayInvalidates = 0;
    let listener: (() => void) | undefined;
    fixture.context.window.webContents.invalidate = () => {
      invalidates++;
    };
    fixture.context.overlay.webContents.invalidate = () => {
      overlayInvalidates++;
    };
    fixture.context.terminal = {
      settings: {},
      features: {},
      size: { cols: 10, rows: 10, width: 10, height: 10 },
      canPaint: () => canPaint,
      onCredit: (fn: () => void) => {
        listener = fn;
        return () => {
          if (listener === fn) listener = undefined;
        };
      },
      output: { setModes() {}, startBatch() {}, endBatch() {} },
      graphics: { paintImage: fixture.context.paintImage },
    };
    const painted = vm.runInContext(
      animation
        ? 'registerPaintedContent(container, window, layout, terminal, undefined, undefined, {window: overlay, layout})'
        : 'registerPaintedContentFallback(window, layout, undefined, {}, terminal)',
      fixture.context,
    );
    const paint = fixture.handlers.get('paint');
    if (!paint) throw new Error('Paint listener was not registered');
    await paint({}, {}, fixture.image);
    if (animation) fixture.overlayHandlers.get('paint')?.({}, {}, fixture.image);
    expect(fixture.counts.publications).toBe(0);
    expect(invalidates).toBe(0);
    expect(overlayInvalidates).toBe(0);

    canPaint = true;
    listener?.();
    expect(invalidates).toBe(1);
    expect(overlayInvalidates).toBe(animation ? 1 : 0);
    listener?.();
    expect(invalidates).toBe(1);
    expect(overlayInvalidates).toBe(animation ? 1 : 0);

    canPaint = false;
    await paint({}, {}, fixture.image);
    painted.destroy();
    expect(listener).toBeUndefined();
  }
});

test('dirty rects upload cropped SHM sub-buffers at 1x scale and fall back on HiDPI mismatch or overlay', async () => {
  const fixture = paintFixture(false);
  fixture.context.layout.deviceLayout = { x: 10, y: 20, width: 10, height: 10 };
  const written: Array<{ len: number; width: number; firstByte: number; rect?: { x: number; y: number; width: number; height: number } }> = [];
  const BaseShm = fixture.context.ShmGraphicBuffer;
  fixture.context.ShmGraphicBuffer = class extends BaseShm {
    write(buf: Buffer, width: number) {
      written.push({ len: buf.length, width, firstByte: buf[0] ?? -1 });
      super.write(buf, width);
    }
    writeFull(buf: Buffer, width: number) {
      written.push({ len: buf.length, width, firstByte: buf[0] ?? -1 });
      super.writeFull(buf, width);
    }
    writeRect(buf: Buffer, width: number, rect: { x: number; y: number; width: number; height: number }) {
      const offset = (rect.y * width + rect.x) * 4;
      written.push({ len: rect.width * rect.height * 4, width: rect.width, firstByte: buf[offset] ?? -1, rect });
      super.writeRect(buf, width, rect);
    }
  };
  vm.runInContext(
    'registerPaintedContent(container, window, layout, undefined, undefined, undefined, {window: overlay, layout})',
    fixture.context,
  );
  const paint = fixture.handlers.get('paint');
  if (!paint) throw new Error('Paint listener was not registered');

  const full = Buffer.alloc(400, 1);
  // Row 3, Col 2 in 10px wide BGRA image starts at byte (3 * 10 + 2) * 4 = 128
  full[128] = 77;
  const img = {
    getSize: () => ({ width: 10, height: 10 }),
    toBitmap: () => full,
  };

  await paint({}, { x: 0, y: 0, width: 10, height: 10 }, img);
  expect(written.at(-1)).toEqual({ len: 400, width: 10, firstByte: 1 });
  expect(fixture.compositeRects.at(-1)).toEqual({ x: 10, y: 20, width: 10, height: 10 });

  await paint({}, { x: 2, y: 3, width: 4, height: 2 }, img);
  expect(fixture.transfers.sizes).toEqual([400, 32]);
  expect(written.at(-1)).toEqual({ len: 32, width: 4, firstByte: 77, rect: { x: 2, y: 3, width: 4, height: 2 } });
  expect(fixture.compositeRects.at(-1)).toEqual({ x: 12, y: 23, width: 4, height: 2 });

  fixture.context.window.getContentSize = () => [5, 5];
  await paint({}, { x: 2, y: 3, width: 4, height: 2 }, img);
  expect(written.at(-1)).toEqual({ len: 400, width: 10, firstByte: 1 });
  expect(fixture.compositeRects.at(-1)).toEqual({ x: 10, y: 20, width: 10, height: 10 });

  fixture.context.window.getContentSize = () => [10, 10];
  fixture.overlayHandlers.get('paint')?.({}, {}, fixture.opaqueImage);
  await paint({}, { x: 2, y: 3, width: 4, height: 2 }, img);
  expect(written.at(-1)).toEqual({ len: 400, width: 10, firstByte: 1 });
  expect(fixture.compositeRects.at(-1)).toEqual({ x: 10, y: 20, width: 10, height: 10 });

  // Closing the overlay (all-zero alpha) clears its frame and re-enables partial dirty rects.
  const pubsBeforeClear = fixture.counts.publications;
  fixture.overlayHandlers.get('paint')?.({}, {}, fixture.image);
  expect(fixture.counts.publications).toBe(pubsBeforeClear);
  fixture.overlayHandlers.get('paint')?.({}, {}, fixture.image);
  expect(fixture.counts.publications).toBe(pubsBeforeClear);
  await paint({}, { x: 2, y: 3, width: 4, height: 2 }, img);
  expect(written.at(-1)).toEqual({ len: 32, width: 4, firstByte: 77, rect: { x: 2, y: 3, width: 4, height: 2 } });
});

test('non-overlapping overlay keeps partial dirty-rect upload and skips overlay re-blend', async () => {
  const fixture = paintFixture(false);
  fixture.context.layout.deviceLayout = { x: 0, y: 0, width: 10, height: 10 };
  const overlayLayout = { deviceLayout: { x: 0, y: 0, width: 10, height: 2 } };
  fixture.context.overlayLayout = overlayLayout;
  const overlayImg = {
    getSize: () => ({ width: 10, height: 2 }),
    toBitmap: () => {
      const buf = Buffer.alloc(80);
      for (let i = 3; i < buf.length; i += 4) buf[i] = 255;
      return buf;
    },
  };
  vm.runInContext(
    'registerPaintedContent(container, window, layout, undefined, undefined, undefined, {window: overlay, layout: overlayLayout})',
    fixture.context,
  );
  const paint = fixture.handlers.get('paint');
  if (!paint) throw new Error('Paint listener was not registered');

  await paint({}, { x: 0, y: 0, width: 10, height: 10 }, fixture.image);
  fixture.overlayHandlers.get('paint')?.({}, {}, overlayImg);
  const blendsBefore = fixture.composites.length;

  await paint({}, { x: 2, y: 5, width: 4, height: 2 }, fixture.image);
  expect(fixture.compositeRects.at(-1)).toEqual({ x: 2, y: 5, width: 4, height: 2 });
  expect(fixture.composites.length).toBe(blendsBefore + 1);
  expect(fixture.composites.at(-1)).toBe(false);
});

test('tab thumbnail encoding runs after endBatch completes', async () => {
  const fixture = paintFixture(false);
  const order: string[] = [];
  fixture.context.defaultOutput.endBatch = () => order.push('endBatch');
  fixture.context.rememberTabThumbnail = () => order.push('thumbnail');
  vm.runInContext('registerPaintedContent(container, window, layout)', fixture.context);
  await fixture.handlers.get('paint')?.({}, {}, fixture.image);
  expect(order).toEqual(['endBatch', 'thumbnail']);
});

test('partial animated paint uses image.crop().toBitmap() and patches lastBitmap in place', async () => {
  const fixture = paintFixture(false);
  let fullCalls = 0;
  let cropRect: { x: number; y: number; width: number; height: number } | undefined;
  const full = Buffer.alloc(400, 1);
  const cropped = Buffer.alloc(4 * 2 * 4, 99);
  const img = {
    getSize: () => ({ width: 10, height: 10 }),
    toBitmap: () => {
      fullCalls++;
      return full;
    },
    crop: (rect: { x: number; y: number; width: number; height: number }) => {
      cropRect = rect;
      return { toBitmap: () => cropped };
    },
  };
  const painted = vm.runInContext('registerPaintedContent(container, window, layout)', fixture.context);
  const paint = fixture.handlers.get('paint');
  if (!paint) throw new Error('Paint listener was not registered');

  await paint({}, { x: 0, y: 0, width: 10, height: 10 }, img);
  expect(fullCalls).toBe(1);
  await paint({}, { x: 2, y: 3, width: 4, height: 2 }, img);
  expect(fullCalls).toBe(1);
  expect(cropRect).toEqual({ x: 2, y: 3, width: 4, height: 2 });
  const snap = painted.snapshot().bitmap;
  expect(snap[(3 * 10 + 2) * 4]).toBe(99);
  expect(snap[0]).toBe(1);
});

