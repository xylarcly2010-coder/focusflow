import React, { useState, useEffect } from 'react'
import { 
  LayoutDashboard, 
  Users, 
  Settings, 
  Bell, 
  ShieldAlert, 
  Activity, 
  Trash2, 
  Save,
  Globe,
  Database,
  Moon,
  Sun,
  Loader2,
  AlertCircle,
  CheckCircle,
  LogOut
} from 'lucide-react'
import AdminLogin from './AdminLogin'

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:3001/api'

const StatCard = ({ title, value, icon: Icon, color }) => (
  <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100">
    <div className="flex items-center justify-between">
      <div>
        <p className="text-sm font-medium text-gray-500 uppercase tracking-wider">{title}</p>
        <h3 className="text-3xl font-bold mt-1 text-gray-800">{value}</h3>
      </div>
      <div className={`p-3 rounded-xl ${color}`}>
        <Icon size={24} className="text-white" />
      </div>
    </div>
  </div>
)

const Toast = ({ message, type, onClose }) => (
  <div className={`fixed bottom-6 right-6 z-50 flex items-center gap-3 px-4 py-3 rounded-xl shadow-lg animate-slide-in ${type === 'success' ? 'bg-emerald-500' : 'bg-red-500'} text-white`}>
    {type === 'success' ? <CheckCircle size={20} /> : <AlertCircle size={20} />}
    <span className="font-medium">{message}</span>
    <button onClick={onClose} className="ml-2 opacity-80 hover:opacity-100">×</button>
  </div>
)

