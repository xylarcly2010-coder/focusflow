// Small, crash-safe helpers around browser storage.
// A single corrupt localStorage value must never blank the whole app.

export function readJSON(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key)
    if (raw === null) return fallback
    const parsed = JSON.parse(raw)
    return parsed ?? fallback
  } catch {
    return fallback
  }
}

export function writeJSON(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}

export function readSessionFlag(key) {
  try {
    return window.sessionStorage.getItem(key) === '1'
  } catch {
    return false
  }
}

export function writeSessionFlag(key, value) {
  try {
    window.sessionStorage.setItem(key, value ? '1' : '0')
  } catch {
    // sessionStorage can be unavailable in private mode
  }
}

/** Local (not UTC) calendar key, so focus time lands on the day the user sees. */
export function localDateKey(date = new Date()) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function getSessionUser() {
  return readJSON('focus_user', null)
}

/** Longest allowed session: 24 hours. */
export const MAX_TIMER_MINUTES = 24 * 60

export const DEFAULT_TIMER_SETTINGS = {
  Focus: MAX_TIMER_MINUTES,
  'Short Break': 5,
  'Long Break': 15,
}

/** Bumped when stored durations must be replaced by the new defaults. */
const TIMER_SETTINGS_VERSION = 2

/** Reads timer durations, ignoring missing / corrupt / out-of-range values. */
export function readTimerSettings() {
  const stored = readJSON('timerSettings', null)
  const settings = { ...DEFAULT_TIMER_SETTINGS }

  // One-time upgrade: earlier versions shipped short defaults, so adopt the
  // 24-hour focus default once instead of keeping a stale stored value.
  if (readJSON('timerSettingsVersion', 1) < TIMER_SETTINGS_VERSION) {
    writeJSON('timerSettings', { ...DEFAULT_TIMER_SETTINGS })
    writeJSON('timerSettingsVersion', TIMER_SETTINGS_VERSION)
    return { ...DEFAULT_TIMER_SETTINGS }
  }

  if (stored && typeof stored === 'object') {
    Object.keys(DEFAULT_TIMER_SETTINGS).forEach((key) => {
      const value = Math.round(Number(stored[key]))
      if (Number.isFinite(value) && value >= 1) {
        settings[key] = Math.min(value, MAX_TIMER_MINUTES)
      }
    })
  }

  return settings
}

export function minutesToSeconds(minutes) {
  const value = Math.round(Number(minutes))
  if (!Number.isFinite(value) || value < 1) return 60
  return Math.min(value, MAX_TIMER_MINUTES) * 60
}

/** Timer text: M:SS below an hour, H:MM:SS at an hour or more. */
export function formatTimerText(seconds) {
  const total = Math.max(0, Math.round(Number(seconds) || 0))
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const secs = total % 60
  const pad = (n) => String(n).padStart(2, '0')
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(secs)}` : `${minutes}:${pad(secs)}`
}

export function asArray(value) {
  return Array.isArray(value) ? value : []
}
