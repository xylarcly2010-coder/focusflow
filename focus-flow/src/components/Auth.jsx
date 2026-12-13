import React, { useState, useEffect } from 'react'
import { Mail, Lock, User, ShieldCheck, AlertTriangle, Palette, BookOpen, Sparkles, ArrowRight, ArrowLeft } from 'lucide-react'

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:3001/api'

// Theme definition with color gradients
const themesList = [
  { id: 'default', name: 'Default', bg: 'bg-gradient-to-br from-indigo-500 to-purple-600', ring: 'ring-indigo-400', lightBg: 'bg-gradient-to-br from-indigo-500 to-purple-600' },
  { id: 'ocean', name: 'Ocean', bg: 'bg-gradient-to-br from-blue-500 to-cyan-500', ring: 'ring-blue-400', lightBg: 'bg-gradient-to-br from-blue-500 to-cyan-500' },
  { id: 'forest', name: 'Forest', bg: 'bg-gradient-to-br from-emerald-500 to-teal-500', ring: 'ring-emerald-400', lightBg: 'bg-gradient-to-br from-emerald-500 to-teal-500' },
  { id: 'green', name: 'Green', bg: 'bg-gradient-to-br from-[#48654e] to-[#48654e]', ring: 'ring-[#48654e]', lightBg: 'bg-gradient-to-br from-[#c1ceb3] to-[#c1ceb3]' },
  { id: 'green-1', name: 'Green 1', bg: 'bg-gradient-to-br from-[#253528] to-[#253528]', ring: 'ring-[#253528]', lightBg: 'bg-gradient-to-br from-[#d4e6d4] to-[#c8dbc8]' },
  { id: 'green-2', name: 'Green 2', bg: 'bg-gradient-to-br from-[#2a3a2c] to-[#2a3a2c]', ring: 'ring-[#2a3a2c]', lightBg: 'bg-gradient-to-br from-[#cce0cc] to-[#bddabd]' },
  { id: 'green-3', name: 'Green 3', bg: 'bg-gradient-to-br from-[#2d422e] to-[#2d422e]', ring: 'ring-[#2d422e]', lightBg: 'bg-gradient-to-br from-[#8ba889] to-[#8ba889]' },
  { id: 'green-4', name: 'Green 4', bg: 'bg-gradient-to-br from-[#15370d] to-[#15370d]', ring: 'ring-[#15370d]', lightBg: 'bg-gradient-to-br from-[#253528] to-[#253528]' },
  { id: 'green-5', name: 'Green 5', bg: 'bg-gradient-to-br from-[#0a1f07] to-[#0a1f07]', ring: 'ring-[#0a1f07]', lightBg: 'bg-gradient-to-br from-[#15370d] to-[#15370d]' },
  { id: 'sunset', name: 'Sunset', bg: 'bg-gradient-to-br from-orange-500 to-red-500', ring: 'ring-orange-400', lightBg: 'bg-gradient-to-br from-orange-500 to-red-500' },
  { id: 'rose', name: 'Rose', bg: 'bg-gradient-to-br from-rose-500 to-pink-500', ring: 'ring-rose-400', lightBg: 'bg-gradient-to-br from-rose-500 to-pink-500' },
  { id: 'violet', name: 'Violet', bg: 'bg-gradient-to-br from-violet-500 to-fuchsia-500', ring: 'ring-violet-400', lightBg: 'bg-gradient-to-br from-violet-500 to-fuchsia-500' },
  { id: 'amber', name: 'Amber', bg: 'bg-gradient-to-br from-amber-500 to-orange-500', ring: 'ring-amber-400', lightBg: 'bg-gradient-to-br from-amber-500 to-orange-500' },
  { id: 'slate', name: 'Slate', bg: 'bg-gradient-to-br from-slate-500 to-zinc-600', ring: 'ring-slate-400', lightBg: 'bg-gradient-to-br from-slate-500 to-zinc-600' },
]

