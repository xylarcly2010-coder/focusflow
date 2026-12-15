import React, { useState, useEffect } from 'react'
import {
  Target,
  Brain,
  Calendar,
  BarChart3,
  Shield,
  Moon,
  Sun,
  ArrowRight,
  Check,
  Sparkles,
  Zap,
  Clock,
  Users,
  Globe,
  Download,
  Monitor,
  Apple,
  Package
} from 'lucide-react'

// Native installers for every desktop platform, built by GitHub Actions and
// attached to the GitHub release (permanent URLs).
const WINDOWS_EXE_URL = 'https://github.com/xylarcly2010-coder/focusflow/releases/download/v1.0.0/FocusFlow-Setup-1.0.0.exe'
const MAC_DMG_ARM64_URL = 'https://github.com/xylarcly2010-coder/focusflow/releases/download/v1.0.0/FocusFlow-1.0.0-arm64.dmg'
const MAC_DMG_X64_URL = 'https://github.com/xylarcly2010-coder/focusflow/releases/download/v1.0.0/FocusFlow-1.0.0-x64.dmg'
const LINUX_APPIMAGE_URL = 'https://github.com/xylarcly2010-coder/focusflow/releases/download/v1.0.0/FocusFlow-1.0.0.AppImage'
const ANDROID_APK_URL = 'https://github.com/xylarcly2010-coder/focusflow/releases/download/v1.0.0/FocusFlow-Android-1.0.0.apk'
const ANDROID_AAB_URL = 'https://github.com/xylarcly2010-coder/focusflow/releases/download/v1.0.0/FocusFlow-Android-1.0.0.aab'
const IOS_IPA_URL = 'https://github.com/xylarcly2010-coder/focusflow/releases/download/v1.0.0/FocusFlow-iOS-1.0.0.ipa'

const getPlatform = () => {
  const ua = navigator.userAgent
  if (/iPhone|iPad|iPod|Android/i.test(ua)) return 'mobile'
  if (/Windows NT/i.test(ua)) return 'windows'
  if (/Mac OS X|Macintosh/i.test(ua)) return 'mac'
  if (/Linux/i.test(ua)) return 'linux'
  return 'other'
}

const features = [
  {
    icon: Target,
    title: 'Laser Focus Sessions',
    desc: 'Customizable Pomodoro timers with focus, short break, and long break modes to match your workflow.'
  },
  {
    icon: Brain,
    title: 'Smart Task Management',
    desc: 'Organize tasks with active focus tracking, time logging, and completion history.'
  },
  {
    icon: BarChart3,
    title: 'Productivity Analytics',
    desc: 'Visual heatmap calendar showing your focus patterns and daily session history.'
  },
  {
    icon: Calendar,
    title: 'Session History',
    desc: 'Track completed sessions with detailed logs, duration, and task association.'
  },
  {
    icon: Shield,
    title: 'Privacy First',
    desc: 'All data stored locally in your browser. No accounts required, no tracking.'
  },
  {
    icon: Sparkles,
    title: 'Beautiful Themes',
    desc: '8 stunning gradient themes with full dark/light mode support.'
  }
]

const stats = [
  { value: '24h', label: 'Max Focus Session', icon: Clock },
  { value: '8', label: 'Beautiful Themes', icon: Sparkles },
  { value: '100%', label: 'Offline Capable', icon: Globe },
  { value: '∞', label: 'Unlimited Sessions', icon: Zap }
]

