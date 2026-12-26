import { appendFileSync } from 'node:fs';

type Stage = 'toBitmap' | 'write' | 'emit' | 'total' | 'ack' | 'dirtyArea' | 'overlay' | 'frameGap';
type PaintPath = 'animated' | 'fallback';

const file = process.env.LUMEK_TRACE_FRAMES;
const sinkEncode: Record<'content' | 'toolbar', number[]> = { content: [], toolbar: [] };
const samples: Record<Stage, number[]> = {
  toBitmap: [],
  write: [],
  emit: [],
  total: [],
  ack: [],
  dirtyArea: [],
  overlay: [],
  frameGap: [],
};
type SkipReason = 'inactive' | 'destroyed' | 'noPaint' | 'credit';
const skippedByReason: Record<SkipReason, number> = { inactive: 0, destroyed: 0, noPaint: 0, credit: 0 };
let skipped = 0;
let uploadedBytes = 0;
let fullBytes = 0;
let sawAnimated = false;
let sawFallback = false;
let lastFrameAt = 0;
let lastFlush = performance.now();
let lastUsage = file ? process.resourceUsage() : undefined;

function percentile(sorted: number[], p: number): number {
  return sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] : 0;
}

function flush(now: number) {
  if (!file) return;
  const pathMode =
    sawAnimated && sawFallback ? 'mixed' : sawAnimated ? 'animated' : sawFallback ? 'fallback' : 'none';
  const out: Record<string, unknown> = {
    t: Math.round(now),
    path: pathMode,
    frames: samples.total.length,
    overlayFrames: samples.overlay.length,
    skipped,
    skippedByReason,
    uploadedMB: +(uploadedBytes / (1024 * 1024)).toFixed(2),
    uploadRatio: fullBytes > 0 ? +(uploadedBytes / fullBytes).toFixed(3) : 0,
    dirtyAreaUnit: 'fraction of bitmap area',
  };
  for (const [stage, values] of Object.entries(samples)) {
    const sorted = values.slice().sort((a, b) => a - b);
    out[stage] = {
      p50: +percentile(sorted, 0.5).toFixed(3),
      p95: +percentile(sorted, 0.95).toFixed(3),
      max: +(sorted.at(-1) ?? 0).toFixed(3),
    };
    values.length = 0;
  }
  out.sinkEncode = Object.fromEntries(Object.entries(sinkEncode).map(([surface, values]) => {
    const sorted = values.slice().sort((a, b) => a - b);
    const summary = { count: values.length, p50: +percentile(sorted, 0.5).toFixed(3), p95: +percentile(sorted, 0.95).toFixed(3), max: +(sorted.at(-1) ?? 0).toFixed(3) };
    values.length = 0;
    return [surface, summary];
  }));
  const usage = process.resourceUsage();
  if (lastUsage) {
    out.resource = {
      cpuUserMs: +((usage.userCPUTime - lastUsage.userCPUTime) / 1000).toFixed(2),
      cpuSysMs: +((usage.systemCPUTime - lastUsage.systemCPUTime) / 1000).toFixed(2),
      minorFaults: usage.minorPageFault - lastUsage.minorPageFault,
      maxRssMB: +(usage.maxRSS / 1024).toFixed(1),
    };
  }
  lastUsage = usage;
  skipped = 0;
  uploadedBytes = 0;
  fullBytes = 0;
  sawAnimated = false;
  sawFallback = false;
  lastFlush = now;
  try {
    appendFileSync(file, `${JSON.stringify(out)}\n`);
  } catch {
    // Tracing is best effort and must never affect painting.
  }
  for (const reason of Object.keys(skippedByReason) as SkipReason[]) skippedByReason[reason] = 0;
}

/** Frame timing, written once a second to $LUMEK_TRACE_FRAMES. Off (one check) when unset. */
export const frameTrace = {
  enabled: Boolean(file),
  now: () => performance.now(),
  record(stage: Stage, startedAt: number) {
    if (!file) return;
    const now = performance.now();
    samples[stage].push(now - startedAt);
    if (stage === 'total') {
      if (lastFrameAt > 0) samples.frameGap.push(now - lastFrameAt);
      lastFrameAt = now;
    }
    if ((stage === 'total' || stage === 'overlay') && now - lastFlush >= 1000) flush(now);
  },
  upload(uploaded: number, full: number, path: PaintPath) {
    if (!file) return;
    uploadedBytes += uploaded;
    fullBytes += full;
    if (path === 'animated') sawAnimated = true;
    else sawFallback = true;
  },
  /** PNG encoder completion only, not transport acknowledgement or presentation. */
  encoded(surface: 'content' | 'toolbar', startedAt: number) {
    if (!file) return;
    const now = performance.now();
    sinkEncode[surface].push(now - startedAt);
    if (now - lastFlush >= 1000) flush(now);
  },
  dirtyArea(dirty: { width: number; height: number }, size: { width: number; height: number }) {
    if (file && size.width > 0 && size.height > 0) {
      samples.dirtyArea.push(Math.max(0, Math.min(1, dirty.width * dirty.height / (size.width * size.height))));
    }
  },
  skip(reason: SkipReason) {
    if (!file) return;
    skipped++;
    skippedByReason[reason]++;
  },
};
