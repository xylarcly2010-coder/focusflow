import React, { useEffect, useState } from 'react'
import { Download, X } from 'lucide-react'
import InstallModal from './InstallModal'

/**
 * Prominent PWA install button.
 * variant="floating" -> fixed pill shown above the bottom navigation on every view.
 * If the browser exposes the native install prompt it is used, otherwise the
 * InstallModal opens with per-platform instructions (iOS / Android / desktop).
 */
export default function InstallButton({ variant = 'floating', className = '' }) {
  const [deferredPrompt, setDeferredPrompt] = useState(null)
  const [installed, setInstalled] = useState(false)
  const [showModal, setShowModal] = useState(false)
  const [dismissed, setDismissed] = useState(
    () => sessionStorage.getItem('installButtonDismissed') === '1'
  )

  useEffect(() => {
    if (window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone) {
      setInstalled(true)
    }

    const handleBeforeInstall = (e) => {
      e.preventDefault()
      setDeferredPrompt(e)
    }
    const handleInstalled = () => {
      setInstalled(true)
      setDeferredPrompt(null)
    }

    window.addEventListener('beforeinstallprompt', handleBeforeInstall)
    window.addEventListener('appinstalled', handleInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall)
      window.removeEventListener('appinstalled', handleInstalled)
    }
  }, [])

  const handleClick = async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt()
      const { outcome } = await deferredPrompt.userChoice
      if (outcome === 'accepted') setInstalled(true)
      setDeferredPrompt(null)
    } else {
      setShowModal(true)
    }
  }

  const handleDismiss = () => {
    setDismissed(true)
    sessionStorage.setItem('installButtonDismissed', '1')
  }

  if (installed) return null
  if (variant === 'floating' && dismissed) return null

  const buttonClass =
    'flex items-center gap-2 px-5 py-3 rounded-full font-semibold text-white text-sm ' +
    'bg-gradient-to-r from-indigo-500 to-purple-600 hover:from-indigo-600 hover:to-purple-700 ' +
    'shadow-lg shadow-indigo-500/30 backdrop-blur-md border border-white/20 ' +
    'transition-all duration-300 hover:scale-105 active:scale-95'

  return (
    <>
      {variant === 'floating' ? (
        <div className={`fixed bottom-20 left-1/2 -translate-x-1/2 z-[70] flex items-center gap-1.5 ${className}`}>
          <button onClick={handleClick} className={buttonClass} aria-label="Install Focus Flow app">
            <Download size={16} />
            <span>Install App</span>
          </button>
          <button
            onClick={handleDismiss}
            className="w-8 h-8 rounded-full bg-slate-900/70 backdrop-blur-md border border-white/20 text-white/70 hover:text-white hover:bg-slate-900 flex items-center justify-center transition-colors"
            aria-label="Dismiss install button"
          >
            <X size={14} />
          </button>
        </div>
      ) : (
        <button onClick={handleClick} className={`${buttonClass} ${className}`} aria-label="Install Focus Flow app">
          <Download size={16} />
          <span>Install App</span>
        </button>
      )}

      <InstallModal isOpen={showModal} onClose={() => setShowModal(false)} />
    </>
  )
}
