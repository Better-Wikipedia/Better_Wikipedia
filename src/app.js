const $ = (id) => document.getElementById(id);
const view = $('view');
const scroller = $('scroll');
const API = 'https://en.wikipedia.org/w/api.php';
const SESSION_KEY = 'betterwiki.session.v1';

const HOME_TOPICS = [
  ['Quantum mechanics', 'Waves, particles and probability'],
  ['General relativity', 'Gravity as curved spacetime'],
  ['Special relativity', 'Time dilation and E = mc²'],
  ['Standard Model', 'The zoo of elementary particles'],
  ['Maxwell\'s equations', 'Electricity, magnetism and light'],
  ['Schrödinger equation', 'The wave function evolves'],
  ['Thermodynamics', 'Heat, work and energy'],
  ['Entropy', 'The arrow of time'],
  ['Black hole', 'Where spacetime breaks down'],
  ['Higgs boson', 'The origin of mass'],
  ['Noether\'s theorem', 'Symmetry means conservation'],
  ['String theory', 'Strings all the way down'],
];
const GENERAL_HOME_TOPICS = [
  ['History', 'Explore the people and events that shaped the world'],
  ['Science', 'From fundamental ideas to current discoveries'],
  ['Culture', 'Art, language, traditions, and shared experience'],
  ['Geography', 'Places, regions, landscapes, and the planet'],
  ['Technology', 'Inventions, engineering, and digital life'],
  ['Biography', 'The lives behind history and discovery'],
  ['Mathematics', 'Patterns, structures, quantities, and proofs'],
  ['Literature', 'Books, authors, genres, and storytelling'],
  ['Music', 'Sound, composition, performance, and traditions'],
  ['Medicine', 'Health, treatment, and the human body'],
  ['Philosophy', 'Questions about knowledge, ethics, and existence'],
  ['Nature', 'Living systems and the natural environment'],
];

let tabs = [];
let activeId = null;
let nextId = 1;
const libraryStore = window.BetterWikiStorage.createLibraryStore(localStorage);
const offlineStore = window.BetterWikiStorage.createOfflineStore();
const readingStatsStore = window.BetterWikiStats.createReadingStatsStore(localStorage);
let offlineTitles = new Set();
let activeLibraryTab = 'bookmarks';
let activeCitationFormat = 'plainText';
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
let saveSessionTimer = 0;
let physicsPreferences = window.BetterWikiPhysics.loadFeaturePreferences(localStorage);
let readingSession = null;
let readingStatsNoticeShown = false;
const annotationStore = window.BetterWikiAnnotations.createAnnotationStore(localStorage);
let draggedTabId = null;
let tabMenuTabId = null;
let pendingGroupTabIds = [];
let pendingGroupId = null;
let pendingGroupColor = 'blue';
let tabGroups = [];
let activeAnnotation = null;
let highlightPaletteName = 'classic';
let notesSort = 'position';

function highlightColors() {
  return window.BetterWikiAnnotations.PALETTES[highlightPaletteName]?.colors
    || window.BetterWikiAnnotations.PALETTES.classic.colors;
}

function highlightHex(name) {
  return highlightColors().find(([color]) => color === name)?.[1] || highlightColors()[4][1];
}

function highlightColorName(hex) {
  const normalized = String(hex || '').toLocaleLowerCase();
  for (const palette of Object.values(window.BetterWikiAnnotations.PALETTES)) {
    const match = palette.colors.find(([, value]) => value.toLocaleLowerCase() === normalized);
    if (match) return match[0];
  }
  return 'blue';
}

/* ---------------- Tabs ---------------- */
function newTab(title = null, activate = true) {
  const t = { id: nextId++, history: [], idx: -1, html: '', scroll: 0, label: 'New tab', groupId: null, splitId: null };
  tabs.push(t);
  if (activate) activate_(t.id, false);
  if (title) navigate(t, title);
  else if (activate) renderTabs();
  if (!activate) renderTabs();
  scheduleSessionSave();
  return t;
}

function activeTab() { return tabs.find((t) => t.id === activeId); }

function saveScroll() {
  const t = activeTab();
  if ($('scroll').hidden || !t) return;
  const panes = [...view.querySelectorAll('[data-pane-tab]')];
  if (panes.length > 1) {
    panes.forEach((pane) => {
      const paneTab = tabs.find((candidate) => candidate.id === +pane.dataset.paneTab);
      if (paneTab) paneTab.scroll = Math.max(0, pane.scrollTop);
    });
  } else {
    t.scroll = scroller.scrollTop;
  }
}

function activate_(id, load = true) {
  saveScroll();
  stopReadingSession();
  activeId = id;
  renderTabs();
  const t = activeTab();
  splitTabsFor(t).filter((candidate) =>
    candidate.id !== t.id
    && candidate.history[candidate.idx]
    && !candidate.html
    && !candidate.loading
    && !candidate.error
  ).forEach((candidate) => navigate(candidate, candidate.history[candidate.idx], false, candidate.scroll));
  if (load && t && t.history[t.idx] && !t.html && !t.loading && !t.error) {
    navigate(t, t.history[t.idx], false, t.scroll);
    return;
  }
  renderView();
  scheduleSessionSave();
}

function closeTab(id) {
  const i = tabs.findIndex((t) => t.id === id);
  if (i < 0) return;
  const closedGroup = tabs[i].groupId;
  const closedSplit = tabs[i].splitId;
  tabs[i].controller?.abort();
  tabs.splice(i, 1);
  const remainingInGroup = tabs.filter((tab) => tab.groupId === closedGroup);
  if (closedGroup && !remainingInGroup.length) {
    tabGroups = tabGroups.filter((group) => group.id !== closedGroup);
  }
  const remainingInSplit = tabs.filter((tab) => tab.splitId === closedSplit);
  if (closedSplit && remainingInSplit.length === 1) remainingInSplit[0].splitId = null;
  if (!tabs.length) { newTab(); return; }
  if (activeId === id) activate_(tabs[Math.min(i, tabs.length - 1)].id);
  else {
    renderTabs();
    renderView();
    scheduleSessionSave();
  }
}

function tabGroup(tab) {
  if (!tab?.groupId) return [tab].filter(Boolean);
  return tabs.filter((candidate) => candidate.groupId === tab.groupId);
}

function splitTabsFor(tab) {
  if (!tab?.splitId) return [tab].filter(Boolean);
  return tabs.filter((candidate) => candidate.splitId === tab.splitId);
}

function groupFor(tab) {
  return tab?.groupId ? tabGroups.find((group) => group.id === tab.groupId) : null;
}

function displayTabs() {
  const active = activeTab();
  if (!active) return [];
  const split = splitTabsFor(active);
  if (split.length <= 1) return [active];
  return [active, ...split.filter((tab) => tab.id !== active.id)].slice(0, 2);
}

function splitTabs(firstId, secondId) {
  const selected = [tabs.find((tab) => tab.id === firstId), tabs.find((tab) => tab.id === secondId)];
  if (selected.some((tab) => !tab) || selected[0] === selected[1]) return;
  const splitId = selected[0].splitId || selected[1].splitId || `split-${Date.now()}`;
  selected.forEach((tab) => { tab.splitId = splitId; });
  renderTabs();
  const unloaded = selected.find((tab) => !tab.html && tab.history[tab.idx] && !tab.loading && !tab.error);
  if (unloaded) navigate(unloaded, unloaded.history[unloaded.idx], false, unloaded.scroll);
  else renderView();
  scheduleSessionSave();
}

function createOrEditGroup(ids, groupId = null) {
  pendingGroupTabIds = [...new Set(ids)].filter((id) => tabs.some((tab) => tab.id === id));
  pendingGroupId = groupId;
  if (!pendingGroupTabIds.length) return;
  const existing = groupId ? tabGroups.find((group) => group.id === groupId) : null;
  $('tabGroupName').value = existing?.name || '';
  pendingGroupColor = existing?.swatch || highlightColors()[tabGroups.length % highlightColors().length][0];
  renderGroupColorPicker();
  $('tabGroupTitle').textContent = existing ? 'Edit tab group' : 'Create tab group';
  $('saveTabGroup').textContent = existing ? 'Save group' : 'Create group';
  $('tabGroupDialog').showModal();
  $('tabGroupName').focus();
}

function saveTabGroup(event) {
  event.preventDefault();
  const name = $('tabGroupName').value.trim().replace(/\s+/g, ' ');
  if (!name) {
    $('tabGroupName').focus();
    return;
  }
  const existing = pendingGroupId ? tabGroups.find((group) => group.id === pendingGroupId) : null;
  const group = existing || { id: `group-${Date.now()}`, collapsed: false };
  group.name = name.slice(0, 60);
  group.swatch = highlightColors().some(([color]) => color === pendingGroupColor) ? pendingGroupColor : 'blue';
  group.color = highlightHex(group.swatch);
  if (!existing) tabGroups.push(group);
  pendingGroupTabIds.forEach((id) => {
    const tab = tabs.find((candidate) => candidate.id === id);
    if (tab) tab.groupId = group.id;
  });
  tabGroups = tabGroups.filter((candidate) => tabs.some((tab) => tab.groupId === candidate.id));
  pendingGroupTabIds = [];
  pendingGroupId = null;
  $('tabGroupDialog').close();
  renderTabs();
  scheduleSessionSave();
}

function renderGroupColorPicker() {
  $('tabGroupColors').innerHTML = highlightColors().map(([name, hex, label]) =>
    `<button type="button" role="radio" data-group-color="${name}" aria-checked="${name === pendingGroupColor}" aria-label="${label}" title="${label}" style="--highlight-color:${hex}"></button>`
  ).join('');
}

function groupInitials(name) {
  const words = String(name).trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '?';
  return (words.length === 1 ? words[0][0] : words.slice(0, 2).map((word) => word[0]).join('')).toLocaleUpperCase();
}

function toggleTabGroup(groupId) {
  const group = tabGroups.find((candidate) => candidate.id === groupId);
  if (!group) return;
  group.collapsed = !group.collapsed;
  renderTabs();
  scheduleSessionSave();
}

function ungroupTab(id) {
  const tab = tabs.find((candidate) => candidate.id === id);
  if (!tab) return;
  const oldGroup = tab.groupId;
  tab.groupId = null;
  if (oldGroup && !tabs.some((candidate) => candidate.groupId === oldGroup)) {
    tabGroups = tabGroups.filter((group) => group.id !== oldGroup);
  }
  renderTabs();
  scheduleSessionSave();
}

function unsplitTab(id) {
  const tab = tabs.find((candidate) => candidate.id === id);
  if (!tab?.splitId) return;
  const oldSplit = tab.splitId;
  tab.splitId = null;
  const remaining = tabs.filter((candidate) => candidate.splitId === oldSplit);
  if (remaining.length === 1) remaining[0].splitId = null;
  renderView();
  scheduleSessionSave();
}

function articleTitleFromHref(href) {
  if (!href.startsWith('/wiki/')) return null;
  let title;
  try {
    title = decodeURIComponent(href.slice(6).split('#')[0]).replace(/_/g, ' ');
  } catch {
    return null;
  }
  if (/^(File|Special|Help|Wikipedia|Category|Template|Talk):/.test(title) && !title.startsWith('Category:')) {
    return null;
  }
  return title || null;
}

function openArticleTarget(title, inNewTab = false, sourceTab = activeTab()) {
  if (!title) return;
  if (inNewTab) {
    saveScroll();
    newTab(title, false);
  } else {
    navigate(sourceTab, title);
  }
}

let hoveredLink = null;
let focusedLink = null;
let linkPreviewTimer = 0;
let linkPreviewController = null;
let linkPreviewSequence = 0;
let scheduledPreviewLink = null;
let linkPreviewsEnabled = true;
const linkPreviewImageCache = new Map();

function clearLinkPreviewImage() {
  const image = $('linkPreviewImage');
  image.hidden = true;
  image.removeAttribute('src');
}

function hideLinkPreview() {
  linkPreviewSequence += 1;
  clearTimeout(linkPreviewTimer);
  linkPreviewTimer = 0;
  linkPreviewController?.abort();
  linkPreviewController = null;
  scheduledPreviewLink = null;
  const preview = $('linkPreview');
  preview.classList.remove('is-visible');
  preview.hidden = true;
  clearLinkPreviewImage();
}

async function loadLinkPreviewImage(title, sequence) {
  const image = $('linkPreviewImage');
  const cached = linkPreviewImageCache.get(title);
  if (cached !== undefined) {
    if (sequence === linkPreviewSequence && cached) {
      image.src = cached;
      image.hidden = false;
    }
    return;
  }

  const controller = new AbortController();
  linkPreviewController = controller;
  try {
    const url = `${API}?action=query&format=json&formatversion=2&origin=*&prop=pageimages&pithumbsize=600&titles=${encodeURIComponent(title)}`;
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) throw new Error(`Wikipedia returned HTTP ${response.status}`);
    const thumbnail = window.BetterWikiArticle.wikipediaThumbnailUrl(await response.json());
    linkPreviewImageCache.set(title, thumbnail);
    if (sequence === linkPreviewSequence && thumbnail) {
      image.src = thumbnail;
      image.hidden = false;
    }
  } catch (error) {
    if (error.name !== 'AbortError') {
      console.warn(`Could not load preview image for ${title}:`, error);
      linkPreviewImageCache.set(title, null);
    }
  } finally {
    if (linkPreviewController === controller) linkPreviewController = null;
  }
}

function showLinkPreview(link, sequence) {
  if (!link.isConnected || sequence !== linkPreviewSequence) return;
  const href = link.getAttribute('href') || '';
  if (!href) {
    hideLinkPreview();
    return;
  }

  const articleTitle = articleTitleFromHref(href);
  if (articleTitle) {
    $('linkPreviewKind').textContent = 'Wikipedia article';
    $('linkPreviewTitle').textContent = articleTitle;
    $('linkPreviewHint').textContent = 'Ctrl+click to open in a new tab';
  } else if (href.startsWith('#')) {
    let heading = href.slice(1).replace(/_/g, ' ');
    try { heading = decodeURIComponent(heading); } catch { /* Show the safe raw fragment. */ }
    $('linkPreviewKind').textContent = 'On this page';
    $('linkPreviewTitle').textContent = heading || 'Page section';
    $('linkPreviewHint').textContent = href;
  } else {
    $('linkPreviewKind').textContent = 'External link';
    $('linkPreviewTitle').textContent = href;
    $('linkPreviewHint').textContent = 'Opens in your default browser';
  }
  const preview = $('linkPreview');
  preview.hidden = false;
  clearLinkPreviewImage();
  requestAnimationFrame(() => {
    if (sequence === linkPreviewSequence && scheduledPreviewLink === link) {
      preview.classList.add('is-visible');
    }
  });
  if (articleTitle) loadLinkPreviewImage(articleTitle, sequence);
}

