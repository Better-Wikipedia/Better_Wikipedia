(function exposeSearchClient(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BetterWikiSearch = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, () => {
  const DEFAULT_CACHE_TTL = 5 * 60 * 1000;
  const DEFAULT_COOLDOWN = 60 * 1000;

  class SearchError extends Error {
    constructor(message, { code = 'search-failed', retryAt = 0 } = {}) {
      super(message);
      this.name = 'SearchError';
      this.code = code;
      this.retryAt = retryAt;
    }
  }

  function normalizeTerm(term) {
    return String(term || '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('en');
  }

  function searchUrl(term) {
    const url = new URL('https://en.wikipedia.org/w/api.php');
    url.search = new URLSearchParams({
      action: 'query',
      format: 'json',
      origin: '*',
      prop: 'pageimages|description',
      piprop: 'thumbnail',
      pithumbsize: '96',
      generator: 'search',
      gsrsearch: String(term).trim(),
      gsrnamespace: '0',
      gsrlimit: '12',
    });
    return url;
  }

  function retryAfterMilliseconds(response, now = Date.now()) {
    const value = response.headers.get('retry-after');
    if (!value) return DEFAULT_COOLDOWN;
    const seconds = Number(value);
    if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
    const date = Date.parse(value);
    return Number.isFinite(date) ? Math.max(0, date - now) : DEFAULT_COOLDOWN;
  }

  function createSearchClient({
    fetchImpl = globalThis.fetch,
    cacheTtl = DEFAULT_CACHE_TTL,
    now = Date.now,
  } = {}) {
    if (typeof fetchImpl !== 'function') throw new TypeError('A fetch implementation is required');
    const cache = new Map();
    let blockedUntil = 0;

    async function search(term, { signal } = {}) {
      const normalizedTerm = normalizeTerm(term);
      if (normalizedTerm.length < 2) return [];

      const timestamp = now();
      const cached = cache.get(normalizedTerm);
      if (cached && timestamp - cached.savedAt < cacheTtl) return cached.results;
      cache.delete(normalizedTerm);

      if (timestamp < blockedUntil) {
        throw new SearchError('Wikipedia search is temporarily rate limited', {
          code: 'rate-limited',
          retryAt: blockedUntil,
        });
      }

      const response = await fetchImpl(searchUrl(term), { signal });
      if (response.status === 429) {
        blockedUntil = now() + retryAfterMilliseconds(response, now());
        throw new SearchError('Wikipedia search is temporarily rate limited', {
          code: 'rate-limited',
          retryAt: blockedUntil,
        });
      }
      if (!response.ok) {
        throw new SearchError(`Wikipedia search returned HTTP ${response.status}`, {
          code: 'http-error',
        });
      }

      const data = await response.json();
      if (data.error) {
        throw new SearchError(data.error.info || 'Wikipedia search failed');
      }
      const results = Object.values(data.query?.pages || {});
      cache.set(normalizedTerm, { results, savedAt: now() });
      while (cache.size > 50) cache.delete(cache.keys().next().value);
      return results;
    }

    return { search };
  }

  return { SearchError, createSearchClient, normalizeTerm, retryAfterMilliseconds, searchUrl };
});
