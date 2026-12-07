const { app, BrowserWindow, clipboard, globalShortcut, ipcMain, screen, shell } = require('electron');
const path = require('path');
const {
  isFindRequest,
  isHttpUrl,
  isImageDownloadUrl,
  isOverlayRequest,
  isTaskbarIcon,
  normalizeArticleRequest,
  normalizeProtocolArticleRequest,
} = require('./ipc-policy');

if (process.env.BETTERWIKI_SMOKE_TEST === '1') {
  app.setPath('userData', path.join(app.getPath('temp'), `betterwiki-smoke-${process.pid}`));
}

const DEFAULT_SHORTCUT = 'CommandOrControl+Shift+Space';
let main = null;
let spot = null;
let pendingArticleRequest = null;
const findRequests = new Map();
let registeredGlobalShortcut = null;

function flushPendingArticleRequest() {
  if (!main || main.webContents.isLoading() || !pendingArticleRequest) return;
  const request = pendingArticleRequest;
  pendingArticleRequest = null;
  main.webContents.send('open-article', request);
}

function openProtocolUrl(value) {
  const request = normalizeProtocolArticleRequest(value);
  if (!request) return false;
  pendingArticleRequest = request;
  revealMain();
  flushPendingArticleRequest();
  return true;
}

function openProtocolUrlFromArgs(args) {
  const protocolUrl = args.find((argument) => argument.startsWith('betterwiki:'));
  return protocolUrl ? openProtocolUrl(protocolUrl) : false;
}

function registerProtocolHandler() {
  if (process.env.BETTERWIKI_SMOKE_TEST === '1') return;
  const args = app.isPackaged
    ? []
    : [process.execPath, path.resolve(process.argv[1] || '.')];
  if (!app.setAsDefaultProtocolClient('betterwiki', ...args)) {
    console.error('Could not register the betterwiki:// URL protocol.');
  }
}