function updateLinkPreview() {
  const link = hoveredLink || focusedLink;
  if (!linkPreviewsEnabled || !link || !link.getAttribute('href')) {
    hideLinkPreview();
    return;
  }
  if (scheduledPreviewLink === link) return;

  hideLinkPreview();
  scheduledPreviewLink = link;
  const sequence = linkPreviewSequence;
  linkPreviewTimer = setTimeout(() => {
    linkPreviewTimer = 0;
    showLinkPreview(link, sequence);
  }, 500);
}

function setLinkPreviewsEnabled(enabled) {
  linkPreviewsEnabled = enabled !== false;
  localStorage.setItem('linkPreviews', linkPreviewsEnabled ? 'true' : 'false');
  $('linkPreviews').checked = linkPreviewsEnabled;
  if (linkPreviewsEnabled) updateLinkPreview();
  else hideLinkPreview();
}

view.addEventListener('mouseover', (e) => {
  const link = e.target.closest('a[href]');
  if (!link) return;
  hoveredLink = link;
  updateLinkPreview();
});
view.addEventListener('mouseout', (e) => {
  if (!hoveredLink || hoveredLink.contains(e.relatedTarget)) return;
  hoveredLink = null;
  updateLinkPreview();
});
view.addEventListener('focusin', (e) => {
  const link = e.target.closest('a[href]');
  if (!link) return;
  focusedLink = link;
  updateLinkPreview();
});
view.addEventListener('focusout', (e) => {
  if (!focusedLink || focusedLink.contains(e.relatedTarget)) return;
  focusedLink = null;
  updateLinkPreview();
});

function renderTabs() {
  const renderedGroups = new Set();
  $('tabs').innerHTML = tabs.map((tab) => {
    const group = groupFor(tab);
    let groupToggle = '';
    if (group && !renderedGroups.has(group.id)) {
      renderedGroups.add(group.id);
      groupToggle = `<button type="button" class="tab-group-toggle" data-group-toggle="${group.id}"
        style="--group-color:${group.swatch ? highlightHex(group.swatch) : group.color}" aria-expanded="${!group.collapsed}"
        aria-label="${group.collapsed ? 'Expand' : 'Collapse'} ${escapeHtml(group.name)} group"
        title="${escapeHtml(group.name)}">${escapeHtml(groupInitials(group.name))}</button>`;
    }
    if (group?.collapsed) return groupToggle;
    return `${groupToggle}<div data-id="${tab.id}" role="tab" aria-selected="${tab.id === activeId}" draggable="true" tabindex="${tab.id === activeId ? '0' : '-1'}" class="no-drag browser-tab group flex items-center gap-2 h-full max-w-56 min-w-24 flex-1 px-3 rounded-t-lg text-sm cursor-default ${group ? 'tab-grouped' : ''}
      ${tab.id === activeId ? 'bg-bg text-fg glass-surface' : 'text-muted hover:bg-panel2/60'}">
      ${group ? `<i class="tab-group-line" style="--group-color:${group.swatch ? highlightHex(group.swatch) : group.color}"></i>` : ''}
      <span class="truncate flex-1">${escapeHtml(tab.label)}</span>
      <button type="button" data-close="${tab.id}" aria-label="Close ${escapeHtml(tab.label)} tab" class="size-5 rounded hover:bg-panel2 text-muted opacity-0 group-hover:opacity-100 ${tab.id === activeId ? 'opacity-100' : ''}">×</button>
    </div>`;
  }).join('');
  const t = activeTab();
  $('back').disabled = !t || t.idx <= 0;
  $('fwd').disabled = !t || t.idx >= t.history.length - 1;
  $('crumb').textContent = t && t.idx >= 0
    ? (t.history[t.idx] || 'Home')
    : 'Search Better Wikipedia…';
}

$('tabs').addEventListener('click', (e) => {
  const groupToggle = e.target.closest('[data-group-toggle]');
  if (groupToggle) return toggleTabGroup(groupToggle.dataset.groupToggle);
  const c = e.target.closest('[data-close]');
  if (c) return closeTab(+c.dataset.close);
  const el = e.target.closest('[data-id]');
  if (el) activate_(+el.dataset.id);
});
$('tabs').addEventListener('keydown', (e) => {
  const tab = e.target.closest('[data-id]');
  if (!tab) return;
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    activate_(+tab.dataset.id);
  } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    e.preventDefault();
    const index = tabs.findIndex((item) => item.id === +tab.dataset.id);
    const nextIndex = (index + (e.key === 'ArrowLeft' ? tabs.length - 1 : 1)) % tabs.length;
    activate_(tabs[nextIndex].id);
    requestAnimationFrame(() => $('tabs').querySelector(`[data-id="${tabs[nextIndex].id}"]`)?.focus());
  }
});
$('tabs').addEventListener('auxclick', (e) => {
  const el = e.target.closest('[data-id]');
  if (el && e.button === 1) closeTab(+el.dataset.id);
});

$('tabs').addEventListener('dragstart', (event) => {
  const tab = event.target.closest('[data-id]');
  if (!tab) return;
  draggedTabId = +tab.dataset.id;
  event.dataTransfer.effectAllowed = 'move';
  event.dataTransfer.setData('text/plain', String(draggedTabId));
  requestAnimationFrame(() => tab.classList.add('tab-dragging'));
});
$('tabs').addEventListener('dragend', () => {
  draggedTabId = null;
  $('tabs').querySelectorAll('.tab-dragging, .tab-drop-before, .tab-drop-after, .tab-drop-group').forEach((tab) => {
    tab.classList.remove('tab-dragging', 'tab-drop-before', 'tab-drop-after', 'tab-drop-group');
  });
});
$('tabs').addEventListener('dragover', (event) => {
  const target = event.target.closest('[data-id]');
  if (!target || +target.dataset.id === draggedTabId) return;
  event.preventDefault();
  $('tabs').querySelectorAll('.tab-drop-before, .tab-drop-after, .tab-drop-group').forEach((tab) => {
    tab.classList.remove('tab-drop-before', 'tab-drop-after', 'tab-drop-group');
  });
  const bounds = target.getBoundingClientRect();
  const ratio = (event.clientX - bounds.left) / bounds.width;
  target.classList.add(ratio < .25 ? 'tab-drop-before' : ratio > .75 ? 'tab-drop-after' : 'tab-drop-group');
});
$('tabs').addEventListener('drop', (event) => {
  event.preventDefault();
  const target = event.target.closest('[data-id]');
  const sourceId = draggedTabId || Number(event.dataTransfer.getData('text/plain'));
  if (!target || sourceId === +target.dataset.id) return;
  const sourceIndex = tabs.findIndex((tab) => tab.id === sourceId);
  const targetIndex = tabs.findIndex((tab) => tab.id === +target.dataset.id);
  if (sourceIndex < 0 || targetIndex < 0) return;
  const bounds = target.getBoundingClientRect();
  const ratio = (event.clientX - bounds.left) / bounds.width;
  if (ratio >= .25 && ratio <= .75) {
    createOrEditGroup([sourceId, +target.dataset.id]);
    return;
  }
  const [source] = tabs.splice(sourceIndex, 1);
  const updatedTarget = tabs.findIndex((tab) => tab.id === +target.dataset.id);
  tabs.splice(updatedTarget + (ratio > .75 ? 1 : 0), 0, source);
  renderTabs();
  scheduleSessionSave();
});
$('tabs').addEventListener('contextmenu', (event) => {
  const tab = event.target.closest('[data-id]');
  if (!tab) return;
  event.preventDefault();
  tabMenuTabId = +tab.dataset.id;
  const tabState = tabs.find((candidate) => candidate.id === tabMenuTabId);
  const menu = $('tabMenu');
  menu.querySelector('[data-tab-menu-action="edit-group"]').hidden = !tabState?.groupId;
  menu.querySelector('[data-tab-menu-action="ungroup"]').hidden = !tabState?.groupId;
  menu.querySelector('[data-tab-menu-action="unsplit"]').hidden = !tabState?.splitId;
  menu.querySelector('[data-tab-menu-action="side"]').hidden = Boolean(tabState?.splitId);
  menu.hidden = false;
  menu.style.left = `${Math.min(event.clientX, innerWidth - 220)}px`;
  menu.style.top = `${Math.min(event.clientY, innerHeight - 170)}px`;
});

/* ---------------- Navigation ---------------- */
async function navigate(t, title, push = true, scroll = 0) {
  const normalizedTitle = String(title || '').trim();
  if (!t || !normalizedTitle) return;
  if (t.id === activeId) stopReadingSession();
  t.controller?.abort();
  const controller = new AbortController();
  const requestId = (t.requestId || 0) + 1;
  t.controller = controller;
  t.requestId = requestId;
  if (push) {
    t.history = t.history.slice(0, t.idx + 1);
    t.history.push(normalizedTitle);
    t.idx = t.history.length - 1;
  }
  t.label = normalizedTitle;
  t.html = '';
  t.scroll = Math.max(0, Number(scroll) || 0);
  t.loading = true;
  t.error = null;
  if (t.id === activeId) { renderTabs(); renderView(); }
  try {
    const url = `${API}?action=parse&format=json&origin=*&redirects=1&disableeditsection=1&disabletoc=1&prop=text|displaytitle|links|categories&page=${encodeURIComponent(normalizedTitle)}`;
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error(`Wikipedia returned HTTP ${res.status}`);
    const data = await res.json();
    if (data.error) throw new Error(data.error.info);
    if (t.requestId !== requestId) return;
    t.html = cleanHtml(data.parse?.text?.['*'] || '');
    t.heading = stripTags(data.parse?.displaytitle || data.parse?.title || normalizedTitle);
    t.label = t.heading;
    t.links = (data.parse?.links || []).map((link) => link?.['*'] || link?.title).filter(Boolean);
    t.categories = (data.parse?.categories || []).map((category) => category?.['*'] || category?.category).filter(Boolean);
    if (data.parse?.title) t.history[t.idx] = data.parse.title;
    t.offline = false;
  } catch (err) {
    if (err.name === 'AbortError') return;
    if (t.requestId === requestId) {
      try {
        const offlineArticle = await offlineStore.load(normalizedTitle);
        if (offlineArticle?.html) {
          t.html = offlineArticle.html;
          t.heading = offlineArticle.heading;
          t.label = offlineArticle.heading;
          t.links = offlineArticle.links;
          t.categories = offlineArticle.categories;
          t.offline = true;
          t.error = null;
          showNotice('Loaded the saved offline copy.');
        } else {
          t.error = err.message || 'Failed to load this article';
        }
      } catch (offlineError) {
        console.error('Could not check offline article cache:', offlineError);
        t.error = err.message || 'Failed to load this article';
      }
    }
  } finally {
    if (t.requestId === requestId) {
      t.loading = false;
      t.controller = null;
      if (t.id === activeId || splitTabsFor(activeTab()).some((tab) => tab.id === t.id)) {
        renderTabs();
        renderView();
      }
      scheduleSessionSave();
    }
  }
}

function cleanHtml(html) {
  return window.BetterWikiArticle.sanitizeArticleHtml(html);
}

const stripTags = (s) => window.BetterWikiArticle.plainTextHtml(s);
function escapeHtml(s) {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

function goBack() { const t = activeTab(); if (t && t.idx > 0) { t.idx--; navigate(t, t.history[t.idx], false); } }
function goFwd() { const t = activeTab(); if (t && t.idx < t.history.length - 1) { t.idx++; navigate(t, t.history[t.idx], false); } }
function goHome() {
  const t = activeTab();
  if (!t) return;
  stopReadingSession();
  t.controller?.abort();
  t.requestId = (t.requestId || 0) + 1;
  t.history = t.history.slice(0, t.idx + 1);
  t.history.push('');
  t.idx++;
  t.label = 'Home';
  t.html = '';
  t.error = null;
  t.loading = false;
  renderTabs();
  renderView();
  scheduleSessionSave();
}

function showNotice(message) {
  const notice = $('notice');
  notice.textContent = message;
  notice.hidden = false;
  clearTimeout(showNotice.timer);
  showNotice.timer = setTimeout(() => { notice.hidden = true; }, 5000);
}

function persistSession() {
  saveScroll();
  const data = {
    activeIndex: Math.max(0, tabs.findIndex((tab) => tab.id === activeId)),
    groups: tabGroups.map((group) => ({
      id: group.id,
      name: group.name.slice(0, 60),
      swatch: highlightColorName(group.swatch ? highlightHex(group.swatch) : group.color),
      color: highlightHex(group.swatch || highlightColorName(group.color)),
      collapsed: Boolean(group.collapsed),
    })),
    tabs: tabs.map((tab) => {
      const historyStart = Math.max(0, tab.history.length - 100);
      return {
        history: tab.history.slice(historyStart),
        idx: Math.max(0, tab.idx - historyStart),
        label: tab.label.slice(0, 200),
        scroll: Math.max(0, Number(tab.scroll) || 0),
        groupId: tab.groupId ? String(tab.groupId).slice(0, 80) : null,
        splitId: tab.splitId ? String(tab.splitId).slice(0, 80) : null,
      };
    }),
  };
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify(data));
  } catch (error) {
    console.error('Could not save Better Wikipedia session:', error);
    showNotice('Session changes could not be saved on this device.');
  }
}

function scheduleSessionSave() {
  clearTimeout(saveSessionTimer);
  saveSessionTimer = setTimeout(persistSession, 250);
}

function restoreSession() {
  let saved = null;
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    saved = raw ? JSON.parse(raw) : null;
  } catch (error) {
    console.error('Could not restore Better Wikipedia session:', error);
    showNotice('The saved session was invalid; a new session was opened.');
  }
  if (!saved || !Array.isArray(saved.tabs) || !saved.tabs.length) {
    newTab();
    goHome();
    return;
  }

  tabGroups = Array.isArray(saved.groups) ? saved.groups.slice(0, 20).flatMap((source) => {
    if (!source || typeof source.id !== 'string' || typeof source.name !== 'string') return [];
    return [{
      id: source.id.slice(0, 80),
      name: source.name.trim().slice(0, 60) || 'Tab group',
      swatch: source.swatch && highlightColors().some(([name]) => name === source.swatch)
        ? source.swatch
        : highlightColorName(source.color),
      color: /^#[0-9a-f]{6}$/i.test(source.color) ? source.color : highlightHex('blue'),
      collapsed: Boolean(source.collapsed),
    }];
  }) : [];
  const migratedGroups = new Map();
  for (const source of saved.tabs.slice(0, 20)) {
    if (!source || !Array.isArray(source.history)) continue;
    const history = source.history
      .filter((entry) => typeof entry === 'string' && entry.length <= 512)
      .slice(-100);
    if (!history.length) history.push('');
    const tab = newTab(null, false);
    tab.history = history;
    tab.idx = Math.min(Math.max(Number(source.idx) || 0, 0), history.length - 1);
    tab.label = typeof source.label === 'string'
      ? source.label.slice(0, 200)
      : (history[tab.idx] || 'Home');
    tab.scroll = Math.max(0, Number(source.scroll) || 0);
    tab.groupId = typeof source.groupId === 'string' ? source.groupId.slice(0, 80) : null;
    tab.splitId = typeof source.splitId === 'string'
      ? source.splitId.slice(0, 80)
      : (!saved.groups && tab.groupId ? `legacy-${tab.groupId}` : null);
    if (tab.groupId && !tabGroups.some((group) => group.id === tab.groupId)) {
      if (!migratedGroups.has(tab.groupId)) {
        migratedGroups.set(tab.groupId, {
          id: tab.groupId,
          name: `Group ${migratedGroups.size + 1}`,
          swatch: highlightColorName(source.groupColor),
          color: /^#[0-9a-f]{6}$/i.test(source.groupColor) ? source.groupColor : highlightHex('blue'),
          collapsed: false,
        });
      }
      tabGroups.push(migratedGroups.get(tab.groupId));
    }
  }
  if (!tabs.length) {
    newTab();
    goHome();
    return;
  }
  const activeIndex = Math.min(Math.max(Number(saved.activeIndex) || 0, 0), tabs.length - 1);
  activate_(tabs[activeIndex].id);
}

