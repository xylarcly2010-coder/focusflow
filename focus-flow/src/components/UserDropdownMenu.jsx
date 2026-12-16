import React, { useEffect, useRef } from 'react'
import { 
  Settings, HelpCircle, AlertTriangle, Moon, LogOut, 
  User, ChevronRight 
} from 'lucide-react'

export default function UserDropdownMenu({ 
  user, 
  isOpen, 
  onClose, 
  onSettings, 
  onHelp, 
  onReport, 
  onDisplay, 
  onLegal,
  onLogout 
}) {
  const dropdownRef = useRef(null)
  const animationRef = useRef(null)

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        onClose()
      }
    }
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside)
      // Trigger entrance animation
      animationRef.current?.classList.add('animate-in')
    } else {
      animationRef.current?.classList.remove('animate-in')
    }
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [isOpen, onClose])

  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden'
    } else {
      document.body.style.overflow = ''
    }
    return () => { document.body.style.overflow = '' }
  }, [isOpen])

  const menuItems = [
    { 
      id: 'settings', 
      label: 'Settings & privacy', 
      icon: Settings, 
      showChevron: true,
      onClick: onSettings 
    },
    { 
      id: 'help', 
      label: 'Help & support', 
      icon: HelpCircle, 
      showChevron: true,
      onClick: onHelp 
    },
    { 
      id: 'report', 
      label: 'Report a problem', 
      icon: AlertTriangle, 
      showChevron: false,
      shortcut: 'CTRL B',
      onClick: onReport 
    },
    { 
      id: 'display', 
      label: 'Display & accessibility', 
      icon: Moon, 
      showChevron: true,
      onClick: onDisplay 
    },
    { 
      id: 'logout', 
      label: 'Log out', 
      icon: LogOut, 
      showChevron: false,
      isDestructive: true,
      onClick: onLogout 
    },
  ]

  const footerLinks = [
    { label: 'Privacy', slug: 'privacy' },
    { label: 'Terms', slug: 'terms' },
    { label: 'Advertising', slug: 'advertising' },
    { label: 'Ad Choices', slug: 'adchoices' },
    { label: 'Cookies', slug: 'cookies' },
    { label: 'More', slug: 'more' },
  ]

  if (!isOpen) return null

  return (
    <>
      {/* Backdrop overlay */}
      <div 
        className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm animate-fade-in"
        onClick={onClose}
        aria-hidden="true"
      />
      
      {/* Dropdown Panel */}
      <div 
        ref={dropdownRef}
        className="fixed top-16 right-4 left-4 sm:left-auto z-50 w-[calc(100vw-32px)] sm:w-[300px] animate-slide-in"
        role="menu"
        aria-label="Account menu"
      >
        <div 
          ref={animationRef}
          className="bg-[#18191a] rounded-2xl border border-[#3e4042] shadow-2xl overflow-hidden"
        >
          {/* Profile Card */}
          <div className="bg-[#242526] p-5">
            <div className="flex items-center gap-4">
              {/* Avatar */}
              <div className="relative">
                <div className="w-10 h-10 rounded-full bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center text-white font-bold text-lg">
                  {user?.name?.charAt(0).toUpperCase() || 'U'}
                </div>
                <div className="absolute bottom-0 right-0 w-3.5 h-3.5 rounded-full bg-green-500 border-2 border-[#242526]" aria-label="Active" />
              </div>
              
              {/* Name */}
              <div className="flex-1 min-w-0">
                <p className="text-white font-semibold text-base truncate">{user?.name || 'User'}</p>
                <p className="text-[#b0b3b8] text-sm truncate mt-0.5">{user?.email || ''}</p>
              </div>
            </div>

            {/* Divider */}
            <div className="h-px bg-[#3e4042] my-4" role="separator" />

            {/* See all profiles button */}
            <button
              onClick={onSettings}
              className="w-full flex items-center justify-center gap-3 px-4 py-3 rounded-xl bg-[#3a3b3c] hover:bg-[#4e4f50] text-white text-sm font-medium transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
            >
              <User size={18} className="text-[#b0b3b8]" />
              <span>See all profiles</span>
              <ChevronRight size={16} className="text-[#b0b3b8]" />
            </button>
          </div>

          {/* Navigation List */}
          <nav className="px-3 py-2" role="navigation" aria-label="Account options">
            <ul className="space-y-1" role="list">
              {menuItems.map((item) => (
                <li key={item.id}>
                  <button
                    onClick={() => {
                      item.onClick?.()
                      onClose()
                    }}
                    className={`w-full flex items-center gap-4 px-4 py-3 rounded-xl text-left transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 group ${
                      item.isDestructive 
                        ? 'text-red-400 hover:bg-red-500/10' 
                        : 'text-white hover:bg-[#3a3b3c]'
                    }`}
                    role="menuitem"
                  >
                    {/* Icon container */}
                    <div className={`flex-shrink-0 w-9 h-9 rounded-xl flex items-center justify-center transition-colors duration-200 ${
                      item.isDestructive 
                        ? 'bg-red-500/10 text-red-400 group-hover:bg-red-500/20' 
                        : 'bg-[#3a3b3c] text-white group-hover:bg-[#4e4f50]'
                    }`}>
                      <item.icon size={20} />
                    </div>
                    
                    {/* Label & shortcut */}
                    <div className="flex-1 min-w-0 flex flex-col">
                      <span className="font-medium text-sm truncate">{item.label}</span>
                      {item.shortcut && (
                        <span className="text-[#b0b3b8] text-xs mt-0.5 font-mono">{item.shortcut}</span>
                      )}
                    </div>
                    
                    {/* Chevron */}
                    {item.showChevron && (
                      <ChevronRight size={18} className="text-[#b0b3b8] group-hover:text-white transition-colors" />
                    )}
                  </button>
                </li>
              ))}
            </ul>
          </nav>

          {/* Footer Divider */}
          <div className="h-px bg-[#3e4042] mx-3" role="separator" />

          {/* Footer Links */}
          <div className="px-4 py-3">
            <div className="flex flex-wrap gap-1.5 text-[#b0b3b8] text-xs leading-relaxed">
              {footerLinks.map((link, index) => (
                <React.Fragment key={link.label}>
                  <button
                    className="hover:text-white transition-colors underline-offset-2 hover:underline"
                    onClick={(e) => {
                      e.stopPropagation()
                      onLegal?.(link.slug)
                      onClose()
                    }}
                  >
                    {link.label}
                  </button>
                  {index < footerLinks.length - 1 && (
                    <span className="text-[#3e4042]">·</span>
                  )}
                </React.Fragment>
              ))}
            </div>
          </div>
        </div>
      </div>
    </>
  )
}
