import React, { useState, useEffect } from 'react'
import { Download, X, Share, MoreVertical, Smartphone, Check, Sparkles } from 'lucide-react'

export default function InstallModal({ isOpen, onClose }) {
  const [deferredPrompt, setDeferredPrompt] = useState(null)
  const [isStandalone, setIsStandalone] = useState(false)
  const [deviceType, setDeviceType] = useState('other') // 'ios', 'android', 'other'

  useEffect(() => {
    // Check if already running in standalone mode (PWA installed and opened as app)
    if (window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone) {
      setIsStandalone(true)
    }

    // Detect OS
    const ua = navigator.userAgent.toLowerCase()
    if (/iphone|ipad|ipod/.test(ua)) {
      setDeviceType('ios')
    } else if (/android/.test(ua)) {
      setDeviceType('android')
    }

    // Capture install prompt event
    const handleBeforeInstall = (e) => {
      e.preventDefault()
      setDeferredPrompt(e)
    }

    window.addEventListener('beforeinstallprompt', handleBeforeInstall)

    // Listen for appinstalled
    window.addEventListener('appinstalled', () => {
      setIsStandalone(true)
      setDeferredPrompt(null)
    })

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall)
    }
  }, [])

  const handleInstallClick = async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt()
      const { outcome } = await deferredPrompt.userChoice
      if (outcome === 'accepted') {
        setIsStandalone(true)
      }
      setDeferredPrompt(null)
    }
  }

  if (!isOpen) return null

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 backdrop-blur-md p-4 animate-fade-in">
      <div className="relative w-full max-w-md bg-slate-900 border border-white/20 rounded-2xl p-6 shadow-2xl text-white">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-2 rounded-full hover:bg-white/10 text-white/70 hover:text-white transition-colors"
          aria-label="Close"
        >
          <X size={20} />
        </button>

        <div className="text-center mb-6">
          <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center mx-auto mb-3 shadow-lg ring-4 ring-indigo-500/20">
            <span className="text-3xl">🍅</span>
          </div>
          <h3 className="text-xl font-bold text-white">Install Focus Flow App</h3>
          <p className="text-white/70 text-sm mt-1">
            Get a faster, full-screen native app experience on your phone
          </p>
        </div>

        {isStandalone ? (
          <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-xl p-4 text-center">
            <div className="w-10 h-10 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center mx-auto mb-2">
              <Check size={20} />
            </div>
            <p className="font-semibold text-emerald-300">Already Installed!</p>
            <p className="text-xs text-emerald-300/80 mt-1">
              Focus Flow is running as an app on your device.
            </p>
          </div>
        ) : deferredPrompt ? (
          <div className="space-y-4">
            <div className="bg-white/5 border border-white/10 rounded-xl p-4 text-sm text-white/80 space-y-2">
              <div className="flex items-center gap-2 text-indigo-400 font-semibold">
                <Sparkles size={16} /> Ready to Install
              </div>
              <p className="text-xs">
                Click the button below to add Focus Flow directly to your home screen with offline access.
              </p>
            </div>
            <button
              onClick={handleInstallClick}
              className="w-full py-3.5 rounded-xl bg-gradient-to-r from-indigo-500 to-purple-600 hover:from-indigo-600 hover:to-purple-700 font-bold text-white shadow-lg flex items-center justify-center gap-2 transition-all active:scale-[0.98]"
            >
              <Download size={20} />
              <span>Install Now</span>
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-xs font-semibold text-white/60 uppercase tracking-wider text-center">
              Instructions for {deviceType === 'ios' ? 'iPhone / iPad' : deviceType === 'android' ? 'Android' : 'Mobile / Desktop'}
            </p>

            {deviceType === 'ios' ? (
              <div className="space-y-3 bg-white/5 border border-white/10 rounded-xl p-4 text-sm text-white/90">
                <div className="flex items-start gap-3">
                  <div className="w-6 h-6 rounded-full bg-indigo-500/20 text-indigo-400 flex items-center justify-center flex-shrink-0 text-xs font-bold mt-0.5">1</div>
                  <p className="text-xs leading-relaxed">
                    Tap the <strong className="text-indigo-300">Share button <Share size={14} className="inline mx-1" /></strong> in your Safari browser bar at the bottom.
                  </p>
                </div>
                <div className="flex items-start gap-3">
                  <div className="w-6 h-6 rounded-full bg-indigo-500/20 text-indigo-400 flex items-center justify-center flex-shrink-0 text-xs font-bold mt-0.5">2</div>
                  <p className="text-xs leading-relaxed">
                    Scroll down and select <strong className="text-indigo-300">Add to Home Screen</strong>.
                  </p>
                </div>
                <div className="flex items-start gap-3">
                  <div className="w-6 h-6 rounded-full bg-indigo-500/20 text-indigo-400 flex items-center justify-center flex-shrink-0 text-xs font-bold mt-0.5">3</div>
                  <p className="text-xs leading-relaxed">
                    Tap <strong className="text-indigo-300">Add</strong> in the top right corner.
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-3 bg-white/5 border border-white/10 rounded-xl p-4 text-sm text-white/90">
                <div className="flex items-start gap-3">
                  <div className="w-6 h-6 rounded-full bg-indigo-500/20 text-indigo-400 flex items-center justify-center flex-shrink-0 text-xs font-bold mt-0.5">1</div>
                  <p className="text-xs leading-relaxed">
                    Tap the <strong className="text-indigo-300">Menu button <MoreVertical size={14} className="inline mx-1" /></strong> in top right corner of Chrome.
                  </p>
                </div>
                <div className="flex items-start gap-3">
                  <div className="w-6 h-6 rounded-full bg-indigo-500/20 text-indigo-400 flex items-center justify-center flex-shrink-0 text-xs font-bold mt-0.5">2</div>
                  <p className="text-xs leading-relaxed">
                    Tap <strong className="text-indigo-300">Install app</strong> or <strong className="text-indigo-300">Add to Home screen</strong>.
                  </p>
                </div>
                <div className="flex items-start gap-3">
                  <div className="w-6 h-6 rounded-full bg-indigo-500/20 text-indigo-400 flex items-center justify-center flex-shrink-0 text-xs font-bold mt-0.5">3</div>
                  <p className="text-xs leading-relaxed">
                    Confirm by tapping <strong className="text-indigo-300">Install</strong>.
                  </p>
                </div>
              </div>
            )}

            <button
              onClick={onClose}
              className="w-full py-3 rounded-xl bg-white/10 hover:bg-white/20 font-medium text-white text-sm transition-colors"
            >
              Got it
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