/* ---------------- View ---------------- */
function articlePaneHtml(tab, primary, split) {
  if (tab.loading) {
    return `<section class="article-pane${split && !primary ? ' article-pane-secondary' : ''}" data-pane-tab="${tab.id}">
      <div class="article-loading animate-pulse space-y-4"><div class="h-10 w-2/3 rounded-lg bg-panel2"></div>${'<div class="h-4 rounded bg-panel"></div>'.repeat(8)}</div>
    </section>`;
  }
  if (tab.error) {
    return `<section class="article-pane${split && !primary ? ' article-pane-secondary' : ''}" data-pane-tab="${tab.id}">
      <div class="max-w-xl mx-auto px-8 py-24 text-center">
        <div class="text-5xl mb-4">⚛</div><div class="text-lg mb-1">Couldn't load this page</div>
        <div class="text-muted text-sm">${escapeHtml(tab.error)}</div>
      </div>
    </section>`;
  }
  if (!tab.html) {
    return `<section class="article-pane${split && !primary ? ' article-pane-secondary' : ''}" data-pane-tab="${tab.id}">
      <div class="article-loading"><button type="button" data-activate-pane="${tab.id}">Open ${escapeHtml(tab.label)}</button></div>
    </section>`;
  }
  return `<section class="article-pane${split && !primary ? ' article-pane-secondary' : ''}" data-pane-tab="${tab.id}" data-article-title="${escapeHtml(tab.heading || tab.label)}">
    <div class="article-layout">
      ${primary ? '<aside class="article-contents" aria-label="Table of contents"></aside>' : ''}
      <article class="article-page">
        <h1 ${primary ? 'id="article-top"' : ''} class="font-sans text-4xl font-bold tracking-tight mb-6">${escapeHtml(tab.heading)}</h1>
        <div class="article-actions" aria-label="Article tools">
          <button type="button" data-article-action="bookmark" aria-pressed="${libraryStore.snapshot().bookmarks.includes(tab.label)}">☆ Bookmark</button>
          <button type="button" data-article-action="cite">Cite</button>
          <button type="button" data-article-action="offline">${offlineTitles.has(tab.label) ? 'Remove offline copy' : 'Save offline'}</button>
          ${tab.offline ? '<span class="offline-badge">Offline copy</span>' : ''}
        </div>
        ${primary ? '<div id="conceptContext"></div>' : ''}
        <div class="article flow-root">${tab.html}</div>
      </article>
    </div>
  </section>`;
}

function renderView() {
  saveScroll();
  const t = activeTab();
  scroller.classList.remove('has-split');
  const home = !t || t.history[t.idx] === '' || t.idx < 0;
  if (home || t.loading || t.error) {
    equations = [];
    activeEquationIndex = -1;
    $('equationNavigation').hidden = true;
  }
  if (home) {
    stopReadingSession();
    view.innerHTML = homeHtml();
    scroller.scrollTop = 0;
    return;
  }
  const visible = displayTabs();
  const split = visible.length > 1;
  if (t.loading && !split) {
    view.innerHTML = `<div class="max-w-3xl mx-auto px-8 py-16 animate-pulse space-y-4">
      <div class="h-10 w-2/3 rounded-lg bg-panel2"></div>${'<div class="h-4 rounded bg-panel"></div>'.repeat(8)}</div>`;
    return;
  }
  if (t.error && !split) {
    view.innerHTML = `<div class="max-w-xl mx-auto px-8 py-24 text-center">
      <div class="text-5xl mb-4">⚛</div><div class="text-lg mb-1">Couldn't load this page</div>
      <div class="text-muted text-sm">${escapeHtml(t.error)}</div>
      <button type="button" data-retry-article class="mt-5 px-4 py-2 rounded-lg bg-accent font-semibold">Try again</button>
    </div>`;
    return;
  }
  scroller.classList.toggle('has-split', split);
  view.innerHTML = `<div class="${split ? 'article-split' : 'article-single'}">${visible.map((tab) =>
    articlePaneHtml(tab, tab.id === t.id, split)).join('')}</div>`;
  setupSeries();
  setupResponsiveTables();
  setupImagePreviews();
  setupConceptContext();
  setupEquations();
  setupContents();
  setupAnnotations();
  if (split) {
    view.querySelectorAll('[data-pane-tab]').forEach((pane) => {
      const paneTab = tabs.find((candidate) => candidate.id === +pane.dataset.paneTab);
      pane.scrollTop = paneTab?.scroll || 0;
      pane.addEventListener('scroll', () => {
        if (paneTab) paneTab.scroll = pane.scrollTop;
        if (paneTab?.id === activeId) updateContents();
        scheduleSessionSave();
      }, { passive: true });
    });
    scroller.scrollTop = 0;
  } else {
    scroller.scrollTop = t.scroll || 0;
  }
  updateContents();
  startReadingSession(t);
}

function reportStatsError(error) {
  console.error('Could not update reading statistics:', error);
  if (!readingStatsNoticeShown) {
    showNotice('Reading statistics could not be saved on this device.');
    readingStatsNoticeShown = true;
  }
}

function settleReadingTime() {
  if (!readingSession) return;
  const now = Date.now();
  const elapsed = Math.max(0, now - readingSession.startedAt);
  readingSession.startedAt = now;
  if (!elapsed) return;
  try {
    readingStatsStore.addDuration(readingSession.visitId, elapsed);
  } catch (error) {
    reportStatsError(error);
  }
}

function startReadingSession(tab) {
  if (!tab?.html || document.hidden) return;
  const key = `${tab.id}:${tab.idx}:${tab.heading || tab.label}`;
  if (readingSession?.key === key) return;
  stopReadingSession();
  try {
    const visitId = readingStatsStore.startVisit(tab.heading || tab.label);
    if (visitId) readingSession = { visitId, key, startedAt: Date.now() };
  } catch (error) {
    reportStatsError(error);
  }
}

function stopReadingSession() {
  settleReadingTime();
  readingSession = null;
}

function conceptChips(label, titles) {
  if (!titles.length) return '';
  return `<div class="concept-group">
    <h3>${label}</h3>
    <div class="concept-chips">${titles.map((title) =>
      `<button type="button" data-related-topic="${escapeHtml(title)}">${escapeHtml(title)}</button>`).join('')}</div>
  </div>`;
}

function setupConceptContext() {
  const tab = activeTab();
  const context = $('conceptContext');
  if (!physicsPreferences.conceptMaps) {
    context.remove();
    return;
  }
  const concept = window.BetterWikiPhysics.conceptContext(tab.heading || tab.label, tab.links || []);
  if (!concept.prerequisites.length && !concept.related.length) {
    context.remove();
    return;
  }
  context.className = 'concept-context';
  context.innerHTML = `
    ${concept.description ? `<p class="concept-description">${escapeHtml(concept.description)}</p>` : ''}
    <div class="concept-map" aria-label="Concept relationship map">
      <div class="concept-map-group">
        <small>Build on</small>
        ${concept.prerequisites.length
          ? concept.prerequisites.slice(0, 3).map((title) => `<button type="button" data-related-topic="${escapeHtml(title)}">${escapeHtml(title)}</button>`).join('')
          : '<span class="concept-map-placeholder">Foundations vary by article</span>'}
      </div>
      <span class="concept-connector" aria-hidden="true"></span>
      <strong class="concept-map-center">${escapeHtml(tab.heading || tab.label)}</strong>
      <span class="concept-connector" aria-hidden="true"></span>
      <div class="concept-map-group">
        <small>Explore next</small>
        ${concept.related.length
          ? concept.related.slice(0, 3).map((title) => `<button type="button" data-related-topic="${escapeHtml(title)}">${escapeHtml(title)}</button>`).join('')
          : '<span class="concept-map-placeholder">No related concepts found</span>'}
      </div>
    </div>
    ${conceptChips('Prerequisites', concept.prerequisites)}
    ${conceptChips('Related concepts', concept.related)}
  `;
}

function setupResponsiveTables() {
  view.querySelectorAll('.article table').forEach((table) => {
    if (
      table.closest('.table-wrapper, .infobox, .sidebar')
      || table.classList.contains('infobox')
    ) return;
    const wrapper = document.createElement('div');
    wrapper.className = 'table-wrapper';
    wrapper.tabIndex = 0;
    wrapper.setAttribute('role', 'region');
    wrapper.setAttribute('aria-label', 'Scrollable table');
    table.replaceWith(wrapper);
    wrapper.append(table);
  });
}

let imagePreviewFocus = null;
let imagePreviewUrl = '';
let imagePreviewDrag = null;

function fitImagePreviewToSource() {
  const dialog = $('imageDialog');
  const image = $('imagePreview');
  if (!dialog.open || !image.naturalWidth || !image.naturalHeight) return;
  const header = dialog.querySelector('.image-preview-header');
  const stage = dialog.querySelector('.image-preview-stage');
  const footer = dialog.querySelector('.image-preview-footer');
  const stageStyle = getComputedStyle(stage);
  const dialogStyle = getComputedStyle(dialog);
  const ratio = image.naturalWidth / image.naturalHeight;
  const horizontalPadding = parseFloat(stageStyle.paddingLeft) + parseFloat(stageStyle.paddingRight);
  const verticalPadding = parseFloat(stageStyle.paddingTop) + parseFloat(stageStyle.paddingBottom);
  const borders = parseFloat(dialogStyle.borderTopWidth) + parseFloat(dialogStyle.borderBottomWidth);
  const fixedHeight = header.offsetHeight + footer.offsetHeight + verticalPadding + borders;
  const viewportWidth = Math.max(240, window.innerWidth - 32);
  const viewportHeight = Math.max(180, window.innerHeight - 32);
  const maxWidth = Math.max(
    240,
    Math.min(viewportWidth, horizontalPadding + Math.max(120, viewportHeight - fixedHeight) * ratio),
  );
  dialog.style.maxWidth = `${maxWidth}px`;
  dialog.style.minWidth = `${Math.min(448, maxWidth)}px`;
  if (dialog.dataset.imageAspect !== String(ratio)) {
    dialog.style.width = `${Math.min(viewportWidth, 1440, maxWidth)}px`;
    dialog.dataset.imageAspect = String(ratio);
  } else if (dialog.getBoundingClientRect().width > maxWidth) {
    dialog.style.width = `${maxWidth}px`;
  }
}

function originalImageUrl(source) {
  try {
    const url = new URL(source);
    if (!url.hostname.endsWith('wikimedia.org') || !url.pathname.includes('/thumb/')) return url.href;
    const marker = '/thumb/';
    const originalPath = url.pathname.replace(marker, '/');
    url.pathname = originalPath.slice(0, originalPath.lastIndexOf('/'));
    url.search = '';
    return url.href;
  } catch {
    return '';
  }
}

function imageCaption(image) {
  const figure = image.closest('figure, .thumb, .thumbinner');
  const caption = figure?.querySelector(':scope > figcaption, .thumbcaption');
  return caption?.textContent.replace(/\s+/g, ' ').trim()
    || image.alt?.trim()
    || 'Wikipedia image';
}

function setupImagePreviews() {
  view.querySelectorAll('.article img[src]').forEach((image) => {
    if (
      image.classList.contains('mwe-math-fallback-image-inline')
      || image.classList.contains('mwe-math-fallback-image-display')
      || !window.BetterWikiArticle.isSafeImage(image.src)
    ) return;
    image.dataset.imagePreview = '';
    image.tabIndex = 0;
    image.setAttribute('role', 'button');
    image.setAttribute('aria-label', `Open image preview: ${image.alt || 'Wikipedia image'}`);
  });
  view.querySelectorAll('.article').forEach((article) => {
    article.querySelectorAll('img[data-image-preview]').forEach((image, imageIndex) => {
      image.dataset.imagePreviewIndex = String(imageIndex);
    });
  });
}

function imageAnnotationDescriptor(image) {
  const pane = image.closest('[data-pane-tab][data-article-title]');
  const article = pane?.querySelector('.article');
  if (!pane || !article) return null;
  const images = [...article.querySelectorAll('img[data-image-preview]')];
  const imageIndex = images.indexOf(image);
  if (imageIndex < 0) return null;
  const range = document.createRange();
  range.selectNodeContents(article);
  range.setEndBefore(image);
  const start = range.toString().length;
  const NodeType = document.defaultView.Node;
  let section = 'Beginning';
  for (const heading of article.querySelectorAll('h2, h3, h4')) {
    if (heading.compareDocumentPosition(image) & NodeType.DOCUMENT_POSITION_FOLLOWING) {
      section = heading.textContent.replace(/\s+/g, ' ').trim() || section;
    } else {
      break;
    }
  }
  const quote = imageCaption(image);
  const existing = annotationStore.snapshot(pane.dataset.articleTitle).find((annotation) =>
    annotation.kind === 'image' && annotation.imageIndex === imageIndex);
  return existing || {
    kind: 'image',
    imageIndex,
    imageSrc: image.getAttribute('src'),
    start,
    end: start + 1,
    quote,
    section,
  };
}

function openImagePreview(image) {
  if (!image?.src) return;
  const thumbnailUrl = image.src;
  const fullSizeUrl = originalImageUrl(thumbnailUrl);
  imagePreviewFocus = image;
  imagePreviewUrl = thumbnailUrl;
  $('imagePreview').alt = image.alt || 'Wikipedia image';
  $('imagePreviewCaption').textContent = imageCaption(image);
  $('imagePreviewResolution').textContent = 'Loading resolution…';
  $('annotateImage').textContent = image.dataset.annotationId ? 'Edit note' : 'Add note';
  $('downloadImage').disabled = false;
  $('imagePreview').src = thumbnailUrl;
  if (fullSizeUrl && fullSizeUrl !== thumbnailUrl) {
    const fullSizeImage = new Image();
    fullSizeImage.onload = () => {
      if (!$('imageDialog').open || imagePreviewFocus !== image) return;
      imagePreviewUrl = fullSizeUrl;
      $('imagePreview').src = fullSizeUrl;
    };
    fullSizeImage.src = fullSizeUrl;
  }
  $('imageDialog').showModal();
  $('closeImagePreview').focus();
}

function closeImagePreview() {
  if ($('imageDialog').open) $('imageDialog').close();
}

