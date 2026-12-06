const assert = require('node:assert/strict');
const test = require('node:test');
const { createReadingStatsStore } = require('../src/stats');

function memoryStorage() {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) || null,
    setItem: (key, value) => values.set(key, value),
  };
}

test('summarizes monthly visits, reading time, and top articles', () => {
  const clock = { value: new Date(2026, 11, 5, 12).getTime() };
  const stats = createReadingStatsStore(memoryStorage(), () => clock.value);
  const first = stats.startVisit('Quantum mechanics');
  stats.addDuration(first, 90_000);
  clock.value = new Date(2026, 11, 6, 12).getTime();
  stats.startVisit('Quantum mechanics');
  const second = stats.startVisit('General relativity');
  stats.addDuration(second, 30_000);

  const summary = stats.summary(new Date(2026, 11, 6, 12));
  assert.equal(summary.totalMs, 120_000);
  assert.equal(summary.visits, 3);
  assert.equal(summary.uniqueArticles, 2);
  assert.equal(summary.currentStreak, 2);
  assert.equal(summary.topArticles[0].title, 'Quantum mechanics');
});

test('ignores invalid durations and can clear local history', () => {
  const stats = createReadingStatsStore(memoryStorage(), () => new Date(2026, 11, 5).getTime());
  const visit = stats.startVisit('Entropy');
  stats.addDuration(visit, -100);
  stats.addDuration(visit, Number.NaN);
  assert.equal(stats.summary(new Date(2026, 11, 5)).totalMs, 0);
  stats.clear();
  assert.equal(stats.summary(new Date(2026, 11, 5)).visits, 0);
});