export default function AdminApp() {
  // --- auth state ---
  const [authed, setAuthed] = useState(() => {
    try { return !!sessionStorage.getItem('focus_admin_session') } catch { return false }
  })
  const [adminUser, setAdminUser] = useState(() => {
    try { return JSON.parse(sessionStorage.getItem('focus_admin_session')) || null } catch { return null }
  })
  const handleAuth = () => {
    try { setAdminUser(JSON.parse(sessionStorage.getItem('focus_admin_session'))) } catch { /* noop */ }
    setAuthed(true)
  }
  const handleLogout = () => {
    sessionStorage.removeItem('focus_admin_session')
    setAuthed(false)
    setAdminUser(null)
  }

  // --- dashboard state ---
  const [activeTab, setActiveTab] = useState('dashboard')
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [siteConfig, setSiteConfig] = useState({
    announcement: 'Welcome to Focus Flow v1.0!',
    maintenanceMode: false,
    globalTheme: 'default',
    isDark: true
  })
  const [stats, setStats] = useState({
    totalUsers: 0,
    activeTasks: 0,
    focusSessions: 0,
    uptime: '99.9%'
  })
  const [users, setUsers] = useState([])
  const [loading, setLoading] = useState(true)
  const [toast, setToast] = useState(null)

  const showToast = (message, type = 'success') => {
    setToast({ message, type })
    setTimeout(() => setToast(null), 4000)
  }

  // Fetch all data from API
  const fetchAllData = async () => {
    try {
      const headers = {
        'x-api-key': '28dea7889ca894eeaf206f92237f4cf01e8ee616722b8574' // In a real app, this would be managed via secure session or vault
      }
      const [configRes, usersRes, tasksRes, logsRes] = await Promise.all([
        fetch(`${API_BASE}/config`),
        fetch(`${API_BASE}/users`),
        fetch(`${API_BASE}/tasks`),
        fetch(`${API_BASE}/logs`)
      ])
      
      const config = await configRes.json()
      const userData = await usersRes.json()
      const taskData = await tasksRes.json()
      const logData = await logsRes.json()
      
      setSiteConfig(config)
      setUsers(userData)
      setStats({
        totalUsers: userData.length,
        activeTasks: taskData.filter(t => !t.completed).length,
        focusSessions: logData.length,
        uptime: '99.9%'
      })
    } catch (err) {
      console.error('Failed to fetch data:', err)
      showToast('Failed to connect to API server', 'error')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchAllData()
    
    // Poll for updates every 10 seconds
    const interval = setInterval(fetchAllData, 10000)
    return () => clearInterval(interval)
  }, [])

  const handleConfigChange = (key, value) => {
    setSiteConfig(prev => ({ ...prev, [key]: value }))
  }

  const saveConfig = async () => {
    try {
      const res = await fetch(`${API_BASE}/config`, {
        method: 'PUT',
        headers: { 
          'Content-Type': 'application/json',
          'x-api-key': '28dea7889ca894eeaf206f92237f4cf01e8ee616722b8574'
        },
        body: JSON.stringify(siteConfig)
      })
      if (res.ok) {
        showToast('Site configuration updated successfully!')
      } else {
        showToast('Failed to update configuration', 'error')
      }
    } catch (err) {
      showToast('Network error', 'error')
    }
  }

  const handleDeleteUser = async (id) => {
    if (!window.confirm('Delete this user?')) return
    try {
      await fetch(`${API_BASE}/users/${id}`, { method: 'DELETE' })
      setUsers(prev => prev.filter(u => u.id !== id))
      showToast('User deleted')
    } catch (err) {
      showToast('Failed to delete user', 'error')
    }
  }

  const handleWipeAll = async () => {
    if (!window.confirm('⚠️ This will DELETE ALL user data (tasks, logs, users). This cannot be undone!')) return
    if (!window.confirm('Are you absolutely sure? Type "DELETE" in your head to confirm.')) return
    
    try {
      await fetch(`${API_BASE}/admin/wipe`, { 
        method: 'DELETE',
        headers: { 'x-api-key': '28dea7889ca894eeaf206f92237f4cf01e8ee616722b8574' }
      })
      showToast('All user data has been wiped')
      fetchAllData()
    } catch (err) {
      showToast('Failed to wipe data', 'error')
    }
  }

  const handleClearLogs = async () => {
    if (!window.confirm('Clear all focus logs/heatmap data?')) return
    try {
      await fetch(`${API_BASE}/admin/logs`, { 
        method: 'DELETE',
        headers: { 'x-api-key': '28dea7889ca894eeaf206f92237f4cf01e8ee616722b8574' }
      })
      showToast('All logs cleared')
      fetchAllData()
    } catch (err) {
      showToast('Failed to clear logs', 'error')
    }
  }

  const sidebarItems = [
    { id: 'dashboard', icon: LayoutDashboard, label: 'Dashboard' },
    { id: 'controls', icon: Globe, label: 'Site Controls' },
    { id: 'users', icon: Users, label: 'User Management' },
    { id: 'database', icon: Database, label: 'Database' },
    { id: 'settings', icon: Settings, label: 'Settings' },
  ]

  // --- conditional: show login screen if not authenticated ---
  if (!authed) {
    return <AdminLogin onAuth={handleAuth} />
  }

  return (
    <div className="flex min-h-screen bg-gray-50 font-sans text-gray-900">
      {/* Mobile sidebar backdrop */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-40 bg-black/50 md:hidden" onClick={() => setSidebarOpen(false)} aria-hidden="true" />
      )}

      {/* Sidebar - responsive drawer */}
      <aside className={`fixed inset-y-0 left-0 z-50 w-64 bg-slate-900 text-white flex flex-col transform transition-transform duration-300 md:relative md:translate-x-0 ${
        sidebarOpen ? 'translate-x-0' : '-translate-x-full'
      }`}>
        <div className="p-6 md:p-8 border-b border-slate-800 md:border-none flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 bg-indigo-500 rounded-lg flex items-center justify-center font-bold">F</div>
            <span className="text-xl font-bold tracking-tight">FocusAdmin</span>
          </div>
          <button 
            onClick={() => setSidebarOpen(false)}
            className="md:hidden p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white"
            aria-label="Close sidebar"
          >
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
          </button>
        </div>

        <nav className="flex-1 px-4 space-y-2 py-4 md:py-0">
          {sidebarItems.map(item => (
            <button
              key={item.id}
              onClick={() => { setActiveTab(item.id); setSidebarOpen(false); }}
              className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-all ${
                activeTab === item.id
                  ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/20'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800'
              }`}
            >
              <item.icon size={20} />
              <span className="font-medium">{item.label}</span>
            </button>
          ))}
        </nav>

        <div className="p-6 border-t border-slate-800">
          <div className="bg-slate-800 rounded-xl p-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-indigo-500/20 border border-indigo-500/40 flex items-center justify-center font-bold text-indigo-400 text-sm">
                {(adminUser?.email || 'A').charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-white truncate">{adminUser?.email || 'Admin'}</p>
                <p className="text-[10px] text-slate-500">Root Access</p>
              </div>
            </div>
            <button
              onClick={handleLogout}
              className="mt-3 w-full flex items-center justify-center gap-2 py-2 rounded-lg bg-slate-700/50 hover:bg-slate-700 text-slate-300 text-xs font-semibold transition-colors"
            >
              <LogOut size={14} />
              Sign out
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 overflow-y-auto p-4 md:p-8 pb-[calc(4rem+env(safe-area-inset-bottom))]">
        {/* Mobile header with menu button */}
        <header className="flex items-center justify-between mb-6 md:mb-8">
          <button 
            onClick={() => setSidebarOpen(true)}
            className="md:hidden p-2 rounded-lg bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
            aria-label="Open menu"
          >
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" /></svg>
          </button>
          <div className="md:ml-4">
            <h1 className="text-xl md:text-2xl font-bold text-slate-800 capitalize">{activeTab}</h1>
            <p className="text-slate-500 text-sm">Managing focus-flow.app</p>
          </div>
          <div className="flex items-center gap-4">
            <button className="p-2 text-slate-400 hover:text-slate-600 relative min-h-[44px] min-w-[44px] flex items-center justify-center">
              <Bell size={20} />
              <span className="absolute top-2 right-2 w-2 h-2 bg-red-500 rounded-full border-2 border-white"></span>
            </button>
            <div className="hidden md:block h-8 w-px bg-slate-200 mx-2"></div>
            <div className="text-right hidden md:block">
              <p className="text-xs font-bold text-green-500">SYSTEM ONLINE</p>
              <p className="text-[10px] text-slate-400">v1.2.0-stable</p>
            </div>
          </div>
        </header>
        <header className="flex items-center justify-between mb-8">
          <div>
            <h1 className="text-2xl font-bold text-slate-800 capitalize">{activeTab}</h1>
            <p className="text-slate-500 text-sm">Managing focus-flow.app</p>
          </div>
          <div className="flex items-center gap-4">
            <button className="p-2 text-slate-400 hover:text-slate-600 relative">
              <Bell size={20} />
              <span className="absolute top-2 right-2 w-2 h-2 bg-red-500 rounded-full border-2 border-white"></span>
            </button>
            <div className="h-8 w-px bg-slate-200 mx-2"></div>
            <div className="text-right">
              <p className="text-xs font-bold text-green-500">SYSTEM ONLINE</p>
              <p className="text-[10px] text-slate-400">v1.2.0-stable</p>
            </div>
          </div>
        </header>

        {loading && (
          <div className="flex items-center justify-center h-64">
            <Loader2 className="w-8 h-8 text-indigo-500 animate-spin" />
          </div>
        )}

        {!loading && activeTab === 'dashboard' && (
          <div className="space-y-8">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
              <StatCard title="Total Users" value={stats.totalUsers} icon={Users} color="bg-blue-500" />
              <StatCard title="Active Tasks" value={stats.activeTasks} icon={Activity} color="bg-indigo-500" />
              <StatCard title="Focus Sessions" value={stats.focusSessions} icon={LayoutDashboard} color="bg-emerald-500" />
              <StatCard title="Server Uptime" value={stats.uptime} icon={Globe} color="bg-amber-500" />
            </div>

            <div className="grid grid-cols-3 gap-8">
              <div className="col-span-2 bg-white p-8 rounded-2xl border border-gray-100 shadow-sm">
                <h3 className="font-bold text-lg mb-6 flex items-center gap-2">
                  <Activity size={18} className="text-indigo-500" /> System Activity
                </h3>
                <div className="h-48 bg-slate-50 rounded-xl flex items-end justify-between p-6 gap-2">
                  {[40, 70, 45, 90, 65, 80, 50, 75, 40, 95, 60, 85].map((h, i) => {
                    const heightCls = { 40: 'h-[40%]', 70: 'h-[70%]', 45: 'h-[45%]', 90: 'h-[90%]', 65: 'h-[65%]', 80: 'h-[80%]', 50: 'h-[50%]', 75: 'h-[75%]', 95: 'h-[95%]', 60: 'h-[60%]', 85: 'h-[85%]' }[h];
                    return (
                    <div key={i} className={`w-full bg-indigo-500/20 rounded-t-md relative group hover:bg-indigo-500 transition-colors ${heightCls}`}>
                      <div className="absolute -top-8 left-1/2 -translate-x-1/2 bg-slate-800 text-white text-[10px] px-2 py-1 rounded opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap">
                        {h} Users
                      </div>
                    </div>
                    );
                  })}
                </div>
                <div className="flex justify-between mt-4 text-[10px] font-bold text-slate-400 uppercase tracking-widest px-2">
                  <span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span><span>Sat</span><span>Sun</span>
                </div>
              </div>

              <div className="bg-white p-8 rounded-2xl border border-gray-100 shadow-sm">
                <h3 className="font-bold text-lg mb-6 flex items-center gap-2">
                  <ShieldAlert size={18} className="text-red-500" /> Security Log
                </h3>
                <div className="space-y-4">
                  {[
                    { msg: 'New login from London', time: '2m ago', type: 'info' },
                    { msg: 'API Key reset requested', time: '14m ago', type: 'warn' },
                    { msg: 'Database backup completed', time: '1h ago', type: 'success' },
                    { msg: 'Failed login attempt', time: '3h ago', type: 'error' },
                  ].map((log, i) => (
                    <div key={i} className="flex gap-3">
                      <div className={`w-1.5 h-1.5 rounded-full mt-1.5 ${
                        log.type === 'error' ? 'bg-red-500' : log.type === 'warn' ? 'bg-amber-500' : 'bg-emerald-500'
                      }`} />
                      <div>
                        <p className="text-xs font-medium text-slate-700">{log.msg}</p>
                        <p className="text-[10px] text-slate-400">{log.time}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {!loading && activeTab === 'controls' && (
          <div className="max-w-3xl">
            <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
              <div className="p-8 border-b border-gray-100 bg-slate-50">
                <h3 className="text-xl font-bold">Global Website Controls</h3>
                <p className="text-sm text-slate-500">Configure settings that affect all users in real-time.</p>
              </div>
              
              <div className="p-8 space-y-8">
                <div className="space-y-3">
                  <label className="text-sm font-bold text-slate-700 uppercase tracking-wider">Site Announcement</label>
                  <div className="relative">
                    <Bell className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                    <input 
                      type="text" 
                      value={siteConfig.announcement}
                      onChange={(e) => handleConfigChange('announcement', e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-6 py-4 pl-12 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all"
                      placeholder="Enter announcement text..."
                    />
                  </div>
                  <p className="text-xs text-slate-400 italic">This message will appear at the top of the user website.</p>
                </div>

                <div className="grid grid-cols-2 gap-8 pt-4">
                  <div className="flex items-center justify-between p-4 bg-slate-50 rounded-xl border border-slate-100">
                    <div>
                      <p className="font-bold text-slate-800">Maintenance Mode</p>
                      <p className="text-xs text-slate-500 text-balance">Lock the site for all users</p>
                    </div>
                    <button 
                      onClick={() => handleConfigChange('maintenanceMode', !siteConfig.maintenanceMode)}
                      className={`w-12 h-6 rounded-full p-1 transition-colors ${siteConfig.maintenanceMode ? 'bg-red-500' : 'bg-slate-300'}`}
                    >
                      <div className={`w-4 h-4 bg-white rounded-full transition-transform ${siteConfig.maintenanceMode ? 'translate-x-6' : 'translate-x-0'}`} />
                    </button>
                  </div>

                  <div className="flex items-center justify-between p-4 bg-slate-50 rounded-xl border border-slate-100">
                    <div>
                      <p className="font-bold text-slate-800">Dark Mode Policy</p>
                      <p className="text-xs text-slate-500">Default for new users</p>
                    </div>
                    <button 
                      onClick={() => handleConfigChange('isDark', !siteConfig.isDark)}
                      className="flex items-center gap-2 bg-white px-3 py-1.5 rounded-lg border border-slate-200 shadow-sm"
                    >
                      {siteConfig.isDark ? <Moon size={16} /> : <Sun size={16} />}
                      <span className="text-xs font-bold uppercase">{siteConfig.isDark ? 'Dark' : 'Light'}</span>
                    </button>
                  </div>
                </div>

                <div className="pt-8 flex justify-end gap-3">
                  <button className="px-6 py-3 rounded-xl font-bold text-slate-500 hover:bg-slate-100 transition-all">Discard</button>
                  <button 
                    onClick={saveConfig}
                    className="flex items-center gap-2 bg-indigo-600 text-white px-8 py-3 rounded-xl font-bold hover:bg-indigo-700 shadow-lg shadow-indigo-600/30 transition-all"
                  >
                    <Save size={18} />
                    Apply Changes
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {!loading && activeTab === 'users' && (
          <div className="max-w-4xl">
            <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
              <div className="p-8 border-b border-gray-100 bg-slate-50 flex justify-between items-center">
                <h3 className="text-xl font-bold">User Management</h3>
                <span className="bg-indigo-100 text-indigo-700 px-3 py-1 rounded-full text-sm font-bold">
                  {users.length} Users
                </span>
              </div>
              
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead className="bg-slate-50">
                    <tr className="text-left text-xs font-bold uppercase tracking-wider text-slate-500">
                      <th className="p-4">User</th>
                      <th className="p-4">Email</th>
                      <th className="p-4">Joined</th>
                      <th className="p-4">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {users.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="p-8 text-center text-slate-400">No users registered yet</td>
                      </tr>
                    ) : (
                      users.map(user => (
                        <tr key={user.id} className="hover:bg-slate-50 transition-colors">
                          <td className="p-4">
                            <div className="flex items-center gap-3">
                              <div className="w-10 h-10 rounded-full bg-indigo-100 flex items-center justify-center font-bold text-indigo-600">
                                {user.name?.charAt(0).toUpperCase() || 'U'}
                              </div>
                              <span className="font-medium">{user.name || 'Unknown'}</span>
                            </div>
                          </td>
                          <td className="p-4 text-slate-600">{user.email || '—'}</td>
                          <td className="p-4 text-sm text-slate-500">
                            {user.createdAt ? new Date(user.createdAt).toLocaleDateString() : '—'}
                          </td>
                          <td className="p-4">
                            <button 
                              onClick={() => handleDeleteUser(user.id)}
                              className="text-red-500 hover:text-red-700 text-sm font-medium"
                            >
                              Delete
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {!loading && activeTab === 'database' && (
          <div className="max-w-2xl bg-white p-8 rounded-2xl border border-red-100 shadow-sm shadow-red-500/5">
            <h3 className="text-xl font-bold text-red-600 flex items-center gap-2 mb-2">
              <ShieldAlert /> Critical Data Controls
            </h3>
            <p className="text-slate-500 mb-8 text-sm">Use these tools with caution. These actions cannot be undone and will affect all site users immediately.</p>
            
            <div className="space-y-4">
              <button 
                onClick={handleWipeAll}
                className="w-full flex items-center justify-between p-4 rounded-xl border border-red-100 hover:bg-red-50 transition-all group"
              >
                <div className="text-left">
                  <p className="font-bold text-slate-800">Wipe All User Data</p>
                  <p className="text-xs text-slate-400 uppercase tracking-tighter">Tasks, Timer Settings, User Sessions</p>
                </div>
                <Trash2 className="text-slate-300 group-hover:text-red-500" size={20} />
              </button>

              <button 
                onClick={handleClearLogs}
                className="w-full flex items-center justify-between p-4 rounded-xl border border-slate-100 hover:bg-slate-50 transition-all group"
              >
                <div className="text-left">
                  <p className="font-bold text-slate-800">Clear Heatmap Logs</p>
                  <p className="text-xs text-slate-400 uppercase tracking-tighter">Reset activity records for everyone</p>
                </div>
                <Database className="text-slate-300 group-hover:text-indigo-500" size={20} />
              </button>
            </div>
          </div>
        )}

        {/* Toast */}
        {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
      </main>
    </div>
  )
}