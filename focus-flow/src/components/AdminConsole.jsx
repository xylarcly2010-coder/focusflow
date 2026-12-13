import React from 'react'

export default function AdminConsole({ onClose }) {
  const resetTimerSettings = () => {
    const defaultSettings = {
      Focus: 25,
      'Short Break': 5,
      'Long Break': 15
    }
    localStorage.setItem('timerSettings', JSON.stringify(defaultSettings))
    window.dispatchEvent(new Event('timerSettingsUpdated'))
    window.dispatchEvent(new Event('tasksUpdated'))
  }

  const resetTasks = () => {
    localStorage.setItem('tasks', JSON.stringify([]))
    localStorage.removeItem('taskTimeTotals')
    window.dispatchEvent(new Event('tasksUpdated'))
  }

  const resetFocusLogs = () => {
    localStorage.setItem('focusLogs', JSON.stringify({}))
    window.dispatchEvent(new Event('historyUpdated'))
  }

  const resetFocusHistory = () => {
    localStorage.setItem('focusHistory', JSON.stringify([]))
    window.dispatchEvent(new Event('historyUpdated'))
  }

  const clearAllData = () => {
    if (
      window.confirm(
        'Are you sure you want to reset ALL data? This includes user, settings, tasks, logs, and history. This cannot be undone.'
      )
    ) {
      localStorage.removeItem('focus_user')
      localStorage.removeItem('timerSettings')
      localStorage.removeItem('tasks')
      localStorage.removeItem('taskTimeTotals')
      localStorage.removeItem('focusLogs')
      localStorage.removeItem('focusHistory')
      localStorage.removeItem('adminMode')
      window.dispatchEvent(new Event('tasksUpdated'))
      window.dispatchEvent(new Event('historyUpdated'))
      window.location.reload()
    }
  }

  return (
    <div className="fixed inset-0 z-[60] bg-black/80 flex items-center justify-center p-4">
      <div 
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl w-full max-w-2xl p-8 shadow-2xl border border-white/20"
      >
        <div className="flex justify-between items-start">
          <h2 className="text-2xl font-bold text-gray-800">👑 Admin Console</h2>
          <button
            onClick={onClose}
            className="text-gray-500 hover:text-gray-700 text-sm font-medium"
          >
            Close Admin
          </button>
        </div>

        <p className="text-gray-600 mt-2 text-sm">
          Manage your Focus Flow app data and settings.
        </p>

        <div className="mt-6 space-y-3">
          {/* Timer Settings */}
          <div className="glass p-4 rounded-xl">
            <h3 className="text-sm font-semibold mb-3 text-gray-800 flex items-center gap-2">
              <span>⏱️</span> Timer Settings
            </h3>
            <button
              onClick={resetTimerSettings}
              className="w-full py-2 px-4 bg-indigo-500 text-white rounded hover:bg-indigo-600 text-sm font-medium"
            >
              Reset Timer Durations to Default
            </button>
          </div>

          {/* Tasks */}
          <div className="glass p-4 rounded-xl">
            <h3 className="text-sm font-semibold mb-3 text-gray-800 flex items-center gap-2">
              <span>📋</span> Tasks & Time
            </h3>
            <button
              onClick={resetTasks}
              className="w-full py-2 px-4 bg-blue-500 text-white rounded hover:bg-blue-600 text-sm font-medium"
            >
              Reset All Tasks
            </button>
          </div>

          {/* Focus Logs */}
          <div className="glass p-4 rounded-xl">
            <h3 className="text-sm font-semibold mb-3 text-gray-800 flex items-center gap-2">
              <span>📊</span> Focus Logs & History
            </h3>
            <button
              onClick={resetFocusLogs}
              className="w-full py-2 px-4 bg-purple-500 text-white rounded hover:bg-purple-600 text-sm font-medium"
            >
              Clear Focus Logs (Daily Hours)
            </button>
            <button
              onClick={resetFocusHistory}
              className="w-full py-2 px-4 bg-purple-500 text-white rounded hover:bg-purple-600 text-sm font-medium mt-2"
            >
              Clear Session History
            </button>
          </div>

          {/* Clear All */}
          <div className="glass p-4 rounded-xl border border-red-500/30">
            <h3 className="text-sm font-semibold mb-3 text-red-700 flex items-center gap-2">
              <span>⚠️</span> Danger Zone
            </h3>
            <button
              onClick={clearAllData}
              className="w-full py-2 px-4 bg-red-500 text-white rounded hover:bg-red-600 text-sm font-medium"
            >
              Clear ALL Data
            </button>
          </div>
        </div>

        <div className="mt-6 pt-6 border-t border-gray-200 text-center">
          <button
            onClick={onClose}
            className="text-gray-600 font-medium hover:text-gray-800 underline underline-offset-4"
          >
            Return to App
          </button>
        </div>
      </div>

      {/* Close on backdrop click */}
      <button onClick={onClose} className="absolute inset-0" />
    </div>
  )
}