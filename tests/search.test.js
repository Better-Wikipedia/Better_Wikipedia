const assert = require('node:assert/strict');
const test = require('node:test');
const {
  createSearchClient,
  normalizeTerm,
  retryAfterMilliseconds,
  searchUrl,
} = require('../src/search');

function response(body, { status = 200, headers = {} } = {}) {
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: new Headers(headers),
    json: async () => body,
  };
}

test('builds one full-text search request with article metadata', () => {
  const url = searchUrl(' gluons ');
  assert.equal(url.searchParams.get('generator'), 'search');
  assert.equal(url.searchParams.get('gsrsearch'), 'gluons');
  assert.equal(url.searchParams.get('gsrlimit'), '12');
  assert.equal(url.searchParams.get('prop'), 'pageimages|description');
});

test('normalizes and caches successful searches', async () => {
  let requests = 0;
  const client = createSearchClient({
    fetchImpl: async () => {
      requests++;
      return response({ query: { pages: { 1: { pageid: 1, title: 'Gluon' } } } });
    },
  });

  const first = await client.search('  GLUONS ');
  const second = await client.search('gluons');

  assert.deepEqual(second, first);
  assert.equal(requests, 1);
  assert.equal(normalizeTerm('  Gluon   field '), 'gluon field');
});

test('honors Retry-After and blocks requests during a rate-limit cooldown', async () => {
  let time = 1_000;
  let requests = 0;
  const client = createSearchClient({
    now: () => time,
    fetchImpl: async () => {
      requests++;
      return response({}, { status: 429, headers: { 'retry-after': '12' } });
    },
  });

  await assert.rejects(client.search('gluons'), (error) => {
    assert.equal(error.code, 'rate-limited');
    assert.equal(error.retryAt, 13_000);
    return true;
  });
  await assert.rejects(client.search('muons'), (error) => error.code === 'rate-limited');
  assert.equal(requests, 1);

  time = 13_001;
  await assert.rejects(client.search('muons'), (error) => error.code === 'rate-limited');
  assert.equal(requests, 2);
});

test('does not request Wikipedia for very short terms', async () => {
  let requests = 0;
  const client = createSearchClient({
    fetchImpl: async () => {
      requests++;
      return response({});
    },
  });

  assert.deepEqual(await client.search('g'), []);
  assert.equal(requests, 0);
});

test('parses numeric and date Retry-After values', () => {
  const now = Date.parse('2026-01-01T00:00:00Z');
  assert.equal(retryAfterMilliseconds(
    { headers: new Headers({ 'retry-after': '8' }) },
    now,
  ), 8_000);
  assert.equal(retryAfterMilliseconds(
    { headers: new Headers({ 'retry-after': 'Thu, 01 Jan 2026 00:00:05 GMT' }) },
    now,
  ), 5_000);
});
