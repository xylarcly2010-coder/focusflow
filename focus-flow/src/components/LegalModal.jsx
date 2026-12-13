import React from 'react'
import { X, FileText } from 'lucide-react'

const content = {
  privacy: {
    title: 'Privacy',
    body: [
      'Focus Flow stores your account, tasks, timer sessions and preferences in your browser on this device. No personal data is sold or shared.',
      'If you create an account, your name and email are used only to identify you inside the app. Passwords are stored locally on your device.',
      'Clearing your browser storage removes all local data. You can also delete everything from the admin console (Clear ALL Data).',
    ],
  },
  terms: {
    title: 'Terms of service',
    body: [
      'Focus Flow is provided as-is for personal productivity use. There is no uptime guarantee and no warranty of fitness for a particular purpose.',
      'You agree not to abuse the service, attempt to disrupt it, or use it for unlawful activity.',
      'These terms may change as the app evolves. Continued use after changes means you accept the updated terms.',
    ],
  },
  advertising: {
    title: 'Advertising',
    body: [
      'Focus Flow does not display third-party ads and does not use advertising trackers.',
      'If advertising is introduced in the future, this page will describe the partners involved and the controls available to you.',
    ],
  },
  adchoices: {
    title: 'Ad choices',
    body: [
      'Because Focus Flow shows no ads, there are no advertising cookies or personalised ad profiles to manage.',
      'You can still limit tracking globally through your browser settings or an ad blocker.',
    ],
  },
  cookies: {
    title: 'Cookies',
    body: [
      'Focus Flow does not set advertising or analytics cookies. The app uses local storage to remember your login, tasks, timer settings, theme and display preferences.',
      'Local storage never leaves your device and can be cleared at any time from your browser settings.',
    ],
  },
  more: {
    title: 'More',
    body: [
      'Focus Flow v1.0.0 — a minimalist Pomodoro timer with task tracking, focus history and a daily verse.',
      'Keyboard shortcut: Ctrl/Cmd + B opens the problem report form.',
      'Questions? Open Help & support from the profile menu.',
    ],
  },
}

export default function LegalModal({ type, onClose }) {
  if (!type) return null
  const page = content[type] || content.more

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/70 backdrop-blur-md p-4 animate-fade-in">
      <div className="relative w-full max-w-lg bg-slate-900 border border-white/20 rounded-2xl shadow-2xl text-white max-h-[85vh] flex flex-col">
        <div className="flex items-center justify-between p-5 border-b border-white/10">
          <div className="flex items-center gap-2">
            <FileText size={20} className="text-indigo-400" />
            <h3 className="text-lg font-bold">{page.title}</h3>
          </div>
          <button onClick={onClose} className="p-2 rounded-full hover:bg-white/10 text-white/70 hover:text-white" aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-3">
          {page.body.map((paragraph, i) => (
            <p key={i} className="text-sm leading-relaxed text-white/75">{paragraph}</p>
          ))}
        </div>

        <div className="p-5 border-t border-white/10">
          <button onClick={onClose} className="w-full py-3 rounded-xl bg-white/10 hover:bg-white/20 font-medium text-sm transition-colors">
            Close
          </button>
        </div>
      </div>
    </div>
  )
}
