import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

// CORS headers
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
}

// Supabase client for database operations
const supabaseUrl = Deno.env.get('SUPABASE_URL')!
const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const supabase = createClient(supabaseUrl, supabaseKey)

// In-memory store for development (replace with Supabase tables in production)
let siteConfig = {
  announcement: 'Welcome to Focus Flow v1.0!',
  maintenanceMode: false,
  globalTheme: 'default',
  isDark: true
}

let users: any[] = []
let tasks: any[] = []
let logs: any[] = []

// Initialize with default data
async function initializeData() {
  try {
    // Try to load from Supabase tables
    const { data: configData } = await supabase.from('site_config').select('*').single()
    if (configData) siteConfig = configData

    const { data: usersData } = await supabase.from('users').select('*')
    if (usersData) users = usersData

    const { data: tasksData } = await supabase.from('tasks').select('*')
    if (tasksData) tasks = tasksData

    const { data: logsData } = await supabase.from('logs').select('*')
    if (logsData) logs = logsData
  } catch (error) {
    console.log('Using in-memory store (tables may not exist yet)')
  }
}

// Helper to save data to Supabase
async function saveData() {
  try {
    await supabase.from('site_config').upsert(siteConfig)
    await supabase.from('users').upsert(users)
    await supabase.from('tasks').upsert(tasks)
    await supabase.from('logs').upsert(logs)
  } catch (error) {
    console.error('Error saving to Supabase:', error)
  }
}

// Main handler
serve(async (req) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  const url = new URL(req.url)
  // Supabase Edge Functions receive the path WITHOUT the /functions/v1/<name>
  // prefix, e.g. /api/health, /health, or / . Handle both cases.
  let path = url.pathname
  for (const prefix of ['/functions/v1/api', '/functions/v1/API']) {
    if (path.startsWith(prefix)) path = path.slice(prefix.length)
  }
  if (!path) path = '/'
  // Normalize: /health -> /api/health, /config -> /api/config, etc.
  if (!path.startsWith('/api/') && path !== '/api' && path !== '/') {
    path = '/api' + path
  }
  const method = req.method

  try {
    // Health check
    if ((path === '/api/health' || path === '/' || path === '/api') && method === 'GET') {
      return new Response(
        JSON.stringify({ status: 'ok', timestamp: Date.now() }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Site Config
    if (path === '/api/config') {
      if (method === 'GET') {
        return new Response(
          JSON.stringify(siteConfig),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }
      if (method === 'PUT') {
        const body = await req.json()
        siteConfig = { ...siteConfig, ...body }
        await saveData()
        return new Response(
          JSON.stringify({ success: true, config: siteConfig }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }
    }

    // Users
    if (path === '/api/users') {
      if (method === 'GET') {
        const email = url.searchParams.get('email')
        let filtered = users
        if (email) {
          filtered = users.filter(u => u.email?.toLowerCase() === email.toLowerCase())
        }
        return new Response(
          JSON.stringify(filtered),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }
      if (method === 'POST') {
        const body = await req.json()
        const user = { id: Date.now(), ...body, createdAt: new Date().toISOString() }
        users.push(user)
        await saveData()
        return new Response(
          JSON.stringify(user),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 201 }
        )
      }
    }

    // User by ID
    if (path.match(/^\/api\/users\/[^/]+$/)) {
      if (method === 'DELETE') {
        const id = path.split('/').pop()!
        users = users.filter(u => String(u.id) !== id)
        await saveData()
        return new Response(
          JSON.stringify({ success: true }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }
    }

    // Tasks
    if (path === '/api/tasks') {
      if (method === 'GET') {
        return new Response(
          JSON.stringify(tasks),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }
      if (method === 'POST') {
        const body = await req.json()
        const task = { id: Date.now(), ...body, createdAt: new Date().toISOString() }
        tasks.push(task)
        await saveData()
        return new Response(
          JSON.stringify(task),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 201 }
        )
      }
    }

    // Task by ID
    if (path.match(/^\/api\/tasks\/[^/]+$/)) {
      const id = path.split('/').pop()!
      const idx = tasks.findIndex(t => String(t.id) === id)
      
      if (method === 'PUT') {
        if (idx !== -1) {
          const body = await req.json()
          tasks[idx] = { ...tasks[idx], ...body }
          await saveData()
          return new Response(
            JSON.stringify(tasks[idx]),
            { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          )
        }
        return new Response(
          JSON.stringify({ error: 'Not found' }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 404 }
        )
      }
      if (method === 'DELETE') {
        tasks = tasks.filter(t => String(t.id) !== id)
        await saveData()
        return new Response(
          JSON.stringify({ success: true }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }
    }

    // Logs
    if (path === '/api/logs') {
      if (method === 'GET') {
        return new Response(
          JSON.stringify(logs),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }
      if (method === 'POST') {
        const body = await req.json()
        const log = { id: Date.now(), ...body, timestamp: new Date().toISOString() }
        logs.push(log)
        await saveData()
        return new Response(
          JSON.stringify(log),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 201 }
        )
      }
    }

    // Admin endpoints
    if (path === '/api/admin/wipe' && method === 'DELETE') {
      users = []
      tasks = []
      logs = []
      await saveData()
      return new Response(
        JSON.stringify({ success: true, message: 'All user data wiped' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    if (path === '/api/admin/logs' && method === 'DELETE') {
      logs = []
      await saveData()
      return new Response(
        JSON.stringify({ success: true }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // 404
    return new Response(
      JSON.stringify({ error: 'Not found' }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 404 }
    )
  } catch (error) {
    console.error('API Error:', error)
    return new Response(
      JSON.stringify({ error: 'Internal server error' }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 500 }
    )
  }
})