export default function LandingPage() {
  const [isDark, setIsDark] = useState(() => {
    const stored = localStorage.getItem('landing_dark')
    return stored ? JSON.parse(stored) : true
  })
  const [scrolled, setScrolled] = useState(false)
  const [animate, setAnimate] = useState(false)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [platform] = useState(getPlatform)

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark)
    localStorage.setItem('landing_dark', JSON.stringify(isDark))
    
    const handleScroll = () => setScrolled(window.scrollY > 20)
    window.addEventListener('scroll', handleScroll)
    return () => window.removeEventListener('scroll', handleScroll)
  }, [isDark])

  useEffect(() => {
    setTimeout(() => setAnimate(true), 100)
  }, [])

  const scrollToApp = () => {
    // Redirect to main app (use VITE_APP_URL if defined, otherwise check if running locally vs in production)
    const isLocal = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'
    const defaultProdUrl = 'https://focus-flow.xylarcly2010.workers.dev'
    const targetUrl = import.meta.env.VITE_APP_URL || (isLocal ? 'http://localhost:5173' : defaultProdUrl)
    window.location.href = targetUrl
  }

  const handleCTAClick = (e) => {
    e.preventDefault()
    scrollToApp()
  }

  return (
    <div className={`min-h-screen bg-slate-50 dark:bg-slate-950 transition-colors duration-300`}>
      {/* Navigation */}
      <nav className={`fixed top-0 left-0 right-0 z-50 transition-all duration-300 ${
        scrolled ? 'bg-white/80 dark:bg-slate-950/80 backdrop-blur-lg shadow-sm' : 'bg-transparent'
      }`}>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 bg-gradient-to-br from-indigo-500 to-purple-600 rounded-lg flex items-center justify-center">
              <Target size={18} className="text-white" />
            </div>
            <span className="font-bold text-lg sm:text-xl text-slate-800 dark:text-white">FocusFlow</span>
          </div>
          
          <div className="hidden md:flex items-center gap-8">
            <a href="#features" className="link-underline text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors">Features</a>
            <a href="#stats" className="link-underline text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors">Stats</a>
            <a href="#download" className="link-underline text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors">Download</a>
            <a href="#about" className="link-underline text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors">About</a>
          </div>

          {/* Mobile menu panel */}
          {mobileMenuOpen && (
            <div className="md:hidden fixed inset-0 z-50 bg-white dark:bg-slate-950 p-6 flex flex-col">
              <div className="flex items-center justify-between mb-6">
                <span className="font-bold text-xl text-slate-800 dark:text-white">FocusFlow</span>
                <button onClick={() => setMobileMenuOpen(false)} className="text-slate-600 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 transition-all duration-300 hover:scale-110 hover:rotate-90 active:scale-95">
                  <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
                </button>
              </div>
              <nav className="space-y-4 flex-1">
                <a href="#features" onClick={() => setMobileMenuOpen(false)} className="block text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 py-2 px-3 rounded-lg">Features</a>
                <a href="#stats" onClick={() => setMobileMenuOpen(false)} className="block text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 py-2 px-3 rounded-lg">Stats</a>
                <a href="#download" onClick={() => setMobileMenuOpen(false)} className="block text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 py-2 px-3 rounded-lg">Download</a>
                <a href="#about" onClick={() => setMobileMenuOpen(false)} className="block text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 py-2 px-3 rounded-lg">About</a>
              </nav>
              <div className="flex gap-3 pt-4 border-t border-slate-200 dark:border-slate-700">
                <button onClick={() => setIsDark(!isDark)} className="px-4 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-sm font-medium transition-all duration-300 hover:scale-105 active:scale-95">
                  {isDark ? 'Light Mode' : 'Dark Mode'}
                </button>
                <button onClick={() => { setMobileMenuOpen(false); scrollToApp() }} className="flex-1 px-4 py-2 bg-gradient-to-r from-indigo-500 to-purple-600 text-white font-medium rounded-lg hover:from-indigo-600 hover:to-purple-700 transition-all duration-300 hover:scale-[1.02] hover:shadow-xl active:scale-[0.98] shadow-lg shadow-indigo-500/25 text-center">
                  Start Focusing
                </button>
              </div>
            </div>
          )}
          
          <div className="flex items-center gap-2 md:gap-4">
            <button 
              onClick={() => setIsDark(!isDark)}
              className="group p-2 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-all duration-300 hover:scale-110 active:scale-95"
              aria-label="Toggle theme"
            >
              {isDark ? <Sun size={20} className="text-amber-500 transition-transform duration-300 group-hover:rotate-45" /> : <Moon size={20} className="text-slate-700 transition-transform duration-300 group-hover:-rotate-12" />}
            </button>
            <button 
              onClick={handleCTAClick}
              className="sheen px-4 sm:px-6 py-2 sm:py-2.5 bg-gradient-to-r from-indigo-500 to-purple-600 text-white text-sm font-semibold rounded-xl hover:from-indigo-600 hover:to-purple-700 shadow-lg shadow-indigo-500/25 transition-all duration-300 hover:scale-105 hover:shadow-2xl hover:shadow-indigo-500/40 active:scale-95 flex items-center gap-2"
            >
              <span>Start Focusing</span>
              <ArrowRight size={16} className="hidden sm:block" />
            </button>
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="md:hidden p-2 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-all duration-300 hover:scale-110 active:scale-95"
              aria-label="Toggle menu"
              aria-expanded={mobileMenuOpen}
            >
              {mobileMenuOpen ? (
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
              ) : (
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" /></svg>
              )}
            </button>
          </div>
        </div>
      </nav>

      {/* Hero Section */}
      <section className="relative min-h-screen flex items-center justify-center overflow-hidden pt-20">
        {/* Background animations */}
        <div className="absolute inset-0 -z-10">
          <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-indigo-500/10 dark:bg-indigo-500/5 rounded-full blur-[128px] animate-pulse" />
          <div className="absolute bottom-1/4 right-1/4 w-96 h-96 bg-purple-500/10 dark:bg-purple-500/5 rounded-full blur-[128px] animate-pulse [animation-delay:2s]" />
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] bg-gradient-to-r from-indigo-500/5 to-purple-500/5 rounded-full blur-[200px]" />
        </div>

        <div className="max-w-7xl mx-auto px-6 py-20 relative z-10">
          <div className="grid lg:grid-cols-2 gap-16 items-center">
            {/* Left Content */}
            <div className={`transition-all duration-1000 ${animate ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-10'}`}>
              <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-indigo-50 dark:bg-indigo-900/30 border border-indigo-200 dark:border-indigo-800 mb-6 w-fit">
                <span className="w-2 h-2 bg-green-500 rounded-full animate-pulse" />
                <span className="text-sm font-medium text-indigo-700 dark:text-indigo-300">New — 24-Hour Deep Focus Mode</span>
              </div>
              
              <h1 className="font-display text-5xl md:text-7xl font-bold tracking-tight text-slate-900 dark:text-white mb-6 leading-[1.1]">
                Master Your Focus,
                <br />
                <span className="bg-gradient-to-r from-indigo-500 to-purple-600 bg-clip-text text-transparent">
                  Achieve More
                </span>
              </h1>
              
              <p className="text-lg md:text-xl text-slate-600 dark:text-slate-300 mb-8 max-w-xl leading-relaxed">
                A calm, distraction-free timer for deep work. Plan focus sessions, 
                track the tasks behind them, and watch your focus patterns build 
                over time — all on your device.
              </p>
              
              <div className="flex flex-col sm:flex-row gap-4 mb-12">
                <button 
                  onClick={handleCTAClick}
                  className="group sheen px-8 py-4 bg-gradient-to-r from-indigo-500 to-purple-600 text-white font-semibold rounded-xl hover:from-indigo-600 hover:to-purple-700 shadow-xl shadow-indigo-500/30 transition-all duration-300 hover:scale-[1.03] hover:shadow-2xl hover:shadow-indigo-500/40 active:scale-[0.97] flex items-center justify-center gap-2"
                >
                  <span>Sign Up Free — Get Started</span>
                  <ArrowRight size={18} className="transition-transform duration-300 group-hover:translate-x-1.5" />
                </button>
                <button
                  onClick={() => document.getElementById('about')?.scrollIntoView({ behavior: 'smooth' })}
                  className="group px-8 py-4 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 hover:border-indigo-300 dark:hover:border-indigo-700 hover:-translate-y-0.5 hover:shadow-lg transition-all duration-300 active:scale-[0.97] flex items-center justify-center gap-2"
                >
                  <span>See How It Works</span>
                  <span className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-700 flex items-center justify-center transition-transform duration-300 group-hover:scale-110 group-hover:rotate-12">
                    <Play size={16} className="text-slate-600 dark:text-slate-300 ml-1" />
                  </span>
                </button>
              </div>
              
              {/* Trust indicators */}
              <div className="flex flex-wrap items-center gap-6 text-sm text-slate-500 dark:text-slate-400">
                <div className="flex items-center gap-1.5">
                  <Check size={14} className="text-green-500" />
                  <span>No account required</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Check size={14} className="text-green-500" />
                  <span>Works offline</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Check size={14} className="text-green-500" />
                  <span>Privacy focused</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Check size={14} className="text-green-500" />
                  <span>Free forever</span>
                </div>
              </div>

              {platform === 'windows' && (
                <a
                  href={WINDOWS_EXE_URL}
                  className="inline-flex items-center gap-2 mt-4 text-sm font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
                >
                  <Download size={16} />
                  <span>Prefer a desktop app? Download Focus Flow for Windows (.exe)</span>
                </a>
              )}
            </div>

            {/* Right Side - App Preview */}
            <div className={`relative transition-all duration-1000 delay-200 ${animate ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-10'}`}>
              <div className="relative">
                {/* Floating cards */}
                <div className="absolute -top-4 -right-4 w-64 h-40 bg-white dark:bg-slate-800 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-700 p-4 animate-float">
                  <div className="flex items-center gap-2 mb-3">
                    <div className="w-3 h-3 rounded-full bg-red-400" />
                    <div className="w-3 h-3 rounded-full bg-amber-400" />
                    <div className="w-3 h-3 rounded-full bg-green-400" />
                  </div>
                  <div className="space-y-2 text-xs">
                    <div className="flex justify-between">
                      <span className="text-slate-500">Focus Session</span>
                      <span className="font-bold text-indigo-500">24:00:00</span>
                    </div>
                    <div className="h-2 bg-slate-100 dark:bg-slate-700 rounded-full overflow-hidden">
                      <div className="h-full w-3/4 bg-gradient-to-r from-indigo-500 to-purple-500 rounded-full" />
                    </div>
                    <div className="flex justify-between text-slate-400">
                      <span>Task: Deep Work</span>
                      <span>3 sessions today</span>
                    </div>
                  </div>
                </div>

                <div className="absolute bottom-8 -left-8 w-56 h-48 bg-white dark:bg-slate-800 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-700 p-4 animate-float delay-1000">
                  <div className="grid grid-cols-7 gap-1">
                    {[0,1,2,3,4,1,0].map((v, i) => {
                      const opacityCls = ['opacity-0','opacity-25','opacity-50','opacity-75','opacity-100','opacity-25','opacity-0'][v];
                      return <div key={i} className={`aspect-square rounded bg-green-500/20 ${opacityCls}`} />;
                    })}
                  </div>
                  <p className="text-xs text-slate-500 mt-2 text-center">Weekly Heatmap</p>
                </div>

                {/* Main Phone Mockup */}
                <div className="relative w-full max-w-md mx-auto">
                  <div className="aspect-[9/19.5] bg-slate-900 rounded-[40px] p-1.5 shadow-2xl ring-4 ring-slate-800 dark:ring-slate-900">
                    <div className="w-full h-full bg-slate-50 dark:bg-slate-950 rounded-[38px] overflow-hidden relative">
                      {/* Status bar */}
                      <div className="h-10 flex items-center justify-between px-4 text-xs font-medium text-slate-500 dark:text-slate-400">
                        <span>9:41</span>
                        <div className="flex items-center gap-1.5">
                          <div className="w-5 h-3 rounded bg-slate-400" />
                          <div className="w-4 h-4 rounded-tr-bl bg-slate-400" />
                        </div>
                      </div>
                      
                      {/* App content */}
                      <div className="p-4 space-y-4 h-[calc(100%-40px)] overflow-y-auto">
                        {/* Timer */}
                        <div className="bg-white dark:bg-slate-900 rounded-2xl p-6 shadow-sm border border-slate-200 dark:border-slate-800">
                          <div className="text-center">
                            <div className="text-4xl md:text-5xl font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                              23:42:18
                            </div>
                            <p className="text-sm text-slate-500 mt-1">Focus Mode</p>
                          </div>
                          <div className="mt-4 h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                            <div className="h-full w-3/4 bg-gradient-to-r from-indigo-500 to-purple-500 rounded-full" />
                          </div>
                          <div className="flex justify-center gap-3 mt-4">
                            <button className="w-12 h-12 rounded-full bg-indigo-500 flex items-center justify-center text-white shadow-lg transition-all duration-200 hover:scale-110 hover:shadow-indigo-500/50 active:scale-90">
                              <Play size={20} className="ml-1" />
                            </button>
                            <button className="w-12 h-12 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 transition-all duration-200 hover:scale-110 hover:bg-slate-200 dark:hover:bg-slate-700 active:scale-90">
                              <SkipForward size={20} />
                            </button>
                          </div>
                        </div>
                        
                        {/* Active Task */}
                        <div className="bg-gradient-to-br from-indigo-500/10 to-purple-500/10 border border-indigo-500/20 rounded-2xl p-4">
                          <div className="flex items-center gap-2 text-indigo-600 dark:text-indigo-400 mb-2">
                            <Target size={16} />
                            <span className="font-semibold">Active Focus</span>
                          </div>
                          <p className="font-medium text-slate-900 dark:text-white">Complete React Dashboard</p>
                          <p className="text-sm text-slate-500 dark:text-slate-400">45m invested • 2 sessions</p>
                        </div>
                        
                        {/* Quick Stats */}
                        <div className="grid grid-cols-3 gap-3">
                          {[
                            { label: 'Today', value: '3h 22m', icon: Clock },
                            { label: 'Tasks', value: '12', icon: Check },
                            { label: 'Streak', value: '7', icon: Zap }
                          ].map((stat, i) => (
                            <div key={i} className="bg-white dark:bg-slate-900 rounded-xl p-3 shadow-sm border border-slate-200 dark:border-slate-800 text-center">
                              <stat.icon size={18} className="mx-auto mb-1 text-indigo-500" />
                              <p className="text-2xl font-bold text-slate-900 dark:text-white">{stat.value}</p>
                              <p className="text-xs text-slate-500">{stat.label}</p>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                  
                  {/* Home indicator */}
                  <div className="absolute bottom-4 left-1/2 -translate-x-1/2 w-32 h-1.5 bg-slate-400 rounded-full opacity-50" />
                </div>
              </div>
            </div>
          </div>
        </div>
        
        {/* Scroll indicator */}
        <div className="absolute bottom-10 left-1/2 -translate-x-1/2 animate-bounce">
          <div className="w-6 h-10 border-2 border-slate-300 dark:border-slate-600 rounded-full flex justify-center pt-2">
            <div className="w-1.5 h-1.5 bg-slate-400 rounded-full animate-bounce [animation-duration:1.5s]" />
          </div>
        </div>
      </section>

      {/* Features Section */}
      <section id="features" className="py-24 md:py-32 px-6 bg-white dark:bg-slate-950">
        <div className="max-w-7xl mx-auto">
          <div className="text-center mb-16">
            <h2 className="font-display text-3xl md:text-4xl font-bold text-slate-900 dark:text-white mb-4">
              Everything You Need for <span className="text-indigo-500">Deep Work</span>
            </h2>
            <p className="text-lg text-slate-600 dark:text-slate-300 max-w-2xl mx-auto">
              Every feature exists to get you into focus faster and keep you there — nothing decorative, nothing in the way.
            </p>
          </div>
          
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
            {features.map((feature, i) => (
              <Reveal key={feature.title} delay={i * 90} className="h-full">
                <div className="group h-full flex flex-col bg-slate-50 dark:bg-slate-900 rounded-2xl p-8 border border-slate-200 dark:border-slate-800 hover:border-indigo-500/50 hover:-translate-y-1 hover:shadow-xl hover:shadow-indigo-500/10 transition-all duration-300">
                  <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center mb-6 transition-transform duration-300 group-hover:scale-110 group-hover:rotate-3">
                    <feature.icon size={24} className="text-white" />
                  </div>
                  <h3 className="text-xl font-bold text-slate-900 dark:text-white mb-3 transition-colors duration-300 group-hover:text-indigo-600 dark:group-hover:text-indigo-400">{feature.title}</h3>
                  <p className="text-slate-600 dark:text-slate-300 leading-relaxed">{feature.desc}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* Stats Section */}
      <section id="stats" className="py-24 px-6 bg-gradient-to-b from-slate-50 to-white dark:from-slate-950 dark:to-slate-900">
        <div className="max-w-7xl mx-auto">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
            {stats.map((stat, i) => (
              <Reveal key={stat.label} delay={i * 90} className="h-full">
                <div className="group h-full bg-white dark:bg-slate-900 rounded-2xl p-8 border border-slate-200 dark:border-slate-800 text-center transition-all duration-300 hover:-translate-y-1 hover:shadow-lg hover:shadow-indigo-500/10">
                  <div className="w-14 h-14 mx-auto mb-4 rounded-xl bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-3">
                    <stat.icon size={28} className="text-white" />
                  </div>
                  <div className="text-4xl font-bold text-slate-900 dark:text-white mb-1">{stat.value}</div>
                  <div className="text-slate-600 dark:text-slate-400 font-medium">{stat.label}</div>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* About / How it works */}
      <section id="about" className="py-24 px-6 bg-white dark:bg-slate-950">
        <div className="max-w-7xl mx-auto">
          <div className="grid lg:grid-cols-2 gap-16 items-center">
            <Reveal>
              <h2 className="font-display text-3xl md:text-4xl font-bold text-slate-900 dark:text-white mb-6">
                How FocusFlow Works
              </h2>
              <div className="space-y-6">
                {[
                  { step: '01', title: 'Pick a Task', desc: 'Add your task or select from your list. Set it as active focus.' },
                  { step: '02', title: 'Start Timer', desc: 'Choose Focus (25m), Short Break (5m), or Long Break (15m).' },
                  { step: '03', title: 'Deep Work', desc: 'Work distraction-free. Your session auto-logs to history.' },
                  { step: '04', title: 'Track Progress', desc: 'View heatmaps, streaks, and analytics in the Calendar view.' }
                ].map((item, i) => (
                  <div key={i} className="group/step flex gap-4 p-3 -mx-3 rounded-2xl transition-all duration-300 hover:bg-slate-50 dark:hover:bg-slate-800/60 hover:translate-x-1">
                    <div className="flex-shrink-0 w-12 h-12 rounded-xl bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center text-white font-bold text-lg transition-transform duration-300 group-hover/step:scale-110 group-hover/step:rotate-3">
                      {item.step}
                    </div>
                    <div>
                      <h3 className="text-lg font-semibold text-slate-900 dark:text-white transition-colors duration-300 group-hover/step:text-indigo-600 dark:group-hover/step:text-indigo-400">{item.title}</h3>
                      <p className="text-slate-600 dark:text-slate-300">{item.desc}</p>
                    </div>
                  </div>
                ))}
              </div>
            </Reveal>
            
            <Reveal delay={150}>
              <div className="bg-slate-50 dark:bg-slate-900 rounded-3xl p-8 border border-slate-200 dark:border-slate-800">
              <h3 className="text-2xl font-bold text-slate-900 dark:text-white mb-6 text-center">Ready to Focus?</h3>
              <div className="space-y-4">
                <div className="flex items-center gap-4 p-4 bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700">
                  <div className="w-12 h-12 rounded-lg bg-green-100 dark:bg-green-900/30 flex items-center justify-center">
                    <Check size={20} className="text-green-500" />
                  </div>
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-white">Zero Setup</p>
                    <p className="text-sm text-slate-500">Open and start — no registration needed</p>
                  </div>
                </div>
                <div className="flex items-center gap-4 p-4 bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700">
                  <div className="w-12 h-12 rounded-lg bg-blue-100 dark:bg-blue-900/30 flex items-center justify-center">
                    <Shield size={20} className="text-blue-500" />
                  </div>
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-white">Your Data, Your Device</p>
                    <p className="text-sm text-slate-500">Everything stored locally in your browser</p>
                  </div>
                </div>
                <div className="flex items-center gap-4 p-4 bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700">
                  <div className="w-12 h-12 rounded-lg bg-amber-100 dark:bg-amber-900/30 flex items-center justify-center">
                    <Users size={20} className="text-amber-500" />
                  </div>
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-white">Cross Device</p>
                    <p className="text-sm text-slate-500">Works on desktop, tablet, and mobile</p>
                  </div>
                </div>
              </div>
              
              <button 
                onClick={handleCTAClick}
                className="group sheen w-full mt-8 px-8 py-4 bg-gradient-to-r from-indigo-500 to-purple-600 text-white font-semibold rounded-xl hover:from-indigo-600 hover:to-purple-700 shadow-xl shadow-indigo-500/30 transition-all duration-300 hover:scale-[1.03] hover:shadow-2xl hover:shadow-indigo-500/40 active:scale-[0.97] flex items-center justify-center gap-2"
              >
                <span>Start Your First Session</span>
                <ArrowRight size={18} className="transition-transform duration-300 group-hover:translate-x-1.5" />
              </button>
            </div>
            </Reveal>
          </div>
        </div>
      </section>

      {/* Download Section */}
      <section id="download" className="py-24 px-6 bg-slate-50 dark:bg-slate-900/50 border-y border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto">
          <div className="text-center mb-12">
            <h2 className="font-display text-3xl md:text-4xl font-bold text-slate-900 dark:text-white mb-4">
              Get FocusFlow <span className="text-indigo-500">Everywhere</span>
            </h2>
            <p className="text-lg text-slate-600 dark:text-slate-300 max-w-2xl mx-auto">
              Native apps for Windows, macOS, Linux, Android, and iOS — plus the web app on every device. Free and offline-capable either way.
            </p>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6 max-w-6xl mx-auto">
            <Reveal>
              <div className="h-full bg-white dark:bg-slate-900 rounded-2xl p-8 border border-slate-200 dark:border-slate-800 text-center flex flex-col">
                <div className="w-14 h-14 mx-auto mb-4 rounded-xl bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center">
                  <Globe size={26} className="text-white" />
                </div>
                <h3 className="text-xl font-bold text-slate-900 dark:text-white mb-2">Web App</h3>
                <p className="text-slate-600 dark:text-slate-300 text-sm leading-relaxed mb-1 flex-1">
                  Every platform, including Android &amp; iOS. Install it as an app right from your browser (Settings → Install).
                </p>
                <p className="text-xs text-slate-400 mb-6">Any device with a browser</p>
                <button
                  onClick={handleCTAClick}
                  className="w-full px-6 py-3 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold rounded-xl border border-slate-200 dark:border-slate-700 hover:border-indigo-300 dark:hover:border-indigo-700 hover:-translate-y-0.5 transition-all duration-300 flex items-center justify-center gap-2"
                >
                  <span>Open the App</span>
                  <ArrowRight size={16} />
                </button>
              </div>
            </Reveal>
            <Reveal delay={60}>
              <div className={`h-full relative overflow-hidden bg-white dark:bg-slate-900 rounded-2xl p-8 text-center flex flex-col border ${platform === 'windows' ? 'border-indigo-500/60' : 'border-slate-200 dark:border-slate-800'}`}>
                {platform === 'windows' && (
                  <div className="absolute top-4 right-4 text-[10px] font-bold uppercase tracking-wider bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 px-2.5 py-1 rounded-full">
                    You
                  </div>
                )}
                <div className="w-14 h-14 mx-auto mb-4 rounded-xl bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center">
                  <Monitor size={26} className="text-white" />
                </div>
                <h3 className="text-xl font-bold text-slate-900 dark:text-white mb-2">Windows</h3>
                <p className="text-slate-600 dark:text-slate-300 text-sm leading-relaxed mb-1 flex-1">
                  One-click installer with Start Menu &amp; desktop shortcuts. Works fully offline.
                </p>
                <p className="text-xs text-slate-400 mb-6">v1.0.0 · 78 MB · .exe · 64-bit</p>
                <a
                  href={WINDOWS_EXE_URL}
                  className="group sheen w-full px-6 py-3 bg-gradient-to-r from-indigo-500 to-purple-600 text-white font-semibold rounded-xl hover:from-indigo-600 hover:to-purple-700 shadow-lg shadow-indigo-500/25 transition-all duration-300 hover:scale-[1.02] active:scale-[0.98] flex items-center justify-center gap-2"
                >
                  <Download size={16} />
                  <span>Download .exe</span>
                </a>
              </div>
            </Reveal>
            <Reveal delay={120}>
              <div className={`h-full relative overflow-hidden bg-white dark:bg-slate-900 rounded-2xl p-8 text-center flex flex-col border ${platform === 'mac' ? 'border-indigo-500/60' : 'border-slate-200 dark:border-slate-800'}`}>
                {platform === 'mac' && (
                  <div className="absolute top-4 right-4 text-[10px] font-bold uppercase tracking-wider bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 px-2.5 py-1 rounded-full">
                    You
                  </div>
                )}
                <div className="w-14 h-14 mx-auto mb-4 rounded-xl bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center">
                  <Apple size={26} className="text-white" />
                </div>
                <h3 className="text-xl font-bold text-slate-900 dark:text-white mb-2">macOS</h3>
                <p className="text-slate-600 dark:text-slate-300 text-sm leading-relaxed mb-1 flex-1">
                  Drag to Applications from the .dmg. Apple Silicon and Intel supported.
                </p>
                <p className="text-xs text-slate-400 mb-6">v1.0.0 · .dmg · 96 MB</p>
                <div className="flex flex-col gap-2">
                  <a
                    href={MAC_DMG_ARM64_URL}
                    className="group sheen w-full px-6 py-2.5 bg-gradient-to-r from-indigo-500 to-purple-600 text-white text-sm font-semibold rounded-xl hover:from-indigo-600 hover:to-purple-700 shadow-lg shadow-indigo-500/25 transition-all duration-300 hover:scale-[1.02] active:scale-[0.98] flex items-center justify-center gap-2"
                  >
                    <Download size={15} />
                    <span>Apple Silicon</span>
                  </a>
                  <a
                    href={MAC_DMG_X64_URL}
                    className="w-full px-6 py-2.5 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-sm font-semibold rounded-xl border border-slate-200 dark:border-slate-700 hover:border-indigo-300 dark:hover:border-indigo-700 transition-all duration-300 flex items-center justify-center gap-2"
                  >
                    <Download size={15} />
                    <span>Intel Mac</span>
                  </a>
                </div>
              </div>
            </Reveal>
            <Reveal delay={180}>
              <div className={`h-full relative overflow-hidden bg-white dark:bg-slate-900 rounded-2xl p-8 text-center flex flex-col border ${platform === 'linux' ? 'border-indigo-500/60' : 'border-slate-200 dark:border-slate-800'}`}>
                {platform === 'linux' && (
                  <div className="absolute top-4 right-4 text-[10px] font-bold uppercase tracking-wider bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 px-2.5 py-1 rounded-full">
                    You
                  </div>
                )}
                <div className="w-14 h-14 mx-auto mb-4 rounded-xl bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center">
                  <Package size={26} className="text-white" />
                </div>
                <h3 className="text-xl font-bold text-slate-900 dark:text-white mb-2">Linux</h3>
                <p className="text-slate-600 dark:text-slate-300 text-sm leading-relaxed mb-1 flex-1">
                  Portable AppImage — make it executable and run. No installation needed.
                </p>
                <p className="text-xs text-slate-400 mb-6">v1.0.0 · AppImage · 64-bit</p>
                <a
                  href={LINUX_APPIMAGE_URL}
                  className="group sheen w-full px-6 py-3 bg-gradient-to-r from-indigo-500 to-purple-600 text-white font-semibold rounded-xl hover:from-indigo-600 hover:to-purple-700 shadow-lg shadow-indigo-500/25 transition-all duration-300 hover:scale-[1.02] active:scale-[0.98] flex items-center justify-center gap-2"
                >
                  <Download size={16} />
                  <span>Download .AppImage</span>
                </a>
              </div>
            </Reveal>
            <Reveal delay={240}>
              <div className={`h-full relative overflow-hidden bg-white dark:bg-slate-900 rounded-2xl p-8 text-center flex flex-col border ${platform === 'mobile' ? 'border-indigo-500/60' : 'border-slate-200 dark:border-slate-800'}`}>
                <div className="w-14 h-14 mx-auto mb-4 rounded-xl bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center">
                  <Zap size={26} className="text-white" />
                </div>
                <h3 className="text-xl font-bold text-slate-900 dark:text-white mb-2">Android</h3>
                <p className="text-slate-600 dark:text-slate-300 text-sm leading-relaxed mb-1 flex-1">
                  Native Android app (APK). Works fully offline. Sideload to your device.
                </p>
                <p className="text-xs text-slate-400 mb-6">v1.0.0 · APK · 50 MB</p>
                <div className="flex flex-col gap-2">
                  <a
                    href={ANDROID_APK_URL}
                    className="group sheen w-full px-6 py-2.5 bg-gradient-to-r from-indigo-500 to-purple-600 text-white text-sm font-semibold rounded-xl hover:from-indigo-600 hover:to-purple-700 shadow-lg shadow-indigo-500/25 transition-all duration-300 hover:scale-[1.02] active:scale-[0.98] flex items-center justify-center gap-2"
                  >
                    <Download size={15} />
                    <span>Download APK</span>
                  </a>
                  <a
                    href={ANDROID_AAB_URL}
                    className="w-full px-6 py-2.5 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-sm font-semibold rounded-xl border border-slate-200 dark:border-slate-700 hover:border-indigo-300 dark:hover:border-indigo-700 transition-all duration-300 flex items-center justify-center gap-2"
                  >
                    <Download size={15} />
                    <span>Download AAB</span>
                  </a>
                </div>
              </div>
            </Reveal>
            <Reveal delay={300}>
              <div className={`h-full relative overflow-hidden bg-white dark:bg-slate-900 rounded-2xl p-8 text-center flex flex-col border ${platform === 'mobile' ? 'border-indigo-500/60' : 'border-slate-200 dark:border-slate-800'}`}>
                <div className="w-14 h-14 mx-auto mb-4 rounded-xl bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center">
                  <Apple size={26} className="text-white" />
                </div>
                <h3 className="text-xl font-bold text-slate-900 dark:text-white mb-2">iOS</h3>
                <p className="text-slate-600 dark:text-slate-300 text-sm leading-relaxed mb-1 flex-1">
                  Native iOS app (IPA). Install via TestFlight or Apple Configurator.
                </p>
                <p className="text-xs text-slate-400 mb-6">v1.0.0 · .ipa · 55 MB</p>
                <a
                  href={IOS_IPA_URL}
                  className="group sheen w-full px-6 py-3 bg-gradient-to-r from-indigo-500 to-purple-600 text-white font-semibold rounded-xl hover:from-indigo-600 hover:to-purple-700 shadow-lg shadow-indigo-500/25 transition-all duration-300 hover:scale-[1.02] active:scale-[0.98] flex items-center justify-center gap-2"
                >
                  <Download size={16} />
                  <span>Download .ipa</span>
                </a>
              </div>
            </Reveal>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-slate-50 dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 py-12 px-6">
        <div className="max-w-7xl mx-auto">
          <div className="grid md:grid-cols-4 gap-8 mb-8">
            <div>
              <div className="flex items-center gap-2 mb-4">
                <div className="w-8 h-8 bg-gradient-to-br from-indigo-500 to-purple-600 rounded-lg flex items-center justify-center">
                  <Target size={18} className="text-white" />
                </div>
                <span className="font-bold text-xl text-slate-800 dark:text-white">FocusFlow</span>
              </div>
              <p className="text-slate-600 dark:text-slate-400 text-sm">
                A minimalist productivity app for deep work. Built with React, Tailwind, and care.
              </p>
            </div>
            <div>
              <h4 className="font-semibold text-slate-800 dark:text-white mb-4">Product</h4>
              <ul className="space-y-2 text-sm text-slate-600 dark:text-slate-400">
                <li><a href="#features" className="hover:text-indigo-500 transition-colors">Features</a></li>
                <li><a href="#about" className="hover:text-indigo-500 transition-colors">How It Works</a></li>
                <li><a href="#stats" className="hover:text-indigo-500 transition-colors">Stats</a></li>
                <li><a href="#download" className="hover:text-indigo-500 transition-colors">Download</a></li>
                <li><a href="https://focus-flow.xylarcly2010.workers.dev" target="_blank" rel="noopener noreferrer" className="ext-link hover:text-indigo-500 transition-colors">Get Started <span className="ext-arrow">↗</span></a></li>
              </ul>
            </div>
            <div>
              <h4 className="font-semibold text-slate-800 dark:text-white mb-4">Resources</h4>
              <ul className="space-y-2 text-sm text-slate-600 dark:text-slate-400">
                <li><a href="https://focus-flow.xylarcly2010.workers.dev" target="_blank" rel="noopener noreferrer" className="ext-link hover:text-indigo-500 transition-colors">Privacy & Terms <span className="ext-arrow">↗</span></a></li>
                <li><a href="https://focus-admin.xylarcly2010.workers.dev" target="_blank" rel="noopener noreferrer" className="ext-link hover:text-indigo-500 transition-colors">Admin Console <span className="ext-arrow">↗</span></a></li>
                <li><a href="https://focus-flow.xylarcly2010.workers.dev" target="_blank" rel="noopener noreferrer" className="ext-link hover:text-indigo-500 transition-colors">Sign Up <span className="ext-arrow">↗</span></a></li>
              </ul>
            </div>
            <div>
              <h4 className="font-semibold text-slate-800 dark:text-white mb-4">Connect</h4>
              <ul className="space-y-2 text-sm text-slate-600 dark:text-slate-400">
                <li><a href="https://github.com/xylarcly2010-coder/focusflow" target="_blank" rel="noopener noreferrer" className="ext-link hover:text-indigo-500 transition-colors">GitHub <span className="ext-arrow">↗</span></a></li>
                <li><a href="https://focus-flow.xylarcly2010.workers.dev" target="_blank" rel="noopener noreferrer" className="ext-link hover:text-indigo-500 transition-colors">Launch App <span className="ext-arrow">↗</span></a></li>
              </ul>
            </div>
          </div>
          <div className="pt-8 border-t border-slate-200 dark:border-slate-800 flex flex-col md:flex-row justify-between items-center gap-4">
            <p className="text-sm text-slate-500 dark:text-slate-400">
              © 2026 FocusFlow. Open source and free forever.
            </p>
            <div className="flex items-center gap-6 text-sm text-slate-500 dark:text-slate-400">
              <span>Made with React + Tailwind</span>
              <span>v1.0.0</span>
            </div>
          </div>
        </div>
      </footer>
    </div>
  )
}

// Scroll reveal component (IntersectionObserver-based)
function Reveal({ children, delay = 0, className = '' }) {
  const ref = React.useRef(null)
  const [visible, setVisible] = React.useState(false)

  React.useEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.setProperty('--reveal-delay', `${delay}ms`)
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true)
          observer.disconnect()
        }
      },
      { threshold: 0.15 }
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [delay])

  return (
    <div
      ref={ref}
      className={`reveal ${visible ? 'reveal-visible' : ''} ${className}`}
    >
      {children}
    </div>
  )
}

// Play icon component
function Play({ size = 20, className = '' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <polygon points="5 3 19 12 5 21 5 3" />
    </svg>
  )
}

// SkipForward icon component
function SkipForward({ size = 20, className = '' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <polygon points="5 4 19 12 5 20 5 4" />
      <line x1="19" y1="5" x2="19" y2="19" />
    </svg>
  )
}