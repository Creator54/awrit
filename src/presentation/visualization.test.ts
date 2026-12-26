import { expect, test } from 'bun:test';
import path from 'node:path';
import { cpSync, mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { visualizationGuidance } from './visualization';
import { parsePresentationArgs } from './args';
import { contextGuidance, HARNESSES } from './contextGuidance';

test('visualization is discoverable without loading its kit into normal context', () => {
  for (const harness of HARNESSES) {
    expect(contextGuidance(harness)).toContain('awrit context --visualize');
    expect(contextGuidance(harness)).not.toContain('iso-kit.mjs');
  }
});

test('on-demand guide resolves bundled assets and explains the complete loop', () => {
  const guide = visualizationGuidance(path.resolve('skills/awrit/SKILL.md'));
  for (const text of ['iso-kit.mjs', 'awrit show', 'awrit tool', 'revision', 'Node.js', 'LICENSE']) {
    expect(guide).toContain(text);
  }
  expect(guide).not.toContain('{{ROOT}}');
  expect(() => visualizationGuidance('/nonexistent/SKILL.md')).toThrow();
});

test('relocated bundle works and an incomplete starter is rejected', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'awrit-visual-bundle-'));
  try {
    cpSync('skills/awrit', dir, { recursive: true });
    const guide = visualizationGuidance(path.join(dir, 'SKILL.md'));
    expect(guide).toContain(dir);
    expect(guide).toContain(`'${process.execPath.replaceAll("'", `'\\''`)}'`);
    const example = path.join(dir, 'visualization/anatomy/examples/dial-indicator/build.mjs');
    const built = spawnSync(process.execPath, [example], { env: { PATH: '' }, encoding: 'utf8' });
    expect(built.status).toBe(0);
    expect(readFileSync(path.join(path.dirname(example), 'dial-indicator.html'), 'utf8')).toContain('demo units');
    rmSync(path.join(dir, 'visualization/anatomy/scripts/inline-kit.mjs'));
    expect(() => visualizationGuidance(path.join(dir, 'SKILL.md'))).toThrow(
      'Missing visualization asset: anatomy/scripts/inline-kit.mjs',
    );
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('visualization root with regex replacement characters is preserved literally', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'awrit-visual-$&-'));
  try {
    cpSync('skills/awrit', dir, { recursive: true });
    expect(visualizationGuidance(path.join(dir, 'SKILL.md'))).toContain(dir);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('bundled page builders cover the viewport and starter keeps manual selection stable', () => {
  for (const ext of ['ts', 'mjs']) {
    const source = readFileSync(`skills/awrit/visualization/anatomy/kit/iso-kit.${ext}`, 'utf8');
    expect(source).toContain('min-height:100vh;display:flow-root');
    expect(source).toContain('<html lang="en" style="background:');
  }
  const starter = readFileSync('skills/awrit/visualization/anatomy/examples/dial-indicator/build.mjs', 'utf8');
  expect(starter).not.toContain('idleTimer');
  expect(starter).toContain('Hover or use arrow keys');
  expect(starter).toContain('demo units');
});

test('visualization context flag is scoped to context', () => {
  expect(parsePresentationArgs(['context', '--visualize'])?.visualize).toBe(true);
  expect(() => parsePresentationArgs(['show', '--visualize'])).toThrow();
  for (const args of [['--claude'], ['--hook'], ['--harness', 'codex'], ['--browsing', 'always']]) {
    expect(() => parsePresentationArgs(['context', '--visualize', ...args])).toThrow();
  }
});
