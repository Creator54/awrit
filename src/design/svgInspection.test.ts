import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

function inspectScript(): string {
  const source = readFileSync(new URL('../windows.ts', import.meta.url), 'utf8');
  const script = source
    .slice(source.indexOf('const onInspectElementAtPoint ='))
    .match(/const script = `([\s\S]*?)`;/)?.[1];
  if (!script) throw new Error('Inspection script not found');
  return script
    .replaceAll('\\\\', '\\')
    .replaceAll(/\$\{x\}/g, '15')
    .replaceAll(/\$\{y\}/g, '25')
    .replaceAll(/\$\{inspectionScale\}/g, '1')
    .replaceAll(/\$\{up\}/g, '0');
}

test('SVG inspection selects a named part with actionable selector and bounds', () => {
  const rect = { left: 10, top: 20, width: 100, height: 80, right: 110, bottom: 100 };
  const part = {
    namespaceURI: 'http://www.w3.org/2000/svg', tagName: 'g',
    getAttribute: (name: string) => name === 'data-part' ? 'carriage' : null,
    getBoundingClientRect: () => rect,
    hasAttribute: () => false,
  };
  const leaf = {
    namespaceURI: part.namespaceURI,
    closest: () => part,
    getBoundingClientRect: () => ({ left: 12, top: 22, width: 5, height: 5 }),
  };
  const result = vm.runInNewContext(inspectScript(), {
    window: { innerWidth: 800, innerHeight: 600 },
    document: { elementsFromPoint: () => [leaf], querySelectorAll: () => [part] },
    Element: class {}, CSS: { escape: (s: string) => s },
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
  });
  expect(result?.selector).toBe('g[data-part=carriage]');
  expect(result?.textSnippet).toBe('carriage');
  expect(result?.bounds).toEqual({ x: 10, y: 20, width: 100, height: 80 });
});

test('SVG inspection ignores HTML data-part ancestors and whitespace-only part names', () => {
  const htmlWrapper = {
    namespaceURI: 'http://www.w3.org/1999/xhtml',
    tagName: 'div',
    getAttribute: (name: string) => name === 'data-part' ? 'wrapper' : null,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 400, right: 400, bottom: 400 }),
    hasAttribute: () => false,
  };
  const svgLeaf = {
    namespaceURI: 'http://www.w3.org/2000/svg',
    tagName: 'path',
    closest: () => htmlWrapper,
    getAttribute: (name: string) => name === 'data-part' ? '   ' : null,
    getBoundingClientRect: () => ({ left: 10, top: 20, width: 30, height: 40, right: 40, bottom: 60 }),
    hasAttribute: () => false,
  };
  const result = vm.runInNewContext(inspectScript(), {
    window: { innerWidth: 800, innerHeight: 600 },
    document: { elementsFromPoint: () => [svgLeaf], querySelectorAll: () => [svgLeaf] },
    Element: class {}, CSS: { escape: (s: string) => s },
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
  });
  expect(result?.selector).toBe('path');
  expect(result?.textSnippet).toBeUndefined();
});

test('SVG inspection skips blank inner data-part groups to find enclosing named part', () => {
  const outer = {
    namespaceURI: 'http://www.w3.org/2000/svg',
    tagName: 'g',
    getAttribute: (name: string) => name === 'data-part' ? 'carriage' : null,
    getBoundingClientRect: () => ({ left: 10, top: 20, width: 100, height: 80, right: 110, bottom: 100 }),
    hasAttribute: () => false,
  };
  const blank = {
    namespaceURI: 'http://www.w3.org/2000/svg',
    tagName: 'g',
    parentElement: { closest: () => outer },
    getAttribute: (name: string) => name === 'data-part' ? '   ' : null,
    getBoundingClientRect: () => ({ left: 12, top: 22, width: 10, height: 10, right: 22, bottom: 32 }),
    hasAttribute: () => false,
  };
  const leaf = {
    namespaceURI: 'http://www.w3.org/2000/svg',
    closest: () => blank,
    getBoundingClientRect: () => ({ left: 12, top: 22, width: 5, height: 5 }),
  };
  const result = vm.runInNewContext(inspectScript(), {
    window: { innerWidth: 800, innerHeight: 600 },
    document: { elementsFromPoint: () => [leaf], querySelectorAll: () => [outer] },
    Element: class {}, CSS: { escape: (s: string) => s },
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
  });
  expect(result?.selector).toBe('g[data-part=carriage]');
  expect(result?.textSnippet).toBe('carriage');
});
