import { expect, test } from 'bun:test';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const script = join(import.meta.dir, 'shrink-system-img.py');
const run = (file: string) => Bun.spawnSync(['python3', script, file], { stderr: 'pipe', stdout: 'pipe' });

test('leaves a file without a GPT untouched', () => {
  const dir = mkdtempSync(join(tmpdir(), 'shrink-'));
  try {
    const file = join(dir, 'system.img');
    writeFileSync(file, Buffer.alloc(1 << 20, 7));
    const before = readFileSync(file);
    const result = run(file);
    expect(result.exitCode).toBe(0);
    expect(result.stderr.toString()).toContain('no GPT');
    expect(readFileSync(file).equals(before)).toBe(true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('leaves a GPT without super geometry untouched', () => {
  const dir = mkdtempSync(join(tmpdir(), 'shrink-'));
  try {
    const file = join(dir, 'system.img');
    const img = Buffer.alloc(1 << 20);
    img.write('EFI PART', 512, 'latin1'); // header with no usable partitions
    writeFileSync(file, img);
    const before = readFileSync(file);
    expect(run(file).exitCode).toBe(0);
    expect(readFileSync(file).equals(before)).toBe(true);
    expect(statSync(file).size).toBe(before.length);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
