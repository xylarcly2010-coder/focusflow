const { contextBridge, ipcRenderer } = require('electron')

// Lets the web app detect that it runs inside the packaged desktop app,
// e.g. to show "Installed" instead of the browser install button in Settings.
contextBridge.exposeInMainWorld('focusflowDesktop', {
  isDesktop: true,
  version: ipcRenderer.invoke('get-app-version'),
  updates: {
    // -> { ok, version?, hasUpdate?, error? }
    check: () => ipcRenderer.invoke('check-for-update'),
    // -> { ok, error? }
    download: () => ipcRenderer.invoke('download-update'),
    // Quits the app and installs the downloaded update.
    install: () => ipcRenderer.invoke('install-update'),
    // AutoUpdater events, forwarded from main. Each returns an unsubscribe fn.
    onAvailable: (cb) => {
      const l = (_e, info) => cb(info)
      ipcRenderer.on('updater:update-available', l)
      return () => ipcRenderer.removeListener('updater:update-available', l)
    },
    onNotAvailable: (cb) => {
      const l = (_e) => cb()
      ipcRenderer.on('updater:update-not-available', l)
      return () => ipcRenderer.removeListener('updater:update-not-available', l)
    },
    onProgress: (cb) => {
      const l = (_e, p) => cb(p)
      ipcRenderer.on('updater:download-progress', l)
      return () => ipcRenderer.removeListener('updater:download-progress', l)
    },
    onDownloaded: (cb) => {
      const l = (_e, info) => cb(info)
      ipcRenderer.on('updater:update-downloaded', l)
      return () => ipcRenderer.removeListener('updater:update-downloaded', l)
    },
    onError: (cb) => {
      const l = (_e, e) => cb(e)
      ipcRenderer.on('updater:error', l)
      return () => ipcRenderer.removeListener('updater:error', l)
    },
  },
})
