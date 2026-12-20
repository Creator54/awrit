import { frameTrace } from './frameTrace';
import { ShmGraphicBuffer, getWindowSize as rawGetWindowSize } from 'awrit-native-rs';
import { rememberTabThumbnail } from './tabThumbnail';
import type { BrowserWindow, NativeImage, Rectangle } from 'electron';
import { abort } from './abort';
import { options } from './args';
import { console_ } from './console';
import { features } from './features';
import type { LayoutNode } from './layout';
import {
  type AnimationFrame,
  type InitialFrame,
  type PaintedImage,
  paintImage,
} from './tty/kittyGraphics';
import { Mode } from './tty/output';
import type { TerminalContext } from './terminal/context';
import type { FrameSink } from './remote/frameSink';
import * as defaultOutput from './tty/output';

export function getWindowSize() {
  try {
    return rawGetWindowSize();
  } catch (e) {
    console_.error('Failed to get window size:', e);
    return { width: 0, height: 0, cols: 0, rows: 0 };
  }
}

type PaintedContent = {
  frame?: AnimationFrame;
  buffer?: ShmGraphicBuffer;
  size?: number;
  expectedWinSize?: {
    width: number;
    height: number;
  };
  snapshot?(): { bitmap?: Buffer; size?: { width: number; height: number }; overlayBitmap?: Buffer; overlaySize?: { width: number; height: number } };
  refresh(): void;
  destroy(): void;
};

/**
 * Deterministic "mostly white" test used by the flash-killer.
 *
 * Random sampling (the previous approach) gave different verdicts on every
 * frame, so a white page could randomly sample non-white pixels and flash,
 * while a real page could randomly sample white pixels and get over-suppressed.
 * A fixed stride over the bitmap is deterministic and far cheaper to reason about.
 */
function isMostlyWhite(buffer: Buffer, width: number, height: number): boolean {
  const totalPixels = width * height;
  if (totalPixels === 0) return false;
  // Sample at a fixed stride: covers the whole frame evenly, ~1 sample per 4k pixels.
  const stride = Math.max(1, Math.floor(totalPixels / 200));
  let whitePixels = 0;
  let sampled = 0;
  for (let p = 0; p < totalPixels; p += stride) {
    const idx = p * 4;
    if (buffer[idx] > 240 && buffer[idx + 1] > 240 && buffer[idx + 2] > 240) {
      whitePixels++;
    }
    sampled++;
  }
  // Require > 90% of sampled pixels to be near-white to keep the page hidden.
  return sampled > 0 && whitePixels / sampled > 0.9;
}

const weakPaintedContents_ = new WeakMap<BrowserWindow, PaintedContent>();

function hasOpaquePixels(bitmap: Buffer): boolean {
  for (let i = 3; i < bitmap.length; i += 4) {
    if (bitmap[i] !== 0) return true;
  }
  return false;
}

// assumes animation is supported
/** One BGRA cover pixel in the terminal background (black when Kitty did not report it); `clear` makes it see-through. */
export function coverPixel(terminal?: TerminalContext, clear = false): Uint8Array {
  const hex = terminal?.identity.terminalBackground?.slice(1) ?? '000000';
  const [r, g, b] = [0, 2, 4].map(i => Number.parseInt(hex.slice(i, i + 2), 16));
  return Uint8Array.from([b, g, r, clear ? 0 : 255]);
}

