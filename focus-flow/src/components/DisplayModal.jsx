import React, { useEffect, useState } from 'react'
import { X, Monitor, Moon, Sun, Type, ZapOff } from 'lucide-react'
import { readJSON, writeJSON } from '../lib/storage'

const textSizes = [
  { id: 'small', label: 'Small', px: '14px' },
  { id: 'default', label: 'Default', px: '16px' },
  { id: 'large', label: 'Large', px: '18px' },
]

const applyTextSize = (px) => {
  document.documentElement.style.fontSize = px
}

const applyReduceMotion = (enabled) => {
  document.documentElement.classList.toggle('reduce-motion', enabled)
}

export default function DisplayModal({ isOpen, onClose, darkMode, onDarkToggle }) {
  const [textSize, setTextSize] = useState(() => localStorage.getItem('textSize') || 'default')
  const [reduceMotion, setReduceMotion] = useState(() => readJSON('reduceMotion', false))

  useEffect(() => {
    if (!isOpen) return
    setTextSize(localStorage.getItem('textSize') || 'default')
    setReduceMotion(readJSON('reduceMotion', false))
  }, [isOpen])

  if (!isOpen) return null

  const handleTextSize = (id) => {
    setTextSize(id)
    localStorage.setItem('textSize', id)
    const px = textSizes.find((s) => s.id === id)?.px || '16px'
    applyTextSize(px)
  }

  const handleReduceMotion = () => {
    const next = !reduceMotion
    setReduceMotion(next)
    writeJSON('reduceMotion', next)
    applyReduceMotion(next)
  }

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/70 backdrop-blur-md p-4 animate-fade-in">
      <div className="relative w-full max-w-md bg-slate-900 border border-white/20 rounded-2xl shadow-2xl text-white">
        <div className="flex items-center justify-between p-5 border-b border-white/10">
          <div className="flex items-center gap-2">
            <Monitor size={20} className="text-indigo-400" />
            <h3 className="text-lg font-bold">Display & accessibility</h3>
          </div>
          <button onClick={onClose} className="p-2 rounded-full hover:bg-white/10 text-white/70 hover:text-white" aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="p-5 space-y-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              {darkMode ? <Moon size={18} className="text-indigo-400" /> : <Sun size={18} className="text-amber-400" />}
              <div>
                <p className="text-sm font-medium">Dark mode</p>
                <p className="text-xs text-white/50">Switch between light and dark themes</p>
              </div>
            </div>
            <button
              onClick={() => onDarkToggle?.(!darkMode)}
              role="switch"
              aria-checked={darkMode}
              className={`w-12 h-6 rounded-full p-1 transition-colors ${darkMode ? 'bg-indigo-500' : 'bg-white/20'}`}
            >
              <span className={`block w-4 h-4 bg-white rounded-full transition-transform ${darkMode ? 'translate-x-6' : 'translate-x-0'}`} />
            </button>
          </div>

          <div>
            <div className="flex items-center gap-3 mb-3">
              <Type size={18} className="text-indigo-400" />
              <div>
                <p className="text-sm font-medium">Text size</p>
                <p className="text-xs text-white/50">Make text easier to read</p>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {textSizes.map((size) => (
                <button
                  key={size.id}
                  onClick={() => handleTextSize(size.id)}
                  className={`py-2 rounded-xl text-sm font-medium border transition-colors ${
                    textSize === size.id
                      ? 'bg-indigo-500 border-indigo-500 text-white'
                      : 'bg-white/5 border-white/20 text-white/70 hover:bg-white/10'
                  }`}
                >
                  {size.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <ZapOff size={18} className="text-indigo-400" />
              <div>
                <p className="text-sm font-medium">Reduce motion</p>
                <p className="text-xs text-white/50">Disable animations and transitions</p>
              </div>
            </div>
            <button
              onClick={handleReduceMotion}
              role="switch"
              aria-checked={reduceMotion}
              className={`w-12 h-6 rounded-full p-1 transition-colors ${reduceMotion ? 'bg-indigo-500' : 'bg-white/20'}`}
            >
              <span className={`block w-4 h-4 bg-white rounded-full transition-transform ${reduceMotion ? 'translate-x-6' : 'translate-x-0'}`} />
            </button>
          </div>
        </div>

        <div className="p-5 border-t border-white/10">
          <button onClick={onClose} className="w-full py-3 rounded-xl bg-white/10 hover:bg-white/20 font-medium text-sm transition-colors">
            Done
          </button>
        </div>
      </div>
    </div>
  )
}
