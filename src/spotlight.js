const q = document.getElementById('q');
const list = document.getElementById('results');
const status = document.getElementById('status');
let items = [];
let sel = 0;
let timer = null;
let seq = 0;
let controller = null;
const searchClient = window.BetterWikiSearch.createSearchClient();
let physicsPreferences = window.BetterWikiPhysics.loadFeaturePreferences(localStorage);

const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

async function search(term) {
  const id = ++seq;
  controller?.abort();
  controller = new AbortController();
  if (!term.trim()) { items = []; render(); status.textContent = ''; return; }
  if (term.trim().length < 2) { items = []; render(); status.textContent = ''; return; }
  status.textContent = 'Searching…';
  try {
    physicsPreferences = window.BetterWikiPhysics.loadFeaturePreferences(localStorage);
    const results = await searchClient.search(term, { signal: controller.signal });
    if (id !== seq) return;
    items = physicsPreferences.searchRanking
      ? window.BetterWikiPhysics.mergeSearchResults(results)
      : [...results].sort((a, b) => (a.index ?? 999) - (b.index ?? 999)).slice(0, 10);
    sel = 0;
    status.textContent = items.length ? '' : 'No results';
    render();
  } catch (error) {
    if (error.name !== 'AbortError' && id === seq) {
      items = [];
      render();
      status.textContent = error.code === 'rate-limited'
        ? `Rate limited · try again in ${Math.max(1, Math.ceil((error.retryAt - Date.now()) / 1000))}s`
        : 'Search unavailable';
      console.error('Wikipedia search failed:', error);
    }
  }
}

function render() {
  list.innerHTML = items.map((it, i) => `
    <li data-i="${i}" role="option" aria-selected="${i === sel}" class="flex items-center gap-3 px-3 py-2 rounded-xl cursor-pointer ${i === sel ? 'bg-white/20' : 'hover:bg-white/10'}">
      <div class="size-10 rounded-lg bg-white/10 overflow-hidden shrink-0">
        ${it.thumbnail ? `<img src="${esc(it.thumbnail.source)}" class="size-full object-cover" />` : ''}
      </div>
      <div class="min-w-0">
        <div class="flex items-center gap-2 min-w-0">
          <div class="truncate font-medium">${esc(it.title)}</div>
          ${physicsPreferences.searchRanking && window.BetterWikiPhysics.physicsScore(it) >= 4
            ? '<span class="shrink-0 text-[9px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-sky-300/20 text-sky-100/80">Physics</span>' : ''}
        </div>
        <div class="truncate text-xs text-white/55">${esc(it.description || '')}</div>
      </div>
    </li>`).join('');
}

function open(newTab) {
  const it = items[sel];
  const title = it ? it.title : q.value.trim();
  if (title) window.api.openFromSpotlight(title, newTab);
}

q.addEventListener('input', () => {
  clearTimeout(timer);
  controller?.abort();
  timer = setTimeout(() => search(q.value), 350);
});

q.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown') { sel = Math.min(sel + 1, items.length - 1); render(); e.preventDefault(); }
  else if (e.key === 'ArrowUp') { sel = Math.max(sel - 1, 0); render(); e.preventDefault(); }
  else if (e.key === 'Enter') open(e.ctrlKey || e.metaKey);
  else if (e.key === 'Escape') window.api.hideSpotlight();
});

list.addEventListener('click', (e) => {
  const li = e.target.closest('li');
  if (li) { sel = +li.dataset.i; open(e.ctrlKey || e.metaKey); }
});

window.api.onSpotlightReset(() => {
  physicsPreferences = window.BetterWikiPhysics.loadFeaturePreferences(localStorage);
  clearTimeout(timer);
  controller?.abort();
  seq++;
  q.value = ''; items = []; sel = 0; render(); status.textContent = '';
  q.focus();
});
