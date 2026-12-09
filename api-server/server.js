import express from 'express'
import cors from 'cors'
import { join } from 'path'
import { fileURLToPath } from 'url'
import { Low } from 'lowdb'
import { JSONFile } from 'lowdb/node'

const __dirname = fileURLToPath(new URL('.', import.meta.url))
const app = express()
const PORT = 3001

// Middleware
app.use(cors())
app.use(express.json())

// Database setup
const file = join(__dirname, 'db.json')
const adapter = new JSONFile(file)
const defaultData = { 
  siteConfig: { 
    announcement: 'Welcome to Focus Flow v1.0!', 
    maintenanceMode: false, 
    globalTheme: 'default',
    isDark: true
  },
  users: [],
  tasks: [],
  logs: []
}
const db = new Low(adapter, defaultData)

// Initialize database
async function initDb() {
  await db.read()
  if (!db.data) {
    db.data = defaultData
    await db.write()
  }
}

// Wait for DB to be ready before starting routes
initDb().then(() => {
  console.log('Database initialized')
  
  // --- API Routes ---

  // Health check
  app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', timestamp: Date.now() })
  })

  // Get Site Config
  app.get('/api/config', (req, res) => {
    res.json(db.data.siteConfig)
  })

  // Update Site Config (Admin)
  app.put('/api/config', async (req, res) => {
    db.data.siteConfig = { ...db.data.siteConfig, ...req.body }
    await db.write()
    res.json({ success: true, config: db.data.siteConfig })
  })

  // Get Users
  app.get('/api/users', (req, res) => {
    res.json(db.data.users)
  })

  // Create User
  app.post('/api/users', async (req, res) => {
    const user = { id: Date.now(), ...req.body, createdAt: new Date().toISOString() }
    db.data.users.push(user)
    await db.write()
    res.status(201).json(user)
  })

  // Delete User
  app.delete('/api/users/:id', async (req, res) => {
    db.data.users = db.data.users.filter(u => u.id !== parseInt(req.params.id))
    await db.write()
    res.json({ success: true })
  })

  // Get Tasks
  app.get('/api/tasks', (req, res) => {
    res.json(db.data.tasks)
  })

  // Create Task
  app.post('/api/tasks', async (req, res) => {
    const task = { id: Date.now(), ...req.body, createdAt: new Date().toISOString() }
    db.data.tasks.push(task)
    await db.write()
    res.status(201).json(task)
  })

  // Update Task
  app.put('/api/tasks/:id', async (req, res) => {
    const idx = db.data.tasks.findIndex(t => t.id === parseInt(req.params.id))
    if (idx !== -1) {
      db.data.tasks[idx] = { ...db.data.tasks[idx], ...req.body }
      await db.write()
      res.json(db.data.tasks[idx])
    } else {
      res.status(404).json({ error: 'Not found' })
    }
  })

  // Delete Task
  app.delete('/api/tasks/:id', async (req, res) => {
    db.data.tasks = db.data.tasks.filter(t => t.id !== parseInt(req.params.id))
    await db.write()
    res.json({ success: true })
  })

  // Get Logs (Heatmap/History)
  app.get('/api/logs', (req, res) => {
    res.json(db.data.logs)
  })

  // Add Log
  app.post('/api/logs', async (req, res) => {
    const log = { id: Date.now(), ...req.body, timestamp: new Date().toISOString() }
    db.data.logs.push(log)
    await db.write()
    res.status(201).json(log)
  })

  // Admin: Wipe All Data
  app.delete('/api/admin/wipe', async (req, res) => {
    db.data = { ...defaultData, siteConfig: db.data.siteConfig }
    await db.write()
    res.json({ success: true, message: 'All user data wiped' })
  })

  // Admin: Clear Logs
  app.delete('/api/admin/logs', async (req, res) => {
    db.data.logs = []
    await db.write()
    res.json({ success: true })
  })

  app.listen(PORT, () => {
    console.log(`🚀 Focus Flow API running on http://localhost:${PORT}`)
  })
}).catch(err => {
  console.error('Failed to initialize database:', err)
  process.exit(1)
})