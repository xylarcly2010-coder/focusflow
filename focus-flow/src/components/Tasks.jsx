import React, { useState, useEffect } from 'react'
import { Plus, Check, Trash2, ChevronDown, ChevronUp, Star, Clock, Target } from 'lucide-react'

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:3001/api'

export default function Tasks() {
  const [tasks, setTasks] = useState([])
  const [input, setInput] = useState('')
  const [collapsed, setCollapsed] = useState(false)
  const [taskTimeTotals, setTaskTimeTotals] = useState({})
  const [loading, setLoading] = useState(true)

  // Fetch tasks from API
  const fetchTasks = async () => {
    try {
      const [tasksRes, timesRes] = await Promise.all([
        fetch(`${API_BASE}/tasks`),
        fetch(`${API_BASE}/logs`)
      ])
      const taskData = await tasksRes.json()
      const logsData = await timesRes.json()
      
      setTasks(taskData)
      
      // Calculate time totals from logs
      const totals = {}
      logsData.forEach(log => {
        if (log.taskId) {
          totals[log.taskId] = (totals[log.taskId] || 0) + (log.duration || 0)
        }
      })
      setTaskTimeTotals(totals)
    } catch (err) {
      console.log('API not available, using localStorage')
      // Fallback to localStorage
      const stored = JSON.parse(localStorage.getItem('tasks')) || []
      setTasks(stored)
      setTaskTimeTotals(JSON.parse(localStorage.getItem('taskTimeTotals')) || {})
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchTasks()
    
    // Poll for updates every 10 seconds
    const interval = setInterval(fetchTasks, 10000)
    
    // Also listen for local events
    const handleUpdate = () => fetchTasks()
    window.addEventListener('tasksUpdated', handleUpdate)
    window.addEventListener('historyUpdated', handleUpdate)
    
    return () => {
      clearInterval(interval)
      window.removeEventListener('tasksUpdated', handleUpdate)
      window.removeEventListener('historyUpdated', handleUpdate)
    }
  }, [])

  const addTask = async (e) => {
    e.preventDefault()
    if (!input.trim()) return
    
    try {
      const newTask = { 
        text: input, 
        completed: false, 
        active: false,
        createdAt: new Date().toISOString(),
      }
      
      const res = await fetch(`${API_BASE}/tasks`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newTask)
      })
      
      if (res.ok) {
        const task = await res.json()
        setTasks(prev => [...prev, task])
        setInput('')
      }
    } catch (err) {
      console.error('Failed to add task:', err)
      // Fallback to local
      const localTask = { id: Date.now(), ...newTask }
      setTasks(prev => [...prev, localTask])
      setInput('')
    }
  }

  const toggleTask = async (id) => {
    const task = tasks.find(t => t.id === id)
    const isCompleting = !task.completed
    
    try {
      const res = await fetch(`${API_BASE}/tasks/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          completed: !task.completed, 
          active: false 
        })
      })
      
      if (res.ok) {
        const updatedTask = await res.json()
        setTasks(prev => prev.map(t => t.id === id ? updatedTask : t))
        
        // If completing the task, record it in history
        if (isCompleting) {
          const today = new Date().toISOString().split('T')[0]
          const totalMins = taskTimeTotals[task.id] || 0
          
          await fetch(`${API_BASE}/logs`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              date: today,
              timestamp: new Date().toISOString(),
              duration: totalMins,
              durationHours: totalMins / 60,
              taskId: task.id,
              taskText: task.text,
              completed: true,
              taskCompleted: true
            })
          })
        }
        
        window.dispatchEvent(new Event('historyUpdated'))
      }
    } catch (err) {
      console.error('Failed to toggle task:', err)
      // Fallback to local
      const updated = tasks.map(t => t.id === id ? { ...t, completed: !t.completed, active: false } : t)
      setTasks(updated)
      localStorage.setItem('tasks', JSON.stringify(updated))
    }
  }

  const deleteTask = async (id) => {
    try {
      const res = await fetch(`${API_BASE}/tasks/${id}`, { method: 'DELETE' })
      if (res.ok) {
        setTasks(prev => prev.filter(t => t.id !== id))
      }
    } catch (err) {
      console.error('Failed to delete task:', err)
      // Fallback to local
      const updated = tasks.filter(t => t.id !== id)
      setTasks(updated)
      localStorage.setItem('tasks', JSON.stringify(updated))
    }
  }

  const setActiveTask = async (id) => {
    try {
      // Deactivate all, activate one
      const updates = tasks.map(t => ({ 
        id: t.id, 
        active: t.id === id && !t.completed 
      }))
      
      await Promise.all(updates.map(u => 
        fetch(`${API_BASE}/tasks/${u.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ active: u.active })
        })
      ))
      
      setTasks(prev => prev.map(t => ({ 
        ...t, 
        active: t.id === id && !t.completed 
      })))
    } catch (err) {
      console.error('Failed to set active task:', err)
      // Fallback to local
      const updated = tasks.map(t => ({ 
        ...t, 
        active: t.id === id && !t.completed 
      }))
      setTasks(updated)
      localStorage.setItem('tasks', JSON.stringify(updated))
    }
  }

  const activeTask = tasks.find(t => t.active === true)

  const formatTime = (minutes) => {
    if (!minutes || minutes < 1) return '0m'
    if (minutes < 60) return `${minutes}m`
    const hours = Math.floor(minutes / 60)
    const mins = minutes % 60
    return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`
  }

  if (loading) {
    return (
      <div className="fixed bottom-[calc(80px+env(safe-area-inset-bottom))] left-4 right-4 md:bottom-20 md:left-auto md:right-4 md:w-80 z-40">
        <div className="glass rounded-2xl p-8 text-center">
          <div className="w-8 h-8 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin mx-auto"></div>
        </div>
      </div>
    )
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
                onChange={e => setInput(e.target.value)}
                placeholder="Add a task..."
                className="flex-1 bg-white/10 border border-white/20 rounded-lg px-3 py-1.5 focus:outline-none focus:border-accent-500/50"
              />
              <button type="submit" className="glass p-2 rounded-lg hover:bg-white/20"><Plus size={18} /></button>
            </form>

            <div className="space-y-2">
              {tasks.length === 0 && <p className="text-center opacity-40 text-sm py-4">No tasks yet</p>}
              {tasks.map(task => {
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