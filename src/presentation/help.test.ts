import { expect, test } from 'bun:test';
import { parsePresentationArgs } from './args';
import { presentationHelp } from './help';

test('capture and snapshot help expose page-ready controls with a valid example', () => {
  for (const command of ['capture', 'snapshot'] as const) {
    const help = presentationHelp(command);
    expect(help).toContain('--wait-ms');
    expect(help).toContain('--wait-selector');
    const example = help.split('\n').find((line) => line.startsWith('Example: lumek '));
    expect(example).toBeDefined();
    const parsed = parsePresentationArgs(example?.replace('Example: lumek ', '').split(' ') ?? []);
    expect(parsed?.command).toBe(command);
    expect(parsed?.waitSelector).toBe('main');
  }
});

test('preview and context help expose current flags', () => {
  const showHelp = presentationHelp('show');
  for (const option of ['--mode inline', '--width', '--height', '--layout', 'text-left', 'media-left']) {
    expect(showHelp).toContain(option);
  }
  expect(presentationHelp('context')).toContain('--hook');
});
