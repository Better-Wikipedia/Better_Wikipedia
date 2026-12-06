const assert = require('node:assert/strict');
const test = require('node:test');
const {
  isFindRequest,
  isHttpUrl,
  isImageDownloadUrl,
  isOverlayRequest,
  isTaskbarIcon,
  normalizeArticleRequest,
  normalizeProtocolArticleRequest,
} = require('../ipc-policy');

test('normalizes spotlight article requests', () => {
  assert.deepEqual(
    normalizeArticleRequest({ title: '  Quantum mechanics  ', newTab: true }),
    { title: 'Quantum mechanics', newTab: true },
  );
  assert.equal(normalizeArticleRequest({ title: '   ' }), null);
  assert.equal(normalizeArticleRequest({ title: 42 }), null);
});

test('normalizes extension protocol URLs into article requests', () => {
  assert.deepEqual(
    normalizeProtocolArticleRequest(
      'betterwiki://open?url=https%3A%2F%2Fen.wikipedia.org%2Fwiki%2FQuantum_mechanics%23History',
    ),
    { title: 'Quantum mechanics', newTab: false },
  );
  assert.deepEqual(
    normalizeProtocolArticleRequest(
      'betterwiki://open?url=https%3A%2F%2Fen.wikipedia.org%2Fw%2Findex.php%3Ftitle%3DQuantum_mechanics',
    ),
    { title: 'Quantum mechanics', newTab: false },
  );
  assert.deepEqual(
    normalizeProtocolArticleRequest(
      'betterwiki://open?url=https%3A%2F%2Fen.wikipedia.org%2Fwiki%2FQuantum_mechanics&newTab=1',
    ),
    { title: 'Quantum mechanics', newTab: true },
  );
  assert.equal(
    normalizeProtocolArticleRequest('betterwiki://open?url=https%3A%2F%2Ffr.wikipedia.org%2Fwiki%2FPhysique'),
    null,
  );
  assert.equal(
    normalizeProtocolArticleRequest('betterwiki://open?url=file%3A%2F%2F%2Fsecret'),
    null,
  );
});

test('accepts only web URLs and bounded find requests', () => {
  assert.equal(isHttpUrl('https://en.wikipedia.org/wiki/Physics'), true);
  assert.equal(isHttpUrl('javascript:alert(1)'), false);
  assert.equal(isHttpUrl('file:///secret.txt'), false);
  assert.deepEqual(
    isFindRequest({ text: 'equation', forward: true, findNext: false, requestId: 1 }),
    true,
  );
  assert.equal(isFindRequest({ text: 'equation', forward: 'yes', findNext: false, requestId: 1 }), false);
  assert.equal(isFindRequest({ text: 'equation', forward: true, findNext: false }), false);
});

test('accepts image downloads only from Wikimedia hosts', () => {
  assert.equal(
    isImageDownloadUrl('https://upload.wikimedia.org/wikipedia/commons/example.jpg'),
    true,
  );
  assert.equal(isImageDownloadUrl('http://upload.wikimedia.org/example.jpg'), false);
  assert.equal(isImageDownloadUrl('https://wikimedia.org.evil.example/example.jpg'), false);
  assert.equal(isImageDownloadUrl('file:///C:/example.jpg'), false);
});

test('validates title-bar color requests', () => {
  assert.equal(isOverlayRequest({ color: '#121829', symbolColor: '#8392b8' }), true);
  assert.equal(isOverlayRequest({ color: '#00000000', symbolColor: '#fff' }), false);
  assert.equal(isTaskbarIcon('blue'), true);
  assert.equal(isTaskbarIcon('white'), true);
  assert.equal(isTaskbarIcon('../build/icon.png'), false);
});