export function registerPaintedContent(
  containerFrame: InitialFrame,
  w: BrowserWindow,
  layoutNode: LayoutNode,
  terminal?: TerminalContext,
  isActive: () => boolean = () => true,
  sink?: FrameSink,
  overlay?: { window: BrowserWindow; layout: LayoutNode },
  cacheThumbnail = true,
): PaintedContent {
  const { setModes, startBatch, endBatch } = terminal?.output ?? defaultOutput;
  const contents = w.webContents;
  const frameNumber = 2 + containerFrame.paintedContent++;

  const previous = weakPaintedContents_.get(w)?.snapshot?.();
  let lastImageSize = previous?.size;
  let lastBitmap = previous?.bitmap;
  let blackBuffer: ShmGraphicBuffer | undefined;
  let blackSize = 0;
  let overlayBitmap: Buffer | undefined;
  let overlayBuffer: ShmGraphicBuffer | undefined;
  let overlayFrame: AnimationFrame | undefined;
  let contentFrame: AnimationFrame | undefined;
  let coverFrame: AnimationFrame | undefined;
  let coverFrameNumber: number | undefined;
  let coverSize: { width: number; height: number } | undefined;
  let overlaySize: { width: number; height: number } | undefined;
  let overlayHasPixels = false;
  let contentFrameValid = false;
  let missedPaint = false;
  let missedOverlay = false;
  let fullFrameLoaded = false;
  let dirtyBuffer: ShmGraphicBuffer | undefined;
  let dirtyBufferSize = 0;
  const overlayFrameNumber = overlay ? 2 + containerFrame.paintedContent++ : undefined;

  // Kitty composition copies pixels, not scales; retained resize frames
  // can be smaller than the new viewport until Chromium paints again.
  function copyRect(size: { width: number; height: number }, node: LayoutNode) {
    return { ...node.deviceLayout,
      width: Math.min(size.width, node.deviceLayout.width),
      height: Math.min(size.height, node.deviceLayout.height) };
  }

  function rectsOverlap(a: Rectangle, b: Rectangle) {
    return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
  }

  function drawOverlay() {
    if (!overlayHasPixels || !overlay || !overlayBuffer || !overlaySize || overlayFrameNumber === undefined) return;
    overlayFrame?.composite(copyRect(overlaySize, overlay.layout), true);
  }

  function compositeCurrentFrames() {
    if (!contentFrame || !lastImageSize || (terminal && !terminal.canPaint())) return false;
    startBatch();
    try {
      setModes([Mode.pendingUpdate], true);
      contentFrame.composite(copyRect(lastImageSize, layoutNode));
      drawOverlay();
    } finally {
      setModes([Mode.pendingUpdate], false);
      endBatch();
    }
    return true;
  }

  function submitOverlay() {
    if (!sink || !overlay || !overlayBitmap || !overlaySize) return;
    sink.submit({
      surface: 'toolbar',
      bitmap: overlayBitmap,
      width: overlaySize.width,
      height: overlaySize.height,
      x: overlay.layout.deviceLayout.x,
      y: overlay.layout.deviceLayout.y,
      z: 1,
    });
  }

  function paintOverlay(_: unknown, _dirty: Rectangle, image: NativeImage) {
    if (destroyed || !isActive() || (terminal?.settings.noPaint ?? options['no-paint'])) return;
    if (terminal && !terminal.canPaint()) {
      missedOverlay = true;
      return;
    }
    missedOverlay = false;
    const size = image.getSize();
    if (!size.width || !size.height) return;
    // Electron can deliver a queued pre-resize frame after the layout changes.
    if (!overlay || size.width !== overlay.layout.deviceLayout.width || size.height !== overlay.layout.deviceLayout.height) return;
    if (sink) {
      overlayBitmap = image.toBitmap();
      overlaySize = size;
      submitOverlay();
      return;
    }
    const startedAt = frameTrace.enabled ? frameTrace.now() : 0;
    try {
      const nextBitmap = image.toBitmap();
      const hasPixels = hasOpaquePixels(nextBitmap);
      if (!hasPixels) {
        if (!overlayHasPixels) return;
        // Overlay just cleared: release its frame so partial page dirty-rects resume.
        overlayHasPixels = false;
        overlayBitmap = undefined;
        overlayFrame?.delete();
        overlayFrame = undefined;
        if (!contentFrameValid || !compositeCurrentFrames()) result.refresh();
        return;
      }
      if (!overlayBuffer || overlaySize?.width !== size.width || overlaySize.height !== size.height) {
        overlayBuffer = new ShmGraphicBuffer(size.width * size.height * 4);
      }
      overlayHasPixels = true;
      overlayBitmap = nextBitmap;
      overlayBuffer.writeFull(overlayBitmap, size.width);
      overlaySize = size;
      // A blank page may not emit a paint after resize. Initialize its slot
      // before uploading the toolbar so frame numbers remain contiguous.
      if (!contentFrame && !coverFrame) drawCover(false);
      if (overlayFrameNumber !== undefined) {
        overlayFrame = containerFrame.loadFrame(overlayFrameNumber, overlayBuffer, size);
      }
      // Reuse the already-uploaded full page frame instead of re-copying and re-uploading it.
      if (!contentFrameValid || !compositeCurrentFrames()) {
        if (!lastImageSize && coverFrame) compositeCover();
        else result.refresh();
      }
    } finally {
      if (frameTrace.enabled) frameTrace.record('overlay', startedAt);
    }
  }

  if (!(terminal?.features ?? features.current)) {
    console_.error('No features available');
    abort();
  }

  let destroyed = false;
  const result: PaintedContent = {
    snapshot: () => ({ bitmap: lastBitmap, size: lastImageSize, overlayBitmap, overlaySize }),
    refresh() {
      if (sink && isActive() && !destroyed) submitOverlay();
      if (sink) {
        if (isActive() && !destroyed) submitFrame();
        return;
      }
      if (!lastImageSize && isActive() && !destroyed) {
        drawCover();
        return;
      }
      if (
        isActive() &&
        !destroyed &&
        result.buffer &&
        lastImageSize &&
        (!terminal || terminal.canPaint())
      ) {
        startBatch();
        try {
          setModes([Mode.pendingUpdate], true);
          // The blank fill and the page share a slot; restore the retained page.
          if (lastBitmap) {
            result.buffer.writeFull(lastBitmap, lastImageSize.width);
            fullFrameLoaded = true;
          }
          contentFrame = containerFrame.loadFrame(frameNumber, result.buffer, lastImageSize);
          contentFrameValid = true;
          contentFrame.composite(copyRect(lastImageSize, layoutNode));
          drawOverlay();
        } finally {
          setModes([Mode.pendingUpdate], false);
          endBatch();
        }
      }
    },
    destroy() {
      destroyed = true;
      unsubscribeCredit?.();
      missedPaint = false;
      missedOverlay = false;
      contents.off('paint', paint);
      overlay?.window.webContents.off('paint', paintOverlay);
      overlayFrame?.delete();
      contentFrame?.delete();
      coverFrame?.delete();
      overlayFrame = contentFrame = coverFrame = undefined;
      overlayBuffer = undefined;
      overlayBitmap = undefined;
      dirtyBuffer = undefined;
      dirtyBufferSize = 0;
      fullFrameLoaded = false;
      contentFrameValid = false;
      overlayHasPixels = false;
      result.buffer = undefined;
      lastBitmap = undefined;
      result.frame?.delete();
      result.frame = undefined;
    },
  };

  /** Remote surface: send the last bitmap and its current destination geometry. */
  function submitFrame() {
    if (!sink) return;
    const size = lastImageSize;
    const bitmap = lastBitmap;
    if (!size || !bitmap) return;
    sink.submit({
      surface: 'content',
      bitmap,
      width: size.width,
      height: size.height,
      x: layoutNode.deviceLayout.x,
      y: layoutNode.deviceLayout.y,
      z: 0,
    });
  }

  function compositeCover() {
    if (!coverFrame || !coverSize || (terminal && !terminal.canPaint())) return;
    startBatch();
    try {
      setModes([Mode.pendingUpdate], true);
      coverFrame.composite(copyRect(coverSize, layoutNode));
      drawOverlay();
    } finally {
      setModes([Mode.pendingUpdate], false);
      endBatch();
    }
  }

  function drawCover(shouldComposite = true) {
    const size = lastImageSize ?? layoutNode.deviceLayout;
    if (!isActive() || destroyed || !size || (terminal && !terminal.canPaint())) return;
    const bytes = size.width * size.height * 4;
    if (!blackBuffer || blackSize !== bytes) {
      blackBuffer = new ShmGraphicBuffer(bytes);
      blackSize = bytes;
    }
    const px = coverPixel(terminal);
    blackBuffer.writeSolid(px[2], px[1], px[0], px[3]);
    coverFrameNumber ??= frameNumber;
    coverSize = size;
    fullFrameLoaded = false;
    contentFrameValid = false;
    coverFrame = containerFrame.loadFrame(coverFrameNumber, blackBuffer, size);
    if (shouldComposite) compositeCover();
  }

  const unsubscribeCredit = terminal?.onCredit?.(() => {
    if (destroyed || !isActive()) return;
    if (missedPaint) {
      missedPaint = false;
      contents.invalidate?.();
    }
    if (missedOverlay) {
      missedOverlay = false;
      overlay?.window.webContents.invalidate?.();
    }
  });

  async function paint(_: any, dirty: Rectangle, image: NativeImage) {
    if (!isActive()) {
      frameTrace.skip('inactive');
      return;
    }
    if (destroyed) {
      frameTrace.skip('destroyed');
      return;
    }
    if (terminal?.settings.noPaint ?? options['no-paint']) {
      frameTrace.skip('noPaint');
      return;
    }
    if (terminal && !terminal.canPaint()) {
      missedPaint = true;
      frameTrace.skip('credit');
      return;
    }
    missedPaint = false;

    const imageSize = image.getSize();
    if (imageSize.width === 0 || imageSize.height === 0) return;

    // Content Detection logic for Zero-Latency Swap
    // We count frames even while suppressing so we know when the site is ready.
    if ((w as any).isSuppressingPaint) {
      (w as any).paintCount = ((w as any).paintCount || 0) + 1;

      // We wait for 5 frames (~80ms at 60fps) as a base.
      // Combined with the whiteness filter below, this is plenty.
      if ((w as any).paintCount >= 5) {
        w.emit('content-ready');
      }
      return;
    }

    if (sink) {
      const bitmap = image.toBitmap();
      lastBitmap = bitmap;
      lastImageSize = imageSize;
      submitFrame();
      if (cacheThumbnail) rememberTabThumbnail(contents, image);
      return;
    }

    if (frameTrace.enabled) frameTrace.dirtyArea(dirty, imageSize);
    const imageBufferSize = imageSize.width * imageSize.height * 4;
    const resized =
      result.buffer == null ||
      (result.size != null && imageBufferSize !== result.size) ||
      lastImageSize?.width !== imageSize.width ||
      lastImageSize?.height !== imageSize.height;

    if (resized) {
      if ((terminal?.settings.debugPaint ?? options['debug-paint']) && result.buffer) {
        console_.error('replace buffer', result.buffer.nameBase64, result.size, imageBufferSize);
      }
      result.buffer = new ShmGraphicBuffer(imageBufferSize);
      result.size = imageBufferSize;
      fullFrameLoaded = false;
      contentFrameValid = false;
    }

    let partial:
      | { buffer: ShmGraphicBuffer; srcRect: Rectangle; size: { width: number; height: number }; rect: Rectangle }
      | undefined;
    if (fullFrameLoaded && !resized) {
      const contentSize = w.getContentSize?.() ?? [imageSize.width, imageSize.height];
      if (
        contentSize[0] === imageSize.width &&
        contentSize[1] === imageSize.height &&
        Number.isInteger(dirty?.x) &&
        Number.isInteger(dirty?.y) &&
        Number.isInteger(dirty?.width) &&
        Number.isInteger(dirty?.height) &&
        dirty.width > 0 &&
        dirty.height > 0
      ) {
        const maxW = Math.min(imageSize.width, layoutNode.deviceLayout.width);
        const maxH = Math.min(imageSize.height, layoutNode.deviceLayout.height);
        const dx = Math.max(0, dirty.x);
        const dy = Math.max(0, dirty.y);
        const dw = Math.min(dirty.x + dirty.width, maxW) - dx;
        const dh = Math.min(dirty.y + dirty.height, maxH) - dy;
        const rect = {
          x: layoutNode.deviceLayout.x + dx,
          y: layoutNode.deviceLayout.y + dy,
          width: dw,
          height: dh,
        };
        const overlapsOverlay =
          overlayHasPixels &&
          overlayFrame !== undefined &&
          overlay !== undefined &&
          rectsOverlap(rect, overlay.layout.deviceLayout);
        if (!overlapsOverlay && dw > 0 && dh > 0 && dw * dh <= imageSize.width * imageSize.height * 0.25) {
          const subLen = dw * dh * 4;
          if (!dirtyBuffer || dirtyBufferSize !== subLen) {
            dirtyBuffer = new ShmGraphicBuffer(subLen);
            dirtyBufferSize = subLen;
          }
          partial = {
            buffer: dirtyBuffer,
            srcRect: { x: dx, y: dy, width: dw, height: dh },
            size: { width: dw, height: dh },
            rect,
          };
        }
      }
    }

    const t0 = frameTrace.now();
    let croppedBitmap: Buffer | undefined;
    let buffer: Buffer | undefined;
    if (
      partial &&
      typeof image.crop === 'function' &&
      lastBitmap !== undefined &&
      lastBitmap.length >= imageBufferSize
    ) {
      const candidate = image.crop(partial.srcRect).toBitmap();
      const expected = partial.size.width * partial.size.height * 4;
      if (candidate.length === expected) {
        croppedBitmap = candidate;
        const rowBytes = partial.size.width * 4;
        const stride = imageSize.width * 4;
        const { x: dx, y: dy, height: dh } = partial.srcRect;
        for (let r = 0; r < dh; r++) {
          croppedBitmap.copy(lastBitmap, (dy + r) * stride + dx * 4, r * rowBytes, (r + 1) * rowBytes);
        }
      }
    }
    if (!croppedBitmap) {
      buffer = image.toBitmap();
      lastBitmap = buffer;
      if (partial && buffer.length < imageBufferSize) partial = undefined;
    }
    frameTrace.record('toBitmap', t0);

    const t2 = frameTrace.now();
    if (partial && croppedBitmap) {
      partial.buffer.writeFull(croppedBitmap, partial.size.width);
      if (frameTrace.enabled) frameTrace.upload(croppedBitmap.length, imageBufferSize, 'animated');
    } else if (partial && buffer) {
      partial.buffer.writeRect(buffer, imageSize.width, partial.srcRect);
      if (frameTrace.enabled) frameTrace.upload(partial.size.width * partial.size.height * 4, imageBufferSize, 'animated');
    } else if (result.buffer && buffer) {
      result.buffer.writeFull(buffer, imageSize.width);
      if (frameTrace.enabled) frameTrace.upload(imageBufferSize, imageBufferSize, 'animated');
    }
    frameTrace.record('write', t2);

    const t3 = frameTrace.now();
    startBatch();
    try {
      setModes([Mode.pendingUpdate], true);
      lastImageSize = imageSize;
      if (partial) {
        contentFrameValid = false;
        contentFrame = containerFrame.loadFrame(frameNumber, partial.buffer, partial.size);
        contentFrame.composite(partial.rect);
      } else if (result.buffer) {
        fullFrameLoaded = true;
        contentFrameValid = true;
        contentFrame = containerFrame.loadFrame(frameNumber, result.buffer, imageSize);
        contentFrame.composite(copyRect(imageSize, layoutNode));
        drawOverlay();
      }
    } finally {
      setModes([Mode.pendingUpdate], false);
      endBatch();
      frameTrace.record('emit', t3);
      frameTrace.record('total', t0);
    }
    if (cacheThumbnail) rememberTabThumbnail(contents, image);
  }

  contents.on('paint', paint);
  overlay?.window.webContents.on('paint', paintOverlay);

  // Keep the previous page and review visible until Chromium paints the new size.
  if (!sink && previous && isActive() && !(terminal?.settings.noPaint ?? options['no-paint']) && (!terminal || terminal.canPaint())) {
    if (lastBitmap && lastImageSize) {
      result.buffer = new ShmGraphicBuffer(lastBitmap.length);
      result.size = lastBitmap.length;
      result.buffer.writeFull(lastBitmap, lastImageSize.width);
      contentFrame = containerFrame.loadFrame(frameNumber, result.buffer, lastImageSize);
    }
    if (overlay && previous.overlayBitmap && previous.overlaySize && hasOpaquePixels(previous.overlayBitmap)) {
      overlayHasPixels = true;
      overlaySize = previous.overlaySize;
      overlayBitmap = previous.overlayBitmap;
      overlayBuffer = new ShmGraphicBuffer(overlayBitmap.length);
      overlayBuffer.writeFull(overlayBitmap, overlaySize.width);
      if (!contentFrame) drawCover();
      if (overlayFrameNumber !== undefined)
        overlayFrame = containerFrame.loadFrame(overlayFrameNumber, overlayBuffer, overlaySize);
    }
    result.refresh();
  }
  weakPaintedContents_.set(w, result);
  return result;
}

