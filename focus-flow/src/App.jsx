import React, { useState, useEffect } from 'react'
import { Home, Calendar, Settings, User, Bell, Wrench } from 'lucide-react'
import Timer from './components/Timer'
import Tasks from './components/Tasks'
import CalendarView from './components/CalendarView'
import SettingsPanel from './components/SettingsPanel'
import Auth from './components/Auth'
import AdminConsole from './components/AdminConsole'
import UserDropdownMenu from './components/UserDropdownMenu'
import InstallButton from './components/InstallButton'
import HelpModal from './components/HelpModal'
import ReportModal from './components/ReportModal'
import DisplayModal from './components/DisplayModal'
import LegalModal from './components/LegalModal'
import { getSessionUser, readJSON } from './lib/storage'
import './App.css'

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:3001/api'

export default function App() {
  const [view, setView] = useState('focus')
  const [theme, setTheme] = useState(() => localStorage.getItem('theme') || 'default')
  const [darkMode, setDarkMode] = useState(() => readJSON('darkMode', true))
  const [isAuth, setIsAuth] = useState(false)
  const [user, setUser] = useState(null)
  const [isAdmin, setIsAdmin] = useState(() => readJSON('adminMode', false))
  const [siteConfig, setSiteConfig] = useState({
    announcement: '',
    maintenanceMode: false,
    isDark: true
  })
  const [showAnnouncement, setShowAnnouncement] = useState(true)
  const [showProfileMenu, setShowProfileMenu] = useState(false)
  const [showHelp, setShowHelp] = useState(false)
  const [showReport, setShowReport] = useState(false)
  const [showDisplay, setShowDisplay] = useState(false)
  const [legalType, setLegalType] = useState(null)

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
      } catch {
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

  const handleAdminToggle = (next) => {
    setIsAdmin(next)
    localStorage.setItem('adminMode', JSON.stringify(next))
  }

  const closeAdmin = () => handleAdminToggle(false)

  useEffect(() => {
    const stored = getSessionUser()
    if (stored) {
      setUser(stored)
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

  // The timer owns the tab title while visible; label the other views.
  useEffect(() => {
    if (view === 'calendar') document.title = 'History — Focus Flow'
    else if (view === 'settings') document.title = 'Settings — Focus Flow'
  }, [view])

  // Apply saved display preferences and register the Ctrl/Cmd+B report shortcut
  useEffect(() => {
    const storedSize = localStorage.getItem('textSize') || 'default'
    const sizePx = storedSize === 'small' ? '14px' : storedSize === 'large' ? '18px' : '16px'
    document.documentElement.style.fontSize = sizePx

    const reduceMotion = readJSON('reduceMotion', false)
    document.documentElement.classList.toggle('reduce-motion', reduceMotion)

    const handleShortcut = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault()
        setShowReport(true)
        setShowProfileMenu(false)
      }
    }
    window.addEventListener('keydown', handleShortcut)
    return () => window.removeEventListener('keydown', handleShortcut)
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

  return (
    <div className={`w-full h-screen flex flex-col relative overflow-hidden bg-theme-${theme}`}>
      
      {/* Admin Console overlay */}
      {isAdmin && (
        <AdminConsole onClose={closeAdmin} />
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
          onMouseDown={(e) => e.stopPropagation()}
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
          onHelp={() => { setShowHelp(true); setShowProfileMenu(false); }}
          onReport={() => { setShowReport(true); setShowProfileMenu(false); }}
          onDisplay={() => { setShowDisplay(true); setShowProfileMenu(false); }}
          onLegal={(slug) => { setLegalType(slug); setShowProfileMenu(false); }}
          onLogout={() => { handleLogout(); setShowProfileMenu(false); }}
        />
      )}

      <HelpModal
        isOpen={showHelp}
        onClose={() => setShowHelp(false)}
        onReport={() => setShowReport(true)}
      />
      <ReportModal
        isOpen={showReport}
        onClose={() => setShowReport(false)}
        userName={user?.name}
        userEmail={user?.email}
      />
      <DisplayModal
        isOpen={showDisplay}
        onClose={() => setShowDisplay(false)}
        darkMode={darkMode}
        onDarkToggle={(val) => setDarkMode(val)}
      />
      <LegalModal type={legalType} onClose={() => setLegalType(null)} />

      {/* Floating install button – main timer page only */}
      {view === 'focus' && <InstallButton variant="floating" />}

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