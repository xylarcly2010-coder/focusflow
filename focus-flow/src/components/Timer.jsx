import React, { useState, useEffect } from 'react'
import { Play, Pause, RotateCcw, SkipForward, Volume2, VolumeX, BookOpen, Sparkles } from 'lucide-react'

export default function Timer() {
  const [mode, setMode] = useState('Focus')
  const [timeLeft, setTimeLeft] = useState(25 * 60)
  const [isActive, setIsActive] = useState(false)
  const [soundEnabled, setSoundEnabled] = useState(true)
  const [sessionStartTime, setSessionStartTime] = useState(null)
  const [activeTask, setActiveTask] = useState(null)
  const [dailyVerse, setDailyVerse] = useState(null)

  // Daily Bible verses (rotates based on day of year)
  const dailyVerses = [
    { text: "I can do all things through Christ who strengthens me.", ref: "Philippians 4:13" },
    { text: "Commit your work to the Lord, and your plans will be established.", ref: "Proverbs 16:3" },
    { text: "Whatever you do, work at it with all your heart, as working for the Lord.", ref: "Colossians 3:23" },
    { text: "The plans of the diligent lead to profit as surely as haste leads to poverty.", ref: "Proverbs 21:5" },
    { text: "Do not be anxious about anything, but in every situation, by prayer and petition, present your requests to God.", ref: "Philippians 4:6" },
    { text: "Trust in the Lord with all your heart and lean not on your own understanding.", ref: "Proverbs 3:5" },
    { text: "Let us not become weary in doing good, for at the proper time we will reap a harvest if we do not give up.", ref: "Galatians 6:9" },
    { text: "Be strong and courageous. Do not be afraid; do not be discouraged, for the Lord your God will be with you wherever you go.", ref: "Joshua 1:9" },
    { text: "For the Spirit God gave us does not make us timid, but gives us power, love and self-discipline.", ref: "2 Timothy 1:7" },
    { text: "So whether you eat or drink or whatever you do, do it all for the glory of God.", ref: "1 Corinthians 10:31" },
    { text: "The Lord will fight for you; you need only to be still.", ref: "Exodus 14:14" },
    { text: "May the favor of the Lord our God rest on us; establish the work of our hands for us.", ref: "Psalm 90:17" },
    { text: "Delight yourself in the Lord, and he will give you the desires of your heart.", ref: "Psalm 37:4" },
    { text: "Those who hope in the Lord will renew their strength. They will soar on wings like eagles.", ref: "Isaiah 40:31" },
    { text: "In all your ways acknowledge him, and he will make straight your paths.", ref: "Proverbs 3:6" },
    { text: "The heart of man plans his way, but the Lord establishes his steps.", ref: "Proverbs 16:9" },
    { text: "Do not be conformed to this world, but be transformed by the renewal of your mind.", ref: "Romans 12:2" },
    { text: "Let everything you do be done in love.", ref: "1 Corinthians 16:14" },
    { text: "He gives strength to the weary and increases the power of the weak.", ref: "Isaiah 40:29" },
    { text: "The Lord is my strength and my shield; my heart trusts in him, and he helps me.", ref: "Psalm 28:7" },
    { text: "Cast all your anxiety on him because he cares for you.", ref: "1 Peter 5:7" },
    { text: "The Lord is good to those whose hope is in him, to the one who seeks him.", ref: "Lamentations 3:25" },
    { text: "We are God's handiwork, created in Christ Jesus to do good works.", ref: "Ephesians 2:10" },
    { text: "Set your minds on things above, not on earthly things.", ref: "Colossians 3:2" },
    { text: "The Lord makes firm the steps of the one who delights in him.", ref: "Psalm 37:23" },
  ]

  // Get verse for today (deterministic based on day of year)
  useEffect(() => {
    const now = new Date()
    const start = new Date(now.getFullYear(), 0, 0)
    const diff = now - start
    const oneDay = 1000 * 60 * 60 * 24
    const dayOfYear = Math.floor(diff / oneDay)
    setDailyVerse(dailyVerses[dayOfYear % dailyVerses.length])
  }, [])

  const timerSettings = JSON.parse(localStorage.getItem('timerSettings')) || {
    Focus: 25,
    'Short Break': 5,
    'Long Break': 15
  }

  // Sync active task
  useEffect(() => {
    const updateActiveTask = () => {
      const tasks = JSON.parse(localStorage.getItem('tasks')) || []
      const current = tasks.find(t => t.active === true && !t.completed)
      setActiveTask(current || null)
    }
    updateActiveTask()

    window.addEventListener('tasksUpdated', updateActiveTask)
    return () => window.removeEventListener('tasksUpdated', updateActiveTask)
  }, [])

  useEffect(() => {
    setTimeLeft(timerSettings[mode] * 60)
  }, [mode])

  useEffect(() => {
    let interval = null
    if (isActive && timeLeft > 0) {
      interval = setInterval(() => {
        setTimeLeft(t => t - 1)
      }, 1000)
    } else if (timeLeft === 0) {
      clearInterval(interval)
      handleComplete()
    }
    return () => clearInterval(interval)
  }, [isActive, timeLeft])

  useEffect(() => {
    const minutes = Math.floor(timeLeft / 60).toString().padStart(2, '0')
    const seconds = (timeLeft % 60).toString().padStart(2, '0')
    document.title = `${minutes}:${seconds} - ${mode}`
  }, [timeLeft, mode])

  const recordSession = (completedNaturally = false) => {
    if (mode !== 'Focus') return
    if (!sessionStartTime) return
    
    const elapsedSeconds = Math.floor((Date.now() - sessionStartTime) / 1000)
    const elapsedMinutes = Math.round(elapsedSeconds / 60)
    if (elapsedMinutes < 1) return // Don't record sessions under 1 minute
    
    const today = new Date().toISOString().split('T')[0]
    const durationHours = elapsedMinutes / 60
    
    // Update focus logs (total hours per day)
    const logs = JSON.parse(localStorage.getItem('focusLogs')) || {}
    logs[today] = (logs[today] || 0) + durationHours
    localStorage.setItem('focusLogs', JSON.stringify(logs))
    
    // Record session in history with active task
    const tasks = JSON.parse(localStorage.getItem('tasks')) || []
    const activeTask = tasks.find(t => t.active === true)
    
    const history = JSON.parse(localStorage.getItem('focusHistory')) || []
    history.unshift({
      id: Date.now(),
      date: today,
      timestamp: new Date().toISOString(),
      duration: elapsedMinutes,
      durationHours: durationHours,
      taskId: activeTask?.id || null,
      taskText: activeTask?.text || 'No task selected',
      completed: completedNaturally
    })
    localStorage.setItem('focusHistory', JSON.stringify(history))
    
    // Accumulate time per task
    if (activeTask) {
      const taskTimeTotals = JSON.parse(localStorage.getItem('taskTimeTotals')) || {}
      taskTimeTotals[activeTask.id] = (taskTimeTotals[activeTask.id] || 0) + elapsedMinutes
      localStorage.setItem('taskTimeTotals', JSON.stringify(taskTimeTotals))
    }
    
    // Clear active task after session
    if (activeTask) {
      const updatedTasks = tasks.map(t => t.id === activeTask.id ? { ...t, active: false } : t)
      localStorage.setItem('tasks', JSON.stringify(updatedTasks))
      window.dispatchEvent(new Event('tasksUpdated'))
    }
    
    window.dispatchEvent(new Event('historyUpdated'))
  }

  const handleComplete = () => {
    setIsActive(false)
    setSessionStartTime(null)
    if (soundEnabled) {
      const audio = new Audio('https://assets.mixkit.co/active_storage/sfx/2869/2869-preview.mp3')
      audio.play()
    }
    recordSession(true)
  }

  const toggle = () => {
    if (!isActive) {
      // Starting
      setSessionStartTime(Date.now())
    } else {
      // Pausing - record partial session
      recordSession(false)
      setSessionStartTime(null)
    }
    setIsActive(!isActive)
  }

  const reset = () => {
    if (isActive) {
      recordSession(false)
    }
    setIsActive(false)
    setSessionStartTime(null)
    setTimeLeft(timerSettings[mode] * 60)
  }

  const skip = () => {
    if (isActive) {
      recordSession(false)
    }
    handleComplete()
  }

  const formatTime = (seconds) => {
    const m = Math.floor(seconds / 60)
    const s = seconds % 60
    return `${m}:${s < 10 ? '0' : ''}${s}`
  }

  return (
    <div className="flex-1 flex flex-col items-center justify-center p-4">
      {/* Timer Box */}
      <div className="glass-card max-w-md w-full text-center">
        <div className="flex justify-center gap-4 mb-8">
          {['Focus', 'Short Break', 'Long Break'].map(m => (
            <button 
              key={m}
              onClick={() => {setMode(m); setIsActive(false); setSessionStartTime(null)}}
              className={`px-3 py-1 rounded-lg text-sm transition-colors ${mode === m ? 'bg-white/20 font-bold' : 'opacity-60 hover:opacity-100'}`}
            >
              {m}
            </button>
          ))}
        </div>

        <div className="timer-digit text-8xl md:text-9xl mb-4">
          {formatTime(timeLeft)}
        </div>

        {/* Active Task Banner on Timer */}
        {mode === 'Focus' && activeTask ? (
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-accent-500/20 border border-accent-500/40 text-accent-300 text-sm font-medium mb-8 animate-fade-in">
            <span className="w-2 h-2 rounded-full bg-accent-400 animate-pulse"></span>
            <span>Focusing on: <strong>{activeTask.text}</strong></span>
          </div>
        ) : (
          <div className="h-6 mb-8 text-xs opacity-40">
            {mode === 'Focus' ? 'Click a task below to focus on it' : `${mode} mode`}
          </div>
        )}

        <div className="flex items-center justify-center gap-6">
          <button onClick={reset} className="p-3 glass rounded-full hover:bg-white/20" title="Reset"><RotateCcw size={24} /></button>
          <button onClick={toggle} className="p-6 glass rounded-full bg-white/20 hover:scale-110 active:scale-95" title={isActive ? 'Pause' : 'Start'}>
            {isActive ? <Pause size={32} /> : <Play size={32} className="ml-1" />}
          </button>
          <button onClick={skip} className="p-3 glass rounded-full hover:bg-white/20" title="Skip"><SkipForward size={24} /></button>
        </div>

        <button 
          onClick={() => setSoundEnabled(!soundEnabled)}
          className="mt-8 opacity-40 hover:opacity-100 transition-opacity"
        >
          {soundEnabled ? <Volume2 size={20} /> : <VolumeX size={20} />}
        </button>
      </div>

      {/* Daily Bible Verse under the timer box - Full verse */}
      {dailyVerse && (
        <div className="mt-6 max-w-md w-full animate-fade-in">
          <div className="relative">
            <div className="flex items-center gap-4 text-white/40 mb-3">
              <div className="flex-1 h-px bg-gradient-to-r from-transparent via-white/15 to-transparent" />
              <div className="flex items-center gap-1.5 px-3 py-1 glass rounded-full bg-white/5 border border-white/10 shadow-lg">
                <BookOpen size={12} className="text-amber-400/80" />
                <span className="text-xs text-white/70 font-medium uppercase tracking-wider">
                  Daily Verse
                </span>
                <Sparkles size={10} className="text-amber-400/60" />
              </div>
              <div className="flex-1 h-px bg-gradient-to-r from-transparent via-white/15 to-transparent" />
            </div>
            
            {/* Full verse card */}
            <div className="glass rounded-2xl p-6 text-center border border-white/10 shadow-xl">
              <p className="text-white/90 text-sm md:text-base leading-relaxed italic mb-3">
                "{dailyVerse.text}"
              </p>
              <div className="flex items-center justify-center gap-2 text-amber-400/80">
                <BookOpen size={14} />
                <span className="text-xs font-medium uppercase tracking-wider text-white/60">
                  {dailyVerse.ref}
                </span>
                <BookOpen size={14} className="rotate-180" />
              </div>
            </div>
            
            {/* Subtle animated sparkles around the verse */}
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 flex gap-8 pointer-events-none">
              {[1,2,3,4].map((i) => (
                <div key={i} className="w-1.5 h-1.5 bg-amber-400/30 rounded-full animate-pulse" style={{ animationDelay: `${i * 0.3}s` }} />
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}