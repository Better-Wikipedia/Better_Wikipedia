(function exposeAnnotationUtilities(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BetterWikiAnnotations = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, () => {
  const STORAGE_KEY = 'betterwiki.annotations.v1';
  const COLORS = Object.freeze([
    ['red', '#ef4444', 'Red'],
    ['orange', '#f97316', 'Orange'],
    ['yellow', '#eab308', 'Yellow'],
    ['green', '#22c55e', 'Green'],
    ['blue', '#3b82f6', 'Blue'],
    ['indigo', '#6366f1', 'Indigo'],
    ['violet', '#a855f7', 'Violet'],
  ]);
  const PALETTES = Object.freeze({
    classic: Object.freeze({
      name: 'Classic',
      description: 'Clear, familiar highlighter colors',
      colors: COLORS,
    }),
    soft: Object.freeze({
      name: 'Soft',
      description: 'Lighter, calmer pastel colors',
      colors: Object.freeze([
        ['red', '#fb7185', 'Rose'],
        ['orange', '#fb923c', 'Tangerine'],
        ['yellow', '#facc15', 'Lemon'],
        ['green', '#4ade80', 'Mint'],
        ['blue', '#60a5fa', 'Sky'],
        ['indigo', '#818cf8', 'Periwinkle'],
        ['violet', '#c084fc', 'Lavender'],
      ]),
    }),
    vivid: Object.freeze({
      name: 'Vivid',
      description: 'Strong, saturated marker colors',
      colors: Object.freeze([
        ['red', '#dc2626', 'Crimson'],
        ['orange', '#ea580c', 'Orange'],
        ['yellow', '#ca8a04', 'Gold'],
        ['green', '#16a34a', 'Green'],
        ['blue', '#2563eb', 'Blue'],
        ['indigo', '#4f46e5', 'Indigo'],
        ['violet', '#9333ea', 'Purple'],
      ]),
    }),
  });

  function cleanTitle(value) {
    return String(value || '').trim().slice(0, 512);
  }

  function cleanAnnotation(annotation) {
    if (!annotation) return null;
    const kind = annotation.kind === 'image' ? 'image' : 'text';
    const start = Number.isFinite(annotation.start) ? Math.max(0, Math.floor(annotation.start)) : 0;
    const end = Number.isFinite(annotation.end) ? Math.max(start, Math.floor(annotation.end)) : start;
    if (kind === 'text' && end <= start) return null;
    const imageIndex = Number.isInteger(annotation.imageIndex) && annotation.imageIndex >= 0
      ? annotation.imageIndex
      : null;
    const imageSrc = String(annotation.imageSrc || '').trim().slice(0, 4096);
    if (kind === 'image' && (imageIndex === null || !imageSrc)) return null;
    const color = COLORS.some(([name]) => name === annotation.color) ? annotation.color : 'yellow';
    return {
      id: String(annotation.id || `annotation-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`),
      kind,
      start,
      end,
      quote: String(annotation.quote || '').slice(0, 1000),
      note: String(annotation.note || '').trim().slice(0, 20000),
      color,
      section: String(annotation.section || 'Beginning').slice(0, 512),
      categories: Array.isArray(annotation.categories)
        ? annotation.categories.map(cleanCategory).filter(Boolean).slice(0, 200)
        : [],
      createdAt: Number(annotation.createdAt) || Date.now(),
      updatedAt: Number(annotation.updatedAt) || Number(annotation.createdAt) || Date.now(),
      ...(kind === 'image' ? { imageIndex, imageSrc } : {}),
    };
  }

  function cleanCategory(value) {
    return String(value || '').replace(/^Category:/i, '').trim().slice(0, 512);
  }

  function createAnnotationStore(storage) {
    let state = load();

    function load() {
      try {
        const parsed = JSON.parse(storage.getItem(STORAGE_KEY) || '');
        if (!parsed || typeof parsed !== 'object') return {};
        return Object.fromEntries(Object.entries(parsed).map(([title, annotations]) => [
          cleanTitle(title),
          Array.isArray(annotations) ? annotations.map(cleanAnnotation).filter(Boolean).slice(-500) : [],
        ]).filter(([title, annotations]) => title && annotations.length));
      } catch {
        return {};
      }
    }

    function commit() {
      storage.setItem(STORAGE_KEY, JSON.stringify(state));
      return snapshot();
    }

    function snapshot(title) {
      const copy = JSON.parse(JSON.stringify(state));
      return title === undefined ? copy : (copy[cleanTitle(title)] || []);
    }

    function save(title, annotation) {
      const article = cleanTitle(title);
      const clean = cleanAnnotation({ ...annotation, updatedAt: Date.now() });
      if (!article || !clean) return snapshot(article);
      const items = state[article] || [];
      const index = items.findIndex((item) => item.id === clean.id);
      if (index < 0) items.push(clean);
      else items[index] = { ...items[index], ...clean };
      state[article] = items.slice(-500);
      return commit()[article] || [];
    }

    function remove(title, id) {
      const article = cleanTitle(title);
      if (!article) return [];
      state[article] = (state[article] || []).filter((annotation) => annotation.id !== id);
      if (!state[article].length) delete state[article];
      return commit()[article] || [];
    }

    return { remove, save, snapshot };
  }

  function textOffset(root, node, offset) {
    const range = root.ownerDocument.createRange();
    range.selectNodeContents(root);
    try {
      range.setEnd(node, offset);
      return range.toString().length;
    } catch {
      return -1;
    }
  }

  function descriptorFromRange(root, range) {
    if (!range || range.collapsed || !root?.contains(range.commonAncestorContainer)) return null;
    const start = textOffset(root, range.startContainer, range.startOffset);
    const end = textOffset(root, range.endContainer, range.endOffset);
    const quote = range.toString().replace(/\s+/g, ' ').trim();
    if (start < 0 || end <= start || !quote) return null;
    const headings = [...root.querySelectorAll('h2, h3, h4')];
    const NodeType = root.ownerDocument.defaultView.Node;
    let section = 'Beginning';
    for (const heading of headings) {
      if (heading.compareDocumentPosition(range.commonAncestorContainer) & NodeType.DOCUMENT_POSITION_FOLLOWING) {
        section = heading.textContent.replace(/\s+/g, ' ').trim() || section;
      } else {
        break;
      }
    }
    return { start, end, quote, section };
  }

  function wrapTextOffsets(root, annotation) {
    const walker = root.ownerDocument.createTreeWalker(
      root,
      root.ownerDocument.defaultView.NodeFilter.SHOW_TEXT,
    );
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    const wrappedEquations = new Set();
    let position = 0;
    for (const node of nodes) {
      const nodeStart = position;
      const nodeEnd = position + node.nodeValue.length;
      position = nodeEnd;
      const start = Math.max(annotation.start, nodeStart) - nodeStart;
      const end = Math.min(annotation.end, nodeEnd) - nodeStart;
      if (end <= start || !node.isConnected) continue;
      const equation = node.parentElement?.closest('math');
      if (equation && root.contains(equation)) {
        if (wrappedEquations.has(equation)) continue;
        wrappedEquations.add(equation);
        const mark = createHighlight(root, annotation);
        mark.dataset.annotationEquation = 'true';
        equation.parentNode.insertBefore(mark, equation);
        mark.append(equation);
        continue;
      }
      const selected = node.nodeValue.length === end
        ? (start ? node.splitText(start) : node)
        : (() => {
          const middle = start ? node.splitText(start) : node;
          if (end > start) middle.splitText(end - start);
          return middle;
        })();
      if (!selected.nodeValue) continue;
      const mark = createHighlight(root, annotation);
      selected.parentNode.insertBefore(mark, selected);
      mark.append(selected);
    }
  }

  function createHighlight(root, annotation) {
    const mark = root.ownerDocument.createElement('mark');
    mark.className = `article-highlight highlight-${annotation.color}`;
    mark.dataset.annotationId = annotation.id;
    mark.dataset.annotationColor = annotation.color;
    mark.title = annotation.note || annotation.quote;
    mark.tabIndex = 0;
    return mark;
  }

  function applyAnnotations(root, annotations) {
    root.querySelectorAll('mark[data-annotation-id]').forEach((mark) => mark.replaceWith(...mark.childNodes));
    root.querySelectorAll('img[data-image-annotation]').forEach((image) => {
      image.removeAttribute('data-image-annotation');
      image.removeAttribute('data-annotation-id');
      image.removeAttribute('data-annotation-color');
      image.classList.remove('image-annotation', 'highlight-red', 'highlight-orange', 'highlight-yellow',
        'highlight-green', 'highlight-blue', 'highlight-indigo', 'highlight-violet');
      image.removeAttribute('title');
    });
    root.normalize();
    const previewImages = [...root.querySelectorAll('img[data-image-preview]')];
    [...annotations]
      .sort((a, b) => a.end - b.end)
      .forEach((annotation) => {
        if (annotation.kind !== 'image') {
          wrapTextOffsets(root, annotation);
          return;
        }
        const image = previewImages[annotation.imageIndex];
        if (!image || image.getAttribute('src') !== annotation.imageSrc) return;
        image.classList.add('image-annotation', `highlight-${annotation.color}`);
        image.dataset.imageAnnotation = 'true';
        image.dataset.annotationId = annotation.id;
        image.dataset.annotationColor = annotation.color;
        image.title = annotation.note || annotation.quote || 'Image note';
        image.tabIndex = 0;
      });
  }

  function noteCategory(title, annotation) {
    const categories = (annotation.categories || []).map(cleanCategory).filter(Boolean);
    const searchText = [title, ...categories].join(' ').toLocaleLowerCase('en');
    if (/\b(physics|quantum|relativity|mechanics|thermodynamics|particle|field theory)\b/.test(searchText)) {
      return 'Physics';
    }
    return categories.find((category) =>
      !/^(articles|cs1|use |all |pages |webarchive|wikipedia)/i.test(category)
      && !/^(19|20)\d{2} /i.test(category)
    ) || 'Uncategorized';
  }

  function groupAnnotationNotes(snapshot, options = {}) {
    const query = String(options.query || '').trim().toLocaleLowerCase('en');
    const sort = ['position', 'newest', 'oldest', 'color'].includes(options.sort)
      ? options.sort
      : 'position';
    const colorOrder = new Map(COLORS.map(([color], index) => [color, index]));
    const notes = [];
    Object.entries(snapshot).forEach(([title, annotations]) => {
      annotations.filter((annotation) => annotation.note).forEach((annotation) => {
        const category = noteCategory(title, annotation);
        const item = { ...annotation, title, category };
        const searchable = [item.note, item.quote, title, category, item.section]
          .join(' ')
          .toLocaleLowerCase('en');
        if (!query || searchable.includes(query)) notes.push(item);
      });
    });

    const noteComparator = {
      position: (a, b) => a.start - b.start || a.createdAt - b.createdAt,
      newest: (a, b) => b.updatedAt - a.updatedAt || b.createdAt - a.createdAt,
      oldest: (a, b) => a.createdAt - b.createdAt || a.updatedAt - b.updatedAt,
      color: (a, b) =>
        (colorOrder.get(a.color) ?? COLORS.length) - (colorOrder.get(b.color) ?? COLORS.length)
        || a.start - b.start,
    }[sort];
    const categories = new Map();
    notes.forEach((note) => {
      const files = categories.get(note.category) || new Map();
      const fileNotes = files.get(note.title) || [];
      fileNotes.push(note);
      files.set(note.title, fileNotes);
      categories.set(note.category, files);
    });

    return [...categories.entries()]
      .sort(([a], [b]) => {
        if (a === 'Physics' || b === 'Physics') return a === b ? 0 : a === 'Physics' ? -1 : 1;
        return a.localeCompare(b, 'en', { sensitivity: 'base' });
      })
      .map(([category, filesByTitle]) => {
        const files = [...filesByTitle.entries()].map(([title, fileNotes]) => ({
          title,
          notes: fileNotes.sort(noteComparator),
        }));
        files.sort((a, b) => {
          if (sort === 'newest') {
            return Math.max(...b.notes.map((note) => note.updatedAt))
              - Math.max(...a.notes.map((note) => note.updatedAt));
          }
          if (sort === 'oldest') {
            return Math.min(...a.notes.map((note) => note.createdAt))
              - Math.min(...b.notes.map((note) => note.createdAt));
          }
          return a.title.localeCompare(b.title, 'en', { sensitivity: 'base' });
        });
        return {
          category,
          count: files.reduce((total, file) => total + file.notes.length, 0),
          files,
        };
      });
  }

  return {
    COLORS,
    PALETTES,
    STORAGE_KEY,
    applyAnnotations,
    createAnnotationStore,
    descriptorFromRange,
    groupAnnotationNotes,
  };
});