// Daily motivational verses (rotates based on day of year)
const dailyVerses = [
  { text: "I can do all things through Christ who strengthens me.", ref: "Philippians 4:13" },
  { text: "Commit your work to the Lord, and your plans will be established.", ref: "Proverbs 16:3" },
  { text: "Whatever you do, work at it with all your heart, as working for the Lord.", ref: "Colossians 3:23" },
  { text: "The plans of the diligent lead to profit as surely as haste leads to poverty.", ref: "Proverbs 21:5" },
  { text: "Do not be anxious about anything, but in every situation, by prayer and petition, present your requests to God.", ref: "Philippians 4:6" },
  { text: "Trust in the Lord with all your heart and lean not on your own understanding.", ref: "Proverbs 3:5" },
  { text: "Let us not become weary in doing good, for at the proper time we will reap a harvest if we do not give up.", ref: "Galatians 6:9" },
  { text: "Be strong and courageous. Do not be afraid; do not be discouraged, for the Lord your God will be with you wherever you go.", ref: "Joshua 1:9" },
  { text: "For the Spirit God gave us does not make us timid, but gives us power, love and self-discipline.", ref: "2 Timothy 1:7" },
  { text: "So whether you eat or drink or whatever you do, do it all for the glory of God.", ref: "1 Corinthians 10:31" },
  { text: "The Lord will fight for you; you need only to be still.", ref: "Exodus 14:14" },
  { text: "May the favor of the Lord our God rest on us; establish the work of our hands for us.", ref: "Psalm 90:17" },
  { text: "Delight yourself in the Lord, and he will give you the desires of your heart.", ref: "Psalm 37:4" },
  { text: "Those who hope in the Lord will renew their strength. They will soar on wings like eagles.", ref: "Isaiah 40:31" },
  { text: "In all your ways acknowledge him, and he will make straight your paths.", ref: "Proverbs 3:6" },
  { text: "The heart of man plans his way, but the Lord establishes his steps.", ref: "Proverbs 16:9" },
  { text: "Do not be conformed to this world, but be transformed by the renewal of your mind.", ref: "Romans 12:2" },
  { text: "Let everything you do be done in love.", ref: "1 Corinthians 16:14" },
  { text: "He gives strength to the weary and increases the power of the weak.", ref: "Isaiah 40:29" },
  { text: "The Lord is my strength and my shield; my heart trusts in him, and he helps me.", ref: "Psalm 28:7" },
  { text: "Cast all your anxiety on him because he cares for you.", ref: "1 Peter 5:7" },
  { text: "The Lord is good to those whose hope is in him, to the one who seeks him.", ref: "Lamentations 3:25" },
  { text: "We are God's handiwork, created in Christ Jesus to do good works.", ref: "Ephesians 2:10" },
  { text: "Set your minds on things above, not on earthly things.", ref: "Colossians 3:2" },
  { text: "The Lord makes firm the steps of the one who delights in him.", ref: "Psalm 37:23" },
]

// Get verse for today (deterministic based on day of year)
const getTodaysVerse = () => {
  const now = new Date()
  const start = new Date(now.getFullYear(), 0, 0)
  const diff = now - start
  const oneDay = 1000 * 60 * 60 * 24
  const dayOfYear = Math.floor(diff / oneDay)
  return dailyVerses[dayOfYear % dailyVerses.length]
}

// Account registry helpers
const loadAccounts = () => {
  try {
    return JSON.parse(localStorage.getItem('focus_accounts')) || []
  } catch {
    return []
  }
}

const saveAccounts = (accounts) => {
  localStorage.setItem('focus_accounts', JSON.stringify(accounts))
}

