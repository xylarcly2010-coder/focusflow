# Focus Flow 🎯

A beautiful, distraction-free productivity ecosystem with Pomodoro timers, smart task tracking, and visual analytics. Built for deep work.

## ✨ Features

- **🌐 Landing Page** - Beautiful introduction with feature showcase
- **⏱️ Focus Timer** - Customizable Pomodoro (Focus/Short Break/Long Break)
- **📝 Task Management** - Add, complete, track time per task
- **📅 Calendar View** - Heatmap visualization of focus sessions
- **🎨 13 Themes** - Including 5 green themes for light/dark mode
- **🌙 Dark/Light Mode** - System-aware with manual toggle
- **👤 User Accounts** - Sign up, login, persistent sessions
- **🔐 Admin Dashboard** - Site config, user management, database controls
- **☁️ Real-time Sync** - Shared API across all apps

## 🏗️ Architecture

```
focus-flow/          # Main user app (Vite + React 19)
focus-admin/         # Admin dashboard (Vite + React 18)
focus-landing/       # Marketing landing page (Vite + React 18)
api-server/          # REST API (Express + LowDB)
supabase/
  functions/api/     # Supabase Edge Function (Deno)
  schema.sql         # PostgreSQL schema
```

## 🚀 Quick Start

### Prerequisites
- Node.js 20+
- Git

### Local Development

```bash
# Clone and install
git clone https://github.com/YOUR_USERNAME/focus-flow.git
cd focus-flow

# Install all dependencies
cd focus-flow && npm install
cd ../focus-admin && npm install
cd ../focus-landing && npm install
cd ../api-server && npm install

# Start all services (4 terminals)
# Terminal 1: API Server (port 3001)
cd api-server && npm run dev

# Terminal 2: Landing Page (port 5172)
cd focus-landing && npm run dev

# Terminal 3: Main App (port 5173)
cd focus-flow && npm run dev

# Terminal 4: Admin Dashboard (port 5174)
cd focus-admin && npm run dev
```

### Environment Setup

```bash
# Copy example env files
cp focus-flow/.env.example focus-flow/.env.local
cp focus-admin/.env.example focus-admin/.env.local
cp focus-landing/.env.example focus-landing/.env.local

# Edit with your API URL
# VITE_API_URL=http://localhost:3001/api
```

---

## 🌐 Deployment

### Production Stack
- **Frontend**: Vercel (3 separate projects)
- **API**: Supabase Edge Functions
- **Database**: Supabase PostgreSQL
- **CI/CD**: GitHub Actions

### One-Command Deploy
See [DEPLOYMENT_GUIDE.md](DEPLOYMENT_GUIDE.md) for complete instructions.

---

## 🎨 Themes

| Theme | Dark Mode | Light Mode |
|-------|-----------|------------|
| Default | Indigo → Purple | Indigo → Purple |
| Ocean | Blue → Cyan | Blue → Cyan |
| Forest | Emerald → Teal | Emerald → Teal |
| **Green** | `#48654e` | `#c1ceb3` |
| **Green 1** | `#253528` | `#d4e6d4` |
| **Green 2** | `#2a3a2c` | `#cce0cc` |
| **Green 3** | `#2d422e` | `#8ba889` |
| **Green 4** | `#15370d` | `#253528` |
| **Green 5** | `#0a1f07` | `#15370d` |
| Sunset | Orange → Red | Orange → Red |
| Rose | Rose → Pink | Rose → Pink |
| Violet | Violet → Fuchsia | Violet → Fuchsia |
| Amber | Amber → Orange | Amber → Orange |
| Slate | Slate → Zinc | Slate → Zinc |

---

## 📡 API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/health` | Health check |
| GET | `/api/config` | Get site configuration |
| PUT | `/api/config` | Update site config (admin) |
| GET | `/api/users` | List all users |
| POST | `/api/users` | Create user |
| DELETE | `/api/users/:id` | Delete user (admin) |
| GET | `/api/tasks` | List all tasks |
| POST | `/api/tasks` | Create task |
| PUT | `/api/tasks/:id` | Update task |
| DELETE | `/api/tasks/:id` | Delete task |
| GET | `/api/logs` | List focus logs |
| POST | `/api/logs` | Add focus log |
| DELETE | `/api/admin/wipe` | Wipe all user data (admin) |
| DELETE | `/api/admin/logs` | Clear all logs (admin) |

---

## 🛠️ Tech Stack

| Layer | Technology |
|-------|------------|
| Frontend | React 19/18, Vite, Tailwind CSS |
| Icons | Lucide React |
| Date Handling | date-fns |
| State | React Hooks + LocalStorage + API |
| API | Express.js, LowDB (local) / Supabase (prod) |
| Database | JSON file (local) / PostgreSQL (prod) |
| Deployment | Vercel, Supabase, GitHub Actions |

---

## 📁 Project Structure

```
focus-flow/
├── .github/workflows/ci-cd.yml    # GitHub Actions CI/CD
├── supabase/
│   ├── functions/api/index.ts     # Edge Function (Deno)
│   └── schema.sql                 # PostgreSQL schema
├── focus-flow/                    # Main app
│   ├── src/
│   │   ├── components/
│   │   │   ├── Auth.jsx           # Login/Signup with flip animation
│   │   │   ├── Timer.jsx          # Pomodoro timer
│   │   │   ├── Tasks.jsx          # Task management
│   │   │   ├── CalendarView.jsx   # Heatmap calendar
│   │   │   ├── SettingsPanel.jsx  # Settings with theme picker
│   │   │   ├── UserDropdownMenu.jsx # Profile menu
│   │   │   └── AdminConsole.jsx   # In-app admin panel
│   │   ├── App.jsx                # Main app routing
│   │   └── index.css              # Global styles + themes
│   ├── vercel.json                # Vercel config
│   └── package.json
├── focus-admin/                   # Admin dashboard
│   ├── src/App.jsx                # Dashboard with sidebar
│   ├── vercel.json
│   └── package.json
├── focus-landing/                 # Landing page
│   ├── src/App.jsx                # Marketing page
│   ├── vercel.json
│   └── package.json
├── api-server/                    # Local API server
│   ├── server.js                  # Express + LowDB
│   └── package.json
├── DEPLOYMENT_GUIDE.md            # Complete deployment guide
└── README.md
```

---

## 🔧 Development Commands

```bash
# Build all frontend apps
cd focus-flow && npm run build
cd ../focus-admin && npm run build
cd ../focus-landing && npm run build

# Run linter
cd focus-flow && npm run lint

# Preview production build
cd focus-flow && npm run preview
```

---

## 📝 License

MIT License - feel free to use for personal or commercial projects.

---

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Submit a pull request

---

## 📞 Support

- [Deployment Guide](DEPLOYMENT_GUIDE.md)
- [GitHub Issues](https://github.com/YOUR_USERNAME/focus-flow/issues)
- [Supabase Docs](https://supabase.com/docs)
- [Vercel Docs](https://vercel.com/docs)

---

**Built with ❤️ for deep work and productivity**