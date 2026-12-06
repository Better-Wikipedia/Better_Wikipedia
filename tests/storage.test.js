const assert = require('node:assert/strict');
const test = require('node:test');
const { citationFormats, createLibraryStore } = require('../src/storage');

function memoryStorage(seed = {}) {
  const values = new Map(Object.entries(seed));
  return {
    getItem: (key) => values.has(key) ? values.get(key) : null,
    setItem: (key, value) => values.set(key, value),
  };
}

test('persists bookmarks and collections without duplicates', () => {
  const storage = memoryStorage();
  const library = createLibraryStore(storage);
  library.bookmark('Quantum mechanics');
  library.bookmark('Quantum mechanics');
  library.createCollection('Spring semester');
  const state = library.toggleBookmark('General relativity');
  const collection = state.collections[0];
  const updated = library.toggleCollectionArticle(collection.id, 'Quantum mechanics');

  assert.deepEqual(updated.bookmarks, ['Quantum mechanics', 'General relativity']);
  assert.deepEqual(updated.collections[0].articles, ['Quantum mechanics']);

  const reloaded = createLibraryStore(storage).snapshot();
  assert.deepEqual(reloaded, updated);
});

test('validates invalid persisted data', () => {
  const storage = memoryStorage({ 'betterwiki.library.v1': '{invalid' });
  const library = createLibraryStore(storage);
  assert.deepEqual(library.snapshot().bookmarks, []);
  assert.deepEqual(library.snapshot().bookmarks, []);
});

test('builds usable plain text, Markdown, and BibTeX citations', () => {
  const citations = citationFormats('Schrödinger equation', new Date('2026-12-05T00:00:00Z'));
  assert.match(citations.plainText, /Retrieved 2026-12-05/);
  assert.match(citations.markdown, /Wikipedia, The Free Encyclopedia/);
  assert.match(citations.markdown, /Schr%C3%B6dinger_equation/);
  assert.match(citations.bibtex, /@misc\{wikipedia_schr_dinger_equation,/);
});
