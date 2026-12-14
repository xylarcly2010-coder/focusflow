// Centralized PWA install state.
// The `beforeinstallprompt` event fires only once per page load, so it must be
// captured as early as possible (main.jsx) and shared by every Install button.

let deferredPrompt = null
let installed = false

const promptListeners = new Set()
const installedListeners = new Set()

export function isStandalone() {
  if (typeof window === 'undefined') return false
  // Packaged desktop app (Electron) exposes this via its preload script.
  if (window.focusflowDesktop?.isDesktop) return true
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.navigator.standalone === true
  )
}

export function isInstalled() {
  return installed || isStandalone()
}

export function getDeferredPrompt() {
  return deferredPrompt
}

export function initPwaInstall() {
  if (typeof window === 'undefined') return
  if (isStandalone()) installed = true

  window.addEventListener('beforeinstallprompt', (event) => {
    // Keep Chrome's mini-infobar from showing; we use our own button.
    event.preventDefault()
    deferredPrompt = event
    promptListeners.forEach((listener) => listener(event))
  })

  window.addEventListener('appinstalled', () => {
    installed = true
    deferredPrompt = null
    installedListeners.forEach((listener) => listener())
  })
}

/** Subscribe to the moment the browser announces installability. */
export function onPromptAvailable(listener) {
  promptListeners.add(listener)
  if (deferredPrompt) listener(deferredPrompt)
  return () => promptListeners.delete(listener)
}

/** Subscribe to successful installs. */
export function onInstalled(listener) {
  installedListeners.add(listener)
  return () => installedListeners.delete(listener)
}

/**
 * Fire the browser's native install prompt.
 * Returns 'accepted' | 'dismissed' | 'unavailable'.
 * A native prompt always requires a user gesture (button click).
 */
export async function promptInstall() {
  if (isInstalled()) return 'accepted'
  if (!deferredPrompt) return 'unavailable'

  const event = deferredPrompt
  deferredPrompt = null

  try {
    event.prompt()
    const choice = await event.userChoice
    return choice?.outcome ?? 'dismissed'
  } catch {
    return 'unavailable'
  }
}
