import React, { useState } from 'react'
import { ShieldCheck, Lock, Mail, LogIn, Loader2, AlertCircle } from 'lucide-react'

const ADMIN_EMAIL = 'xylarsun@gmail.com'
// Hash of 'Bakika~1' using SHA-256
const ADMIN_PASSWORD_HASH = '5a5a30f9705ba8128b798a0f0df4d2cd3d1b67848bea7d8c2061d3aef8c9bdcd'

export default function AdminLogin({ onAuth }) {
  const [email, setEmail]   = useState(ADMIN_EMAIL)
  const [password, setPass] = useState('')
  const [error,    setError]     = useState('')
  const [loading,  setLoading]   = useState(false)

  const handleLogin = async (e) => {
    e.preventDefault()
    setError('')
    
    // Simple client-side hashing to match the stored hash
    const encoder = new TextEncoder()
    const data = encoder.encode(password)
    const hashBuffer = await crypto.subtle.digest('SHA-256', data)
    const hashArray = Array.from(new Uint8Array(hashBuffer))
    const hashHex = hashArray.map(b => b.toString(16).padStart(2, '0')).join('')

    if (email.trim().toLowerCase() !== ADMIN_EMAIL) {
      setError('This email is not authorized for admin access.')
      return
    }
    if (hashHex !== ADMIN_PASSWORD_HASH) {
      setError('Incorrect password.')
      return
    }

    setLoading(true)
    sessionStorage.setItem('focus_admin_session', JSON.stringify({ email: ADMIN_EMAIL, name: 'Admin' }))
    setTimeout(() => onAuth(), 300)
  }

  return (
    <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4">
      {/* background glow */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute top-0 left-1/3 w-96 h-96 bg-indigo-600/20 rounded-full blur-[120px]" />
        <div className="absolute bottom-0 right-1/4 w-72 h-72 bg-purple-600/15 rounded-full blur-[100px]" />
      </div>

      <div className="relative w-full max-w-sm">
        {/* card */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl shadow-black/50 overflow-hidden">

          {/* header */}
          <div className="p-6 border-b border-slate-800 flex items-center gap-4">
            <div className="w-11 h-11 rounded-xl bg-indigo-500/20 border border-indigo-500/30 flex items-center justify-center">
              <ShieldCheck size={22} className="text-indigo-400" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-white">Admin Access</h1>
              <p className="text-xs text-slate-500">Restricted — authorized accounts only</p>
            </div>
          </div>

          {/* form */}
          <form onSubmit={handleLogin} className="p-6 space-y-5">

            {/* email */}
            <div>
              <label htmlFor="admin-email" className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
                Email
              </label>
              <div className="relative">
                <Mail size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" />
                <input
                  id="admin-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={e => { setEmail(e.target.value); setError('') }}
                  readOnly
                  className="w-full bg-slate-800/80 border border-slate-700 rounded-xl pl-9 pr-4 py-2.5 text-sm text-slate-300
                             focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500/40 transition-colors cursor-not-allowed"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-bold text-slate-600 uppercase">locked</span>
              </div>
              <p className="mt-1 text-[11px] text-slate-500">
                {ADMIN_EMAIL} is the only authorized admin account.
              </p>
            </div>

            {/* password */}
            <div>
              <label htmlFor="admin-password" className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" />
                <input
                  id="admin-password"
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={e => { setPass(e.target.value); setError('') }}
                  placeholder="••••••••"
                  autoFocus
                  className="w-full bg-slate-800/80 border border-slate-700 rounded-xl pl-9 pr-4 py-2.5 text-sm text-white
                             placeholder-slate-600 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500/40 transition-colors"
                />
              </div>
            </div>

            {/* error */}
            {error && (
              <div className="flex items-start gap-2.5 p-3 rounded-lg bg-red-500/10 border border-red-500/30 animate-shake">
                <AlertCircle size={16} className="text-red-400 flex-shrink-0 mt-0.5" />
                <p className="text-xs text-red-300 leading-relaxed">{error}</p>
              </div>
            )}

            {/* submit */}
            <button
              type="submit"
              disabled={loading}
              className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl
                        bg-indigo-600 hover:bg-indigo-500 active:bg-indigo-700
                        text-white font-semibold text-sm
                        shadow-lg shadow-indigo-600/30
                        transition-all duration-200
                        disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {loading ? (
                <><Loader2 size={16} className="animate-spin" /> Verifying…</>
              ) : (
                <><LogIn size={16} /> Sign in</>
              )}
            </button>
          </form>
        </div>

        <p className="text-center text-[11px] text-slate-600 mt-4">
          Focus Flow · Admin Console · v1.2.0
        </p>
      </div>
    </div>
  )
}
