const { contextBridge } = require('electron')

// Lets the web app detect that it runs inside the packaged desktop app,
// e.g. to show "Installed" instead of the browser install button in Settings.
contextBridge.exposeInMainWorld('focusflowDesktop', {
  isDesktop: true,
})
