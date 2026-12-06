(function exposeStorage(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BetterWikiStorage = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, () => {
  const LIBRARY_KEY = 'betterwiki.library.v1';
  const MAX_TITLE_LENGTH = 512;

  function emptyLibrary() {
    return { bookmarks: [], collections: [], updatedAt: Date.now() };
  }

  function createLibraryStore(storage) {
    let state = load();

    function load() {
      try {
        const parsed = JSON.parse(storage.getItem(LIBRARY_KEY) || '');
        if (!parsed || !Array.isArray(parsed.bookmarks) || !Array.isArray(parsed.collections)) {
          return emptyLibrary();
        }
        return {
          bookmarks: parsed.bookmarks.filter(isTitle).slice(0, 500),
          collections: parsed.collections
            .filter((collection) => collection && typeof collection.name === 'string')
            .map((collection) => ({
              id: String(collection.id || `collection-${Date.now()}`),
              name: collection.name.trim().slice(0, 80),
              articles: Array.isArray(collection.articles)
                ? collection.articles.filter(isTitle).slice(0, 500)
                : [],
            })),
          updatedAt: Number(parsed.updatedAt) || Date.now(),
        };
      } catch {
        return emptyLibrary();
      }
    }

    function commit() {
      state.updatedAt = Date.now();
      storage.setItem(LIBRARY_KEY, JSON.stringify(state));
      return snapshot();
    }

    function snapshot() {
      return JSON.parse(JSON.stringify(state));
    }

    function bookmark(title) {
      const clean = cleanTitle(title);
      if (!clean) return snapshot();
      if (!state.bookmarks.includes(clean)) state.bookmarks.push(clean);
      return commit();
    }

    function removeBookmark(title) {
      const clean = cleanTitle(title);
      state.bookmarks = state.bookmarks.filter((item) => item !== clean);
      return commit();
    }

    function toggleBookmark(title) {
      const clean = cleanTitle(title);
      return state.bookmarks.includes(clean) ? removeBookmark(clean) : bookmark(clean);
    }

    function createCollection(name) {
      const clean = String(name || '').trim().slice(0, 80);
      if (!clean) return snapshot();
      const existing = state.collections.find((collection) => normalize(collection.name) === normalize(clean));
      if (existing) return snapshot();
      state.collections.push({
        id: `collection-${Date.now()}-${state.collections.length}`,
        name: clean,
        articles: [],
      });
      return commit();
    }

    function toggleCollectionArticle(id, title) {
      const collection = state.collections.find((candidate) => candidate.id === id);
      const clean = cleanTitle(title);
      if (!collection || !clean) return snapshot();
      collection.articles = collection.articles.includes(clean)
        ? collection.articles.filter((article) => article !== clean)
        : [...collection.articles, clean];
      return commit();
    }

    return {
      bookmark, commit, createCollection, removeBookmark, snapshot,
      toggleBookmark, toggleCollectionArticle,
    };
  }

  function normalize(value) {
    return String(value || '').trim().toLocaleLowerCase('en');
  }

  function cleanTitle(value) {
    const title = String(value || '').trim().slice(0, MAX_TITLE_LENGTH);
    return title;
  }

  function isTitle(value) {
    return typeof value === 'string' && value.trim().length > 0 && value.length <= MAX_TITLE_LENGTH;
  }

  function createOfflineStore() {
    let databasePromise;

    function open() {
      if (!databasePromise) {
        databasePromise = new Promise((resolve, reject) => {
          const request = indexedDB.open('betterwiki-offline', 1);
          request.onupgradeneeded = () => {
            const database = request.result;
            if (!database.objectStoreNames.contains('articles')) {
              database.createObjectStore('articles', { keyPath: 'title' });
            }
          };
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
      }
      return databasePromise;
    }

    async function request(mode, operation) {
      const database = await open();
      return new Promise((resolve, reject) => {
        const transaction = database.transaction('articles', mode);
        const store = transaction.objectStore('articles');
        const result = operation(store);
        let value;
        result.onsuccess = () => { value = result.result; };
        transaction.oncomplete = () => resolve(value);
        transaction.onerror = () => reject(transaction.error);
      });
    }

    function save(article) {
      const clean = {
        title: cleanTitle(article.title),
        heading: String(article.heading || article.title).slice(0, MAX_TITLE_LENGTH),
        html: String(article.html || ''),
        links: Array.isArray(article.links) ? article.links.filter(isTitle).slice(0, 1000) : [],
        categories: Array.isArray(article.categories) ? article.categories.filter(isTitle).slice(0, 200) : [],
        savedAt: Date.now(),
      };
      if (!clean.title || !clean.html) return Promise.reject(new Error('Cannot save an incomplete article'));
      return request('readwrite', (store) => store.put(clean));
    }

    const load = (title) => request('readonly', (store) => store.get(cleanTitle(title)));
    const remove = (title) => request('readwrite', (store) => store.delete(cleanTitle(title)));
    const list = () => request('readonly', (store) => store.getAll());

    return { list, load, open, remove, save };
  }

  function citationFormats(title, date = new Date()) {
    const url = `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replaceAll(' ', '_'))}`;
    const retrieved = date.toISOString().slice(0, 10);
    return {
      plainText: `Wikipedia contributors. "${title}." Wikipedia, The Free Encyclopedia. Retrieved ${retrieved}, from ${url}.`,
      markdown: `Wikipedia contributors. [*${title}*](${url}). *Wikipedia, The Free Encyclopedia.* Retrieved ${retrieved}.`,
      bibtex: `@misc{wikipedia_${title.toLocaleLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')},\n  author = {{Wikipedia contributors}},\n  title = {${title}},\n  howpublished = {\\url{${url}}},\n  note = {Accessed: ${retrieved}},\n  year = {${date.getFullYear()}}\n}`,
    };
  }

  return { citationFormats, cleanTitle, createLibraryStore, createOfflineStore };
});
