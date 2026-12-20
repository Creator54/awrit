import { describe, expect, test } from 'bun:test';
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  DEFAULT_SEARCH_ENGINE,
  isStartPageUrl,
  normalizeSearchTemplate,
  renderStartPageDataUrl,
  renderStartPageHtml,
  searchEngineOrigin,
  writeStartPageFile,
} from './startPage';

describe('startPage', () => {
  test('matches awrit://start URLs only', () => {
    expect(isStartPageUrl('awrit://start')).toBe(true);
    expect(isStartPageUrl('awrit://start/')).toBe(true);
    expect(isStartPageUrl('awrit://start?x=1')).toBe(true);
    expect(isStartPageUrl('https://www.google.com/')).toBe(false);
    expect(isStartPageUrl('awrit://starter')).toBe(false);
  });

  test('validates search engine template and falls back safely', () => {
    expect(normalizeSearchTemplate('https://duckduckgo.com/?q=%s')).toBe(
      'https://duckduckgo.com/?q=%s',
    );
    expect(normalizeSearchTemplate('http://localhost:8080/search?q=%s')).toBe(
      'http://localhost:8080/search?q=%s',
    );
    expect(normalizeSearchTemplate('javascript:alert(%s)')).toBe(DEFAULT_SEARCH_ENGINE);
    expect(normalizeSearchTemplate('https://example.com/no-placeholder')).toBe(
      DEFAULT_SEARCH_ENGINE,
    );
    expect(normalizeSearchTemplate(undefined)).toBe(DEFAULT_SEARCH_ENGINE);
    expect(searchEngineOrigin('https://kagi.com/search?q=%s')).toBe('https://kagi.com');
  });

  test('renders self-contained HTML with escaped custom template and built-in engines', () => {
    const html = renderStartPageHtml(
      'https://example.com/search?q=%s&x=</script>',
      '#1e1e2e',
      'dark',
    );
    expect(html).toContain('background:#1e1e2e');
    expect(html).toContain('Search example.com or enter URL');
    expect(html).toContain('DuckDuckGo');
    expect(html).toContain('localStorage');
    expect(html).not.toContain('</script>&');
    expect(html).toContain('\\u003c/script>');
    expect(renderStartPageDataUrl(undefined, undefined, 'dark')).toStartWith(
      'data:text/html;charset=utf-8,',
    );
  });

  test('writeStartPageFile writes file URL and skips redundant rewrites', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'awrit-start-'));
    try {
      const url1 = writeStartPageFile(dir, DEFAULT_SEARCH_ENGINE, '#101010', 'dark');
      expect(url1.startsWith('file://')).toBe(true);
      const file = path.join(dir, 'start.html');
      const mtime1 = statSync(file).mtimeMs;
      const url2 = writeStartPageFile(dir, DEFAULT_SEARCH_ENGINE, '#101010', 'dark');
      expect(url2).toBe(url1);
      expect(statSync(file).mtimeMs).toBe(mtime1);
      writeStartPageFile(dir, 'https://duckduckgo.com/?q=%s', '#101010', 'dark');
      const html = readFileSync(file, 'utf8');
      expect(html).toContain('Search DuckDuckGo or enter URL');
      expect(html).toContain('window.__awritSetEngine=');
      expect(html.indexOf('localhost|127')).toBeGreaterThan(-1);
      expect(html.indexOf('localhost|127')).toBeLessThan(html.indexOf('^[a-zA-Z][a-zA-Z0-9+.-]*:'));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