function editImagePreviewNote() {
  const image = imagePreviewFocus;
  const pane = image?.closest('[data-pane-tab][data-article-title]');
  const annotation = imageAnnotationDescriptor(image);
  if (!pane || !annotation) return;
  closeImagePreview();
  openAnnotationEditor(pane.dataset.articleTitle, pane, annotation);
}

function moveImagePreview(event) {
  if (!imagePreviewDrag || event.pointerId !== imagePreviewDrag.pointerId) return;
  const dialog = $('imageDialog');
  const bounds = dialog.getBoundingClientRect();
  const maxLeft = Math.max(0, window.innerWidth - bounds.width);
  const maxTop = Math.max(0, window.innerHeight - bounds.height);
  const nextLeft = imagePreviewDrag.left + event.clientX - imagePreviewDrag.x;
  const nextTop = imagePreviewDrag.top + event.clientY - imagePreviewDrag.y;
  dialog.style.left = `${Math.min(Math.max(0, nextLeft), maxLeft)}px`;
  dialog.style.top = `${Math.min(Math.max(0, nextTop), maxTop)}px`;
}

function finishImagePreviewDrag(event) {
  if (!imagePreviewDrag || event.pointerId !== imagePreviewDrag.pointerId) return;
  $('imageDialog').releasePointerCapture?.(imagePreviewDrag.pointerId);
  imagePreviewDrag = null;
}

function resetImagePreview() {
  imagePreviewDrag = null;
  const dialog = $('imageDialog');
  dialog.style.removeProperty('position');
  dialog.style.removeProperty('inset');
  dialog.style.removeProperty('margin');
  dialog.style.removeProperty('left');
  dialog.style.removeProperty('top');
  dialog.style.removeProperty('width');
  dialog.style.removeProperty('min-width');
  dialog.style.removeProperty('max-width');
  delete dialog.dataset.imageAspect;
  $('imagePreview').removeAttribute('src');
  $('imagePreviewResolution').textContent = '';
  imagePreviewUrl = '';
  imagePreviewFocus?.focus();
  imagePreviewFocus = null;
}

function setupSeries() {
  view.querySelectorAll('.article .sidebar .sidebar-list.mw-collapsible').forEach((section) => {
    const title = section.querySelector(':scope > .sidebar-list-title');
    const content = section.querySelector(':scope > .mw-collapsible-content');
    if (!title || !content) return;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'series-toggle';
    button.setAttribute('aria-expanded', 'false');
    button.setAttribute('aria-label', `Expand ${title.textContent.trim()}`);
    content.hidden = true;
    button.addEventListener('click', () => {
      const expanded = button.getAttribute('aria-expanded') === 'true';
      button.setAttribute('aria-expanded', String(!expanded));
      button.setAttribute('aria-label', `${expanded ? 'Expand' : 'Collapse'} ${title.textContent.trim()}`);
      content.hidden = expanded;
      updateContents();
    });
    title.append(button);
  });
}

const SYMBOL_MEANINGS = {
  E: 'Energy or electric field, depending on context.',
  H: 'Often Hamiltonian, a Hamiltonian operator, or magnetic field.',
  T: 'Temperature, kinetic energy, or a tensor; read the surrounding definition.',
  V: 'Potential, potential energy, or volume, depending on context.',
  c: 'Most often the speed of light in vacuum.',
  e: 'Euler’s number; in physics e may also denote electric charge.',
  h: 'Planck constant; ℏ is the reduced Planck constant h / 2π.',
  i: 'The imaginary unit.',
  k: 'Wave number, spring constant, or Boltzmann constant.',
  m: 'Mass.',
  p: 'Momentum.',
  q: 'Electric charge or generalized coordinate.',
  t: 'Time.',
  x: 'Position or a coordinate.',
  'ℏ': 'Reduced Planck constant, h divided by 2π.',
  '∂': 'Partial derivative operator.',
  '∇': 'Del or nabla operator, used for gradient, divergence, and curl.',
  'λ': 'Wavelength, eigenvalue, or cosmological constant.',
  'μ': 'Reduced mass, magnetic moment, or coefficient.',
  'ν': 'Frequency.',
  'π': 'Pi, the circle constant.',
  'ρ': 'Density or charge density.',
  'σ': 'Stress, conductivity, or cross section.',
  'τ': 'Proper time, torque, or a characteristic time scale.',
  'φ': 'Phase, potential, or an angular coordinate.',
  'ψ': 'Wave function.',
  'Ψ': 'Wave function or quantum state, depending on context.',
  'ω': 'Angular frequency.',
};
let equations = [];
let activeEquationIndex = -1;
let equationSelection = '';

function equationSymbolContext(symbol) {
  const normalized = symbol.trim();
  return SYMBOL_MEANINGS[normalized]
    ? `<strong>${escapeHtml(normalized)}</strong> — ${escapeHtml(SYMBOL_MEANINGS[normalized])}`
    : 'Select an identifier inside the preview to see a common physics interpretation. Meaning always depends on the surrounding article.';
}

function setupEquations() {
  if (!physicsPreferences.equationTools) {
    equations = [];
    activeEquationIndex = -1;
    $('equationNavigation').hidden = true;
    return;
  }
  equations = [...view.querySelectorAll('.article math')];
  equations.forEach((math, index) => {
    math.classList.add('equation-interactive');
    math.id = math.id || `equation-${index + 1}`;
    math.tabIndex = 0;
    math.setAttribute('role', 'button');
    math.setAttribute('aria-label', `Inspect equation ${index + 1}`);
    if (physicsPreferences.symbolHints) {
      math.querySelectorAll('mi').forEach((identifier) => {
        const symbol = identifier.textContent.trim();
        if (SYMBOL_MEANINGS[symbol]) {
          identifier.setAttribute('title', SYMBOL_MEANINGS[symbol]);
          identifier.setAttribute('aria-label', `${symbol}: ${SYMBOL_MEANINGS[symbol]}`);
        }
      });
    }
    math.addEventListener('click', (event) => {
      const identifier = event.target.closest?.('mi')?.textContent?.trim() || '';
      openEquation(index, identifier);
    });
    math.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        openEquation(index);
      }
    });
  });
  $('equationNavigation').hidden = equations.length === 0;
  updateEquationNavigation();
}

function updateEquationNavigation() {
  const count = equations.length;
  $('equationStatus').textContent = count
    ? `${activeEquationIndex < 0 ? 0 : activeEquationIndex + 1}/${count}`
    : '0/0';
  $('previousEquation').disabled = count === 0;
  $('nextEquation').disabled = count === 0;
}

function openEquation(index, symbol = '') {
  if (!physicsPreferences.equationTools || !equations.length) return;
  activeEquationIndex = (index + equations.length) % equations.length;
  const math = equations[activeEquationIndex];
  const data = window.BetterWikiArticle.equationData(math);
  equationSelection = data;
  $('equationNumber').textContent = `Equation ${activeEquationIndex + 1} of ${equations.length}.`;
  $('equationPreview').replaceChildren(math.cloneNode(true));
  $('equationSource').value = data.latex;
  $('symbolContext').innerHTML = physicsPreferences.symbolHints
    ? equationSymbolContext(symbol)
    : 'Symbol hints are disabled in Physics & maths settings.';
  updateEquationNavigation();
  if (!$('equationDialog').open) $('equationDialog').showModal();
}

function navigateEquation(direction) {
  openEquation(activeEquationIndex < 0 ? 0 : activeEquationIndex + direction);
  equations[activeEquationIndex].scrollIntoView({ behavior: reducedMotion.matches ? 'auto' : 'smooth', block: 'center' });
}

function closeEquation() {
  if ($('equationDialog').open) $('equationDialog').close();
  equations[activeEquationIndex]?.focus();
}

let contentsEntries = [];
function setupContents() {
  const contents = view.querySelector('.article-contents');
  const activePane = view.querySelector(`[data-pane-tab="${activeId}"]`);
  if (!contents || !activePane) return;
  const headings = [...activePane.querySelectorAll('.article h2, .article h3, .article h4')]
    .filter((heading) => !heading.closest('table, .sidebar, .navbox'));
  contentsEntries = [];
  if (!headings.length && !annotationsForPane(activePane).length) { contents.remove(); return; }
  const title = document.createElement('h2');
  title.textContent = 'Contents';
  const list = document.createElement('nav');
  contents.append(title, list);
  const top = activePane.querySelector('#article-top');
  const addEntry = (heading, label, level) => {
    const link = document.createElement('a');
    link.href = '#' + encodeURIComponent(heading.id);
    link.textContent = label;
    link.className = `contents-link contents-level-${level}`;
    list.append(link);
    contentsEntries.push({ heading, link });
  };
  addEntry(top, 'Beginning', 1);
  headings.forEach((heading, index) => {
    if (!heading.id) {
      const anchor = heading.querySelector('[id]');
      if (anchor) heading.id = anchor.id + '-heading';
      else heading.id = `contents-heading-${index}`;
      while (document.getElementById(heading.id) !== heading) heading.id += '-heading';
    }
    addEntry(heading, heading.textContent.trim(), Number(heading.tagName.slice(1)));
  });
  renderAnnotationNavigation(contents);
}

function annotationsForPane(pane) {
  const title = pane?.dataset.articleTitle || '';
  return title ? annotationStore.snapshot(title) : [];
}

function setupAnnotations() {
  view.querySelectorAll('[data-pane-tab][data-article-title]').forEach((pane) => {
    const article = pane.querySelector('.article');
    const annotations = annotationsForPane(pane);
    if (article && annotations.length) {
      window.BetterWikiAnnotations.applyAnnotations(article, annotations);
    }
  });
  const contents = view.querySelector('.article-contents');
  if (contents) renderAnnotationNavigation(contents);
}

function renderAnnotationNavigation(contents) {
  contents.querySelector('.contents-annotations')?.remove();
  contents.querySelectorAll('.contents-section-dots').forEach((row) => row.remove());
  const pane = view.querySelector(`[data-pane-tab="${activeId}"][data-article-title]`);
  const annotations = annotationsForPane(pane);
  if (!annotations.length) return;
  const sectionDots = new Map();
  annotations.forEach((annotation) => {
    const dots = sectionDots.get(annotation.section) || [];
    dots.push(annotation);
    sectionDots.set(annotation.section, dots);
  });
  contentsEntries.forEach((entry) => {
    const section = entry.heading === view.querySelector('#article-top')
      ? 'Beginning'
      : entry.heading.textContent.replace(/\s+/g, ' ').trim();
    const dots = sectionDots.get(section) || [];
    if (!dots.length) return;
    const row = document.createElement('span');
    row.className = 'contents-section-dots';
    dots.forEach((annotation) => {
      const dot = document.createElement('button');
      dot.type = 'button';
      dot.className = `annotation-dot highlight-${annotation.color}`;
      dot.dataset.annotationJump = annotation.id;
      dot.title = annotation.note || annotation.quote;
      row.append(dot);
    });
    entry.link.append(row);
  });
  const notes = document.createElement('section');
  notes.className = 'contents-annotations';
  notes.innerHTML = `<details open>
    <summary>Highlights <span>${annotations.length}</span></summary>
    <div class="contents-note-list">
      ${annotations.map((annotation) => `<button type="button" class="contents-note" data-annotation-jump="${escapeHtml(annotation.id)}">
        <i class="highlight-${annotation.color}" aria-hidden="true"></i>
        <span><strong>${escapeHtml(annotation.note || annotation.quote)}</strong><small>${escapeHtml(annotation.section)}</small></span>
      </button>`).join('')}
    </div>
  </details>`;
  contents.append(notes);
}

function jumpToAnnotation(id) {
  const target = view.querySelector(`[data-annotation-id="${CSS.escape(id)}"]`);
  if (!target) return false;
  target.scrollIntoView({ behavior: reducedMotion.matches ? 'auto' : 'smooth', block: 'center' });
  target.focus({ preventScroll: true });
  if (target.matches('img[data-image-preview]')) openImagePreview(target);
  return true;
}

function updateContents() {
  if (!contentsEntries.length || !contentsEntries[0].heading.isConnected) return;
  const pane = view.querySelector(`[data-pane-tab="${activeId}"]`);
  const scrollContainer = scroller.classList.contains('has-split') && pane ? pane : scroller;
  const threshold = scrollContainer.getBoundingClientRect().top + 24;
  let active = contentsEntries[0];
  for (const entry of contentsEntries) {
    if (entry.heading.getBoundingClientRect().top <= threshold) active = entry;
    else break;
  }
  contentsEntries.forEach(({ link }) => {
    if (link === active.link) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  });
  const contents = active.link.closest('.article-contents');
  const contentsRect = contents.getBoundingClientRect();
  const linkRect = active.link.getBoundingClientRect();
  if (linkRect.top < contentsRect.top) {
    contents.scrollTop += linkRect.top - contentsRect.top;
  } else if (linkRect.bottom > contentsRect.bottom) {
    contents.scrollTop += linkRect.bottom - contentsRect.bottom;
  }
}

scroller.addEventListener('scroll', updateContents, { passive: true });
scroller.addEventListener('scroll', scheduleSessionSave, { passive: true });

function homeHtml() {
  const physicsHome = physicsPreferences.homeDiscovery;
  const topics = physicsHome ? HOME_TOPICS : GENERAL_HOME_TOPICS;
  let summary;
  try {
    summary = readingStatsStore.summary();
  } catch (error) {
    reportStatsError(error);
    summary = { totalMs: 0, uniqueArticles: 0, currentStreak: 0 };
  }
  const time = formatReadingTime(summary.totalMs);
  return `<div class="max-w-5xl mx-auto px-8 pt-20 pb-16">
    <div class="text-center mb-12">
      <img class="brand-mark" src="${logoForTheme(document.documentElement.dataset.theme)}" alt="Better Wikipedia" width="112" height="112" />
      <h1 class="text-4xl font-bold tracking-tight">Better Wikipedia</h1>
      <p class="text-muted mt-2">${physicsHome ? 'A focused Wikipedia reader for physics' : 'A comfortable Wikipedia reader for every subject'}</p>
      <p class="text-muted mt-2">Press <kbd class="px-1.5 py-0.5 rounded border border-line text-xs">Ctrl+Shift+Space</kbd> anywhere to search</p>
    </div>
    <button type="button" class="home-stats-banner" data-open-stats aria-label="Open your reading stats">
      <span class="home-stats-copy">
        <span class="eyebrow">Your month in Wikipedia</span>
        <strong>${time}</strong>
        <small>${summary.uniqueArticles} article${summary.uniqueArticles === 1 ? '' : 's'} explored · ${summary.currentStreak} day streak</small>
      </span>
      <span class="home-stats-rainbow" aria-hidden="true">
        <i></i><i></i><i></i><i></i><i></i><i></i><i></i>
      </span>
      <span class="home-stats-link">Open reading stats →</span>
    </button>
    ${physicsHome ? `<section class="learning-paths mb-8" aria-labelledby="learningPathsTitle">
      <div class="learning-header">
        <div><p class="eyebrow">Structured discovery</p><h2 id="learningPathsTitle">Physics learning paths</h2></div>
        <p>Follow connected concepts in a useful order.</p>
      </div>
      <div class="learning-grid">
        ${window.BetterWikiPhysics.LEARNING_PATHS.map((path) => `
          <article class="learning-card">
            <h3>${escapeHtml(path.title)}</h3>
            <p>${escapeHtml(path.description)}</p>
            <ol>${path.topics.map((topic, index) =>
              `<li><button type="button" data-topic="${escapeHtml(topic)}"><span>${index + 1}</span>${escapeHtml(topic)}</button></li>`).join('')}</ol>
          </article>`).join('')}
      </div>
    </section>` : ''}
    <div class="mb-5">
      <p class="eyebrow">Popular entry points</p>
      <h2 class="text-xl font-semibold">Explore a topic</h2>
    </div>
    <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
      ${topics.map(([t, d]) => `
        <button data-topic="${escapeHtml(t)}" class="glass-surface text-left p-5 rounded-2xl bg-panel border border-line hover:border-accent hover:-translate-y-0.5 transition">
          <div class="font-semibold text-accent">${escapeHtml(t)}</div>
          <div class="text-sm text-muted mt-1">${escapeHtml(d)}</div>
        </button>`).join('')}
    </div></div>`;
}

