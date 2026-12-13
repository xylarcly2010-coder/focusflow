import React, { useEffect, useState } from 'react'
import { Download, X } from 'lucide-react'
import InstallModal from './InstallModal'
import {
  getDeferredPrompt,
  isInstalled,
  onInstalled,
  onPromptAvailable,
  promptInstall,
} from '../pwa-install'

/**
 * One-tap PWA install button.
 * - Chrome / Edge / Android: fires the browser's native install prompt (auto install).
 * - iOS Safari: no install API exists, so a compact helper sheet is shown.
 */
export default function InstallButton({ variant = 'floating', className = '' }) {
  const [canAutoInstall, setCanAutoInstall] = useState(() => Boolean(getDeferredPrompt()))
  const [installed, setInstalled] = useState(isInstalled)
  const [showModal, setShowModal] = useState(false)
  const [isIos, setIsIos] = useState(false)
  const [dismissed, setDismissed] = useState(
    () => sessionStorage.getItem('installButtonDismissed') === '1'
  )

  useEffect(() => {
    const ua = navigator.userAgent.toLowerCase()
    setIsIos(/iphone|ipad|ipod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1))

    const unsubscribePrompt = onPromptAvailable(() => setCanAutoInstall(true))
    const unsubscribeInstalled = onInstalled(() => {
      setInstalled(true)
      setCanAutoInstall(false)
    })
    return () => {
      unsubscribePrompt()
      unsubscribeInstalled()
    }
  }, [])

  const handleClick = async () => {
    if (canAutoInstall) {
      const outcome = await promptInstall()
      if (outcome === 'accepted') {
        setInstalled(true)
        setCanAutoInstall(false)
        return
      }
      if (outcome === 'dismissed') return
    }
    // No native prompt available (iOS / unsupported browser).
    setShowModal(true)
  }

  const handleDismiss = () => {
    setDismissed(true)
    sessionStorage.setItem('installButtonDismissed', '1')
  }

  // Already installed as an app -> nothing to offer.
  if (installed) return null
  // No install API and not iOS -> this browser cannot install a PWA at all.
  if (!canAutoInstall && !isIos) return null
  if (variant === 'floating' && dismissed) return null

  const buttonClass =
    'flex items-center gap-2 px-4 sm:px-5 py-3 rounded-full font-semibold text-white text-sm ' +
    'bg-gradient-to-r from-indigo-500 to-purple-600 hover:from-indigo-600 hover:to-purple-700 ' +
    'shadow-lg shadow-indigo-500/30 backdrop-blur-md border border-white/20 ' +
    'transition-all duration-300 hover:scale-105 active:scale-95'

  return (
    <>
      {variant === 'floating' ? (
        <div className={`fixed right-3 top-1/2 -translate-y-1/2 z-[70] flex flex-col items-center gap-2 sm:right-6 ${className}`}>
          <button onClick={handleClick} className={buttonClass} aria-label="Install Focus Flow app">
            <Download size={16} />
            <span className="hidden sm:inline">Install App</span>
          </button>
          <button
            onClick={handleDismiss}
            className="hidden sm:flex w-8 h-8 rounded-full bg-slate-900/70 backdrop-blur-md border border-white/20 text-white/70 hover:text-white hover:bg-slate-900 items-center justify-center transition-colors"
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
