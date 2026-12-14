const { app, BrowserWindow, shell, ipcMain, autoUpdater } = require('electron')
const path = require('path')

const APP_DIR = path.join(__dirname, 'app')

// Stable AppUserModelID so Windows groups the taskbar icon correctly.
app.setAppUserModelId('dev.xylar.focusflow')

// Automatic updates — checks GitHub Releases on every launch, downloads in the
// background, and installs the new version when the user quits the app.
// "publish" in package.json points electron-updater at the GitHub release.
autoUpdater.autoDownload = true
autoUpdater.autoInstallOnAppQuit = true

let mainWindow = null

// IPC handlers so the Settings "Check for updates" button can drive updates.
ipcMain.handle('check-for-update', async () => {
  try {
    const result = await autoUpdater.checkForUpdates()
    const version = result?.updateInfo?.version
    return { ok: true, version, hasUpdate: !!version && version !== app.getVersion() }
  } catch (err) {
    return { ok: false, error: err.message }
  }
})

ipcMain.handle('download-update', async () => {
  try {
    await autoUpdater.downloadUpdate()
    return { ok: true }
  } catch (err) {
    return { ok: false, error: err.message }
  }
})

ipcMain.handle('install-update', async () => {
  try {
    autoUpdater.quitAndInstall()
    return { ok: true }
  } catch (err) {
    return { ok: false, error: err.message }
  }
})

ipcMain.handle('get-app-version', () => app.getVersion())

// Forward updater events to the renderer so the UI can show a toast.
function forward(channel, log, toPayload = (info) => info) {
  autoUpdater.on(channel, (info) => {
    if (log) console.log(`[update] ${typeof log === 'function' ? log(info) : log}`)
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send(`updater:${channel}`, toPayload(info))
    }
  })
}

forward('update-available', 'update available', (i) => ({ version: i?.version }))
forward('update-not-available', 'already up to date')
forward('download-progress', (p) => `downloading ${p && p.percent ? p.percent.toFixed(0) : ''}%`, (p) => ({ percent: p?.percent ?? 0 }))
forward('update-downloaded', 'update downloaded — installs on quit', (i) => ({ version: i?.version }))
forward('error', null, (e) => ({ message: e?.message ?? String(e) }))

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1180,
    height: 780,
    minWidth: 380,
    minHeight: 560,
    backgroundColor: '#1e1b4b',
    autoHideMenuBar: true,
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })

  mainWindow.setMenuBarVisibility(false)
  mainWindow.loadFile(path.join(APP_DIR, 'index.html'))

  // Open external links (landing page, docs, auth providers) in the real browser.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })

  // Navigations away from the bundled app open in the system browser instead.
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('file://')) {
      event.preventDefault()
      if (/^https?:\/\//i.test(url)) shell.openExternal(url)
    }
  })

  mainWindow.on('closed', () => {
    mainWindow = null
  })
}

app.whenReady().then(() => {
  createWindow()

  // Check shortly after launch so startup stays snappy.
  // Skipped in dev (unpackaged app has no app-update.yml).
  if (app.isPackaged) {
    setTimeout(() => {
      autoUpdater.checkForUpdates().catch((err) =>
        console.error('[update] check failed:', err.message)
      )
    }, 5000)
  }
})

app.on('activate', () => {
  // macOS: re-create the window when the dock icon is clicked.
  if (BrowserWindow.getAllWindows().length === 0) createWindow()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