function createMain() {
  main = new BrowserWindow({
    width: 1280, height: 820, minWidth: 720, minHeight: 480,
    show: false,
    backgroundColor: '#0b0f1a',
    title: 'Better Wikipedia',
    icon: path.join(__dirname, 'build', 'icon.png'),
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#00000000', symbolColor: '#8392b8', height: 40 },
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  main.setMenuBarVisibility(false);
  main.webContents.on('did-finish-load', flushPendingArticleRequest);
  main.loadFile(path.join(__dirname, 'src', 'index.html'));
  if (process.env.BETTERWIKI_SMOKE_TEST === '1') {
    main.webContents.once('did-finish-load', async () => {
      try {
        const findFocusRestored = await main.webContents.executeJavaScript(`(async () => {
          const bar = document.querySelector('#findBar');
          const input = document.querySelector('#findInput');
          bar.hidden = false;
          input.focus();
          const checks = [];
          for (const text of ['W', 'Wi', 'Wikipedia']) {
            input.value = text;
            input.setSelectionRange(text.length, text.length);
            input.dispatchEvent(new Event('input', { bubbles: true }));
            await new Promise((resolve) => setTimeout(resolve, 100));
            checks.push(document.activeElement === input);
          }
          return checks.every(Boolean);
        })()`);
        const linkBehavior = await main.webContents.executeJavaScript(`(async () => {
          const tabsBefore = document.querySelectorAll('[role="tab"]').length;
          document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Control', ctrlKey: true, bubbles: true }));
          const modifierHighlighted = document.documentElement.classList.contains('new-tab-modifier');
          document.dispatchEvent(new KeyboardEvent('keyup', { key: 'Control', ctrlKey: false, bubbles: true }));
          const link = document.createElement('a');
          link.setAttribute('href', '/wiki/Ctrl_click_test');
          document.querySelector('#view').append(link);
          link.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
          const previewDelayed = document.querySelector('#linkPreview').hidden;
          await new Promise((resolve) => setTimeout(resolve, 550));
          const previewShown = !document.querySelector('#linkPreview').hidden;
          const setting = document.querySelector('#linkPreviews');
          setting.checked = false;
          setting.dispatchEvent(new Event('change', { bubbles: true }));
          const previewDisabled = document.querySelector('#linkPreview').hidden;
          setting.checked = true;
          setting.dispatchEvent(new Event('change', { bubbles: true }));
          link.dispatchEvent(new MouseEvent('click', { ctrlKey: true, bubbles: true, cancelable: true }));
          link.remove();
          return {
            ctrlClickOpenedTab: document.querySelectorAll('[role="tab"]').length === tabsBefore + 1,
            modifierHighlighted,
            previewDelayed,
            previewShown,
            previewDisabled
          };
        })()`);
        const imagePreview = await main.webContents.executeJavaScript(`(() => {
          const article = document.createElement('div');
          article.className = 'article';
          article.innerHTML = '<figure><img src="https://upload.wikimedia.org/wikipedia/commons/example.jpg" alt="Example image"><figcaption>Example caption</figcaption></figure>';
          document.querySelector('#view').append(article);
          setupImagePreviews();
          const image = article.querySelector('img');
          image.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
          const state = {
            open: document.querySelector('#imageDialog').open,
            caption: document.querySelector('#imagePreviewCaption').textContent,
            downloadAvailable: typeof window.api.downloadImage === 'function'
          };
          document.querySelector('#closeImagePreview').click();
          article.remove();
          return state;
        })()`);
        const state = await main.webContents.executeJavaScript(`({
          title: document.title,
          apiAvailable: Boolean(window.api),
          sanitizerAvailable: Boolean(window.BetterWikiArticle),
          storageAvailable: Boolean(window.BetterWikiStorage),
          tabCount: document.querySelectorAll('[role="tab"]').length,
          learningPathCount: document.querySelectorAll('.learning-card').length,
          heading: document.querySelector('#view h1')?.textContent,
          findFocusRestored: ${JSON.stringify(findFocusRestored)},
          linkBehavior: ${JSON.stringify(linkBehavior)},
          imagePreview: ${JSON.stringify(imagePreview)}
        })`);
        const workspaceFeatures = await main.webContents.executeJavaScript(`(async () => {
          const first = activeTab();
          first.history = ['Highlight test'];
          first.idx = 0;
          first.label = 'Highlight test';
          first.heading = 'Highlight test';
          first.html = '<h2 id="test-section">Section one</h2><p>Highlight this useful sentence for later.</p>';
          first.links = [];
          first.categories = [];
          first.loading = false;
          first.error = null;
          renderView();

          const article = document.querySelector('[data-pane-tab="' + first.id + '"] .article');
          const text = article.querySelector('p').firstChild;
          const range = document.createRange();
          range.setStart(text, 0);
          range.setEnd(text, 14);
          const selection = getSelection();
          selection.removeAllRanges();
          selection.addRange(range);
          text.parentElement.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
          const colorsAvailable = document.querySelectorAll('[data-annotation-color]').length === 7;
          document.querySelector('#annotationNote').value = 'Remember this';
          document.querySelector('[data-annotation-color="blue"]').click();
          document.querySelector('#saveAnnotation').click();

          const second = newTab(null, false);
          second.history = ['Second test'];
          second.idx = 0;
          second.label = 'Second test';
          second.heading = 'Second test';
          second.html = '<h2>Another view</h2><p>Second article.</p>';
          second.links = [];
          second.categories = [];
          splitTabs(first.id, second.id);
          activate_(first.id);
          createOrEditGroup([first.id, second.id]);
          document.querySelector('#tabGroupName').value = 'Smoke test';
          document.querySelector('#tabGroupForm').requestSubmit();
          const search = document.querySelector('#tabSearch');
          search.value = 'Second';
          search.dispatchEvent(new Event('input', { bubbles: true }));
          document.querySelector('[data-shortcut-action="search"]').click();
          document.dispatchEvent(new KeyboardEvent('keydown', { key: 'l', ctrlKey: true, bubbles: true, cancelable: true }));
          await new Promise((resolve) => setTimeout(resolve, 0));
          setTheme('glass');
          const glassDropdownBackground = getComputedStyle(document.querySelector('#articleFont option:nth-child(2)')).backgroundColor;
          setTheme('quantum');
          return {
            highlightSaved: Boolean(document.querySelector('[data-annotation-id]')),
            noteShown: document.querySelector('.contents-note')?.textContent.includes('Remember this'),
            sectionDots: document.querySelectorAll('.contents-section-dots .annotation-dot').length,
            colorsAvailable,
            splitPanes: document.querySelectorAll('.article-pane').length,
            groupedTabs: document.querySelectorAll('.tab-grouped').length,
            searchMatches: document.querySelectorAll('[data-tab-search-id]').length,
            shortcutCount: document.querySelectorAll('[data-shortcut-action]').length,
            shortcutChanged: JSON.parse(localStorage.getItem('keyboardShortcuts')).search === 'Ctrl+L',
            particleBackgroundRemoved: !document.querySelector('#particles'),
            glassDropdownBackground,
          };
        })()`);
        if (
          state.title !== 'Better Wikipedia'
          || !state.apiAvailable
          || !state.sanitizerAvailable
          || !state.storageAvailable
          || state.tabCount < 1
          || state.learningPathCount < 4
          || state.heading !== 'Better Wikipedia'
          || !state.findFocusRestored
          || !state.linkBehavior.ctrlClickOpenedTab
          || !state.linkBehavior.modifierHighlighted
          || !state.linkBehavior.previewDelayed
          || !state.linkBehavior.previewShown
          || !state.linkBehavior.previewDisabled
          || !state.imagePreview.open
          || state.imagePreview.caption !== 'Example caption'
          || !state.imagePreview.downloadAvailable
          || !workspaceFeatures.highlightSaved
          || !workspaceFeatures.noteShown
          || workspaceFeatures.sectionDots !== 1
          || !workspaceFeatures.colorsAvailable
          || workspaceFeatures.splitPanes !== 2
          || workspaceFeatures.groupedTabs < 2
          || workspaceFeatures.searchMatches !== 1
          || workspaceFeatures.shortcutCount !== 12
          || !workspaceFeatures.shortcutChanged
          || !workspaceFeatures.particleBackgroundRemoved
          || workspaceFeatures.glassDropdownBackground !== 'rgb(24, 21, 37)'
        ) {
          throw new Error(`Unexpected smoke-test state: ${JSON.stringify({ state, workspaceFeatures })}`);
        }
        console.log('BETTERWIKI_SMOKE_OK');
        app.exit(0);
      } catch (error) {
        console.error('BETTERWIKI_SMOKE_FAILED', error);
        app.exit(1);
      }
    });
  }
  main.once('ready-to-show', () => main.show());
  main.webContents.setWindowOpenHandler(({ url }) => {
    if (isHttpUrl(url)) shell.openExternal(url).catch((error) => {
      console.error('Could not open external URL:', error);
    });
    return { action: 'deny' };
  });
  main.webContents.on('found-in-page', (_event, result) => {
    if (result.finalUpdate) {
      const requestId = findRequests.get(result.requestId);
      if (!requestId) return;
      findRequests.delete(result.requestId);
      main.webContents.send('find:result', {
        requestId,
        matches: result.matches,
        activeMatchOrdinal: result.activeMatchOrdinal,
      });
    }
  });
  main.on('closed', () => { main = null; });
}

function createSpotlight() {
  spot = new BrowserWindow({
    width: 680, height: 460, show: false, frame: false, resizable: false,
    movable: false, skipTaskbar: true, alwaysOnTop: true, transparent: false,
    backgroundMaterial: 'acrylic', // real desktop blur on Windows 11
    backgroundColor: '#00000000',
    roundedCorners: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  spot.loadFile(path.join(__dirname, 'src', 'spotlight.html'));
  spot.on('blur', () => hideSpotlight());
}

function showSpotlight() {
  if (!spot) createSpotlight();
  const d = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const { x, y, width, height } = d.workArea;
  const [w, h] = spot.getSize();
  spot.setPosition(Math.round(x + (width - w) / 2), Math.round(y + height * 0.2 - 0));
  spot.show();
  spot.focus();
  spot.webContents.send('spotlight:reset');
}

function hideSpotlight() {
  if (spot && spot.isVisible()) spot.hide();
}

function toggleSpotlight() {
  if (spot && spot.isVisible()) hideSpotlight(); else showSpotlight();
}

function revealMain() {
  if (!main) createMain();
  if (main.isMinimized()) main.restore();
  main.show();
  main.focus();
}

function registerGlobalShortcut() {
  const registered = globalShortcut.register(DEFAULT_SHORTCUT, toggleSpotlight);
  if (!registered) {
    console.error(`Could not register global shortcut: ${DEFAULT_SHORTCUT}`);
    main?.webContents.once('did-finish-load', () => {
      main?.webContents.send('shortcut-unavailable', DEFAULT_SHORTCUT);
    });
    return;
  }
  registeredGlobalShortcut = DEFAULT_SHORTCUT;
}

function electronAccelerator(shortcut) {
  if (typeof shortcut !== 'string' || shortcut.length > 40) return null;
  const converted = shortcut.replaceAll('Ctrl', 'CommandOrControl');
  return /^(?:CommandOrControl|Alt|Shift)(?:\+(?:CommandOrControl|Alt|Shift))*\+(?:F(?:[1-9]|1[0-2])|[A-Z0-9.,/;=\\-]|Tab|Space|Left|Right|Up|Down)$/i.test(converted)
    ? converted
    : null;
}

function updateGlobalShortcut(shortcut) {
  const accelerator = electronAccelerator(shortcut);
  if (!accelerator) return false;
  if (accelerator === registeredGlobalShortcut) return true;
  try {
    if (!globalShortcut.register(accelerator, toggleSpotlight)) return false;
    if (registeredGlobalShortcut) globalShortcut.unregister(registeredGlobalShortcut);
    registeredGlobalShortcut = accelerator;
    return true;
  } catch (error) {
    console.error(`Could not register global shortcut: ${accelerator}`, error);
    return false;
  }
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  registerProtocolHandler();
  app.on('second-instance', (_event, commandLine) => {
    if (!openProtocolUrlFromArgs(commandLine)) revealMain();
  });
  app.on('open-url', (event, url) => {
    event.preventDefault();
    openProtocolUrl(url);
  });
  app.whenReady().then(() => {
    createMain();
    createSpotlight();
    registerGlobalShortcut();
    openProtocolUrlFromArgs(process.argv);
  });
}

ipcMain.on('spotlight:toggle', (event) => {
  if ((main && event.sender === main.webContents) || (spot && event.sender === spot.webContents)) {
    toggleSpotlight();
  }
});
ipcMain.on('spotlight:hide', (event) => {
  if (spot && event.sender === spot.webContents) hideSpotlight();
});
ipcMain.on('spotlight:open', (event, payload) => {
  const request = normalizeArticleRequest(payload);
  if (!spot || event.sender !== spot.webContents || !request || !main) return;
  hideSpotlight();
  revealMain();
  main.webContents.send('open-article', request);
});
ipcMain.on('open-external', (event, url) => {
  if ((!main || event.sender !== main.webContents) && (!spot || event.sender !== spot.webContents)) return;
  if (isHttpUrl(url)) shell.openExternal(url).catch((error) => {
    console.error('Could not open external URL:', error);
  });
});
ipcMain.on('find:start', (event, payload) => {
  if (!main || event.sender !== main.webContents || !isFindRequest(payload)) return;
  if (payload.text) {
    const nativeRequestId = main.webContents.findInPage(payload.text, {
      forward: payload.forward,
      findNext: payload.findNext,
    });
    findRequests.set(nativeRequestId, payload.requestId);
  }
  else {
    findRequests.clear();
    main.webContents.stopFindInPage('clearSelection');
  }
});
ipcMain.on('find:stop', (event) => {
  if (main && event.sender === main.webContents) {
    findRequests.clear();
    main.webContents.stopFindInPage('clearSelection');
  }
});
ipcMain.handle('clipboard:write', (event, text) => {
  if (!main || event.sender !== main.webContents || typeof text !== 'string' || text.length > 100000) {
    return false;
  }
  clipboard.writeText(text);
  return true;
});
ipcMain.handle('image:download', (event, url) => {
  if (!main || event.sender !== main.webContents || !isImageDownloadUrl(url)) return false;
  main.webContents.downloadURL(url);
  return true;
});
ipcMain.handle('shortcut:set-global', (event, shortcut) => {
  if (!main || event.sender !== main.webContents) return false;
  return updateGlobalShortcut(shortcut);
});
ipcMain.on('overlay-colors', (event, payload) => {
  if (main && event.sender === main.webContents && isOverlayRequest(payload) && process.platform === 'win32') {
    main.setTitleBarOverlay({
      color: payload.color,
      symbolColor: payload.symbolColor,
      height: 40,
    });
  }
});
ipcMain.on('taskbar-icon', (event, icon) => {
  if (main && event.sender === main.webContents && isTaskbarIcon(icon)) {
    const filename = icon === 'white' ? 'icon-white.png' : 'icon.png';
    main.setIcon(path.join(__dirname, 'build', filename));
  }
});

app.on('will-quit', () => globalShortcut.unregisterAll());
app.on('window-all-closed', () => app.quit());
