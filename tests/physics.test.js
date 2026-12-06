const assert = require('node:assert/strict');
const test = require('node:test');
const {
  LEARNING_PATHS,
  conceptContext,
  loadFeaturePreferences,
  mergeSearchResults,
  normalizeFeaturePreferences,
  physicsScore,
  saveFeaturePreferences,
} = require('../src/physics');

test('prioritizes explicitly physics-related search results and deduplicates titles', () => {
  const results = mergeSearchResults(
    [
      { title: 'Field', description: 'Disambiguation', index: 1 },
      { title: 'Quantum mechanics', description: 'Study of matter and light', index: 2 },
    ],
    [
      { title: 'Quantum mechanics', description: 'Study of matter and light', index: 1, physicsBoost: true },
      { title: 'Electromagnetic field', description: 'Physical field in electromagnetism', index: 2, physicsBoost: true },
    ],
  );

  assert.equal(results[0].title, 'Quantum mechanics');
  assert.equal(results.filter((result) => result.title === 'Quantum mechanics').length, 1);
  assert.ok(physicsScore(results[0]) > physicsScore(results.find((result) => result.title === 'Field')));
});

test('returns curated prerequisites and dynamic related concepts', () => {
  const context = conceptContext('Quantum mechanics', [
    'Wave function',
    'Random biography',
    'Uncertainty principle',
  ]);

  assert.ok(context.prerequisites.includes('Linear algebra'));
  assert.ok(context.related.includes('Schrödinger equation'));
  assert.ok(context.related.includes('Wave function'));
  assert.equal(context.related.includes('Quantum mechanics'), false);
  assert.equal(context.related.includes('Random biography'), false);
});

test('provides connected learning paths', () => {
  assert.ok(LEARNING_PATHS.length >= 4);
  for (const path of LEARNING_PATHS) {
    assert.ok(path.topics.length >= 4);
    assert.ok(path.title && path.description);
  }
});

test('persists independent physics feature preferences', () => {
  const values = new Map();
  const storage = {
    getItem: (key) => values.get(key) || null,
    setItem: (key, value) => values.set(key, value),
  };
  const saved = saveFeaturePreferences(storage, {
    homeDiscovery: false,
    searchRanking: true,
    conceptMaps: false,
    equationTools: false,
    symbolHints: 'invalid',
  });

  assert.equal(saved.homeDiscovery, false);
  assert.equal(saved.conceptMaps, false);
  assert.equal(saved.equationTools, false);
  assert.equal(saved.symbolHints, true);
  assert.deepEqual(loadFeaturePreferences(storage), saved);
  assert.deepEqual(normalizeFeaturePreferences(null), loadFeaturePreferences(null));
});