view.addEventListener('click', (e) => {
  const annotationJump = e.target.closest('[data-annotation-jump]');
  if (annotationJump) {
    jumpToAnnotation(annotationJump.dataset.annotationJump);
    return;
  }
  const activatePane = e.target.closest('[data-activate-pane]');
  if (activatePane) {
    const paneTab = tabs.find((tab) => tab.id === +activatePane.dataset.activatePane);
    if (paneTab?.history[paneTab.idx]) navigate(paneTab, paneTab.history[paneTab.idx], false, paneTab.scroll);
    return;
  }
  const pane = e.target.closest('[data-pane-tab]');
  const sourceTab = pane ? tabs.find((tab) => tab.id === +pane.dataset.paneTab) : activeTab();
  if (e.target.closest('[data-open-stats]')) {
    openStats();
    return;
  }
  const action = e.target.closest('[data-article-action]');
  if (action) {
    if (action.dataset.articleAction === 'bookmark') toggleCurrentBookmark(sourceTab);
    else if (action.dataset.articleAction === 'cite') openCitation(sourceTab);
    else if (action.dataset.articleAction === 'offline') toggleOfflineArticle(sourceTab);
    return;
  }
  const retry = e.target.closest('[data-retry-article]');
  if (retry) {
    const tab = activeTab();
    if (tab) navigate(tab, tab.history[tab.idx], false);
    return;
  }
  const topic = e.target.closest('[data-topic], [data-related-topic]');
  if (topic) {
    openArticleTarget(topic.dataset.topic || topic.dataset.relatedTopic, e.ctrlKey || e.metaKey, sourceTab);
    return;
  }
  const image = e.target.closest('img[data-image-preview]');
  if (image) {
    e.preventDefault();
    openImagePreview(image);
    return;
  }
  const a = e.target.closest('a');
  if (!a) return;
  hoveredLink = null;
  focusedLink = null;
  updateLinkPreview();
  e.preventDefault();
  const href = a.getAttribute('href') || '';
  if (href.startsWith('#')) {
    const target = pane?.querySelector('[id="' + CSS.escape(decodeURIComponent(href.slice(1))) + '"]')
      || view.querySelector('[id="' + CSS.escape(decodeURIComponent(href.slice(1))) + '"]');
    target?.scrollIntoView({ behavior: 'smooth' });
  } else if (href.startsWith('/wiki/')) {
    openArticleTarget(articleTitleFromHref(href), e.ctrlKey || e.metaKey, sourceTab);
  } else if (/^https?:/.test(href)) {
    window.api.openExternal(href);
  }
});
view.addEventListener('contextmenu', (event) => {
  const pane = event.target.closest('[data-pane-tab][data-article-title]');
  const article = pane?.querySelector('.article');
  if (!article) return;
  const existing = event.target.closest('[data-annotation-id]');
  const title = pane.dataset.articleTitle;
  if (existing) {
    event.preventDefault();
    const annotation = annotationStore.snapshot(title).find((item) => item.id === existing.dataset.annotationId);
    if (annotation) openAnnotationEditor(title, pane, annotation);
    return;
  }
  const selection = getSelection();
  const descriptor = selection?.rangeCount
    ? window.BetterWikiAnnotations.descriptorFromRange(article, selection.getRangeAt(0))
    : null;
  if (!descriptor) return;
  event.preventDefault();
  openAnnotationEditor(title, pane, descriptor);
});
view.addEventListener('keydown', (event) => {
  const image = event.target.closest('img[data-image-preview]');
  if (!image || (event.key !== 'Enter' && event.key !== ' ')) return;
  event.preventDefault();
  openImagePreview(image);
});
view.addEventListener('auxclick', (e) => {
  const a = e.target.closest('a');
  const href = a?.getAttribute('href') || '';
  const title = articleTitleFromHref(href);
  if (e.button === 1 && title) {
    e.preventDefault();
    openArticleTarget(title, true);
  }
});

/* ---------------- Themes ---------------- */
const OVERLAY = {
  'quantum': ['#121829', '#8392b8'], 'solarised-dark': ['#073642', '#657b83'],
  'solarised-light': ['#eee8d5', '#657b83'], 'paper': ['#f0f0f2', '#76767f'],
  'glass': ['#00000000', '#f2f5ff'], 'glass-light': ['#edf4fb', '#59647b'],
  'aurora': ['#08101e', '#9aaac9'],
};
const LIGHT_THEMES = new Set(['solarised-light', 'paper', 'glass-light']);
const ACCENTS = {
  blue: '#3973ff',
  violet: '#8b5cf6',
  teal: '#14b8a6',
  rose: '#ec4899',
};
const ARTICLE_FONTS = {
  classic: '"Charter", "Georgia", serif',
  georgia: 'Georgia, "Times New Roman", serif',
  palatino: '"Palatino Linotype", Palatino, Georgia, serif',
  sans: '"Segoe UI Variable", "Segoe UI", Arial, sans-serif',
  mono: 'Consolas, "Courier New", monospace',
};
function setTheme(name) {
  const theme = OVERLAY[name] ? name : 'quantum';
  document.documentElement.dataset.theme = theme;
  localStorage.setItem('theme', theme);
  document.querySelectorAll('[data-theme-option]').forEach((option) => {
    option.setAttribute('aria-checked', String(option.dataset.themeOption === theme));
  });
  window.api.setOverlay(...OVERLAY[theme]);
  updateThemeLogo(theme);
  setTaskbarIcon(localStorage.getItem('taskbarIcon') || 'auto');
}

function logoForTheme(theme) {
  return LIGHT_THEMES.has(theme) ? 'brand-mark.svg' : 'taskbar-mark-white.svg';
}

function updateThemeLogo(theme) {
  document.querySelectorAll('.brand-mark').forEach((logo) => {
    logo.src = logoForTheme(theme);
  });
}

function setTaskbarIcon(name) {
  const mode = ['auto', 'blue', 'white'].includes(name) ? name : 'auto';
  const automaticIcon = LIGHT_THEMES.has(document.documentElement.dataset.theme) ? 'blue' : 'white';
  const icon = mode === 'auto' ? automaticIcon : mode;
  localStorage.setItem('taskbarIcon', mode);
  document.querySelectorAll('[data-taskbar-icon]').forEach((option) => {
    option.setAttribute('aria-checked', String(option.dataset.taskbarIcon === mode));
  });
  window.api.setTaskbarIcon(icon);
}

function setAccent(name) {
  const accent = Object.hasOwn(ACCENTS, name) ? name : 'theme';
  if (accent === 'theme') document.documentElement.style.removeProperty('--accent');
  else document.documentElement.style.setProperty('--accent', ACCENTS[accent]);
  $('accentColor').value = accent;
  localStorage.setItem('accentColor', accent);
}

function setHighlightPalette(name, rerender = true) {
  highlightPaletteName = Object.hasOwn(window.BetterWikiAnnotations.PALETTES, name) ? name : 'classic';
  const colors = highlightColors();
  colors.forEach(([color, hex]) => {
    document.documentElement.style.setProperty(`--highlight-${color}`, hex);
  });
  localStorage.setItem('highlightPalette', highlightPaletteName);
  $('highlightPaletteOptions').innerHTML = Object.entries(window.BetterWikiAnnotations.PALETTES).map(([id, palette]) =>
    `<button type="button" class="highlight-palette-option" data-highlight-palette="${id}" role="radio"
      aria-checked="${id === highlightPaletteName}">
      <span class="palette-preview" aria-hidden="true">${palette.colors.map(([, hex]) =>
        `<i style="--preview-color:${hex}"></i>`).join('')}</span>
      <span><strong>${escapeHtml(palette.name)}</strong><small>${escapeHtml(palette.description)}</small></span>
    </button>`
  ).join('');
  if (rerender) {
    renderGroupColorPicker();
    renderTabs();
    renderView();
  }
}

function setInterfaceDensity(name) {
  const density = name === 'compact' ? 'compact' : 'comfortable';
  document.documentElement.dataset.density = density;
  $('interfaceDensity').value = density;
  localStorage.setItem('interfaceDensity', density);
}

function openSettings() {
  saveScroll();
  stopReadingSession();
  hideLinkPreview();
  $('settings').hidden = false;
  $('scroll').hidden = true;
  $('openSettings').setAttribute('aria-expanded', 'true');
  syncPhysicsSettings();
  $('closeSettings').focus();
}

function closeSettings() {
  $('settings').hidden = true;
  $('scroll').hidden = false;
  $('openSettings').setAttribute('aria-expanded', 'false');
  renderView();
}

function selectSettingsTab(name) {
  document.querySelectorAll('[data-settings-tab]').forEach((button) => {
    button.setAttribute('aria-selected', String(button.dataset.settingsTab === name));
  });
  document.querySelectorAll('[data-settings-panel]').forEach((panel) => {
    panel.hidden = panel.dataset.settingsPanel !== name;
  });
}

function syncPhysicsSettings() {
  document.querySelectorAll('[data-physics-preference]').forEach((input) => {
    input.checked = physicsPreferences[input.dataset.physicsPreference];
    input.disabled = input.dataset.physicsPreference === 'symbolHints'
      && !physicsPreferences.equationTools;
  });
}

const SHORTCUT_DEFINITIONS = [
  ['globalSearch', 'Global Spotlight', 'CommandOrControl+Shift+Space', 'Works while Better Wikipedia is in the background'],
  ['search', 'Open Spotlight', 'Ctrl+K', 'Search from inside Better Wikipedia'],
  ['searchTabs', 'Search open tabs', 'Ctrl+Shift+A', 'Focus the open-tab search'],
  ['find', 'Find in page', 'Ctrl+F', 'Find text in the current article'],
  ['showShortcuts', 'Show shortcuts', 'Ctrl+.', 'Open the keyboard shortcut reference'],
  ['newTab', 'New tab', 'Ctrl+T', 'Create a blank tab'],
  ['closeTab', 'Close tab', 'Ctrl+W', 'Close the active tab'],
  ['nextTab', 'Next tab', 'Ctrl+Tab', 'Switch to the next tab'],
  ['previousTab', 'Previous tab', 'Ctrl+Shift+Tab', 'Switch to the previous tab'],
  ['tabNumber', 'Go to tab 1–9', 'Ctrl+1-9', 'Switch to a tab by position'],
  ['back', 'Back', 'Alt+Left', 'Navigate to the previous page'],
  ['forward', 'Forward', 'Alt+Right', 'Navigate to the next page'],
];
const DEFAULT_SHORTCUTS = Object.freeze(Object.fromEntries(
  SHORTCUT_DEFINITIONS.map(([id, , shortcut]) => [id, shortcut]),
));
const SHORTCUT_STORAGE_KEY = 'keyboardShortcuts';
let shortcutBindings = loadShortcuts();
let capturingShortcutAction = null;

function loadShortcuts() {
  try {
    const saved = JSON.parse(localStorage.getItem(SHORTCUT_STORAGE_KEY) || '{}');
    return Object.fromEntries(SHORTCUT_DEFINITIONS.map(([id]) => [
      id,
      isShortcutString(saved[id]) ? saved[id] : DEFAULT_SHORTCUTS[id],
    ]));
  } catch (error) {
    console.error('Could not load keyboard shortcuts:', error);
    return { ...DEFAULT_SHORTCUTS };
  }
}

function isShortcutString(value) {
  return typeof value === 'string'
    && value.length <= 40
    && /^(?:CommandOrControl|Ctrl|Alt|Shift|Meta)(?:\+(?:CommandOrControl|Ctrl|Alt|Shift|Meta))*\+(?:F(?:[1-9]|1[0-2])|[A-Z0-9.,/;=\\-]|Tab|Space|Left|Right|Up|Down|1-9)$/i.test(value);
}

function saveShortcutBindings() {
  localStorage.setItem(SHORTCUT_STORAGE_KEY, JSON.stringify(shortcutBindings));
}

function shortcutKeyFromEvent(event) {
  const aliases = {
    ' ': 'Space',
    ArrowLeft: 'Left',
    ArrowRight: 'Right',
    ArrowUp: 'Up',
    ArrowDown: 'Down',
  };
  return aliases[event.key] || (event.key === 'Tab' || /^f\d{1,2}$/i.test(event.key)
    ? event.key.length > 1 ? `${event.key[0].toUpperCase()}${event.key.slice(1)}` : event.key.toUpperCase()
    : event.key.length === 1 ? event.key.toUpperCase() : '');
}

function shortcutFromEvent(event) {
  const key = shortcutKeyFromEvent(event);
  if (!key) return null;
  const parts = [];
  if (event.ctrlKey) parts.push('Ctrl');
  if (event.metaKey) parts.push('Meta');
  if (event.altKey) parts.push('Alt');
  if (event.shiftKey) parts.push('Shift');
  if (!parts.length) return null;
  if (key.length === 1 && /[1-9]/.test(key) && capturingShortcutAction === 'tabNumber') {
    return `${parts.join('+')}+1-9`;
  }
  return `${parts.join('+')}+${key}`;
}

function shortcutMatches(event, shortcut) {
  const parts = shortcut.split('+');
  const key = parts.pop();
  const modifiers = new Set(parts.map((part) => part === 'CommandOrControl' ? 'Ctrl' : part));
  const expectedKey = key === 'Space' ? ' ' : key === 'Left' ? 'ArrowLeft'
    : key === 'Right' ? 'ArrowRight' : key === 'Up' ? 'ArrowUp'
      : key === 'Down' ? 'ArrowDown' : key;
  if (!!event.ctrlKey !== modifiers.has('Ctrl') || !!event.metaKey !== modifiers.has('Meta')
    || !!event.altKey !== modifiers.has('Alt') || !!event.shiftKey !== modifiers.has('Shift')) return false;
  if (key === '1-9') return /^[1-9]$/.test(event.key);
  return event.key.toLowerCase() === expectedKey.toLowerCase();
}

