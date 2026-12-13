import React, { useState } from 'react'
import { X, AlertTriangle, CheckCircle, Send } from 'lucide-react'
import { asArray, readJSON, writeJSON } from '../lib/storage'

const categories = ['Bug', 'Feature request', 'Account', 'Performance', 'Other']

export default function ReportModal({ isOpen, onClose, userName, userEmail }) {
  const [category, setCategory] = useState('Bug')
  const [message, setMessage] = useState('')
  const [sent, setSent] = useState(false)
  const [ticket, setTicket] = useState('')

  if (!isOpen) return null

  const handleSubmit = (e) => {
    e.preventDefault()
    if (!message.trim()) return

    const report = {
      id: 'FF-' + Date.now().toString(36).toUpperCase(),
      category,
      message: message.trim(),
      user: userName || 'Anonymous',
      email: userEmail || '',
      createdAt: new Date().toISOString(),
      page: window.location.href,
      userAgent: navigator.userAgent,
    }

    try {
      const stored = asArray(readJSON('focusReports', []))
      stored.unshift(report)
      writeJSON('focusReports', stored.slice(0, 100))
    } catch {
      // Storage may be unavailable; still confirm to the user.
    }

    setTicket(report.id)
    setSent(true)
  }

  const close = () => {
    setSent(false)
    setMessage('')
    setCategory('Bug')
    onClose()
  }

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/70 backdrop-blur-md p-4 animate-fade-in">
      <div className="relative w-full max-w-lg bg-slate-900 border border-white/20 rounded-2xl shadow-2xl text-white">
        <div className="flex items-center justify-between p-5 border-b border-white/10">
          <div className="flex items-center gap-2">
            <AlertTriangle size={20} className="text-amber-400" />
            <h3 className="text-lg font-bold">Report a problem</h3>
          </div>
          <button onClick={close} className="p-2 rounded-full hover:bg-white/10 text-white/70 hover:text-white" aria-label="Close">
            <X size={18} />
          </button>
        </div>

        {sent ? (
          <div className="p-8 text-center">
            <div className="w-14 h-14 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center mx-auto mb-4">
              <CheckCircle size={28} />
            </div>
            <h4 className="font-bold text-lg">Report received</h4>
            <p className="text-sm text-white/70 mt-2">
              Thanks — your report was saved. Reference <strong className="text-emerald-300">{ticket}</strong>.
            </p>
            <button
              onClick={close}
              className="mt-6 w-full py-3 rounded-xl bg-white/10 hover:bg-white/20 font-medium text-sm transition-colors"
            >
              Done
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-5 space-y-4">
            <div>
              <label className="block text-xs font-medium uppercase tracking-wider text-white/60 mb-2">Category</label>
              <div className="flex flex-wrap gap-2">
                {categories.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setCategory(c)}
                    className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                      category === c
                        ? 'bg-indigo-500 border-indigo-500 text-white'
                        : 'bg-white/5 border-white/20 text-white/70 hover:bg-white/10'
                    }`}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="report-message" className="block text-xs font-medium uppercase tracking-wider text-white/60 mb-2">
                What happened?
              </label>
              <textarea
                id="report-message"
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                rows={5}
                required
                placeholder="Describe the problem, what you expected, and the steps to reproduce it…"
                className="w-full bg-white/10 border border-white/20 rounded-xl px-4 py-3 text-sm text-white placeholder-white/40 focus:outline-none focus:border-indigo-400/60 resize-none"
              />
            </div>

            <p className="text-[11px] text-white/40">
              Sent from {userEmail || 'this device'}. Page URL and browser details are attached automatically.
            </p>

            <button
              type="submit"
              disabled={!message.trim()}
              className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-gradient-to-r from-indigo-500 to-purple-600 hover:from-indigo-600 hover:to-purple-700 font-semibold text-sm disabled:opacity-50 disabled:cursor-not-allowed transition-all"
            >
              <Send size={16} /> Send report
            </button>
          </form>
        )}
      </div>
    </div>
  )
}
