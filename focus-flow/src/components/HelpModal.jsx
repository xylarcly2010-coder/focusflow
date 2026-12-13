import React, { useState } from 'react'
import { X, HelpCircle, ChevronDown, MessageSquareWarning } from 'lucide-react'

const faqs = [
  {
    q: 'How does the focus timer work?',
    a: 'Pick a duration from the Focus / Short Break / Long Break tabs, then press play. Your focus time is recorded automatically when a session completes, pauses, or is skipped.',
  },
  {
    q: 'How do I track time for a task?',
    a: 'Click a task in the Tasks panel to mark it active. Every focus session you run while it is active is added to that task, and the total appears under the task name.',
  },
  {
    q: 'Where is my focus history stored?',
    a: 'Your sessions are saved in the Calendar tab and stored on this device. Clearing browser data or using Clear ALL Data in the admin console removes them.',
  },
  {
    q: 'How do I install Focus Flow as an app?',
    a: 'Use the Install App button on the main page. On Android and desktop Chrome/Edge it installs in one tap; on iPhone use Share → Add to Home Screen (Apple does not allow automatic installs).',
  },
  {
    q: 'I forgot my password — what now?',
    a: 'Accounts are stored on this device. If you cannot sign in, create a new account with the same email after clearing the old entry, or contact support with the form below.',
  },
]

export default function HelpModal({ isOpen, onClose, onReport }) {
  const [openIndex, setOpenIndex] = useState(0)

  if (!isOpen) return null

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/70 backdrop-blur-md p-4 animate-fade-in">
      <div className="relative w-full max-w-lg bg-slate-900 border border-white/20 rounded-2xl shadow-2xl text-white max-h-[85vh] flex flex-col">
        <div className="flex items-center justify-between p-5 border-b border-white/10">
          <div className="flex items-center gap-2">
            <HelpCircle size={20} className="text-indigo-400" />
            <h3 className="text-lg font-bold">Help & support</h3>
          </div>
          <button onClick={onClose} className="p-2 rounded-full hover:bg-white/10 text-white/70 hover:text-white" aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-2">
          {faqs.map((faq, i) => (
            <div key={faq.q} className="border border-white/10 rounded-xl overflow-hidden">
              <button
                onClick={() => setOpenIndex(openIndex === i ? -1 : i)}
                className="w-full flex items-center justify-between gap-3 p-4 text-left text-sm font-medium hover:bg-white/5"
                aria-expanded={openIndex === i}
              >
                <span>{faq.q}</span>
                <ChevronDown size={16} className={`flex-shrink-0 transition-transform ${openIndex === i ? 'rotate-180' : ''}`} />
              </button>
              {openIndex === i && (
                <p className="px-4 pb-4 text-xs leading-relaxed text-white/70">{faq.a}</p>
              )}
            </div>
          ))}

          <div className="pt-2 text-xs text-white/50">
            Focus Flow v1.0.0 — still stuck? Send us a report and we will look into it.
          </div>
        </div>

        <div className="p-5 border-t border-white/10">
          <button
            onClick={() => { onClose(); onReport?.() }}
            className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-indigo-500 hover:bg-indigo-600 font-semibold text-sm transition-colors"
          >
            <MessageSquareWarning size={16} /> Report a problem
          </button>
        </div>
      </div>
    </div>
  )
}
