import React, { useState, useEffect, useRef } from 'react'
import { Home, Calendar, Settings, User, Bell, Wrench, LogOut, Moon, Sun, Palette, Shield, HelpCircle } from 'lucide-react'
import Timer from './components/Timer'
import Tasks from './components/Tasks'
import CalendarView from './components/CalendarView'
import SettingsPanel from './components/SettingsPanel'
import Auth from './components/Auth'
import AdminConsole from './components/AdminConsole'
import UserDropdownMenu from './components/UserDropdownMenu'
import InstallButton from './components/InstallButton'
import './App.css'

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:3001/api'

export default function App() {
  const [view, setView] = useState('focus')
  const [theme, setTheme] = useState(() => localStorage.getItem('theme') || 'default')
  const [darkMode, setDarkMode] = useState(() => {
    const stored = localStorage.getItem('darkMode')
    return stored !== null ? JSON.parse(stored) : true
  })
  const [isAuth, setIsAuth] = useState(false)
  const [user, setUser] = useState(null)
  const [isAdmin, setIsAdmin] = useState(() => JSON.parse(localStorage.getItem('adminMode') || 'false'))
  const [siteConfig, setSiteConfig] = useState({
    announcement: '',
    maintenanceMode: false,
    isDark: true
  })
  const [showAnnouncement, setShowAnnouncement] = useState(true)
  const [showProfileMenu, setShowProfileMenu] = useState(false)

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode)
    localStorage.setItem('darkMode', JSON.stringify(darkMode))
  }, [darkMode])

  useEffect(() => {
    localStorage.setItem('theme', theme)
  }, [theme])

  // Fetch site config from API
  useEffect(() => {
    const fetchConfig = async () => {
      try {
        const res = await fetch(`${API_BASE}/config`)
        if (res.ok) {
          const config = await res.json()
          setSiteConfig(config)
          // Apply server-side dark mode default if no local preference
          if (localStorage.getItem('darkMode') === null) {
            setDarkMode(config.isDark)
          }
        }
      } catch (err) {
        console.log('API not available, using local config')
      }
    }
    fetchConfig()
    
    // Poll for config changes every 5 seconds
    const interval = setInterval(fetchConfig, 5000)
    return () => clearInterval(interval)
  }, [])

  // Sync user with API
  useEffect(() => {
    if (user) {
      // Check if user exists on server, create if not
      fetch(`${API_BASE}/users`)
        .then(res => res.json())
        .then(users => {
          if (!users.find(u => u.email === user.email)) {
            fetch(`${API_BASE}/users`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ name: user.name, email: user.email })
            })
          }
        })
        .catch(() => {}) // Silently fail if API down
    }
  }, [user])

  const handleAuth = (userData) => {
    setUser(userData)
    setIsAuth(true)
    setView('focus')
    // Show announcement on login
    if (siteConfig.announcement) setShowAnnouncement(true)
  }

  const handleLogout = () => {
    setUser(null)
    setIsAuth(false)
    setView('focus')
    setShowProfileMenu(false)
    localStorage.removeItem('focus_user')
  }

  const handleAdminToggle = (isAdmin) => {
    setIsAdmin(isAdmin)
    localStorage.setItem('adminMode', JSON.stringify(isAdmin))
  }

  useEffect(() => {
    const stored = localStorage.getItem('focus_user')
    if (stored) {
      setUser(JSON.parse(stored))
      setIsAuth(true)
    }
  }, [])

  // PWA launch shortcuts: ?shortcut=timer|calendar|settings
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const shortcut = params.get('shortcut')
    if (shortcut === 'calendar') setView('calendar')
    else if (shortcut === 'settings') setView('settings')
  }, [])

  // Check maintenance mode
  if (siteConfig.maintenanceMode && !isAdmin) {
    return (
      <div className="w-full h-screen flex items-center justify-center bg-theme-default px-4">
        <div className="glass-card max-w-md text-center p-12">
          <Wrench size={64} className="mx-auto mb-6 text-amber-400" />
          <h2 className="text-2xl font-bold mb-4">Maintenance Mode</h2>
          <p className="text-white/70">The site is currently undergoing maintenance. Please check back later.</p>
        </div>
      </div>
    )
  }

  const navClasses = (viewName) => 
    `nav-btn ${view === viewName ? 'nav-btn-active' : ''}`

  const themes = [
    { id: 'default', name: 'Default', colors: 'from-indigo-500 to-purple-600' },
    { id: 'ocean', name: 'Ocean', colors: 'from-blue-500 to-cyan-500' },
    { id: 'forest', name: 'Forest', colors: 'from-emerald-500 to-teal-500' },
    { id: 'green', name: 'Green', colors: 'from-[#48654e] to-[#48654e]', lightColors: 'from-[#c1ceb3] to-[#c1ceb3]' },
    { id: 'green-1', name: 'Green 1', colors: 'from-[#253528] to-[#253528]', lightColors: 'from-[#d4e6d4] to-[#c8dbc8]' },
    { id: 'green-2', name: 'Green 2', colors: 'from-[#2a3a2c] to-[#2a3a2c]', lightColors: 'from-[#cce0cc] to-[#bddabd]' },
    { id: 'green-3', name: 'Green 3', colors: 'from-[#2d422e] to-[#2d422e]', lightColors: 'from-[#8ba889] to-[#8ba889]' },
    { id: 'green-4', name: 'Green 4', colors: 'from-[#15370d] to-[#15370d]', lightColors: 'from-[#253528] to-[#253528]' },
    { id: 'green-5', name: 'Green 5', colors: 'from-[#0a1f07] to-[#0a1f07]', lightColors: 'from-[#15370d] to-[#15370d]' },
    { id: 'sunset', name: 'Sunset', colors: 'from-orange-500 to-red-500' },
    { id: 'rose', name: 'Rose', colors: 'from-rose-500 to-pink-500' },
    { id: 'violet', name: 'Violet', colors: 'from-violet-500 to-fuchsia-500' },
    { id: 'amber', name: 'Amber', colors: 'from-amber-500 to-orange-500' },
    { id: 'slate', name: 'Slate', colors: 'from-slate-500 to-zinc-500' },
  ]

  return (
    <div className={`w-full h-screen flex flex-col relative overflow-hidden bg-theme-${theme}`}>
      
      {/* Admin Console overlay */}
      {isAdmin && (
        <AdminConsole onClose={() => setIsAdmin(false)} />
      )}

      {/* Site Announcement Banner */}
      {siteConfig.announcement && showAnnouncement && (
        <div className="bg-indigo-500/90 text-white py-2 px-4 text-center text-sm font-medium animate-slide-down z-40">
          <span className="flex items-center justify-center gap-2">
            <Bell size={14} />
            {siteConfig.announcement}
            <button onClick={() => setShowAnnouncement(false)} className="ml-4 opacity-70 hover:opacity-100">✕</button>
          </span>
        </div>
      )}

      {/* Profile Trigger Button */}
      {isAuth && (
        <button
          onClick={() => setShowProfileMenu(!showProfileMenu)}
          className="fixed top-4 right-4 z-40 flex items-center gap-2 group bg-white/10 dark:bg-slate-900/50 backdrop-blur-lg rounded-full px-4 py-2 shadow-lg border border-white/20 dark:border-slate-700/50 hover:bg-white/20 dark:hover:bg-slate-800/50 transition-all"
          aria-label="User menu"
          aria-expanded={showProfileMenu}
        >
          <div className="w-8 h-8 rounded-full bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center">
            <User size={16} className="text-white" />
          </div>
          <span className="text-sm font-medium text-white/90 hidden sm:block">
            {user?.name || 'User'}
          </span>
          <svg className={`w-4 h-4 text-white/60 transition-transform ${showProfileMenu ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
          </svg>
        </button>
      )}

      {/* Auth overlay when not logged in */}
      {view === 'focus' && !isAuth && (
        <Auth onAuth={handleAuth} onThemeChange={setTheme} darkMode={darkMode} />
      )}

      {/* Main content */}
      {view === 'focus' && isAuth && (
        <>
          <Timer />
          <Tasks />
        </>
      )}
      
      {view === 'calendar' && <CalendarView />}
      {view === 'settings' && (
        <SettingsPanel 
          onThemeChange={setTheme} 
          onDarkToggle={(val) => setDarkMode(val)}
          darkMode={darkMode}
        />
      )}

      {/* User Profile Dropdown */}
      {isAuth && (
        <UserDropdownMenu
          user={user}
          isOpen={showProfileMenu}
          onClose={() => setShowProfileMenu(false)}
          onSettings={() => { setView('settings'); setShowProfileMenu(false); }}
          onHelp={() => { setView('focus'); setShowProfileMenu(false); }}
          onReport={() => { setShowProfileMenu(false); }}
          onDisplay={() => { setView('settings'); setShowProfileMenu(false); }}
          onLogout={() => { handleLogout(); setShowProfileMenu(false); }}
        />
      )}

      {/* Floating install button – visible on every view, including the login screen */}
      <InstallButton variant="floating" />

      {/* Navigation */}
      <nav className="fixed bottom-4 left-1/2 -translate-x-1/2 flex gap-2 z-50">
        <button 
          onClick={() => setView('focus')} 
          className={navClasses('focus')}
        >
          <Home size={20} />
        </button>
        <button 
          onClick={() => setView('calendar')} 
          className={navClasses('calendar')}
        >
          <Calendar size={20} />
        </button>
        <button 
          onClick={() => setView('settings')} 
          className={navClasses('settings')}
        >
          <Settings size={20} />
        </button>
      </nav>
    </div>
  )
}