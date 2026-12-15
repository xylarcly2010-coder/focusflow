import React, { useEffect, useRef, useState } from 'react'
import { Play, Pause, RotateCcw, SkipForward, Volume2, VolumeX, BookOpen, Sparkles } from 'lucide-react'
import {
  asArray,
  formatTimerText,
  localDateKey,
  minutesToSeconds,
  readJSON,
  readTimerSettings,
  writeJSON,
} from '../lib/storage'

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

const MODES = ['Focus', 'Short Break', 'Long Break']

const getTodaysVerse = () => {
  const now = new Date()
  const start = new Date(now.getFullYear(), 0, 0)
  const dayOfYear = Math.floor((now - start) / (1000 * 60 * 60 * 24))
  return dailyVerses[Math.abs(dayOfYear) % dailyVerses.length]
}

export default function Timer() {
  const [mode, setMode] = useState('Focus')
  const [timerSettings, setTimerSettings] = useState(readTimerSettings)
  const [timeLeft, setTimeLeft] = useState(() => minutesToSeconds(readTimerSettings().Focus))
  const [isActive, setIsActive] = useState(false)
  const [soundEnabled, setSoundEnabled] = useState(() => readJSON('soundEnabled', true))
  const [sessionStartTime, setSessionStartTime] = useState(null)
  // Timestamp (ms) when the running countdown hits zero. The tick derives the
  // display from wall-clock time, so backgrounded tabs or mobile WebViews that
  // freeze intervals can never drift or lose time.
  const [deadline, setDeadline] = useState(null)
  const [activeTask, setActiveTask] = useState(null)
  const [dailyVerse] = useState(getTodaysVerse)

  // Refs keep the sync effects from depending on (and resetting) the running countdown.
  const isActiveRef = useRef(isActive)
  useEffect(() => {
    isActiveRef.current = isActive
  }, [isActive])

  // Stay in sync when durations change in Settings or the admin console.
  useEffect(() => {
    const sync = () => setTimerSettings(readTimerSettings())
    window.addEventListener('timerSettingsUpdated', sync)
    window.addEventListener('tasksUpdated', sync)
    window.addEventListener('storage', sync)
    return () => {
      window.removeEventListener('timerSettingsUpdated', sync)
      window.removeEventListener('tasksUpdated', sync)
      window.removeEventListener('storage', sync)
    }
  }, [])

  useEffect(() => {
    if (!isActiveRef.current) {
      setTimeLeft(minutesToSeconds(timerSettings[mode]))
    }
  }, [timerSettings, mode])

  // Sync active task from the Tasks panel.
  useEffect(() => {
    const updateActiveTask = () => {
      const tasks = asArray(readJSON('tasks', []))
      const current = tasks.find((t) => t.active === true && !t.completed)
      setActiveTask(current || null)
    }
    updateActiveTask()

    window.addEventListener('tasksUpdated', updateActiveTask)
    return () => window.removeEventListener('tasksUpdated', updateActiveTask)
  }, [])

  // Persist the sound preference.
  useEffect(() => {
    writeJSON('soundEnabled', soundEnabled)
  }, [soundEnabled])

  // Two short tones synthesized locally, so the chime works offline and in
  // mobile WebViews with no network access.
  const playChime = () => {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext
      const ctx = new Ctx()
      const now = ctx.currentTime
      const tones = [1046.5, 1567.98] // C6, G6
      tones.forEach((freq, i) => {
        const osc = ctx.createOscillator()
        const gain = ctx.createGain()
        osc.type = 'sine'
        osc.frequency.value = freq
        gain.gain.setValueAtTime(0.0001, now + i * 0.18)
        gain.gain.exponentialRampToValueAtTime(0.25, now + i * 0.18 + 0.03)
        gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.18 + 0.55)
        osc.connect(gain).connect(ctx.destination)
        osc.start(now + i * 0.18)
        osc.stop(now + i * 0.18 + 0.6)
      })
      setTimeout(() => ctx.close().catch(() => {}), 2000)
    } catch {
      // Audio is a nicety; never let it break a finished session.
    }
  }

  const recordSession = (completedNaturally = false) => {
    if (mode !== 'Focus') return
    if (!sessionStartTime) return

    const elapsedMinutes = Math.round((Date.now() - sessionStartTime) / 60000)
    if (elapsedMinutes < 1) return // Don't record sessions under 1 minute

    const today = localDateKey()
    const durationHours = Number((elapsedMinutes / 60).toFixed(2))

    // Update focus logs (total hours per day)
    const logs = readJSON('focusLogs', {})
    const nextLogs = logs && typeof logs === 'object' ? { ...logs } : {}
    nextLogs[today] = Number(((Number(nextLogs[today]) || 0) + durationHours).toFixed(2))
    writeJSON('focusLogs', nextLogs)

    // Record session in history with active task
    const tasks = asArray(readJSON('tasks', []))
    const runningTask = tasks.find((t) => t.active === true && !t.completed)

    const history = asArray(readJSON('focusHistory', []))
    history.unshift({
      id: Date.now(),
      date: today,
      timestamp: new Date().toISOString(),
      duration: elapsedMinutes,
      durationHours,
      taskId: runningTask?.id ?? null,
      taskText: runningTask?.text || 'No task selected',
      completed: completedNaturally,
    })
    writeJSON('focusHistory', history.slice(0, 1000))

    // Accumulate time per task
    if (runningTask) {
      const totals = readJSON('taskTimeTotals', {})
      const nextTotals = totals && typeof totals === 'object' ? { ...totals } : {}
      nextTotals[runningTask.id] = (Number(nextTotals[runningTask.id]) || 0) + elapsedMinutes
      writeJSON('taskTimeTotals', nextTotals)

      // Clear active task after session
      const updatedTasks = tasks.map((t) => (t.id === runningTask.id ? { ...t, active: false } : t))
      writeJSON('tasks', updatedTasks)
      window.dispatchEvent(new Event('tasksUpdated'))
    }

    window.dispatchEvent(new Event('historyUpdated'))
  }

  // Ends a run: records the elapsed focus time once, then arms the next session.
  const endSession = (completedNaturally) => {
    if (isActive) recordSession(completedNaturally)

    setIsActive(false)
    setSessionStartTime(null)
    setDeadline(null)
    setTimeLeft(minutesToSeconds(timerSettings[mode]))

    if (completedNaturally && soundEnabled) playChime()
  }

  // Tick only while running, deriving the remaining time from the deadline so
  // frozen/throttled intervals (background tabs, mobile WebViews) can't drift.
  useEffect(() => {
    if (!isActive || !deadline) return
    const tick = () => {
      const remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000))
      setTimeLeft((t) => (t === remaining ? t : remaining))
    }
    tick()
    const interval = setInterval(tick, 250)
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearInterval(interval)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [isActive, deadline])

  // Finish exactly once when the countdown reaches zero.
  useEffect(() => {
    if (isActive && deadline && timeLeft <= 0) endSession(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isActive, deadline, timeLeft])

  useEffect(() => {
    document.title = `${formatTimerText(timeLeft)} - ${mode}`
  }, [timeLeft, mode])

  const toggle = () => {
    if (isActive) {
      // Pausing records the partial session and keeps the exact remainder.
      recordSession(false)
      const remaining = deadline
        ? Math.max(0, Math.ceil((deadline - Date.now()) / 1000))
        : timeLeft
      setSessionStartTime(null)
      setIsActive(false)
      setDeadline(null)
      setTimeLeft(remaining)
      return
    }

    const duration = minutesToSeconds(timerSettings[mode])
    const base = timeLeft <= 0 ? duration : timeLeft
    setTimeLeft(base)
    setSessionStartTime(Date.now())
    setDeadline(Date.now() + base * 1000)
    setIsActive(true)
  }

  const reset = () => {
    if (isActive) recordSession(false)
    setIsActive(false)
    setSessionStartTime(null)
    setDeadline(null)
    setTimeLeft(minutesToSeconds(timerSettings[mode]))
  }

  const skip = () => endSession(false)

  const selectMode = (nextMode) => {
    if (nextMode === mode) {
      if (!isActive) {
        setSessionStartTime(null)
        setDeadline(null)
        setTimeLeft(minutesToSeconds(timerSettings[nextMode]))
      }
      return
    }

    if (isActive) endSession(false)
    setMode(nextMode)
    setDeadline(null)
    setTimeLeft(minutesToSeconds(timerSettings[nextMode]))
  }

  const formatTime = (seconds) => formatTimerText(seconds)

  return (
    <div className="flex-1 flex flex-col items-center justify-center p-4">
      {/* Timer Box */}
      <div className="glass-card max-w-md w-full text-center">
        <div className="flex justify-center gap-4 mb-8">
          {MODES.map((m) => (
            <button
              key={m}
              onClick={() => selectMode(m)}
              className={`px-3 py-1 rounded-lg text-sm transition-colors ${mode === m ? 'bg-white/20 font-bold' : 'opacity-60 hover:opacity-100'}`}
            >
              {m}
            </button>
          ))}
        </div>

        <div
          className={`timer-digit mb-4 ${
            formatTime(timeLeft).length > 5 ? 'text-6xl md:text-7xl' : 'text-8xl md:text-9xl'
          }`}
        >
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
          <button onClick={reset} className="p-3 glass rounded-full hover:bg-white/20" title="Reset" aria-label="Reset timer"><RotateCcw size={24} /></button>
          <button onClick={toggle} className="p-6 glass rounded-full bg-white/20 hover:scale-110 active:scale-95" title={isActive ? 'Pause' : 'Start'} aria-label={isActive ? 'Pause timer' : 'Start timer'}>
            {isActive ? <Pause size={32} /> : <Play size={32} className="ml-1" />}
          </button>
          <button onClick={skip} className="p-3 glass rounded-full hover:bg-white/20" title="Skip" aria-label="Skip session"><SkipForward size={24} /></button>
        </div>

        <button
          onClick={() => setSoundEnabled(!soundEnabled)}
          className="mt-8 opacity-40 hover:opacity-100 transition-opacity"
          aria-label={soundEnabled ? 'Mute completion sound' : 'Enable completion sound'}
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
                <div key={i} className={`w-1.5 h-1.5 bg-amber-400/30 rounded-full animate-pulse ${
                  i === 1 ? '[animation-delay:0.3s]' :
                  i === 2 ? '[animation-delay:0.6s]' :
                  i === 3 ? '[animation-delay:0.9s]' :
                  '[animation-delay:1.2s]'
                }`} />
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