function coordsFromPx(cellToPx: number, px: number) {
  return {
    cell: Math.ceil(px / cellToPx),
    px: Math.ceil(px % cellToPx),
  };
}

export function registerPaintedContentFallback(
  w: BrowserWindow,
  layoutNode: LayoutNode,
  z?: number,
  renderOptions: { replacePlacement?: boolean } = {},
  terminal?: TerminalContext,
  isActive: () => boolean = () => true,
  cacheThumbnail = false,
): PaintedContent {
  const { setModes, startBatch, endBatch } = terminal?.output ?? defaultOutput;
  const paintImageForTerminal = terminal?.graphics.paintImage ?? paintImage;
  const contents = w.webContents;
  let paintedImage: PaintedImage | undefined;
  let reuseBuffer = false;
  let destroyed = false;
  let missedPaint = false;
  const previous = weakPaintedContents_.get(w)?.snapshot?.();
  let lastBitmap = previous?.bitmap;
  let lastImageSize = previous?.size;

  const result: PaintedContent = {
    snapshot: () => ({ bitmap: lastBitmap, size: lastImageSize }),
    refresh() {
      if (!isActive() || destroyed || !lastImageSize || (terminal && !terminal.canPaint())) return;
      const size = terminal?.size ?? getWindowSize();
      if (!size.cols || !size.rows) return;
      const buffer = result.buffer;
      const imageSize = lastImageSize;
      if (!buffer) return;
      startBatch();
      try {
        setModes([Mode.pendingUpdate], true);
        paintedImage?.free();
        paintedImage = paintImageForTerminal(buffer, imageSize, {
          x: coordsFromPx(size.width / size.cols, layoutNode.deviceLayout.x),
          y: coordsFromPx(size.height / size.rows, layoutNode.deviceLayout.y),
        }, z !== undefined ? { z } : undefined);
      } finally {
        setModes([Mode.pendingUpdate], false);
        endBatch();
      }
    },
    destroy() {
      destroyed = true;
      unsubscribeCredit?.();
      missedPaint = false;
      contents.off('paint', paint);
      result.buffer = undefined;
      paintedImage?.free();
      paintedImage = undefined;
    },
  };

  const unsubscribeCredit = terminal?.onCredit?.(() => {
    if (destroyed || !isActive() || !missedPaint) return;
    missedPaint = false;
    contents.invalidate?.();
  });

  async function paint(_: any, dirty: Rectangle, image: NativeImage) {
    if (!isActive()) {
      frameTrace.skip('inactive');
      return;
    }
    if (destroyed) {
      frameTrace.skip('destroyed');
      return;
    }
    if (terminal?.settings.noPaint ?? options['no-paint']) {
      frameTrace.skip('noPaint');
      return;
    }
    if (terminal && !terminal.canPaint()) {
      missedPaint = true;
      frameTrace.skip('credit');
      return;
    }
    missedPaint = false;

    const imageSize = image.getSize();
    if (imageSize.width === 0 || imageSize.height === 0) return;

    if ((w as any).isSuppressingPaint) {
      (w as any).paintCount = ((w as any).paintCount || 0) + 1;
      if ((w as any).paintCount >= 5) {
        w.emit('content-ready');
      }
      return;
    }

    const imageBufferSize = imageSize.width * imageSize.height * 4;

    lastImageSize = imageSize;

    // Recompute cell metrics on every paint so they stay correct after resize
    const termSize = terminal?.size ?? getWindowSize();
    if (termSize.cols === 0 || termSize.rows === 0) return;
    const cellToPxX = termSize.width / termSize.cols;
    const cellToPxY = termSize.height / termSize.rows;

    const position = {
      x: coordsFromPx(cellToPxX, layoutNode.deviceLayout.x),
      y: coordsFromPx(cellToPxY, layoutNode.deviceLayout.y),
    };

    let replace = true;
    if (result.buffer == null || (result.size != null && imageBufferSize !== result.size)) {
      replace = false;
      const buffer = new ShmGraphicBuffer(imageBufferSize);
      paintedImage?.free();

      const bitmap = image.toBitmap();
      lastBitmap = bitmap;
      const previousName = buffer.nameBase64;
      buffer.writeFull(bitmap, imageSize.width);
      reuseBuffer = buffer.nameBase64 !== previousName;

      setModes([Mode.pendingUpdate], true);
      paintedImage = paintImageForTerminal(
        buffer,
        imageSize,
        position,
        z !== undefined ? { z } : undefined,
      );
      setModes([Mode.pendingUpdate], false);

      result.buffer = buffer;
      result.size = imageBufferSize;
    }
    if (terminal?.settings.debugPaint ?? options['debug-paint']) {
      console_.error(
        'paint (fallback)',
        result.buffer?.nameBase64,
        image.getSize(),
        'dirty',
        dirty,
      );
    }
    if (replace && paintedImage) {
      if (frameTrace.enabled) frameTrace.dirtyArea(dirty, imageSize);
      const t0 = frameTrace.now();
      const bitmap = image.toBitmap();
      frameTrace.record('toBitmap', t0);

      // Flash Killer for Fallback mode
      if ((w as any).paintCount < 60) {
        (w as any).paintCount = ((w as any).paintCount || 0) + 1;
        if (isMostlyWhite(bitmap, imageSize.width, imageSize.height)) {
          return;
        }
      }

      lastBitmap = bitmap;
      const tWrite = frameTrace.now();
      let tEmit = tWrite;
      startBatch();
      try {
        setModes([Mode.pendingUpdate], true);
        if (renderOptions.replacePlacement) {
          let buffer =
            reuseBuffer && result.buffer ? result.buffer : new ShmGraphicBuffer(imageBufferSize);
          const previousName = buffer.nameBase64;
          buffer.writeFull(bitmap, imageSize.width);
          // Older native builds reuse names that Kitty has already unlinked.
          if (reuseBuffer && buffer.nameBase64 === previousName) {
            reuseBuffer = false;
            buffer = new ShmGraphicBuffer(imageBufferSize);
            buffer.writeFull(bitmap, imageSize.width);
          }
          frameTrace.record('write', tWrite);
          tEmit = frameTrace.now();
          paintedImage = paintedImage.replacePlacement(
            buffer,
            imageSize,
            position,
            z !== undefined ? { z } : undefined,
          );
          result.buffer = buffer;
        } else {
          // Fallback mode replace() writes to buffer and triggers a redraw in terminal
          paintedImage.replace(bitmap);
          frameTrace.record('write', tWrite);
          tEmit = frameTrace.now();
        }
      } finally {
        if (frameTrace.enabled) frameTrace.upload(imageBufferSize, imageBufferSize, 'fallback');
        setModes([Mode.pendingUpdate], false);
        endBatch();
        frameTrace.record('emit', tEmit);
        frameTrace.record('total', t0);
      }
    }
    if (cacheThumbnail) rememberTabThumbnail(contents, image);
  }

  contents.on('paint', paint);

  if (lastBitmap && lastImageSize && isActive() && !(terminal?.settings.noPaint ?? options['no-paint']) && (!terminal || terminal.canPaint())) {
    result.buffer = new ShmGraphicBuffer(lastBitmap.length);
    result.size = lastBitmap.length;
    result.buffer.writeFull(lastBitmap, lastImageSize.width);
    result.refresh();
  }
  weakPaintedContents_.set(w, result);
  return result;
}
