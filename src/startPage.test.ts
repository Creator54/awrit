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
    expect(html).toContain('Search example.com or enter address');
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
      expect(html).toContain('Search DuckDuckGo or enter address');
      expect(html).toContain('window.__awritSetEngine=');
      const match = html.match(/f\.addEventListener\('submit',e=>\{([\s\S]*?)\}\);/);
      if (!match) throw new Error('start page submit handler missing');
      const submit = (value: string) => {
        const location = { href: '' };
        new Function('e', 'q', 'location', 'active', match[1])(
          { preventDefault() {} },
          { value },
          location,
          { template: 'https://duckduckgo.com/?q=%s' },
        );
        return location.href;
      };
      expect(submit('error: failed to bind')).toBe(
        'https://duckduckgo.com/?q=error%3A%20failed%20to%20bind',
      );
      expect(submit('localhost:3000')).toBe('http://localhost:3000');
      expect(submit('data:text/html,hi world')).toBe('data:text/html,hi world');
      expect(submit('DATA:text/html,hi')).toBe('DATA:text/html,hi');
      expect(submit('about:blank')).toBe('about:blank');
      expect(submit('About:blank')).toBe('About:blank');
      expect(submit('about: something')).toBe('https://duckduckgo.com/?q=about%3A%20something');
      expect(submit('MAILTO:a@b.com')).toBe('MAILTO:a@b.com');
      expect(html).toContain('apply(e,true,true)');
      expect(html).toContain('window.__awritSetEngine=function(id){apply(findEngine(id),true,false);};');
      const tabHandler = html.match(/document\.addEventListener\('keydown',e=>\{([\s\S]*?)\n\}\);/);
      if (!tabHandler) throw new Error('start page Tab handler missing');
      const input = { focus: () => { document.activeElement = input; } };
      const buttons = Array.from({ length: 5 }, (_, index) => ({
        focus: () => { document.activeElement = buttons[index]; },
      }));
      const box = { querySelectorAll: () => buttons };
      const document = { activeElement: input };
      const handler = new Function('e', 'document', 'q', 'box', tabHandler[1]);
      const dispatch = (target: object, options: Record<string, boolean> = {}) => {
        document.activeElement = target;
        let prevented = false;
        handler({ key: 'Tab', shiftKey: false, ctrlKey: false, altKey: false, metaKey: false, ...options,
          preventDefault: () => { prevented = true; } }, document, input, box);
        return { active: document.activeElement, prevented };
      };
      expect(dispatch(input)).toEqual({ active: input, prevented: false });
      expect(dispatch(buttons[0], { shiftKey: true })).toEqual({ active: buttons[0], prevented: false });
      expect(dispatch({})).toEqual({ active: input, prevented: true });
      expect(dispatch({}, { shiftKey: true })).toEqual({ active: buttons[4], prevented: true });
      expect(dispatch(buttons[4])).toEqual({ active: input, prevented: true });
      expect(dispatch(input, { shiftKey: true })).toEqual({ active: buttons[4], prevented: true });
      expect(dispatch(buttons[0]).prevented).toBe(false);
      expect(dispatch(buttons[4]).prevented).toBe(true);
      expect(dispatch({}, { shiftKey: true }).prevented).toBe(true);
      expect(dispatch({}, { shiftKey: true, ctrlKey: true })).toEqual({ active: {}, prevented: false });
      expect(dispatch({}, { altKey: true })).toEqual({ active: {}, prevented: false });
      expect(dispatch({}, { metaKey: true })).toEqual({ active: {}, prevented: false });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
