export const DEFAULT_SEARCH_ENGINE = 'https://www.google.com/search?q=%s';
export const SEARCH_ENGINE_STORAGE_KEY = 'awrit.searchEngine';

export interface SearchEngineOption {
  id: string;
  label: string;
  template: string;
}

export const SEARCH_ENGINES: readonly SearchEngineOption[] = [
  { id: 'google', label: 'Google', template: 'https://www.google.com/search?q=%s' },
  { id: 'ddg', label: 'DuckDuckGo', template: 'https://duckduckgo.com/?q=%s' },
  { id: 'brave', label: 'Brave', template: 'https://search.brave.com/search?q=%s' },
  { id: 'kagi', label: 'Kagi', template: 'https://kagi.com/search?q=%s' },
  { id: 'perplexity', label: 'Perplexity', template: 'https://www.perplexity.ai/search?q=%s' },
];

export function normalizeSearchTemplate(template?: string): string {
  if (typeof template !== 'string' || !template.includes('%s')) {
    return DEFAULT_SEARCH_ENGINE;
  }
  try {
    const parsed = new URL(template.replace('%s', 'query'));
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return DEFAULT_SEARCH_ENGINE;
    }
    return template;
  } catch {
    return DEFAULT_SEARCH_ENGINE;
  }
}

export function resolveSearchEngine(id?: string | null): SearchEngineOption {
  return SEARCH_ENGINES.find((e) => e.id === id) ?? SEARCH_ENGINES[0];
}