function displayShortcut(shortcut) {
  return shortcut
    .replaceAll('CommandOrControl', 'Ctrl')
    .replaceAll('Left', '←')
    .replaceAll('Right', '→')
    .replaceAll('Up', '↑')
    .replaceAll('Down', '↓');
}

function shortcutKeysHtml(shortcut) {
  return displayShortcut(shortcut).split('+').map((part) => `<kbd>${escapeHtml(part)}</kbd>`).join('');
}

function renderShortcutUi() {
  const definitionById = new Map(SHORTCUT_DEFINITIONS.map((definition) => [definition[0], definition]));
  $('shortcutSettings').innerHTML = SHORTCUT_DEFINITIONS.map(([id, label, , description]) => `
    <div class="setting-row">
      <span><strong>${escapeHtml(label)}</strong><small>${escapeHtml(description)}</small></span>
      <button type="button" class="shortcut-capture" data-shortcut-action="${id}"
        data-capturing="${capturingShortcutAction === id}" aria-label="Change ${escapeHtml(label)} shortcut">
        ${capturingShortcutAction === id ? 'Press a shortcut…' : escapeHtml(displayShortcut(shortcutBindings[id]))}
      </button>
    </div>`).join('');
  $('shortcutReference').innerHTML = `
    ${SHORTCUT_DEFINITIONS.map(([id, label]) => `<div><dt>${escapeHtml(label)}</dt><dd data-shortcut-reference="${id}">${shortcutKeysHtml(shortcutBindings[id])}</dd></div>`).join('')}
    <div><dt>Inspect an equation</dt><dd>Click or focus an equation, then press <kbd>Enter</kbd></dd></div>`;
  document.querySelectorAll('[data-shortcut-reference]').forEach((element) => {
    const id = element.dataset.shortcutReference;
    const definition = definitionById.get(id);
    if (definition) element.setAttribute('aria-label', `${definition[1]}: ${displayShortcut(shortcutBindings[id])}`);
  });
  updateShortcutTooltips();
}

function updateShortcutTooltips() {
  $('newTab').title = `New tab (${displayShortcut(shortcutBindings.newTab)})`;
  $('back').title = `Back (${displayShortcut(shortcutBindings.back)})`;
  $('fwd').title = `Forward (${displayShortcut(shortcutBindings.forward)})`;
  $('search').querySelector('kbd').textContent = displayShortcut(shortcutBindings.search);
  $('openShortcuts').title = `Keyboard shortcuts (${displayShortcut(shortcutBindings.showShortcuts)})`;
}

async function updateShortcut(id, shortcut) {
  if (!isShortcutString(shortcut)) {
    showNotice('Use a key combined with Ctrl, Alt, Shift, or Meta.');
    return false;
  }
  const canonical = shortcut.replace('CommandOrControl', 'Ctrl');
  const [canonicalModifiers, canonicalKey] = [
    canonical.slice(0, canonical.lastIndexOf('+')),
    canonical.slice(canonical.lastIndexOf('+') + 1),
  ];
  const conflict = SHORTCUT_DEFINITIONS.find(([other]) =>
    other !== id && (() => {
      const existing = shortcutBindings[other].replace('CommandOrControl', 'Ctrl');
      const existingModifiers = existing.slice(0, existing.lastIndexOf('+'));
      const existingKey = existing.slice(existing.lastIndexOf('+') + 1);
      return existing === canonical
        || (canonicalModifiers === existingModifiers
          && ((canonicalKey === '1-9' && /^[1-9]$/.test(existingKey))
            || (existingKey === '1-9' && /^[1-9]$/.test(canonicalKey))));
    })()
  );
  if (conflict) {
    showNotice(`That shortcut is already used for ${conflict[1]}.`);
    return false;
  }
  if (id === 'globalSearch' && !(await window.api.setGlobalShortcut(shortcut))) {
    showNotice(`${displayShortcut(shortcut)} could not be registered.`);
    return false;
  }
  shortcutBindings = { ...shortcutBindings, [id]: shortcut };
  saveShortcutBindings();
  return true;
}

async function captureShortcut(event) {
  event.preventDefault();
  event.stopImmediatePropagation();
  const id = capturingShortcutAction;
  if (event.key === 'Escape') {
    capturingShortcutAction = null;
    renderShortcutUi();
    return;
  }
  if (event.key === 'Delete' || event.key === 'Backspace') {
    await updateShortcut(id, DEFAULT_SHORTCUTS[id]);
    capturingShortcutAction = null;
    renderShortcutUi();
    return;
  }
  const shortcut = shortcutFromEvent(event);
  if (!shortcut) return;
  if (await updateShortcut(id, shortcut)) capturingShortcutAction = null;
  renderShortcutUi();
}

let shortcutFocus = null;
let latestFindRequestId = 0;
let pendingFindFocus = null;

function openShortcuts() {
  const dialog = $('shortcutsDialog');
  if (dialog.open) return;
  shortcutFocus = document.activeElement;
  dialog.showModal();
}

function closeShortcuts() {
  const dialog = $('shortcutsDialog');
  if (dialog.open) dialog.close();
  shortcutFocus?.focus();
}

function openFind() {
  $('findBar').hidden = false;
  $('findInput').focus();
  $('findInput').select();
}

function closeFind() {
  latestFindRequestId += 1;
  pendingFindFocus = null;
  $('findBar').hidden = true;
  $('findStatus').textContent = '';
  window.api.stopFind();
}

function findText(forward = true, findNext = false) {
  const input = $('findInput');
  const text = input.value;
  if (!text) {
    latestFindRequestId += 1;
    pendingFindFocus = null;
    $('findStatus').textContent = '';
    window.api.stopFind();
    return;
  }
  $('findStatus').textContent = 'Searching…';
  const requestId = window.api.startFind(text, { forward, findNext });
  latestFindRequestId = requestId;
  pendingFindFocus = document.activeElement === input
    ? {
      requestId,
      selectionStart: input.selectionStart,
      selectionEnd: input.selectionEnd,
      selectionDirection: input.selectionDirection,
    }
    : null;
}

function setReadingPreference(property, value, storageKey) {
  document.documentElement.style.setProperty(property, value);
  localStorage.setItem(storageKey, value);
}

function setArticleFont(name) {
  const font = Object.hasOwn(ARTICLE_FONTS, name) ? name : 'classic';
  setReadingPreference('--article-font-family', ARTICLE_FONTS[font], 'articleFontFamily');
  localStorage.setItem('articleFont', font);
  $('articleFont').value = font;
}

function currentArticleTitle(tab = activeTab()) {
  return tab && tab.idx >= 0 && tab.history[tab.idx]
    ? (tab.heading || tab.label || tab.history[tab.idx])
    : '';
}

function toggleCurrentBookmark(tab = activeTab()) {
  const title = currentArticleTitle(tab);
  if (!title) return;
  try {
    const next = libraryStore.toggleBookmark(title);
    saveScroll();
    renderView();
    showNotice(next.bookmarks.includes(title) ? 'Article bookmarked.' : 'Bookmark removed.');
  } catch (error) {
    console.error('Could not update bookmark:', error);
    showNotice('The bookmark could not be saved.');
  }
}

function openAnnotationEditor(title, pane, annotation) {
  const colors = window.BetterWikiAnnotations.COLORS;
  const paletteColors = highlightColors();
  const editing = Boolean(annotation.id);
  const articleTab = tabs.find((tab) => tab.id === +pane.dataset.paneTab);
  activeAnnotation = {
    ...annotation,
    title,
    paneId: +pane.dataset.paneTab,
    categories: annotation.categories?.length ? annotation.categories : (articleTab?.categories || []),
    color: colors.some(([color]) => color === annotation.color) ? annotation.color : 'yellow',
  };
  $('annotationQuote').textContent = annotation.quote || '';
  const itemName = annotation.kind === 'image' ? 'image note' : 'highlight';
  $('annotationSection').textContent = `${editing ? 'Edit' : 'Add'} ${itemName} in ${annotation.section || 'Beginning'}`;
  $('annotationNote').value = annotation.note || '';
  $('deleteAnnotation').hidden = !editing;
  $('annotationColors').innerHTML = paletteColors.map(([name, hex, label]) =>
    `<button type="button" role="radio" data-annotation-color="${name}" aria-checked="${name === activeAnnotation.color}" aria-label="${label}" title="${label}" style="--highlight-color:${hex}"></button>`).join('');
  $('annotationDialog').showModal();
  $('annotationNote').focus();
}

function saveAnnotation() {
  if (!activeAnnotation) return;
  const editing = Boolean(activeAnnotation.id);
  const isImage = activeAnnotation.kind === 'image';
  try {
    const now = Date.now();
    annotationStore.save(activeAnnotation.title, {
      ...activeAnnotation,
      id: activeAnnotation.id || `annotation-${now}-${Math.random().toString(36).slice(2, 8)}`,
      note: $('annotationNote').value,
      createdAt: activeAnnotation.createdAt || now,
      updatedAt: now,
    });
    getSelection()?.removeAllRanges();
    $('annotationDialog').close();
    renderView();
    showNotice(editing ? 'Note updated.' : isImage ? 'Image note saved.' : 'Highlight saved.');
  } catch (error) {
    console.error('Could not save highlight:', error);
    showNotice('The highlight could not be saved.');
  }
}

function deleteActiveAnnotation() {
  if (!activeAnnotation?.id) return;
  const isImage = activeAnnotation.kind === 'image';
  try {
    annotationStore.remove(activeAnnotation.title, activeAnnotation.id);
    $('annotationDialog').close();
    renderView();
    showNotice(isImage ? 'Image note deleted.' : 'Highlight deleted.');
  } catch (error) {
    console.error('Could not delete highlight:', error);
    showNotice('The highlight could not be deleted.');
  }
}

function openCitation(tab = activeTab()) {
  dialogArticleTabId = tab?.id || null;
  const title = currentArticleTitle(tab);
  if (!title) return;
  $('citationArticle').textContent = title;
  activeCitationFormat = 'plainText';
  renderCitation();
  $('citationDialog').showModal();
}

function renderCitation() {
  const title = currentArticleTitle(tabs.find((tab) => tab.id === dialogArticleTabId));
  if (!title) return;
  $('citationText').value = window.BetterWikiStorage.citationFormats(title)[activeCitationFormat];
  document.querySelectorAll('[data-citation-format]').forEach((button) => {
    button.setAttribute('aria-pressed', String(button.dataset.citationFormat === activeCitationFormat));
  });
}

async function refreshOfflineTitles() {
  try {
    const articles = await offlineStore.list();
    offlineTitles = new Set(articles.map((article) => article.title));
  } catch (error) {
    console.error('Could not list offline articles:', error);
  }
}

async function toggleOfflineArticle(tab = activeTab()) {
  const title = currentArticleTitle(tab);
  if (!tab || !title || !tab.html) return;
  try {
    if (offlineTitles.has(title)) {
      await offlineStore.remove(title);
      offlineTitles.delete(title);
      showNotice('Offline copy removed.');
    } else {
      await offlineStore.save({
        title, heading: tab.heading, html: tab.html,
        links: tab.links, categories: tab.categories,
      });
      offlineTitles.add(title);
      showNotice('Article saved for offline reading.');
    }
    saveScroll();
    renderView();
  } catch (error) {
    console.error('Could not update offline article:', error);
    showNotice('The offline copy could not be updated.');
  }
}

function libraryItem(title, subtitle, action, actionLabel) {
  return `<div class="library-item">
    <button type="button" class="library-item-title" data-library-open="${escapeHtml(title)}">
      <strong>${escapeHtml(title)}</strong>
      ${subtitle ? `<small>${escapeHtml(subtitle)}</small>` : ''}
    </button>
    ${action ? `<button type="button" data-library-remove="${escapeHtml(action)}">${escapeHtml(actionLabel)}</button>` : ''}
  </div>`;
}

async function renderLibrary(tab = activeLibraryTab) {
  activeLibraryTab = tab;
  const library = libraryStore.snapshot();
  document.querySelectorAll('[data-library-tab]').forEach((button) => {
    button.setAttribute('aria-selected', String(button.dataset.libraryTab === tab));
  });
  const content = $('libraryContent');

  if (tab === 'bookmarks') {
    content.innerHTML = library.bookmarks.length
      ? `<div class="library-list">${library.bookmarks.map((title) => libraryItem(title, '', `bookmark:${title}`, 'Remove')).join('')}</div>`
      : '<p class="library-empty">No bookmarks yet. Use ☆ Bookmark on an article.</p>';
  } else if (tab === 'collections') {
    const current = currentArticleTitle();
    content.innerHTML = `<form id="collectionForm" class="collection-create">
      <input id="collectionName" maxlength="80" placeholder="New collection name" aria-label="Collection name" />
      <button type="submit" class="primary-action">Create</button>
    </form>
    ${library.collections.length ? library.collections.map((collection) => `
      <section class="collection-block">
        <strong>${escapeHtml(collection.name)}</strong>
        ${collection.articles.length ? `<div class="text-xs text-muted mb-2">${collection.articles.map(escapeHtml).join(' · ')}</div>` : '<p class="text-xs text-muted mb-2">No articles yet.</p>'}
        ${current ? `<button type="button" data-collection="${escapeHtml(collection.id)}">${collection.articles.includes(current) ? 'Remove current article' : 'Add current article'}</button>` : ''}
      </section>`).join('') : '<p class="library-empty">Create a collection, then add the current article to it.</p>'}`;
  } else {
    content.innerHTML = '<p class="library-empty">Loading offline articles…</p>';
    try {
      const articles = await offlineStore.list();
      articles.sort((a, b) => b.savedAt - a.savedAt);
      content.innerHTML = articles.length
        ? `<div class="library-list">${articles.map((article) => libraryItem(
          article.title, `Saved ${new Date(article.savedAt).toLocaleDateString()}`, `offline:${article.title}`, 'Remove',
        )).join('')}</div>`
        : '<p class="library-empty">No offline articles yet.</p>';
    } catch (error) {
      console.error('Could not load offline library:', error);
      content.innerHTML = '<p class="library-empty">Offline storage is unavailable.</p>';
    }
  }
}

function openLibrary() {
  renderLibrary();
  $('libraryDialog').showModal();
}

function notesItem(note) {
  return `<details class="notes-card" data-note-id="${escapeHtml(note.id)}" data-note-title="${escapeHtml(note.title)}">
    <summary>
      <span class="notes-card-color highlight-${escapeHtml(note.color)}" aria-label="${escapeHtml(note.color)} highlight"></span>
      <span class="notes-card-copy">
        <strong>${escapeHtml(note.note)}</strong>
        <small>${escapeHtml(note.section || 'Beginning')} · ${escapeHtml(new Date(note.createdAt).toLocaleDateString())}</small>
      </span>
      <span class="notes-card-chevron" aria-hidden="true">⌄</span>
    </summary>
    <div class="notes-card-expanded">
      <blockquote>${escapeHtml(note.quote)}</blockquote>
      <label><span>Edit note</span><textarea maxlength="20000">${escapeHtml(note.note)}</textarea></label>
      <div class="notes-card-actions">
        <button type="button" data-note-save>Save note</button>
        <button type="button" class="primary-action" data-note-jump>${note.kind === 'image' ? 'Open image' : 'Jump to text'}</button>
      </div>
    </div>
  </details>`;
}

