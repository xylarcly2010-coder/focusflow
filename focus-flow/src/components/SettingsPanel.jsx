import React, { useState, useEffect } from 'react'
import { Monitor, Clock, Check, Palette, Smartphone, Download } from 'lucide-react'
import InstallButton from './InstallButton'
import { MAX_TIMER_MINUTES, readTimerSettings } from '../lib/storage'

// Desktop installer download links (GitHub Releases — permanent URLs).
const WINDOWS_EXE_URL = 'https://github.com/xylarcly2010-coder/focusflow/releases/download/v1.0.0/FocusFlow-Setup-1.0.0.exe'
const RELEASES_PAGE_URL = 'https://github.com/xylarcly2010-coder/focusflow/releases/latest'
// Native installers for every desktop platform, built by GitHub Actions
// (.github/workflows/desktop-release.yml) and attached to the v1.0.0 release.
const MAC_DMG_ARM64_URL = 'https://github.com/xylarcly2010-coder/focusflow/releases/download/v1.0.0/FocusFlow-1.0.0-arm64.dmg'
const MAC_DMG_X64_URL = 'https://github.com/xylarcly2010-coder/focusflow/releases/download/v1.0.0/FocusFlow-1.0.0-x64.dmg'
const LINUX_APPIMAGE_URL = 'https://github.com/xylarcly2010-coder/focusflow/releases/download/v1.0.0/FocusFlow-1.0.0.AppImage'

// Rough platform detection so each visitor sees the right install option.
const platform = (() => {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : ''
  if (/iPhone|iPad|iPod|Android/i.test(ua)) return 'mobile'
  if (/Windows NT/i.test(ua)) return 'windows'
  if (/Mac OS X|Macintosh/i.test(ua)) return 'mac'
  if (/Linux/i.test(ua)) return 'linux'
  return 'other'
})()

const isDesktopApp = typeof window !== 'undefined' && window.focusflowDesktop?.isDesktop

// Theme definitions with gradient backgrounds
const themes = [
  { id: 'default', name: 'Default', gradient: 'from-indigo-500 via-purple-500 to-purple-600', ring: 'ring-indigo-400' },
  { id: 'ocean', name: 'Ocean', gradient: 'from-blue-500 via-sky-500 to-cyan-500', ring: 'ring-blue-400' },
  { id: 'forest', name: 'Forest', gradient: 'from-emerald-500 via-teal-500 to-teal-600', ring: 'ring-emerald-400' },
  { id: 'green', name: 'Green', gradient: 'from-[#48654e] via-[#48654e] to-[#48654e]', lightGradient: 'from-[#c1ceb3] via-[#c1ceb3] to-[#c1ceb3]', ring: 'ring-[#48654e]' },
  { id: 'green-1', name: 'Green 1', gradient: 'from-[#253528] via-[#253528] to-[#253528]', lightGradient: 'from-[#d4e6d4] via-[#c8dbc8] to-[#bcd0bc]', ring: 'ring-[#253528]' },
  { id: 'green-2', name: 'Green 2', gradient: 'from-[#2a3a2c] via-[#2a3a2c] to-[#2a3a2c]', lightGradient: 'from-[#cce0cc] via-[#bddabd] via-[#afd0af]', ring: 'ring-[#2a3a2c]' },
  { id: 'green-3', name: 'Green 3', gradient: 'from-[#2d422e] via-[#2d422e] to-[#2d422e]', lightGradient: 'from-[#8ba889] via-[#8ba889] to-[#8ba889]', ring: 'ring-[#2d422e]' },
  { id: 'green-4', name: 'Green 4', gradient: 'from-[#15370d] via-[#15370d] to-[#15370d]', lightGradient: 'from-[#253528] via-[#253528] to-[#253528]', ring: 'ring-[#15370d]' },
  { id: 'green-5', name: 'Green 5', gradient: 'from-[#0a1f07] via-[#0a1f07] to-[#0a1f07]', lightGradient: 'from-[#15370d] via-[#15370d] to-[#15370d]', ring: 'ring-[#0a1f07]' },
  { id: 'sunset', name: 'Sunset', gradient: 'from-orange-500 via-red-500 to-red-600', ring: 'ring-orange-400' },
  { id: 'rose', name: 'Rose', gradient: 'from-rose-500 via-pink-500 to-pink-600', ring: 'ring-rose-400' },
  { id: 'violet', name: 'Violet', gradient: 'from-violet-500 via-fuchsia-500 to-fuchsia-600', ring: 'ring-violet-400' },
  { id: 'amber', name: 'Amber', gradient: 'from-amber-500 via-orange-500 to-orange-600', ring: 'ring-amber-400' },
  { id: 'slate', name: 'Slate', gradient: 'from-slate-500 via-zinc-500 to-zinc-700', ring: 'ring-slate-400' },
]

