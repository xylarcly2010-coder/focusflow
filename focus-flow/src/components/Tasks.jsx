import React, { useEffect, useState } from 'react'
import { Plus, Check, Trash2, ChevronDown, ChevronUp, Star, Clock } from 'lucide-react'
import { asArray, getSessionUser, localDateKey, readJSON, writeJSON } from '../lib/storage'

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:3001/api'

const sameId = (a, b) => String(a) === String(b)

// The API stores snake_case columns; the app uses camelCase.
const fromRemote = (task) => ({
  id: task.id,
  text: task.text || '',
  completed: Boolean(task.completed),
  active: Boolean(task.active),
  createdAt: task.created_at || task.createdAt || null,
  userId: task.user_id ?? task.userId ?? null,
})

export default function Tasks() {
  const [tasks, setTasks] = useState(() => asArray(readJSON('tasks', [])))
  const [input, setInput] = useState('')
  const [collapsed, setCollapsed] = useState(false)
  const [taskTimeTotals, setTaskTimeTotals] = useState(() => readJSON('taskTimeTotals', {}))

  // Local storage is the source of truth so the app keeps working offline
  // (and so tasks never mix between accounts on a shared API).
  const persistTasks = (next) => {
    const list = asArray(next)
    setTasks(list)
    writeJSON('tasks', list)
    window.dispatchEvent(new Event('tasksUpdated'))
  }

  useEffect(() => {
    const refresh = () => {
      setTasks(asArray(readJSON('tasks', [])))
      setTaskTimeTotals(readJSON('taskTimeTotals', {}))
    }
    refresh()
    window.addEventListener('tasksUpdated', refresh)
    window.addEventListener('historyUpdated', refresh)
    return () => {
      window.removeEventListener('tasksUpdated', refresh)
      window.removeEventListener('historyUpdated', refresh)
    }
  }, [])

  // Best effort: import tasks this account saved from another device.
  useEffect(() => {
    const user = getSessionUser()
    if (!user) return
    let cancelled = false

    const loadRemote = async () => {
      try {
        const res = await fetch(`${API_BASE}/tasks`)
        if (!res.ok) return
        const data = await res.json()
        if (cancelled || !Array.isArray(data)) return

        const owned = data.filter((t) => t && t.user_id != null && String(t.user_id) === String(user.id))

        // Older versions saved tasks without an account; import them once so
        // existing users keep their list after the update.
        const localTasks = asArray(readJSON('tasks', []))
        const legacyAllowed =
          localTasks.length === 0 && localStorage.getItem('legacyTasksImported') !== '1'
        const legacy = legacyAllowed ? data.filter((t) => t && t.user_id == null) : []

        const remote = [...legacy, ...owned].map(fromRemote)
        if (remote.length === 0) return

        if (legacy.length > 0) localStorage.setItem('legacyTasksImported', '1')

        const merged = [...localTasks]
        remote.forEach((incoming) => {
          const index = merged.findIndex((t) => sameId(t.id, incoming.id))
          if (index === -1) merged.push(incoming)
          else merged[index] = { ...merged[index], ...incoming }
        })

        writeJSON('tasks', merged)
        setTasks(merged)
        window.dispatchEvent(new Event('tasksUpdated'))
      } catch {
        // Offline or API unavailable: local tasks stay usable.
      }
    }

    loadRemote()
    return () => { cancelled = true }
  }, [])

  const addTask = (e) => {
    e.preventDefault()
    const text = input.trim()
    if (!text) return

    const user = getSessionUser()
    const task = {
      id: Date.now(),
      text,
      completed: false,
      active: false,
      createdAt: new Date().toISOString(),
      userId: user?.id ?? null,
    }

    persistTasks([...tasks, task])
    setInput('')

    // Mirror to the API without blocking the UI.
    fetch(`${API_BASE}/tasks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: task.id,
        text: task.text,
        completed: false,
        active: false,
        user_id: user?.id ?? null,
      }),
    }).catch(() => {})
  }

  const toggleTask = (id) => {
    const task = tasks.find((t) => sameId(t.id, id))
    if (!task) return

    const isCompleting = !task.completed
    const updated = { ...task, completed: isCompleting, active: false }
    persistTasks(tasks.map((t) => (sameId(t.id, id) ? updated : t)))

    if (isCompleting) {
      const totalMins = Number(taskTimeTotals[id]) || 0
      const history = asArray(readJSON('focusHistory', []))
      history.unshift({
        id: Date.now(),
        date: localDateKey(),
        timestamp: new Date().toISOString(),
        duration: totalMins,
        durationHours: Number((totalMins / 60).toFixed(2)),
        taskId: id,
        taskText: task.text,
        completed: true,
        taskCompleted: true,
      })
      writeJSON('focusHistory', history.slice(0, 1000))
      window.dispatchEvent(new Event('historyUpdated'))
    }

    fetch(`${API_BASE}/tasks/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ completed: isCompleting, active: false }),
    }).catch(() => {})

    if (isCompleting) {
      fetch(`${API_BASE}/logs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          date: localDateKey(),
          timestamp: new Date().toISOString(),
          duration: Number(taskTimeTotals[id]) || 0,
          duration_hours: (Number(taskTimeTotals[id]) || 0) / 60,
          task_id: id,
          task_text: task.text,
          completed: true,
          task_completed: true,
        }),
      }).catch(() => {})
    }
  }

  const deleteTask = (id) => {
    persistTasks(tasks.filter((t) => !sameId(t.id, id)))
    fetch(`${API_BASE}/tasks/${id}`, { method: 'DELETE' }).catch(() => {})
  }

  const setActiveTask = (id) => {
    const next = tasks.map((t) => ({
      ...t,
      active: sameId(t.id, id) && !t.completed,
    }))

    const changed = next.filter((t, index) => t.active !== tasks[index].active)
    persistTasks(next)

    changed.forEach((t) => {
      fetch(`${API_BASE}/tasks/${t.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ active: t.active }),
      }).catch(() => {})
    })
  }

  const activeTask = tasks.find((t) => t.active === true)

  const formatTime = (minutes) => {
    if (!minutes || minutes < 1) return '0m'
    if (minutes < 60) return `${minutes}m`
    const hours = Math.floor(minutes / 60)
    const mins = minutes % 60
    return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`
  }

  return (
    <div className="fixed bottom-[calc(80px+env(safe-area-inset-bottom))] left-4 right-4 md:bottom-20 md:left-auto md:right-4 md:w-80 z-40">
      {activeTask && !activeTask.completed && (
        <div className="glass p-3 mb-3 rounded-xl flex items-center gap-2 animate-fade-in border-accent-500/30">
          <span className="w-2 h-2 rounded-full bg-accent-500 animate-pulse-soft"></span>
          <span className="text-sm font-medium truncate flex-1">
            Focusing on: {activeTask.text}
            <span className="ml-2 text-accent-400 font-bold">
              {formatTime(taskTimeTotals[activeTask.id] || 0)}
            </span>
          </span>
        </div>
      )}

      <div className="glass rounded-2xl overflow-hidden shadow-2xl">
        <button
          onClick={() => setCollapsed(!collapsed)}
          className="w-full p-4 flex items-center justify-between text-left hover:bg-white/5"
        >
          <span className="font-semibold">Tasks</span>
          {collapsed ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
        </button>

        {!collapsed && (
          <div className="p-4 pt-0 max-h-80 overflow-y-auto scrollbar-hide">
            <form onSubmit={addTask} className="flex gap-2 mb-4">
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Add a task..."
                className="flex-1 bg-white/10 border border-white/20 rounded-lg px-3 py-1.5 focus:outline-none focus:border-accent-500/50"
              />
              <button type="submit" className="glass p-2 rounded-lg hover:bg-white/20" aria-label="Add task"><Plus size={18} /></button>
            </form>

            <div className="space-y-2">
              {tasks.length === 0 && <p className="text-center opacity-40 text-sm py-4">No tasks yet</p>}
              {tasks.map((task) => {
                const totalMins = taskTimeTotals[task.id] || 0
                const isActive = task.active === true

                return (
                  <div
                    key={task.id}
                    onClick={() => !task.completed && setActiveTask(task.id)}
                    className={`flex items-center gap-2 group p-2 rounded-lg hover:bg-white/10 cursor-pointer transition-all ${task.completed ? 'opacity-60' : ''} ${isActive ? 'ring-1 ring-accent-500/50 bg-accent-500/10 shadow-sm' : ''}`}
                  >
                    <button
                      onClick={(e) => {
                        e.stopPropagation()
                        toggleTask(task.id)
                      }}
                      className={`w-5 h-5 rounded border flex items-center justify-center transition-colors flex-shrink-0 ${task.completed ? 'bg-accent-500 border-accent-500' : 'border-white/30 hover:border-accent-500/50'}`}
                      aria-label={task.completed ? 'Mark task as not done' : 'Mark task as done'}
                    >
                      {task.completed && <Check size={14} />}
                    </button>
                    <div
                      className={`flex-1 min-w-0 ${task.completed ? 'line-through' : ''} ${isActive ? 'font-medium text-accent-400' : ''}`}
                    >
                      <div className="text-sm truncate">
                        {task.text}
                        {isActive && <Star size={12} className="ml-1 inline text-accent-400" />}
                      </div>
                      {totalMins > 0 && (
                        <div className="flex items-center gap-1 text-[10px] opacity-60 mt-0.5">
                          <Clock size={10} />
                          {formatTime(totalMins)}
                          {task.completed && <span className="text-green-500 ml-1">• Completed</span>}
                        </div>
                      )}
                    </div>
                    <button
                      onClick={(e) => {
                        e.stopPropagation()
                        deleteTask(task.id)
                      }}
                      className="p-2.5 min-h-[44px] min-w-[44px] flex items-center justify-center text-red-400/70 hover:text-red-300 md:opacity-0 md:group-hover:opacity-100 transition-opacity"
                      aria-label="Delete task"
                    >
                      <Trash2 size={18} />
                    </button>
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