export default function Auth({ onAuth, onThemeChange, darkMode }) {
  const [mode, setMode] = useState('login')
  const [formData, setFormData] = useState({ name: '', email: '', password: '' })
  const [error, setError] = useState('')
  const [notRegistered, setNotRegistered] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [selectedTheme, setSelectedTheme] = useState(() => localStorage.getItem('theme') || 'default')
  const [dailyVerse, setDailyVerse] = useState(getTodaysVerse)
  const [showSuccessToast, setShowSuccessToast] = useState(false)
  const [toastMessage, setToastMessage] = useState('')

  // Sync theme
  useEffect(() => {
    localStorage.setItem('theme', selectedTheme)
    onThemeChange?.(selectedTheme)
  }, [selectedTheme, onThemeChange])

  // Restore existing session
  useEffect(() => {
    const stored = localStorage.getItem('focus_user')
    if (stored) {
      onAuth(JSON.parse(stored))
    }
  }, [onAuth])

  const handleSwitch = () => {
    setMode((prev) => prev === 'login' ? 'signup' : 'login')
    setError('')
    setNotRegistered(false)
  }

  const handleChange = (e) => {
    setError('')
    setNotRegistered(false)
    setFormData((prev) => ({ ...prev, [e.target.name]: e.target.value }))
  }

  const handleThemeSelect = (themeId) => {
    setSelectedTheme(themeId)
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setNotRegistered(false)

    const email = formData.email.trim().toLowerCase()
    const password = formData.password

    if (!email || !password) {
      setError('Please fill in all required fields')
      return
    }
    if (mode === 'signup' && !formData.name.trim()) {
      setError('Please enter your name')
      return
    }

    setIsLoading(true)

    try {
      if (mode === 'signup') {
        // Check if account already exists in Supabase
        const checkRes = await fetch(`${API_BASE}/users?email=${encodeURIComponent(email)}`)
        const existingUsers = await checkRes.json()
        if (existingUsers.length > 0) {
          setError('An account with this email already exists. Please sign in.')
          setIsLoading(false)
          return
        }

        // Also check localStorage as fallback
        const accounts = loadAccounts()
        if (accounts.some((a) => a.email === email)) {
          setError('An account with this email already exists. Please sign in.')
          setIsLoading(false)
          return
        }

        const newUser = {
          id: Date.now(),
          name: formData.name.trim(),
          email,
          password,
          createdAt: new Date().toISOString(),
        }

        const updated = [...accounts, newUser]
        saveAccounts(updated)

        // Save to Supabase
        await fetch(`${API_BASE}/users`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: newUser.name, email: newUser.email, password }),
        }).catch(() => {})

        const sessionUser = { id: newUser.id, name: newUser.name, email: newUser.email, createdAt: newUser.createdAt }
        localStorage.setItem('focus_user', JSON.stringify(sessionUser))
        setIsLoading(false)
        
        // Show success toast before redirecting
        setToastMessage(`Welcome, ${newUser.name}! Your account has been created successfully.`)
        setShowSuccessToast(true)
        
        // Delay auth redirect to let toast animate
        setTimeout(() => {
          onAuth(sessionUser)
          setShowSuccessToast(false)
        }, 2500)
      } else {
        // Sign in: check Supabase first, then localStorage fallback
        let account = null
        
        try {
          const res = await fetch(`${API_BASE}/users?email=${encodeURIComponent(email)}`)
          const users = await res.json()
          if (users.length > 0) {
            account = users[0]
          }
        } catch (err) {
          console.warn('API check failed, falling back to localStorage')
        }
        
        // Fallback to localStorage if API didn't find user
        if (!account) {
          const accounts = loadAccounts()
          account = accounts.find((a) => a.email === email)
        }

        if (!account) {
          setIsLoading(false)
          setNotRegistered(true)
          return
        }

        // Validate password: Supabase password_hash first, then localStorage
        const localAccounts = loadAccounts()
        const localAccount = localAccounts.find((a) => a.email === email)
        
        // If account came from Supabase, check its password_hash
        if (account.password_hash !== undefined && account.password_hash !== null) {
          if (account.password_hash !== password) {
            setError('Incorrect password. Please try again.')
            setIsLoading(false)
            return
          }
        } else if (localAccount && localAccount.password !== password) {
          setError('Incorrect password. Please try again.')
          setIsLoading(false)
          return
        }

        const sessionUser = { 
          id: account.id, 
          name: account.name, 
          email: account.email, 
          createdAt: account.createdAt || account.created_at 
        }
        localStorage.setItem('focus_user', JSON.stringify(sessionUser))
        setIsLoading(false)
        onAuth(sessionUser)
      }
    } catch (err) {
      console.error('Auth error:', err)
      setError('Something went wrong. Please try again.')
      setIsLoading(false)
    }
  }

  const accentColor = mode === 'login' ? 'indigo-500' : 'rose-500'

  const containerClass = `fixed inset-0 z-[60] flex items-center justify-center bg-theme-${selectedTheme} px-4 overflow-y-auto py-8`;
  return (
    <div className={containerClass}>
      <div className="relative w-full max-w-md">

        {/* Themes Selector Section Above Form */}
        <div className="glass-card rounded-2xl p-4 mb-4 shadow-xl text-center">
          <div className="flex items-center justify-center gap-2 mb-3 text-white/80">
            <Palette size={16} className="text-indigo-400" />
            <span className="text-xs font-bold uppercase tracking-wider">Themes</span>
          </div>
          
          <div className="flex items-center justify-center gap-3 flex-wrap touch-manipulation">
            {themesList.map((t) => (
              <button
                key={t.id}
                onClick={() => handleThemeSelect(t.id)}
                onTouchStart={(e) => { e.preventDefault(); handleThemeSelect(t.id); }}
                className={`w-11 h-11 rounded-full ${!darkMode && t.lightBg ? t.lightBg : t.bg} shadow-md transition-all duration-200 active:scale-105 hover:scale-110 flex items-center justify-center cursor-pointer touch-none ${
                  selectedTheme === t.id ? `ring-3 ring-offset-2 ring-offset-slate-900 ${t.ring} scale-110` : 'opacity-70 hover:opacity-100 active:opacity-100'
                }`}
                aria-label={`Select ${t.name} theme`}
                role="radio"
                aria-checked={selectedTheme === t.id}
              >
                {selectedTheme === t.id && (
                  <span className="w-2.5 h-2.5 rounded-full bg-white shadow-sm" />
                )}
              </button>
            ))}
          </div>
        </div>

        {/* Daily Verse / Motivation Section */}
        <div className="relative mb-4">
          {/* Decorative line with verse in center */}
          <div className="flex items-center gap-4 text-white/50">
            <div className="flex-1 h-px bg-gradient-to-r from-transparent via-white/20 to-transparent" />
            <div className="flex items-center gap-2 px-4 py-2 glass rounded-full bg-white/5 border border-white/10 shadow-lg">
              <BookOpen size={14} className="text-amber-400/80" />
              <span className="text-xs text-white/90 font-medium italic max-w-[200px] truncate">
                "{dailyVerse.text}"
              </span>
              <span className="text-[10px] text-white/50 font-medium uppercase tracking-wider ml-1">
                {dailyVerse.ref}
              </span>
              <Sparkles size={12} className="text-amber-400/60" />
            </div>
            <div className="flex-1 h-px bg-gradient-to-r from-transparent via-white/20 to-transparent" />
          </div>
          
          {/* Subtle animated sparkles around the verse */}
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 flex gap-8 pointer-events-none">
            {[1,2,3,4].map((i) => (
              <div key={i} className="w-1.5 h-1.5 bg-amber-400/30 rounded-full animate-pulse" style={{ animationDelay: `${i * 0.3}s` }} />
            ))}
          </div>
        </div>

        {/* Main Auth Card */}
        <div className="relative glass-card rounded-2xl p-8 shadow-2xl">
          <div className="text-center mb-8">
            <div className={`w-14 h-14 rounded-2xl bg-white/10 flex items-center justify-center mx-auto mb-4 border border-white/20`}>
              {mode === 'login'
                ? <ShieldCheck size={28} className="text-indigo-400" />
                : <User size={28} className="text-rose-400" />}
            </div>
            <h2 className="text-2xl font-bold text-white mb-2">
              {mode === 'login' ? 'Welcome back' : 'Create account'}
            </h2>
            <p className="text-white/70 text-sm">
              {mode === 'login'
                ? 'Sign in to continue your focus journey'
                : 'Join Focus Flow and track your productivity'}
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5">
            {mode === 'signup' && (
              <div className="space-y-2">
                <label className="text-xs font-medium text-white/80 uppercase tracking-wider">Full name</label>
                <div className="relative">
                  <User size={18} className="absolute left-3 top-3 text-white/40" />
                  <input
                    name="name"
                    type="text"
                    value={formData.name}
                    onChange={handleChange}
                    placeholder="John Doe"
                    className="w-full bg-white/10 border border-white/20 rounded-xl px-4 py-3 pl-10 text-white placeholder-white/40 focus:outline-none focus:border-indigo-400/50 focus:ring-1 focus:ring-indigo-400 transition-all backdrop-blur-sm"
                  />
                </div>
              </div>
            )}

            <div className="space-y-2">
              <label className="text-xs font-medium text-white/80 uppercase tracking-wider">Email</label>
              <div className="relative">
                <Mail size={18} className="absolute left-3 top-3 text-white/40" />
                <input
                  name="email"
                  type="email"
                  value={formData.email}
                  onChange={handleChange}
                  placeholder="you@email.com"
                  className="w-full bg-white/10 border border-white/20 rounded-xl px-4 py-3 pl-10 text-white placeholder-white/40 focus:outline-none focus:border-indigo-400/50 focus:ring-1 focus:ring-indigo-400 transition-all backdrop-blur-sm"
                />
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-medium text-white/80 uppercase tracking-wider">Password</label>
              <div className="relative">
                <Lock size={18} className="absolute left-3 top-3 text-white/40" />
                <input
                  name="password"
                  type="password"
                  value={formData.password}
                  onChange={handleChange}
                  placeholder="••••••••"
                  className="w-full bg-white/10 border border-white/20 rounded-xl px-4 py-3 pl-10 text-white placeholder-white/40 focus:outline-none focus:border-indigo-400/50 focus:ring-1 focus:ring-indigo-400 transition-all backdrop-blur-sm"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className={`w-full py-3.5 rounded-xl font-semibold text-white bg-gradient-to-r ${
                mode === 'login' ? 'from-indigo-500 to-purple-600 hover:from-indigo-600 hover:to-purple-700' : 'from-rose-500 to-pink-600 hover:from-rose-600 hover:to-pink-700'
              } shadow-lg transition-all duration-300 flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed`}
            >
              {isLoading ? (
                <>
                  <ArrowRight size={18} className="animate-spin" />
                  {mode === 'login' ? 'Signing in...' : 'Creating...'}
                </>
              ) : (
                <>
                  <ArrowRight size={18} />
                  {mode === 'login' ? 'Sign in' : 'Create account'}
                </>
              )}
            </button>
          </form>

          {/* Not registered alert message box */}
          {notRegistered && (
            <div className="mt-4 p-4 rounded-xl bg-red-500/10 border border-red-500/30 animate-shake">
              <div className="flex items-start gap-3">
                <AlertTriangle size={20} className="text-red-500 flex-shrink-0 mt-0.5" />
                <div className="flex-1">
                  <p className="text-red-300 text-sm font-medium">
                    This email isn't registered to the website.
                  </p>
                  <p className="text-red-300/70 text-xs mt-1 mb-3">
                    Please sign up first to create your account.
                  </p>
                  <div className="flex gap-3 touch-manipulation">
                    <button
                      onClick={() => {
                        setMode('signup')
                        setError('')
                        setNotRegistered(false)
                      }}
                      onTouchStart={(e) => { e.preventDefault(); setMode('signup'); setError(''); setNotRegistered(false); }}
                      className="flex-1 px-4 py-3 rounded-lg bg-red-500/80 active:bg-red-500/60 text-white text-sm font-semibold transition-colors touch-manipulation"
                    >
                      Sign up now
                    </button>
                    <button
                      onClick={() => {
                        setNotRegistered(false)
                        window.location.href = 'about:blank'
                        document.title = 'Exited'
                        document.body.innerHTML = '<div style=\"display:flex;align-items:center;justify-content:center;height:100vh;font-family:system-ui,sans-serif;text-align:center;padding:20px\"><div><h2 style=\"color:#334155\">You have exited Focus Flow</h2><p style=\"color:#64748b\">Close this tab or go back to continue.</p><button onclick=\"location.reload()\" style=\"margin-top:16px;padding:10px 20px;background:#6366f1;color:white;border:none;border-radius:10px;cursor:pointer;font-weight:600\">Return to Focus Flow</button></div></div>'
                      }}
                      onTouchStart={(e) => { e.preventDefault(); setNotRegistered(false); window.location.href = 'about:blank'; document.title = 'Exited'; document.body.innerHTML = '<div style=\"display:flex;align-items:center;justify-content:center;height:100vh;font-family:system-ui,sans-serif;text-align:center;padding:20px\"><div><h2 style=\"color:#334155\">You have exited Focus Flow</h2><p style=\"color:#64748b\">Close this tab or go back to continue.</p><button onclick=\"location.reload()\" style=\"margin-top:16px;padding:10px 20px;background:#6366f1;color:white;border:none;border-radius:10px;cursor:pointer;font-weight:600\">Return to Focus Flow</button></div></div>'; }}
                      className="flex-1 px-4 py-3 rounded-lg bg-white/10 active:bg-white/20 text-white/80 text-sm font-semibold transition-colors touch-manipulation"
                    >
                      Exit
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {error && (
            <div className="mt-4 p-3 rounded-lg bg-red-500/10 border border-red-500/20 text-red-400 text-sm animate-shake">
              {error}
            </div>
          )}

          <p className="text-center mt-6 text-sm text-white/60 touch-manipulation">
            {mode === 'login' ? "Don't have an account? " : 'Already have an account? '}
            <button
              onClick={handleSwitch}
              onTouchStart={(e) => { e.preventDefault(); handleSwitch(); }}
              className="text-indigo-400 font-semibold hover:text-indigo-300 active:text-indigo-200 transition-colors touch-manipulation"
            >
              {mode === 'login' ? 'Sign up' : 'Sign in'}
            </button>
          </p>
        </div>

        {/* Bottom Action Bar */}
        <div className="mt-6 flex items-center justify-between px-4">
          <button
            onClick={handleSwitch}
            onTouchStart={(e) => { e.preventDefault(); handleSwitch(); }}
            className="flex items-center gap-2 px-4 py-3 rounded-lg bg-white/10 border border-white/20 text-white/80 hover:bg-white/20 active:bg-white/30 transition-all text-sm font-medium touch-manipulation"
          >
            {mode === 'login' ? <ArrowLeft size={16} /> : <ArrowRight size={16} />}
            <span>{mode === 'login' ? 'Back to Sign Up' : 'Back to Sign In'}</span>
          </button>

          <div className="flex items-center gap-1 text-xs text-white/50">
            <span>Focus Flow</span>
            <span className="w-px h-3 bg-white/30 mx-1"></span>
            <span>v1.0</span>
          </div>
        </div>
      </div>

      {/* Animated background elements */}
      <div className="absolute top-0 left-1/4 w-64 h-64 bg-purple-500/20 rounded-full blur-[100px] -translate-y-1/2 animate-pulse" />
      <div className="absolute bottom-0 right-1/4 w-64 h-64 bg-pink-500/20 rounded-full blur-[100px] translate-y-1/2 animate-pulse" style={{ animationDelay: '2s' }} />

      {/* Success Toast Notification */}
      {showSuccessToast && (
        <div className="fixed top-6 right-6 z-[100] animate-slide-in-right animate-fade-in">
          <div className="flex items-center gap-3 px-6 py-4 rounded-xl bg-green-500/20 border border-green-500/40 backdrop-blur-lg shadow-2xl min-w-[320px] max-w-md">
            <div className="flex-shrink-0 w-10 h-10 rounded-full bg-green-500/30 flex items-center justify-center ring-2 ring-green-500/50 ring-offset-2 ring-offset-slate-900 animate-bounce-in">
              <ShieldCheck size={20} className="text-green-400" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-white font-semibold text-sm">Account Created!</p>
              <p className="text-white/80 text-sm mt-0.5 truncate">{toastMessage}</p>
            </div>
            <div className="w-px h-8 bg-green-500/30 mx-2" />
            <div className="flex-shrink-0">
              <div className="flex items-center gap-1 text-green-400 text-xs font-medium">
                <span className="animate-pulse">✓</span>
                <span>Registered</span>
              </div>
            </div>
          </div>
          {/* Progress bar animation */}
          <div className="absolute bottom-0 left-0 right-0 h-1 bg-green-500/50 rounded-b-xl overflow-hidden mt-2">
            <div className="h-full bg-green-400 animate-toast-progress" style={{ animationDuration: '2.5s' }} />
          </div>
        </div>
      )}
    </div>
  )
}