function isHttpUrl(value) {
  if (typeof value !== 'string' || value.length > 4096) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
}

function isImageDownloadUrl(value) {
  if (typeof value !== 'string' || value.length > 4096) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:'
      && (
        url.hostname === 'wikimedia.org'
        || url.hostname.endsWith('.wikimedia.org')
        || url.hostname === 'wikipedia.org'
        || url.hostname.endsWith('.wikipedia.org')
      );
  } catch {
    return false;
  }
}

function normalizeArticleRequest(payload) {
  if (!payload || typeof payload.title !== 'string') return null;
  const title = payload.title.trim();
  if (!title || title.length > 512) return null;
  return { title, newTab: payload.newTab === true };
}

function normalizeProtocolArticleRequest(value) {
  if (typeof value !== 'string' || value.length > 8192) return null;
  let protocolUrl;
  try {
    protocolUrl = new URL(value);
  } catch {
    return null;
  }
  if (protocolUrl.protocol !== 'betterwiki:' || protocolUrl.hostname !== 'open') return null;

  let sourceUrl;
  try {
    sourceUrl = new URL(protocolUrl.searchParams.get('url'));
  } catch {
    return null;
  }
  if (
    !['http:', 'https:'].includes(sourceUrl.protocol)
    || !['en.wikipedia.org', 'en.m.wikipedia.org'].includes(sourceUrl.hostname.toLowerCase())
  ) return null;

  let title;
  if (sourceUrl.pathname.startsWith('/wiki/')) {
    try {
      title = decodeURIComponent(sourceUrl.pathname.slice('/wiki/'.length)).replace(/_/g, ' ');
    } catch {
      return null;
    }
  } else if (sourceUrl.pathname === '/w/index.php') {
    title = sourceUrl.searchParams.get('title');
  }
  if (!title || title.length > 512) return null;
  return normalizeArticleRequest({
    title: title.replace(/_/g, ' '),
    newTab: protocolUrl.searchParams.get('newTab') === '1',
  });
}

function isFindRequest(payload) {
  return Boolean(payload)
    && typeof payload.text === 'string'
    && payload.text.length <= 1024
    && typeof payload.forward === 'boolean'
    && typeof payload.findNext === 'boolean'
    && Number.isSafeInteger(payload.requestId)
    && payload.requestId > 0;
}

function isOverlayRequest(payload) {
  return Boolean(payload)
    && typeof payload.color === 'string'
    && /^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(payload.color)
    && typeof payload.symbolColor === 'string'
    && /^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(payload.symbolColor);
}

function isTaskbarIcon(value) {
  return value === 'blue' || value === 'white';
}

module.exports = {
  isFindRequest,
  isHttpUrl,
  isImageDownloadUrl,
  isOverlayRequest,
  isTaskbarIcon,
  normalizeArticleRequest,
  normalizeProtocolArticleRequest,
};