function renderNotes() {
  const groups = window.BetterWikiAnnotations.groupAnnotationNotes(annotationStore.snapshot(), {
    query: $('notesSearch').value,
    sort: notesSort,
  });
  $('notesContent').innerHTML = groups.length
    ? `<div class="notes-groups">${groups.map((group) => `
      <section class="notes-category">
        <h2><span>${escapeHtml(group.category)}</span><b>${group.count}</b></h2>
        ${group.files.map((file) => `
          <section class="notes-file">
            <h3>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true">
                <path d="M6 3.5h8l4 4v13H6z"/><path d="M14 3.5v5h4"/>
              </svg>
              <span>${escapeHtml(file.title)}</span><b>${file.notes.length}</b>
            </h3>
            <div class="notes-file-list">${file.notes.map(notesItem).join('')}</div>
          </section>`).join('')}
      </section>`).join('')}</div>`
    : `<p class="library-empty">${$('notesSearch').value.trim()
      ? 'No notes match that search.'
      : 'No notes yet. Highlight text or add a note from an image preview.'}</p>`;
}

function openNotes() {
  notesSort = ['position', 'newest', 'oldest', 'color'].includes(notesSort) ? notesSort : 'position';
  $('notesSort').value = notesSort;
  renderNotes();
  $('notesDialog').showModal();
}

async function jumpToNote(title, id) {
  $('notesDialog').close();
  const existing = [...view.querySelectorAll('[data-pane-tab][data-article-title]')]
    .some((pane) => pane.dataset.articleTitle === title);
  if (!existing) {
    const tab = activeTab() || newTab();
    await navigate(tab, title);
  }
  requestAnimationFrame(() => {
    if (!jumpToAnnotation(id)) showNotice('The highlighted text is no longer available in this article.');
  });
}

function formatReadingTime(durationMs) {
  const minutes = Math.max(0, Math.floor(durationMs / 60000));
  if (!minutes) return '< 1 min';
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return remainder ? `${hours}h ${remainder}m` : `${hours}h`;
}

function renderTabSearch() {
  const query = $('tabSearch').value.trim().toLocaleLowerCase('en');
  const results = $('tabSearchResults');
  if (!query) {
    results.hidden = true;
    results.replaceChildren();
    return;
  }
  const matches = tabs.filter((tab) => tab.label.toLocaleLowerCase('en').includes(query));
  results.innerHTML = matches.length
    ? matches.map((tab) => {
      const group = groupFor(tab);
      return `<button type="button" role="option" data-tab-search-id="${tab.id}">
        <span>${escapeHtml(tab.label)}</span>
        ${group ? `<i style="--group-color:${group.swatch ? highlightHex(group.swatch) : group.color}"></i>` : ''}
      </button>`;
    }).join('')
    : '<p>No matching tabs</p>';
  results.hidden = false;
}

function renderStats() {
  const now = new Date();
  let stats;
  try {
    stats = readingStatsStore.summary(now);
  } catch (error) {
    reportStatsError(error);
    return;
  }

  const maxWeekMs = Math.max(1, ...stats.week.map((day) => day.durationMs));
  const maxVisits = Math.max(1, ...stats.activity.map((day) => day.visits));
  const level = (visits) => !visits ? 0 : Math.min(4, Math.max(1, Math.ceil((visits / maxVisits) * 4)));
  $('statsContent').innerHTML = `
    <section class="stats-rainbow-card">
      <div>
        <span class="eyebrow">${now.toLocaleDateString('en', { month: 'long', year: 'numeric' })}</span>
        <strong>${formatReadingTime(stats.totalMs)}</strong>
        <p>spent following your curiosity this month</p>
      </div>
      <div class="stats-rainbow-orbit" aria-hidden="true"><i></i><i></i><i></i></div>
    </section>
    <section class="stats-metrics" aria-label="Monthly reading totals">
      <div><strong>${stats.visits}</strong><span>page visits</span></div>
      <div><strong>${stats.uniqueArticles}</strong><span>articles explored</span></div>
      <div><strong>${stats.currentStreak}</strong><span>day streak</span></div>
      <div><strong>${stats.longestStreak}</strong><span>best streak</span></div>
    </section>
    <section class="stats-panel">
      <div class="stats-section-heading">
        <div><p class="eyebrow">Curiosity, day by day</p><h2>Your reading activity</h2></div>
        <span>Brighter green means more visits</span>
      </div>
      <div class="stats-graph-wrap">
        <div class="stats-day-labels" aria-hidden="true"><span>Mon</span><span>Wed</span><span>Fri</span></div>
        <div class="stats-graph" role="img" aria-label="Reading visits over the last 16 weeks">
          ${stats.activity.map((day) => `<i class="stats-cell level-${level(day.visits)}" title="${escapeHtml(day.label)}: ${day.visits} visit${day.visits === 1 ? '' : 's'}"></i>`).join('')}
        </div>
      </div>
      <div class="stats-legend"><span>Less</span><i class="level-0"></i><i class="level-1"></i><i class="level-2"></i><i class="level-3"></i><i class="level-4"></i><span>More</span></div>
    </section>
    <div class="stats-columns">
      <section class="stats-panel">
        <div class="stats-section-heading"><div><p class="eyebrow">This week</p><h2>Reading rhythm</h2></div></div>
        <div class="stats-bars">
          ${stats.week.map((day) => `<div class="stats-bar-item">
            <span class="stats-bar-value">${day.durationMs ? formatReadingTime(day.durationMs) : '—'}</span>
            <i style="--bar-height:${Math.max(day.durationMs ? 12 : 4, (day.durationMs / maxWeekMs) * 100)}%"></i>
            <span>${escapeHtml(day.label)}</span>
          </div>`).join('')}
        </div>
      </section>
      <section class="stats-panel">
        <div class="stats-section-heading"><div><p class="eyebrow">Rabbit holes</p><h2>Top articles</h2></div></div>
        ${stats.topArticles.length ? `<div class="stats-top-list">${stats.topArticles.map((article, index) => `
          <button type="button" data-stats-open="${escapeHtml(article.title)}">
            <span class="stats-rank">${index + 1}</span>
            <span><strong>${escapeHtml(article.title)}</strong><small>${article.visits} visit${article.visits === 1 ? '' : 's'} · ${formatReadingTime(article.durationMs)}</small></span>
            <span aria-hidden="true">→</span>
          </button>`).join('')}</div>` : '<p class="stats-empty">Open an article and your discoveries will appear here.</p>'}
      </section>
    </div>
    <footer class="stats-footer">
      <span>Only stored on this device. Nothing is uploaded.</span>
      <button id="resetStats" type="button">Reset reading stats</button>
    </footer>`;
}

function openStats() {
  saveScroll();
  stopReadingSession();
  renderStats();
  $('statsDialog').showModal();
}

