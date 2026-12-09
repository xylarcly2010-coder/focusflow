# Focus Flow — Minimalist Productivity Timer

A beautiful, distraction-free Pomodoro timer inspired by Flocus, built with React + Tailwind CSS + Lucide Icons.

## Features

### 🎯 Pomodoro Timer
- **Three modes**: Focus (25m), Short Break (5m), Long Break (15m)
- **Customizable durations** in Settings
- **Controls**: Start, Pause, Reset, Skip
- **Gentle completion chime** when timer finishes
- **Browser tab integration** — live countdown in tab title
- **Tabular numbers** for crisp, aligned timer display

### 📝 Task Management
- Clean, collapsible task widget
- Add, complete, delete tasks
- **Active Task pinning** — select a task to display below the timer while focusing
- Tasks persist in localStorage

### 📅 Calendar & Analytics
- **Automatic time logging** — completed Focus sessions add to daily totals
- **Monthly calendar grid** with heatmap intensity based on focus hours
- **Daily details panel** — click any date to see total hours and session count
- Data persists across sessions

### 🎨 Visual Design
- **8 built-in gradient themes** (Default, Ocean, Forest, Sunset, Midnight, Rose, Zen, Aurora)
- **Dark/Light mode toggle** with smooth transitions
- **Glassmorphism cards** — frosted glass with subtle borders floating over background
- **Crisp typography** — Inter + Plus Jakarta Sans with tabular numbers
- **Minimal floating navigation dock** for core views

### 💾 Data Persistence
All data stored in localStorage:
- Timer settings (custom durations)
- Task list (with completion status)
- Focus logs (daily hours)
- Theme preference
- Dark mode preference

## Quick Start

```bash
# Install dependencies
npm install

# Start development server
npm run dev

# Build for production
npm run build

# Preview production build
npm run preview
```

## Tech Stack

- **React 18** — UI framework
- **Vite** — Build tool & dev server
- **Tailwind CSS 3** — Utility-first styling
- **Lucide React** — Clean, consistent icons
- **date-fns** — Date manipulation for calendar
- **localStorage** — Client-side persistence

## Project Structure

```
focus-flow/
├── public/
│   └── favicon.svg
├── src/
│   ├── components/
│   │   ├── Timer.jsx          # Pomodoro timer with modes
│   │   ├── Tasks.jsx          # Collapsible task list
│   │   ├── CalendarView.jsx   # Monthly calendar + analytics
│   │   └── SettingsPanel.jsx  # Timer durations, theme, dark mode
│   ├── App.jsx                # Main app with routing
│   ├── App.css                # Component-specific styles
│   ├── index.css              # Global styles + Tailwind layers
│   └── main.jsx               # Entry point
├── index.html
├── package.json
├── tailwind.config.js
├── postcss.config.js
└── vite.config.js
```

## Usage

1. **Focus Timer**: Click Play to start, Pause to pause, Reset to restart, Skip to complete early
2. **Switch Modes**: Click Focus/Short Break/Long Break buttons
3. **Tasks**: Expand the task panel (bottom-left), add tasks, click checkbox to complete, click task text to set as Active Task
4. **Calendar**: Click Calendar icon in nav to view monthly heatmap and daily details
5. **Settings**: Click Settings icon to adjust timer durations, toggle dark mode, or pick a theme
6. **Theme**: 8 beautiful gradients available, all work in both light/dark modes

## Browser Support

Modern browsers with ES2020+ support:
- Chrome 89+
- Firefox 78+
- Safari 14+
- Edge 89+

## Accessibility

- Full keyboard navigation
- Focus visible states
- Reduced motion support
- Semantic HTML
- ARIA labels on interactive elements

## License

MIT — Feel free to use and modify!