export default function SettingsPanel({ onThemeChange, onDarkToggle, darkMode }) {
  const [settings, setSettings] = useState(readTimerSettings)
  const [currentTheme, setCurrentTheme] = useState(() => localStorage.getItem('theme') || 'default')
  const isDark = darkMode ?? false

  useEffect(() => {
    if (onThemeChange) {
      onThemeChange(currentTheme)
    }
  }, [currentTheme, onThemeChange])

  const handleTimerChange = (mode, val) => {
    const parsed = Math.round(Number(val))
    const minutes =
      Number.isFinite(parsed) && parsed >= 1 ? Math.min(parsed, MAX_TIMER_MINUTES) : 1
    const newSettings = { ...settings, [mode]: minutes }
    setSettings(newSettings)
    localStorage.setItem('timerSettings', JSON.stringify(newSettings))
    // Let the running timer pick up the new duration.
    window.dispatchEvent(new Event('timerSettingsUpdated'))
  }

  const handleThemeSelect = (themeId) => {
    setCurrentTheme(themeId)
    localStorage.setItem('theme', themeId)
    onThemeChange?.(themeId)
  }

  return (
    <div className="flex-1 flex flex-col items-center justify-center p-4 overflow-y-auto">
      <div className="glass-card max-w-xl w-full">
        <div className="flex items-center gap-2 mb-8">
          <Palette size={24} className="text-indigo-400" />
          <h2 className="text-2xl font-bold">Settings</h2>
        </div>
        
        <div className="space-y-8 pb-8">
          <section>
            <h3 className="text-sm font-bold uppercase opacity-40 tracking-wider mb-4 flex items-center gap-2">
              <Clock size={16} /> Timer Durations (minutes, up to 1440 = 24h)
            </h3>
            <div className="grid grid-cols-3 gap-4">
              {Object.entries(settings).map(([mode, val]) => (
                <div key={mode}>
                  <label className="text-xs opacity-60 block mb-1">{mode}</label>
                  <input 
                    type="number" 
                    value={val}
                    min="1"
                    max={MAX_TIMER_MINUTES}
                    step="1"
                    onChange={e => handleTimerChange(mode, e.target.value)}
                    className="w-full glass bg-white/10 p-2 rounded-lg text-center focus:border-accent-500/50 outline-none"
                  />
                </div>
              ))}
            </div>
          </section>

          <section>
            <h3 className="text-sm font-bold uppercase opacity-40 tracking-wider mb-4 flex items-center gap-2">
              <Monitor size={16} /> Appearance
            </h3>
            <div className="flex items-center justify-between glass p-4 rounded-xl mb-6">
              <span className="text-sm">Dark Mode</span>
              <button 
                onClick={() => {
                  const newState = !isDark
                  onDarkToggle(newState)
                }}
                className={`w-12 h-6 rounded-full p-1 transition-colors ${isDark ? 'bg-accent-500' : 'bg-white/20'}`}
              >
                <div className={`w-4 h-4 bg-white rounded-full transition-transform ${isDark ? 'translate-x-6' : 'translate-x-0'}`}></div>
              </button>
            </div>

            {/* Theme Selection Grid - Visual cards like the screenshot */}
            <div className="space-y-4">
              <p className="text-xs opacity-60 uppercase tracking-wider">Color Theme</p>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {themes.map((theme) => (
                  <button
                    key={theme.id}
                    onClick={() => handleThemeSelect(theme.id)}
                    className={`relative group aspect-[5/4] rounded-2xl overflow-hidden transition-all duration-300 shadow-lg bg-gradient-to-br ${!darkMode && theme.lightGradient ? theme.lightGradient : theme.gradient} ${
                      currentTheme === theme.id 
                        ? 'ring-4 ring-offset-2 ring-offset-slate-950 shadow-2xl' 
                        : 'opacity-90 hover:opacity-100 hover:shadow-xl'
                    } ${theme.ring}`}
                    title={theme.name}
                  >
                    {/* Subtle inner glow for depth */}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/10 via-transparent to-white/5" />
                    
                    {/* Theme name overlay at bottom */}
                    <div className="absolute bottom-0 left-0 right-0 p-4 bg-gradient-to-t from-black/70 via-black/30 to-transparent">
                      <span className="text-sm font-bold text-white drop-shadow-lg truncate block">{theme.name}</span>
                    </div>
                    
                    {/* Checkmark when selected - top right */}
                    {currentTheme === theme.id && (
                      <div className="absolute top-3 right-3 w-7 h-7 rounded-full bg-white/95 backdrop-blur-sm flex items-center justify-center shadow-lg ring-2 ring-white/50">
                        <Check size={14} className="text-indigo-600 drop-shadow-sm" />
                      </div>
                    )}
                    
                    {/* Shine effect on hover */}
                    <div className="absolute inset-0 bg-gradient-to-br from-white/30 via-transparent to-white/10 opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
                    
                    {/* Subtle border highlight on selected */}
                    {currentTheme === theme.id && (
                      <div className="absolute inset-0 border-2 border-white/30 rounded-2xl pointer-events-none" />
                    )}
                  </button>
                ))}
              </div>
              
              {/* Current theme preview */}
              <div className="glass rounded-xl p-4 border border-white/10">
                <div className="flex items-center gap-3">
                  <div className={`w-10 h-10 rounded-xl bg-gradient-to-br ${(!darkMode && themes.find(t => t.id === currentTheme)?.lightGradient) ? themes.find(t => t.id === currentTheme)?.lightGradient : (themes.find(t => t.id === currentTheme)?.gradient || themes[0].gradient)} shadow-lg`} />
                  <div>
                    <p className="text-sm font-semibold text-white">Current Theme</p>
                    <p className="text-xs text-white/60 capitalize">
                      {themes.find(t => t.id === currentTheme)?.name || 'Default'} 
                      <span className="text-white/40">•</span> 
                      {isDark ? 'Dark Mode' : 'Light Mode'}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </section>

          <section className="pt-6 border-t border-white/10">
            <h3 className="text-sm font-bold uppercase opacity-40 tracking-wider mb-4 flex items-center gap-2">
              <Smartphone size={16} /> App
            </h3>
            {isDesktopApp ? (
              <div className="glass p-4 rounded-xl flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-semibold">Focus Flow for {platform === 'mac' ? 'macOS' : platform === 'linux' ? 'Linux' : 'Windows'}</p>
                  <p className="text-xs text-white/60 mt-0.5">You are running the desktop app (v1.0.0).</p>
                </div>
                <a
                  href={RELEASES_PAGE_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-2 px-4 sm:px-5 py-3 rounded-full font-semibold text-white text-sm bg-white/10 border border-white/15 hover:bg-white/15 transition-all duration-300 whitespace-nowrap"
                >
                  <Download size={16} />
                  <span>Check for updates</span>
                </a>
              </div>
            ) : (
              <>
                {platform === 'windows' && (
                  <div className="glass p-4 rounded-xl mb-3">
                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <p className="text-sm font-semibold">Focus Flow for Windows</p>
                        <p className="text-xs text-white/60 mt-0.5">v1.0.0 · 78 MB · Windows 10/11 (64-bit)</p>
                      </div>
                      <a
                        href={WINDOWS_EXE_URL}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center gap-2 px-4 sm:px-5 py-3 rounded-full font-semibold text-white text-sm bg-gradient-to-r from-indigo-500 to-purple-600 hover:from-indigo-600 hover:to-purple-700 shadow-lg shadow-indigo-500/30 backdrop-blur-md border border-white/20 transition-all duration-300 hover:scale-105 active:scale-95 whitespace-nowrap"
                      >
                        <Download size={16} />
                        <span>Download</span>
                      </a>
                    </div>
                    <p className="text-[11px] text-white/40 mt-2.5">
                      One-click installer — adds desktop &amp; Start Menu shortcuts. Works fully offline. The installer is
                      unsigned, so SmartScreen may ask you to confirm the first run.
                    </p>
                  </div>
                )}

                {platform === 'mac' && (
                  <div className="glass p-4 rounded-xl mb-3">
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <p className="text-sm font-semibold">Focus Flow for macOS</p>
                        <p className="text-xs text-white/60 mt-0.5">v1.0.0 · Apple Silicon &amp; Intel · 96 MB</p>
                      </div>
                      <div className="flex flex-col gap-2 shrink-0">
                        <a
                          href={MAC_DMG_ARM64_URL}
                          target="_blank"
                          rel="noreferrer"
                          className="flex items-center justify-center gap-2 px-4 sm:px-5 py-2.5 rounded-full font-semibold text-white text-xs bg-gradient-to-r from-indigo-500 to-purple-600 hover:from-indigo-600 hover:to-purple-700 shadow-lg shadow-indigo-500/30 backdrop-blur-md border border-white/20 transition-all duration-300 hover:scale-105 active:scale-95 whitespace-nowrap"
                        >
                          <Download size={14} />
                          <span>Apple Silicon</span>
                        </a>
                        <a
                          href={MAC_DMG_X64_URL}
                          target="_blank"
                          rel="noreferrer"
                          className="flex items-center justify-center gap-2 px-4 sm:px-5 py-2.5 rounded-full font-semibold text-white text-xs bg-white/10 border border-white/15 hover:bg-white/15 transition-all duration-300 whitespace-nowrap"
                        >
                          <Download size={14} />
                          <span>Intel Mac</span>
                        </a>
                      </div>
                    </div>
                    <p className="text-[11px] text-white/40 mt-2.5">
                      Open the .dmg and drag Focus Flow to Applications. The app is unsigned — the first time you open
                      it, right-click it and choose <span className="text-white/60">Open</span>.
                    </p>
                  </div>
                )}

                {platform === 'linux' && LINUX_APPIMAGE_URL && (
                  <div className="glass p-4 rounded-xl mb-3">
                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <p className="text-sm font-semibold">Focus Flow for Linux</p>
                        <p className="text-xs text-white/60 mt-0.5">v1.0.0 · AppImage · 64-bit</p>
                      </div>
                      <a
                        href={LINUX_APPIMAGE_URL}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center gap-2 px-4 sm:px-5 py-3 rounded-full font-semibold text-white text-sm bg-gradient-to-r from-indigo-500 to-purple-600 hover:from-indigo-600 hover:to-purple-700 shadow-lg shadow-indigo-500/30 backdrop-blur-md border border-white/20 transition-all duration-300 hover:scale-105 active:scale-95 whitespace-nowrap"
                      >
                        <Download size={16} />
                        <span>Download</span>
                      </a>
                    </div>
                    <p className="text-[11px] text-white/40 mt-2.5">
                      Make it executable (<code className="text-white/60">chmod +x</code>) and run — no installation needed.
                    </p>
                  </div>
                )}

                <div className="glass p-4 rounded-xl flex items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-semibold">
                      {platform === 'mobile' ? 'Add to Home Screen' : 'Install as web app'}
                    </p>
                    <p className="text-xs text-white/60 mt-0.5">
                      {platform === 'mobile'
                        ? 'One tap from your browser — offline-ready on every phone.'
                        : platform === 'windows'
                          ? 'Or install the web app — same Focus Flow, right in your browser.'
                          : 'Install as a web app — works on macOS, Linux, Android and iOS.'}
                    </p>
                  </div>
                  <InstallButton variant="inline" />
                </div>

                {platform === 'other' && (
                  <p className="text-xs text-white/50 mt-3 leading-relaxed">
                    On another desktop OS?{' '}
                    <a
                      href={RELEASES_PAGE_URL}
                      target="_blank"
                      rel="noreferrer"
                      className="underline hover:text-white/80"
                    >
                      Browse installers for Windows, macOS and Linux
                    </a>
                  </p>
                )}
              </>
            )}
          </section>

          <section className="pt-4 border-t border-white/10 text-center">
            <p className="text-xs opacity-40 italic block">Focus Flow v1.0.0 — Your minimalist companion</p>
          </section>
        </div>
      </div>
    </div>
  )
}