$('openSettings').addEventListener('click', openSettings);
$('closeSettings').addEventListener('click', closeSettings);
$('openShortcuts').addEventListener('click', openShortcuts);
$('openLibrary').addEventListener('click', openLibrary);
$('openNotes').addEventListener('click', openNotes);
$('openStats').addEventListener('click', openStats);
$('closeAnnotation').addEventListener('click', () => $('annotationDialog').close());
$('saveAnnotation').addEventListener('click', saveAnnotation);
$('deleteAnnotation').addEventListener('click', deleteActiveAnnotation);
$('annotationColors').addEventListener('click', (event) => {
  const color = event.target.closest('[data-annotation-color]');
  if (!color || !activeAnnotation) return;
  activeAnnotation.color = color.dataset.annotationColor;
  $('annotationColors').querySelectorAll('[data-annotation-color]').forEach((button) => {
    button.setAttribute('aria-checked', String(button === color));
  });
});
$('annotationDialog').addEventListener('click', (event) => {
  if (event.target === event.currentTarget) $('annotationDialog').close();
});
$('annotationDialog').addEventListener('close', () => {
  activeAnnotation = null;
  const contents = view.querySelector('.article-contents');
  if (contents) renderAnnotationNavigation(contents);
});
$('tabGroupForm').addEventListener('submit', saveTabGroup);
$('tabGroupColors').addEventListener('click', (event) => {
  const color = event.target.closest('[data-group-color]');
  if (!color) return;
  pendingGroupColor = color.dataset.groupColor;
  $('tabGroupColors').querySelectorAll('[data-group-color]').forEach((button) => {
    button.setAttribute('aria-checked', String(button === color));
  });
});
$('closeTabGroup').addEventListener('click', () => $('tabGroupDialog').close());
$('cancelTabGroup').addEventListener('click', () => $('tabGroupDialog').close());
$('tabGroupDialog').addEventListener('click', (event) => {
  if (event.target === event.currentTarget) $('tabGroupDialog').close();
});
$('tabMenu').addEventListener('click', (event) => {
  const action = event.target.closest('[data-tab-menu-action]')?.dataset.tabMenuAction;
  if (!action || !tabMenuTabId) return;
  const index = tabs.findIndex((tab) => tab.id === tabMenuTabId);
  const adjacent = tabs[index + 1] || tabs[index - 1];
  $('tabMenu').hidden = true;
  if (action === 'close') closeTab(tabMenuTabId);
  else if (action === 'ungroup') ungroupTab(tabMenuTabId);
  else if (action === 'edit-group') {
    const tab = tabs.find((candidate) => candidate.id === tabMenuTabId);
    createOrEditGroup(tabGroup(tab).map((candidate) => candidate.id), tab?.groupId);
  } else if (action === 'unsplit') unsplitTab(tabMenuTabId);
  else if (adjacent && action === 'side') {
    splitTabs(tabMenuTabId, adjacent.id);
    activate_(tabMenuTabId);
  } else if (adjacent) {
    createOrEditGroup([tabMenuTabId, adjacent.id]);
  } else {
    showNotice('Open another tab to use side-by-side view.');
  }
});
document.addEventListener('pointerdown', (event) => {
  if (!$('tabMenu').contains(event.target)) $('tabMenu').hidden = true;
  if (!$('tabSearchResults').contains(event.target) && event.target !== $('tabSearch')) {
    $('tabSearchResults').hidden = true;
  }
}, true);
$('tabSearch').addEventListener('input', renderTabSearch);
$('tabSearch').addEventListener('keydown', (event) => {
  const buttons = [...$('tabSearchResults').querySelectorAll('button')];
  if (event.key === 'Escape') {
    $('tabSearch').value = '';
    renderTabSearch();
  } else if (event.key === 'ArrowDown' && buttons.length) {
    event.preventDefault();
    buttons[0].focus();
  } else if (event.key === 'Enter' && buttons.length) {
    event.preventDefault();
    buttons[0].click();
  }
});
$('tabSearchResults').addEventListener('click', (event) => {
  const result = event.target.closest('[data-tab-search-id]');
  if (!result) return;
  activate_(+result.dataset.tabSearchId);
  $('tabSearch').value = '';
  renderTabSearch();
});
$('tabSearchResults').addEventListener('keydown', (event) => {
  const buttons = [...$('tabSearchResults').querySelectorAll('button')];
  const index = buttons.indexOf(document.activeElement);
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    buttons[(index + (event.key === 'ArrowDown' ? 1 : buttons.length - 1)) % buttons.length]?.focus();
  } else if (event.key === 'Escape') {
    $('tabSearch').focus();
    $('tabSearchResults').hidden = true;
  }
});
$('closeStats').addEventListener('click', () => $('statsDialog').close());
$('statsDialog').addEventListener('close', () => {
  startReadingSession(activeTab());
});
$('closeLibrary').addEventListener('click', () => $('libraryDialog').close());
$('closeNotes').addEventListener('click', () => $('notesDialog').close());
$('closeCitation').addEventListener('click', () => $('citationDialog').close());
$('copyCitation').addEventListener('click', async () => {
  try {
    const copied = await window.api.copyText($('citationText').value);
    if (!copied) throw new Error('Clipboard write was rejected');
    showNotice('Citation copied.');
  } catch (error) {
    console.error('Could not copy citation:', error);
    showNotice('The citation could not be copied.');
  }
});
$('closeShortcuts').addEventListener('click', closeShortcuts);
$('libraryDialog').addEventListener('click', (event) => {
  if (event.target === event.currentTarget) $('libraryDialog').close();
});
$('notesDialog').addEventListener('click', (event) => {
  if (event.target !== event.currentTarget) return;
  $('notesDialog').close();
});
$('notesSearch').addEventListener('input', renderNotes);
$('notesSort').addEventListener('change', (event) => {
  notesSort = event.target.value;
  renderNotes();
});
$('notesContent').addEventListener('click', async (event) => {
  const card = event.target.closest('[data-note-id]');
  if (!card) return;
  const title = card.dataset.noteTitle;
  const id = card.dataset.noteId;
  if (event.target.closest('[data-note-jump]')) {
    await jumpToNote(title, id);
    return;
  }
  if (!event.target.closest('[data-note-save]')) return;
  const annotation = annotationStore.snapshot(title).find((item) => item.id === id);
  if (!annotation) return;
  try {
    annotationStore.save(title, {
      ...annotation,
      note: card.querySelector('textarea').value,
      updatedAt: Date.now(),
    });
    saveScroll();
    renderView();
    renderNotes();
    showNotice('Note updated.');
  } catch (error) {
    console.error('Could not save note:', error);
    showNotice('The note could not be saved.');
  }
});
$('statsDialog').addEventListener('click', async (event) => {
  if (event.target === event.currentTarget) {
    $('statsDialog').close();
    return;
  }
  const article = event.target.closest('[data-stats-open]');
  if (article) {
    $('statsDialog').close();
    navigate(activeTab(), article.dataset.statsOpen);
    return;
  }
  if (!event.target.closest('#resetStats')) return;
  if (!confirm('Reset all reading statistics on this device?')) return;
  try {
    stopReadingSession();
    readingStatsStore.clear();
    renderStats();
    if (activeTab()?.history[activeTab().idx] === '') {
      $('statsDialog').close();
      renderView();
    }
    showNotice('Reading statistics reset.');
  } catch (error) {
    reportStatsError(error);
  }
});
$('citationDialog').addEventListener('click', (event) => {
  if (event.target === event.currentTarget) $('citationDialog').close();
});
document.querySelectorAll('[data-citation-format]').forEach((button) => {
  button.addEventListener('click', () => {
    activeCitationFormat = button.dataset.citationFormat;
    renderCitation();
  });
});
document.querySelectorAll('[data-library-tab]').forEach((button) => {
  button.addEventListener('click', () => renderLibrary(button.dataset.libraryTab));
});
$('libraryContent').addEventListener('click', async (event) => {
  const open = event.target.closest('[data-library-open]');
  if (open) {
    $('libraryDialog').close();
    navigate(activeTab(), open.dataset.libraryOpen);
    return;
  }
  const collection = event.target.closest('[data-collection]');
  if (collection) {
    try {
      libraryStore.toggleCollectionArticle(collection.dataset.collection, currentArticleTitle());
      renderLibrary('collections');
    } catch (error) {
      console.error('Could not update collection:', error);
      showNotice('The collection could not be updated.');
    }
    return;
  }
  const remove = event.target.closest('[data-library-remove]');
  if (!remove) return;
  const separator = remove.dataset.libraryRemove.indexOf(':');
  const type = remove.dataset.libraryRemove.slice(0, separator);
  const title = remove.dataset.libraryRemove.slice(separator + 1);
  try {
    if (type === 'bookmark') libraryStore.removeBookmark(title);
    else if (type === 'offline') {
      await offlineStore.remove(title);
      offlineTitles.delete(title);
    }
    renderLibrary(activeLibraryTab);
    if (type === 'bookmark' && activeTab()?.label === title) renderView();
  } catch (error) {
    console.error('Could not remove library item:', error);
    showNotice('The library item could not be removed.');
  }
});
$('libraryContent').addEventListener('submit', (event) => {
  if (event.target.id !== 'collectionForm') return;
  event.preventDefault();
  try {
    libraryStore.createCollection($('collectionName').value);
    renderLibrary('collections');
  } catch (error) {
    console.error('Could not create collection:', error);
    showNotice('The collection could not be created.');
  }
});
$('shortcutsDialog').addEventListener('click', (e) => {
  if (e.target === e.currentTarget) closeShortcuts();
});
$('findInput').addEventListener('input', () => findText(true, false));
$('findInput').addEventListener('keydown', (e) => {
  if (e.key === 'Tab') pendingFindFocus = null;
  if (e.key === 'Enter') {
    e.preventDefault();
    findText(!e.shiftKey, true);
  }
});
document.addEventListener('pointerdown', (event) => {
  if (!$('findBar').contains(event.target)) pendingFindFocus = null;
}, true);
$('findPrevious').addEventListener('click', () => findText(false, true));
$('findNext').addEventListener('click', () => findText(true, true));
$('closeFind').addEventListener('click', closeFind);
$('previousEquation').addEventListener('click', () => navigateEquation(-1));
$('nextEquation').addEventListener('click', () => navigateEquation(1));
$('equationDialogPrevious').addEventListener('click', () => openEquation(activeEquationIndex - 1));
$('equationDialogNext').addEventListener('click', () => openEquation(activeEquationIndex + 1));
$('closeEquation').addEventListener('click', closeEquation);
$('equationDialog').addEventListener('click', (event) => {
  if (event.target === event.currentTarget) closeEquation();
});
$('closeImagePreview').addEventListener('click', closeImagePreview);
$('annotateImage').addEventListener('click', editImagePreviewNote);
$('imageDialog').querySelector('.image-preview-header').addEventListener('pointerdown', (event) => {
  if (event.button !== 0 || event.target.closest('button')) return;
  const dialog = $('imageDialog');
  const bounds = dialog.getBoundingClientRect();
  dialog.style.position = 'fixed';
  dialog.style.inset = 'auto';
  dialog.style.margin = '0';
  dialog.style.left = `${bounds.left}px`;
  dialog.style.top = `${bounds.top}px`;
  imagePreviewDrag = {
    pointerId: event.pointerId,
    x: event.clientX,
    y: event.clientY,
    left: bounds.left,
    top: bounds.top,
  };
  dialog.setPointerCapture?.(event.pointerId);
  event.preventDefault();
});
$('imageDialog').addEventListener('pointermove', moveImagePreview);
$('imageDialog').addEventListener('pointerup', finishImagePreviewDrag);
$('imageDialog').addEventListener('pointercancel', finishImagePreviewDrag);
$('imagePreview').addEventListener('load', () => {
  const image = $('imagePreview');
  $('imagePreviewResolution').textContent = `${image.naturalWidth} × ${image.naturalHeight}`;
  fitImagePreviewToSource();
});
$('imagePreview').addEventListener('error', () => {
  $('imagePreviewResolution').textContent = 'Resolution unavailable';
});
$('imageDialog').addEventListener('click', (event) => {
  if (event.target === event.currentTarget) closeImagePreview();
});
$('imageDialog').addEventListener('close', () => {
  resetImagePreview();
});
$('downloadImage').addEventListener('click', async () => {
  if (!imagePreviewUrl) return;
  $('downloadImage').disabled = true;
  try {
    const started = await window.api.downloadImage(imagePreviewUrl);
    if (!started) throw new Error('Download was rejected');
    showNotice('Image download started.');
  } catch (error) {
    console.error('Could not download image:', error);
    showNotice('The image could not be downloaded.');
  } finally {
    $('downloadImage').disabled = false;
  }
});
window.addEventListener('resize', fitImagePreviewToSource);
$('equationPreview').addEventListener('click', (event) => {
  const identifier = event.target.closest?.('mi')?.textContent?.trim();
  if (identifier) $('symbolContext').innerHTML = equationSymbolContext(identifier);
});
document.querySelectorAll('[data-copy-equation]').forEach((button) => {
  button.addEventListener('click', async () => {
    const format = button.dataset.copyEquation;
    const text = equationSelection[format];
    if (!text) return;
    try {
      const copied = await window.api.copyText(text);
      if (!copied) throw new Error('Clipboard write was rejected');
      showNotice(`${format === 'plainText' ? 'Plain text' : format === 'latex' ? 'LaTeX' : 'MathML'} copied.`);
    } catch (error) {
      console.error('Could not copy equation:', error);
      showNotice('The equation could not be copied.');
    }
  });
});
window.api.onFindResult(({ requestId, matches, activeMatchOrdinal }) => {
  if (requestId !== latestFindRequestId) return;
  $('findStatus').textContent = matches ? `${activeMatchOrdinal} / ${matches}` : 'No results';
  if (!pendingFindFocus || pendingFindFocus.requestId !== requestId || $('findBar').hidden) return;
  const focusState = pendingFindFocus;
  requestAnimationFrame(() => {
    if (pendingFindFocus !== focusState || latestFindRequestId !== requestId || $('findBar').hidden) return;
    const input = $('findInput');
    input.focus({ preventScroll: true });
    input.setSelectionRange(
      Math.min(focusState.selectionStart ?? input.value.length, input.value.length),
      Math.min(focusState.selectionEnd ?? input.value.length, input.value.length),
      focusState.selectionDirection || 'none',
    );
    pendingFindFocus = null;
  });
});
window.api.onShortcutUnavailable((shortcut) => {
  showNotice(`${shortcut} is unavailable. Use Ctrl+K in Better Wikipedia to search.`);
});
document.querySelectorAll('[data-theme-option]').forEach((option) => {
  option.addEventListener('click', () => setTheme(option.dataset.themeOption));
});
document.querySelectorAll('[data-taskbar-icon]').forEach((option) => {
  option.addEventListener('click', () => setTaskbarIcon(option.dataset.taskbarIcon));
});
$('accentColor').addEventListener('change', (e) => setAccent(e.target.value));
$('interfaceDensity').addEventListener('change', (e) => setInterfaceDensity(e.target.value));
$('highlightPaletteOptions').addEventListener('click', (event) => {
  const option = event.target.closest('[data-highlight-palette]');
  if (option) setHighlightPalette(option.dataset.highlightPalette);
});
document.querySelectorAll('[data-settings-tab]').forEach((button) => {
  button.addEventListener('click', () => selectSettingsTab(button.dataset.settingsTab));
});
document.querySelectorAll('[data-physics-preference]').forEach((input) => {
  input.addEventListener('change', () => {
    const candidate = {
      ...physicsPreferences,
      [input.dataset.physicsPreference]: input.checked,
    };
    try {
      physicsPreferences = window.BetterWikiPhysics.saveFeaturePreferences(localStorage, candidate);
      syncPhysicsSettings();
    } catch (error) {
      console.error('Could not save Physics & maths settings:', error);
      showNotice('Physics & maths settings could not be saved.');
      syncPhysicsSettings();
    }
  });
});
$('articleFont').addEventListener('change', (e) => setArticleFont(e.target.value));
$('fontSize').addEventListener('input', (e) => {
  const value = Number(e.target.value);
  setReadingPreference('--article-font-size', `${value}rem`, 'articleFontSize');
  $('fontSizeValue').textContent = `${Math.round(value * 100)}%`;
});
$('lineHeight').addEventListener('input', (e) => {
  const value = Number(e.target.value);
  setReadingPreference('--article-line-height', value, 'articleLineHeight');
  $('lineHeightValue').textContent = value.toFixed(2);
});
$('linkPreviews').addEventListener('change', (event) => setLinkPreviewsEnabled(event.target.checked));
$('shortcutSettings').addEventListener('click', (event) => {
  const button = event.target.closest('[data-shortcut-action]');
  if (!button) return;
  capturingShortcutAction = button.dataset.shortcutAction;
  renderShortcutUi();
  $('shortcutSettings').querySelector(`[data-shortcut-action="${capturingShortcutAction}"]`)?.focus();
});
$('resetShortcuts').addEventListener('click', async () => {
  const globalRegistered = await window.api.setGlobalShortcut(DEFAULT_SHORTCUTS.globalSearch);
  if (!globalRegistered) {
    showNotice('The default global shortcut could not be registered.');
    return;
  }
  shortcutBindings = { ...DEFAULT_SHORTCUTS };
  saveShortcutBindings();
  capturingShortcutAction = null;
  renderShortcutUi();
  showNotice('Keyboard shortcuts reset.');
});

/* ---------------- Shortcuts & wiring ---------------- */
addEventListener('keydown', (e) => {
  if (capturingShortcutAction) {
    captureShortcut(e);
    return;
  }
  const mod = e.ctrlKey || e.metaKey;
  document.documentElement.classList.toggle('new-tab-modifier', mod);
  if (e.key === 'Escape' && $('equationDialog').open) { e.preventDefault(); closeEquation(); }
  else if (e.key === 'Escape' && $('citationDialog').open) { e.preventDefault(); $('citationDialog').close(); }
  else if (e.key === 'Escape' && $('libraryDialog').open) { e.preventDefault(); $('libraryDialog').close(); }
  else if (e.key === 'Escape' && $('notesDialog').open) { e.preventDefault(); $('notesDialog').close(); }
  else if (e.key === 'Escape' && $('statsDialog').open) { e.preventDefault(); $('statsDialog').close(); }
  else if (e.key === 'Escape' && $('shortcutsDialog').open) { e.preventDefault(); closeShortcuts(); }
  else if (e.key === 'Escape' && !$('findBar').hidden) { e.preventDefault(); closeFind(); }
  else if (e.key === 'Escape' && !$('settings').hidden) { e.preventDefault(); closeSettings(); }
  else if (shortcutMatches(e, shortcutBindings.showShortcuts)) { e.preventDefault(); $('shortcutsDialog').open ? closeShortcuts() : openShortcuts(); }
  else if (shortcutMatches(e, shortcutBindings.find)) { e.preventDefault(); openFind(); }
  else if (shortcutMatches(e, shortcutBindings.search)) { e.preventDefault(); window.api.toggleSpotlight(); }
  else if (shortcutMatches(e, shortcutBindings.searchTabs)) {
    e.preventDefault();
    $('tabSearch').focus();
    $('tabSearch').select();
  }
  else if (shortcutMatches(e, shortcutBindings.newTab)) { e.preventDefault(); newTab(null); goHome(); }
  else if (shortcutMatches(e, shortcutBindings.closeTab)) { e.preventDefault(); closeTab(activeId); }
  else if (shortcutMatches(e, shortcutBindings.nextTab) || shortcutMatches(e, shortcutBindings.previousTab)) {
    e.preventDefault();
    const i = tabs.findIndex((t) => t.id === activeId);
    const direction = shortcutMatches(e, shortcutBindings.previousTab) ? tabs.length - 1 : 1;
    activate_(tabs[(i + direction) % tabs.length].id);
  } else if (shortcutMatches(e, shortcutBindings.tabNumber)) {
    const t = tabs[+e.key - 1]; if (t) { e.preventDefault(); activate_(t.id); }
  } else if (shortcutMatches(e, shortcutBindings.back)) { e.preventDefault(); goBack(); }
  else if (shortcutMatches(e, shortcutBindings.forward)) { e.preventDefault(); goFwd(); }
});
addEventListener('keyup', (e) => {
  document.documentElement.classList.toggle('new-tab-modifier', e.ctrlKey || e.metaKey);
});
addEventListener('blur', () => document.documentElement.classList.remove('new-tab-modifier'));

$('newTab').onclick = () => { newTab(null); goHome(); };
$('back').onclick = goBack;
$('fwd').onclick = goFwd;
$('home').onclick = goHome;
$('search').onclick = () => window.api.toggleSpotlight();

window.api.onOpenArticle(({ title, newTab: nt }) => {
  const t = activeTab();
  const blank = t && t.history[t.idx] === '';
  if (nt && !blank) newTab(title); else navigate(t, title);
});

const savedFontSize = Number(localStorage.getItem('articleFontSize')?.replace('rem', '')) || 1.06;
const savedLineHeight = Number(localStorage.getItem('articleLineHeight')) || 1.85;
setArticleFont(localStorage.getItem('articleFont') || 'classic');
$('fontSize').value = savedFontSize;
$('fontSizeValue').textContent = `${Math.round(savedFontSize * 100)}%`;
$('lineHeight').value = savedLineHeight;
$('lineHeightValue').textContent = savedLineHeight.toFixed(2);
setReadingPreference('--article-font-size', `${savedFontSize}rem`, 'articleFontSize');
setReadingPreference('--article-line-height', savedLineHeight, 'articleLineHeight');
setLinkPreviewsEnabled(localStorage.getItem('linkPreviews') !== 'false');
setAccent(localStorage.getItem('accentColor') || 'theme');
setHighlightPalette(localStorage.getItem('highlightPalette') || 'classic', false);
setInterfaceDensity(localStorage.getItem('interfaceDensity') || 'comfortable');
setTheme(localStorage.getItem('theme') || 'quantum');
setTaskbarIcon(localStorage.getItem('taskbarIcon') || 'auto');
renderShortcutUi();
window.api.setGlobalShortcut(shortcutBindings.globalSearch).then((registered) => {
  if (!registered) {
    console.error(`Could not register global shortcut: ${shortcutBindings.globalSearch}`);
    showNotice(`${displayShortcut(shortcutBindings.globalSearch)} is unavailable. Choose another global shortcut in Settings.`);
  }
});
restoreSession();
refreshOfflineTitles().then(() => {
  if (activeTab()?.html) {
    saveScroll();
    renderView();
  }
});
setInterval(() => {
  if (!document.hidden && readingSession) settleReadingTime();
  if ($('statsDialog').open) renderStats();
}, 15000);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) stopReadingSession();
  else startReadingSession(activeTab());
});
addEventListener('pagehide', () => {
  stopReadingSession();
  persistSession();
});
