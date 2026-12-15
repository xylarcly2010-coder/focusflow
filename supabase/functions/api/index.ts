import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

// Security: Only allow production Cloudflare domains
const ALLOWED_ORIGINS = [
  'https://focus-flow.xylarcly2010.workers.dev',
  'https://focus-admin.xylarcly2010.workers.dev', 
  'https://focus-landing.xylarcly2010.workers.dev'
]

const corsHeaders = {
  'Access-Control-Allow-Origin': ALLOWED_ORIGINS[0], // Default to first origin
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-api-key',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
}

function getCorsHeaders(origin: string) {
  const finalOrigin = ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0]
  return {
    'Access-Control-Allow-Origin': finalOrigin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-api-key',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  }
}

const supabaseUrl = Deno.env.get('SUPABASE_URL')!
const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const ADMIN_API_TOKEN = Deno.env.get('ADMIN_API_TOKEN')!

const supabase = createClient(supabaseUrl, supabaseKey)

function json(data: any, status = 200, origin?: string) {
  const headers = { 'Content-Type': 'application/json' }
  if (origin) {
    Object.assign(headers, getCorsHeaders(origin))
  } else {
    Object.assign(headers, corsHeaders)
  }
  return new Response(JSON.stringify(data), { headers, status })
}

// Security: Input validation and sanitization
function sanitizeString(input: unknown): string {
  if (typeof input !== 'string') return ''
  return input.trim().replace(/[<>\"'&]/g, '')
}

function validateEmail(email: unknown): boolean {
  if (typeof email !== 'string') return false
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
  return emailRegex.test(email)
}

function validateNumber(input: unknown): number {
  if (typeof input === 'number') return input
  if (typeof input === 'string') {
    const num = parseFloat(input)
    return isNaN(num) ? 0 : num
  }
  return 0
}

// Security: Admin token authentication
async function requireAdminToken(req: Request): Promise<boolean> {
  if (!ADMIN_API_TOKEN) {
    console.error('ADMIN_API_TOKEN not configured')
    return false
  }
  
  const token = req.headers.get('x-api-key')
  if (!token) return false
  
  // Use constant-time comparison to prevent timing attacks
  const constantTimeCompare = (a: string, b: string) => {
    if (a.length !== b.length) return false
    let result = 0
    for (let i = 0; i < a.length; i++) {
      result |= a.charCodeAt(i) ^ b.charCodeAt(i)
    }
    return result === 0
  }
  
  return constantTimeCompare(token, ADMIN_API_TOKEN)
}

serve(async (req) => {
  const origin = req.headers.get('origin') || ALLOWED_ORIGINS[0]
  
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: getCorsHeaders(origin) })
  }

  const url = new URL(req.url)
  let path = url.pathname
  for (const prefix of ['/functions/v1/api', '/functions/v1/API']) {
    if (path.startsWith(prefix)) path = path.slice(prefix.length)
  }
  if (!path) path = '/'
  if (!path.startsWith('/api/') && path !== '/api' && path !== '/') {
    path = '/api' + path
  }
  const method = req.method

  try {
    // Health check
    if ((path === '/api/health' || path === '/' || path === '/api') && method === 'GET') {
      return json({ status: 'ok', timestamp: Date.now() }, 200, origin)
    }

    // Site Config
    if (path === '/api/config') {
      if (method === 'GET') {
        const { data } = await supabase.from('site_config').select('*').order('updated_at', { ascending: false }).limit(1).single()
        return json(data || { announcement: 'Welcome to Focus Flow v1.0!', maintenanceMode: false, globalTheme: 'default', isDark: true }, 200, origin)
      }
      if (method === 'PUT') {
        const body = await req.json()
        
        // Validate and sanitize inputs
        const sanitizedBody: Record<string, any> = {}
        if (typeof body.announcement === 'string') {
          sanitizedBody.announcement = sanitizeString(body.announcement).substring(0, 1000)
        }
        if (typeof body.maintenanceMode === 'boolean') {
          sanitizedBody.maintenanceMode = body.maintenanceMode
        }
        if (typeof body.globalTheme === 'string') {
          sanitizedBody.globalTheme = sanitizeString(body.globalTheme).substring(0, 50)
        }
        if (typeof body.isDark === 'boolean') {
          sanitizedBody.isDark = body.isDark
        }
        
        const { data: existing } = await supabase.from('site_config').select('*').limit(1).single()
        const merged = { ...existing, ...sanitizedBody }
        delete merged.id
        delete merged.created_at
        delete merged.updated_at
        const { data, error } = await supabase.from('site_config').update(merged).eq('id', existing.id).select().single()
        if (error) return json({ error: error.message }, 500, origin)
        return json({ success: true, config: data }, 200, origin)
      }
    }

    // Users
    if (path === '/api/users') {
      if (method === 'GET') {
        const email = url.searchParams.get('email')
        let query = supabase.from('users').select('*')
        if (email) query = query.ilike('email', email)
        const { data, error } = await query
        if (error) return json({ error: error.message }, 500, origin)
        return json(data || [], 200, origin)
      }
      if (method === 'POST') {
        const body = await req.json()
        
        // Validate and sanitize inputs
        if (!body.email || !validateEmail(body.email)) {
          return json({ error: 'Valid email required' }, 400, origin)
        }
        
        const sanitizedEmail = sanitizeString(body.email).toLowerCase()
        const sanitizedName = sanitizeString(body.name).substring(0, 100)
        const sanitizedPassword = sanitizeString(body.password).substring(0, 255)
        
        const { data: existing } = await supabase.from('users').select('*').ilike('email', sanitizedEmail).maybeSingle()
        if (existing) return json(existing, 200, origin)
        
        // users.id is BIGINT, so a numeric id is required.
        const id = Date.now() * 1000 + Math.floor(Math.random() * 1000)
        const { data, error } = await supabase.from('users').insert({
          id,
          name: sanitizedName,
          email: sanitizedEmail,
          password_hash: sanitizedPassword,
        }).select().single()
        if (error) return json({ error: error.message }, 500, origin)
        return json({ ...data, createdAt: data.created_at }, 201, origin)
      }
    }

    // User by ID
    if (path.match(/^\/api\/users\/[^/]+$/)) {
      const id = path.split('/').pop()!
      if (method === 'DELETE') {
        const { error } = await supabase.from('users').delete().eq('id', id)
        if (error) return json({ error: error.message }, 500, origin)
        return json({ success: true }, 200, origin)
      }
    }

    // Tasks
    if (path === '/api/tasks') {
      if (method === 'GET') {
        const { data, error } = await supabase.from('tasks').select('*')
        if (error) return json({ error: error.message }, 500, origin)
        return json(data || [], 200, origin)
      }
      if (method === 'POST') {
        const body = await req.json()
        
        // Validate and sanitize inputs
        const sanitizedText = sanitizeString(body.text).substring(0, 1000)
        const sanitizedUserId = body.user_id ? sanitizeString(body.user_id).substring(0, 50) : null
        
        // tasks.id is BIGINT, so only numeric ids are accepted.
        const id = Number(body.id) || Date.now()
        const { data, error } = await supabase.from('tasks').insert({
          id,
          text: sanitizedText,
          completed: Boolean(body.completed),
          active: Boolean(body.active),
          user_id: sanitizedUserId,
        }).select().single()
        if (error) return json({ error: error.message }, 500, origin)
        return json(data, 201, origin)
      }
    }

    // Task by ID
    if (path.match(/^\/api\/tasks\/[^/]+$/)) {
      const id = path.split('/').pop()!
      if (method === 'PUT') {
        const body = await req.json()
        const patch: Record<string, unknown> = {}
        
        // Validate and sanitize inputs
        if ('text' in body) {
          patch.text = sanitizeString(body.text).substring(0, 1000)
        }
        if ('completed' in body) {
          patch.completed = Boolean(body.completed)
        }
        if ('active' in body) {
          patch.active = Boolean(body.active)
        }
        if ('user_id' in body) {
          patch.user_id = body.user_id ? sanitizeString(body.user_id).substring(0, 50) : null
        }
        
        const { data, error } = await supabase.from('tasks').update(patch).eq('id', id).select().single()
        if (error) return json({ error: error.message }, 500, origin)
        return json(data, 200, origin)
      }
      if (method === 'DELETE') {
        const { error } = await supabase.from('tasks').delete().eq('id', id)
        if (error) return json({ error: error.message }, 500, origin)
        return json({ success: true }, 200, origin)
      }
    }

    // Logs
    if (path === '/api/logs') {
      if (method === 'GET') {
        const { data, error } = await supabase.from('logs').select('*')
        if (error) return json({ error: error.message }, 500, origin)
        return json(data || [], 200, origin)
      }
      if (method === 'POST') {
        const body = await req.json()
        
        // Validate and sanitize inputs
        const sanitizedUserId = body.user_id ? sanitizeString(body.user_id).substring(0, 50) : null
        const sanitizedTaskId = body.task_id ? sanitizeString(body.task_id).substring(0, 50) : null
        const sanitizedTaskText = body.task_text ? sanitizeString(body.task_text).substring(0, 500) : null
        
        // logs.id is BIGINT and the table uses snake_case column names.
        const id = Number(body.id) || Date.now()
        const { data, error } = await supabase.from('logs').insert({
          id,
          date: body.date || new Date().toISOString().split('T')[0],
          timestamp: body.timestamp || new Date().toISOString(),
          duration: validateNumber(body.duration),
          duration_hours: validateNumber(body.duration_hours ?? body.durationHours),
          task_id: sanitizedTaskId,
          task_text: sanitizedTaskText,
          completed: Boolean(body.completed),
          task_completed: Boolean(body.task_completed ?? body.taskCompleted),
          user_id: sanitizedUserId,
        }).select().single()
        if (error) return json({ error: error.message }, 500, origin)
        return json(data, 201, origin)
      }
    }

    // Admin endpoints - require authentication
    if (path === '/api/admin/wipe' && method === 'DELETE') {
      const isAdmin = await requireAdminToken(req)
      if (!isAdmin) {
        return json({ error: 'Unauthorized: Admin token required' }, 401, origin)
      }
      
      await supabase.from('logs').delete().neq('id', 0)
      await supabase.from('tasks').delete().neq('id', 0)
      await supabase.from('users').delete().neq('id', 0)
      return json({ success: true, message: 'All user data wiped' }, 200, origin)
    }

    if (path === '/api/admin/logs' && method === 'DELETE') {
      const isAdmin = await requireAdminToken(req)
      if (!isAdmin) {
        return json({ error: 'Unauthorized: Admin token required' }, 401, origin)
      }
      
      await supabase.from('logs').delete().neq('id', 0)
      return json({ success: true }, 200, origin)
    }

    return json({ error: 'Not found' }, 404, origin)
  } catch (error: any) {
    console.error('API Error:', error)
    return json({ error: error?.message || 'Internal server error' }, 500, origin)
  }
})
