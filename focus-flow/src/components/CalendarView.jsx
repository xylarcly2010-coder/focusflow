import React, { useState, useEffect } from 'react'
import { format, startOfMonth, endOfMonth, eachDayOfInterval, isSameDay, getDay } from 'date-fns'
import { ChevronLeft, ChevronRight, Clock, CheckCircle, Target } from 'lucide-react'

export default function CalendarView() {
  const [currentDate, setCurrentDate] = useState(new Date())
  const [selectedDate, setSelectedDate] = useState(new Date())
  
  const [logs, setLogs] = useState(() => JSON.parse(localStorage.getItem('focusLogs')) || {})
  const [history, setHistory] = useState(() => JSON.parse(localStorage.getItem('focusHistory')) || [])

  // Keep in sync with localStorage
  useEffect(() => {
    const storedLogs = JSON.parse(localStorage.getItem('focusLogs')) || {}
    const storedHistory = JSON.parse(localStorage.getItem('focusHistory')) || []
    setLogs(storedLogs)
    setHistory(storedHistory)
  }, [])

  // Listen for updates from Timer
  useEffect(() => {
    const handleHistoryUpdate = () => {
      const storedHistory = JSON.parse(localStorage.getItem('focusHistory')) || []
      const storedLogs = JSON.parse(localStorage.getItem('focusLogs')) || {}
      setHistory(storedHistory)
      setLogs(storedLogs)
    }
    window.addEventListener('historyUpdated', handleHistoryUpdate)
    window.addEventListener('tasksUpdated', handleHistoryUpdate)
    return () => {
      window.removeEventListener('historyUpdated', handleHistoryUpdate)
      window.removeEventListener('tasksUpdated', handleHistoryUpdate)
    }
  }, [])

  useEffect(() => {
    localStorage.setItem('focusLogs', JSON.stringify(logs))
  }, [logs])

  useEffect(() => {
    localStorage.setItem('focusHistory', JSON.stringify(history))
  }, [history])

  const monthStart = startOfMonth(currentDate)
  const monthEnd = endOfMonth(currentDate)
  const days = eachDayOfInterval({ start: monthStart, end: monthEnd })
  
  const prevMonth = () => setCurrentDate(d => new Date(d.getFullYear(), d.getMonth() - 1))
  const nextMonth = () => setCurrentDate(d => new Date(d.getFullYear(), d.getMonth() + 1))

  const getHeatmapClass = (hours) => {
    if (!hours) return 'heatmap-0'
    if (hours < 1) return 'heatmap-1'
    if (hours < 3) return 'heatmap-2'
    if (hours < 5) return 'heatmap-3'
    if (hours < 7) return 'heatmap-4'
    return 'heatmap-5'
  }

  const selectedDateStr = format(selectedDate, 'yyyy-MM-dd')
  const selectedLog = logs[selectedDateStr] || 0
  const dayHistory = history.filter(h => h.date === selectedDateStr)

  const formatDuration = (minutes) => {
    if (minutes < 60) return `${minutes}m`
    const hours = Math.floor(minutes / 60)
    const mins = minutes % 60
    return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`
  }

  const totalDayMinutes = dayHistory
    .filter(h => !h.taskCompleted)
    .reduce((sum, h) => sum + (h.duration || 0), 0)

  // Aggregate completed tasks with their total time for this day
  // Only include entries marked as taskCompleted (from checkbox completion)
  const taskTimeTotals = JSON.parse(localStorage.getItem('taskTimeTotals')) || {}
  const tasks = JSON.parse(localStorage.getItem('tasks')) || []
  
  const completedTasksOnDay = dayHistory
    .filter(session => session.taskId && session.taskCompleted === true)
    .map(session => ({
      taskId: session.taskId,
      taskText: session.taskText,
      duration: session.duration,
      completedAt: session.timestamp
    }))

  return (
    <div className="flex-1 flex flex-col items-center justify-center p-4">
      <div className="glass-card max-w-3xl w-full grid md:grid-cols-2 gap-8">
        {/* Calendar Grid */}
        <div>
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-xl font-bold">{format(currentDate, 'MMMM yyyy')}</h2>
            <div className="flex gap-1">
              <button onClick={prevMonth} className="p-2 hover:bg-white/10 rounded-lg" aria-label="Previous month"><ChevronLeft size={20} /></button>
              <button onClick={nextMonth} className="p-2 hover:bg-white/10 rounded-lg" aria-label="Next month"><ChevronRight size={20} /></button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-xs opacity-60 mb-2">
            {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map(d => <div key={d}>{d}</div>)}
          </div>

          <div className="grid grid-cols-7 gap-1">
            {Array(getDay(monthStart)).fill(null).map((_, i) => <div key={i}></div>)}
            {days.map(day => {
              const dateStr = format(day, 'yyyy-MM-dd')
              const hours = logs[dateStr] || 0
              const isSelected = isSameDay(day, selectedDate)
              const isToday = isSameDay(day, new Date())
              
              return (
                <button
                  key={dateStr}
                  onClick={() => setSelectedDate(day)}
                  className={`aspect-square rounded-lg flex items-center justify-center text-sm transition-all relative ${isSelected ? 'ring-2 ring-white/50' : ''} ${isToday && !isSelected ? 'ring-1 ring-accent-500/50' : ''} ${getHeatmapClass(hours)}`}
                >
                  <span className={hours > 0 ? 'font-bold' : 'opacity-40'}>{format(day, 'd')}</span>
                  {hours > 0 && <span className="absolute bottom-1 text-[8px] opacity-70">{hours.toFixed(1)}h</span>}
                  {isToday && !hours && <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-accent-500/50"></span>}
                </button>
              )
            })}
          </div>
        </div>

        {/* Daily Details Panel */}
        <div className="flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-lg font-bold">{format(selectedDate, 'MMMM do, EEEE')}</h3>
              <p className="text-sm opacity-60">Daily focus summary</p>
            </div>
            {isSameDay(selectedDate, new Date()) && (
              <span className="text-xs bg-accent-500/20 text-accent-500 px-2 py-1 rounded-full">Today</span>
            )}
          </div>
          
          <div className="space-y-5">
            {/* Total Focus Time Card */}
            <div className="glass p-5 rounded-xl">
              <div className="flex items-center gap-2 text-xs opacity-50 uppercase tracking-wider mb-2">
                <Clock size={14} />
                <span>Total Focus Time</span>
              </div>
              <div className="text-4xl font-display font-bold tabular-nums">
                {selectedLog.toFixed(1)} <span className="text-lg font-normal opacity-60">hours</span>
              </div>
              {dayHistory.filter(h => !h.taskCompleted).length > 0 && (
                <div className="text-sm opacity-50 mt-2">
                  {dayHistory.filter(h => !h.taskCompleted).length} session{dayHistory.filter(h => !h.taskCompleted).length !== 1 ? 's' : ''} • {formatDuration(totalDayMinutes)} total
                </div>
              )}
            </div>

            {/* Session History */}
            <div>
              <div className="flex items-center justify-between mb-3">
                <h4 className="text-xs font-bold uppercase opacity-40 tracking-wider flex items-center gap-1">
                  <Target size={12} />
                  Session History
                </h4>
                {dayHistory.filter(h => !h.taskCompleted).length > 0 && (
                  <span className="text-xs opacity-40">{dayHistory.filter(h => !h.taskCompleted).length} session{dayHistory.filter(h => !h.taskCompleted).length !== 1 ? 's' : ''}</span>
                )}
              </div>

              <div className="space-y-2 max-h-[400px] overflow-y-auto scrollbar-hide">
                {/* Filter out taskCompleted entries from session history - they appear in Tasks Completed Today */}
                {dayHistory.filter(s => !s.taskCompleted).length === 0 ? (
                  <div className="glass p-6 rounded-xl text-center">
                    <p className="text-sm opacity-40 italic">No sessions recorded for this day</p>
                    <p className="text-xs opacity-30 mt-1">Complete a Focus timer to log time</p>
                  </div>
                ) : (
                  dayHistory.filter(s => !s.taskCompleted).map((session, index) => (
                    <div key={session.id} className={`glass p-4 rounded-xl animate-slide-up ${session.completed ? '' : 'border-l-2 border-amber-500/50'}`}>
                      <div className="flex items-start gap-3">
                        <div className="flex-shrink-0 w-10 h-10 rounded-full flex items-center justify-center"
                             style={{ backgroundColor: session.completed ? 'rgba(34, 197, 94, 0.2)' : 'rgba(234, 179, 8, 0.2)' }}>
                          {session.completed ? (
                            <CheckCircle size={18} className="text-green-500" />
                          ) : (
                            <Clock size={18} className="text-amber-500" />
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between">
                            <p className="font-medium text-sm truncate pr-2">
                              {session.taskText !== 'No task selected' ? session.taskText : 'General Focus'}
                            </p>
                            <span className="text-sm font-mono font-bold opacity-70 whitespace-nowrap">
                              {formatDuration(session.duration)}
                              {!session.completed && ' (partial)'}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 text-xs opacity-50 mt-1">
                            <span>{format(new Date(session.timestamp), 'h:mm a')}</span>
                            {session.taskId && (
                              <>
                                <span>•</span>
                                <span className="flex items-center gap-1 text-accent-400">
                                  <Target size={10} />
                                  Tracked task
                                </span>
                              </>
                            )}
                            {!session.completed && (
                              <>
                                <span>•</span>
                                <span className="flex items-center gap-1 text-amber-400">
                                  <Clock size={10} />
                                  Paused early
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Completed Tasks Today */}
            {completedTasksOnDay.length > 0 && (
              <div>
                <div className="flex items-center justify-between mb-3">
                  <h4 className="text-xs font-bold uppercase opacity-40 tracking-wider flex items-center gap-1">
                    <CheckCircle size={12} className="text-green-500" />
                    Tasks Completed Today
                  </h4>
                  <span className="text-xs opacity-40">{completedTasksOnDay.length} task{completedTasksOnDay.length !== 1 ? 's' : ''}</span>
                </div>

                <div className="space-y-2">
                  {completedTasksOnDay.map((task, index) => (
                    <div key={task.taskId} className="glass p-4 rounded-xl border-l-2 border-green-500/50">
                      <div className="flex items-start gap-3">
                        <div className="flex-shrink-0 w-10 h-10 rounded-full bg-green-500/20 flex items-center justify-center">
                          <CheckCircle size={18} className="text-green-500" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between">
                            <p className="font-medium text-sm truncate pr-2 line-through opacity-60">
                              {task.taskText}
                            </p>
                            <span className="text-sm font-mono font-bold text-green-500 whitespace-nowrap">
                              {formatDuration(task.duration)}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 text-xs opacity-50 mt-1">
                            <span>{format(new Date(task.completedAt), 'h:mm a')}</span>
                            <span>•</span>
                            <span className="flex items-center gap-1 text-green-400">
                              <Target size={10} />
                              Completed
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}