const { contextBridge, ipcRenderer } = require('electron');

let findRequestId = 0;

contextBridge.exposeInMainWorld('api', {
  toggleSpotlight: () => ipcRenderer.send('spotlight:toggle'),
  hideSpotlight: () => ipcRenderer.send('spotlight:hide'),
  openFromSpotlight: (title, newTab) => {
    if (typeof title === 'string' && title.length <= 512) {
      ipcRenderer.send('spotlight:open', { title, newTab: newTab === true });
    }
  },
  openExternal: (url) => ipcRenderer.send('open-external', url),
  downloadImage: (url) => ipcRenderer.invoke('image:download', url),
  startFind: (text, options) => {
    const requestId = ++findRequestId;
    ipcRenderer.send('find:start', { text, ...options, requestId });
    return requestId;
  },
  stopFind: () => ipcRenderer.send('find:stop'),
  setOverlay: (color, symbolColor) => ipcRenderer.send('overlay-colors', { color, symbolColor }),
  setTaskbarIcon: (icon) => ipcRenderer.send('taskbar-icon', icon),
  setGlobalShortcut: (shortcut) => ipcRenderer.invoke('shortcut:set-global', shortcut),
  copyText: (text) => ipcRenderer.invoke('clipboard:write', text),
  onOpenArticle: (cb) => ipcRenderer.on('open-article', (_e, p) => cb(p)),
  onSpotlightReset: (cb) => ipcRenderer.on('spotlight:reset', () => cb()),
  onFindResult: (cb) => ipcRenderer.on('find:result', (_e, result) => cb(result)),
  onShortcutUnavailable: (cb) => ipcRenderer.on('shortcut-unavailable', (_e, shortcut) => cb(shortcut)),
});
