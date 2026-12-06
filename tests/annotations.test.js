const assert = require('node:assert/strict');
const test = require('node:test');
const { JSDOM } = require('jsdom');
const {
  applyAnnotations,
  createAnnotationStore,
  descriptorFromRange,
  groupAnnotationNotes,
} = require('../src/annotations');

function memoryStorage(seed = {}) {
  const values = new Map(Object.entries(seed));
  return {
    getItem: (key) => values.has(key) ? values.get(key) : null,
    setItem: (key, value) => values.set(key, value),
  };
}

test('persists, edits, and deletes article highlights', () => {
  const storage = memoryStorage();
  const annotations = createAnnotationStore(storage);
  annotations.save('Quantum mechanics', {
    id: 'a-1',
    start: 12,
    end: 30,
    quote: 'wave functions',
    color: 'blue',
    note: 'Review this definition.',
    section: 'Overview',
  });
  annotations.save('Quantum mechanics', {
    id: 'a-1',
    start: 12,
    end: 30,
    quote: 'wave functions',
    color: 'violet',
    note: 'Reviewed.',
    section: 'Overview',
  });

  const saved = createAnnotationStore(storage).snapshot('Quantum mechanics');
  assert.equal(saved.length, 1);
  assert.equal(saved[0].color, 'violet');
  assert.equal(saved[0].note, 'Reviewed.');
  assert.deepEqual(annotations.remove('Quantum mechanics', 'a-1'), []);
});

test('creates a stable text-offset descriptor and restores highlighted ranges', () => {
  const dom = new JSDOM('<article><h2>Overview</h2><p>Alpha <strong>beta</strong> gamma.</p></article>');
  const article = dom.window.document.querySelector('article');
  const text = article.querySelector('strong').firstChild;
  const range = dom.window.document.createRange();
  range.setStart(text, 0);
  range.setEnd(article.querySelector('p').lastChild, 4);

  const descriptor = descriptorFromRange(article, range);
  assert.equal(descriptor.quote, 'beta gam');
  assert.equal(descriptor.section, 'Overview');

  applyAnnotations(article, [{ id: 'a-1', ...descriptor, color: 'yellow', note: 'Remember' }]);
  assert.match(article.querySelector('[data-annotation-id="a-1"]').textContent, /beta/);
  assert.equal(article.querySelectorAll('[data-annotation-id="a-1"]').length, 2);
  assert.equal(article.querySelector('mark').title, 'Remember');
});

test('groups library notes by category and sorts physics before other categories', () => {
  const groups = groupAnnotationNotes({
    'History of time': [{
      id: 'history', note: 'Older history note', categories: ['History'],
      createdAt: 100, updatedAt: 100,
    }],
    'Quantum mechanics': [{
      id: 'quantum', note: 'Physics note', categories: ['Quantum mechanics'],
      createdAt: 200, updatedAt: 200,
    }],
    'Entropy': [{
      id: 'entropy-old', note: 'Older physics note', categories: ['Thermodynamics'],
      createdAt: 150, updatedAt: 150,
    }, {
      id: 'entropy-new', note: 'Newer physics note', categories: ['Thermodynamics'],
      createdAt: 300, updatedAt: 300,
    }],
  });

  assert.deepEqual(groups.map((group) => group.category), ['Physics', 'History']);
  assert.deepEqual(groups[0].notes.map((note) => note.id), ['entropy-new', 'quantum', 'entropy-old']);
  assert.equal(groups[0].notes[0].title, 'Entropy');
});
