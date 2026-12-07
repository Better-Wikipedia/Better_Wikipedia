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

test('highlights MathML equations as one intact element', () => {
  const dom = new JSDOM(
    '<article><p>Use <math><mfrac><mi>x</mi><mn>2</mn></mfrac><mo>+</mo><mi>y</mi></math> here.</p></article>',
  );
  const article = dom.window.document.querySelector('article');
  const math = article.querySelector('math');
  const equationStart = article.textContent.indexOf('x');

  applyAnnotations(article, [{
    id: 'equation-1',
    start: equationStart,
    end: equationStart + math.textContent.length,
    color: 'blue',
    note: 'Derivation',
    quote: math.textContent,
  }]);

  assert.equal(math.querySelector('mark'), null);
  assert.equal(math.parentElement.localName, 'mark');
  assert.equal(math.parentElement.dataset.annotationId, 'equation-1');
  assert.equal(math.parentElement.dataset.annotationEquation, 'true');
  assert.equal(article.querySelectorAll('[data-annotation-id="equation-1"]').length, 1);
});

test('keeps equation structure intact in mixed highlights', () => {
  const dom = new JSDOM(
    '<article><p>Before <math><mi>x</mi><mo>+</mo><mi>y</mi></math> after</p></article>',
  );
  const article = dom.window.document.querySelector('article');
  const start = article.textContent.indexOf('Before');

  applyAnnotations(article, [{
    id: 'mixed-1',
    start,
    end: article.textContent.length,
    color: 'yellow',
    quote: article.textContent,
  }]);

  assert.equal(article.querySelector('math mark'), null);
  assert.equal(article.querySelector('math').parentElement.dataset.annotationEquation, 'true');
  assert.equal(article.querySelectorAll('[data-annotation-id="mixed-1"]').length, 3);
});

test('persists and restores image notes on article images', () => {
  const dom = new JSDOM(
    '<article><p>Before</p><img data-image-preview src="https://upload.wikimedia.org/example.png"></article>',
  );
  const storage = memoryStorage();
  const annotations = createAnnotationStore(storage);
  annotations.save('Example image', {
    id: 'image-1',
    kind: 'image',
    imageIndex: 0,
    imageSrc: 'https://upload.wikimedia.org/example.png',
    start: 6,
    end: 7,
    quote: 'Example image',
    note: 'Inspect this detail.',
    color: 'violet',
    section: 'Beginning',
  });

  const saved = createAnnotationStore(storage).snapshot('Example image');
  assert.equal(saved[0].kind, 'image');
  assert.equal(saved[0].imageIndex, 0);
  applyAnnotations(dom.window.document.querySelector('article'), saved);
  const image = dom.window.document.querySelector('img');
  assert.equal(image.dataset.annotationId, 'image-1');
  assert.equal(image.dataset.annotationColor, 'violet');
  assert.equal(image.classList.contains('image-annotation'), true);
});

test('groups notes by category and article in document order', () => {
  const groups = groupAnnotationNotes({
    'History of time': [{
      id: 'history', start: 10, note: 'Older history note', categories: ['History'],
      createdAt: 100, updatedAt: 100,
    }],
    'Quantum mechanics': [{
      id: 'quantum', start: 80, note: 'Physics note', categories: ['Quantum mechanics'],
      createdAt: 200, updatedAt: 200,
    }],
    'Entropy': [{
      id: 'entropy-old', start: 30, note: 'Older physics note', categories: ['Thermodynamics'],
      createdAt: 150, updatedAt: 150,
    }, {
      id: 'entropy-new', start: 60, note: 'Newer physics note', categories: ['Thermodynamics'],
      createdAt: 300, updatedAt: 300,
    }],
  });

  assert.deepEqual(groups.map((group) => group.category), ['Physics', 'History']);
  assert.deepEqual(groups[0].files.map((file) => file.title), ['Entropy', 'Quantum mechanics']);
  assert.deepEqual(groups[0].files[0].notes.map((note) => note.id), ['entropy-old', 'entropy-new']);
  assert.equal(groups[0].count, 3);
});

test('searches and sorts grouped notes without mixing article files', () => {
  const snapshot = {
    'The Starry Night': [
      { id: 'second', start: 70, note: 'Brushwork', quote: 'swirling sky', color: 'blue', createdAt: 20, updatedAt: 90 },
      { id: 'first', start: 15, note: 'Color', quote: 'yellow moon', color: 'yellow', createdAt: 30, updatedAt: 50 },
    ],
  };
  const searched = groupAnnotationNotes(snapshot, { query: 'moon', sort: 'newest' });
  assert.equal(searched[0].files[0].notes.length, 1);
  assert.equal(searched[0].files[0].title, 'The Starry Night');
  assert.equal(groupAnnotationNotes(snapshot, { sort: 'newest' })[0].files[0].notes[0].id, 'second');
  assert.equal(groupAnnotationNotes(snapshot, { sort: 'position' })[0].files[0].notes[0].id, 'first');
});
