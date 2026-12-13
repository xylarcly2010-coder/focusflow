import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
}

const supabaseUrl = Deno.env.get('SUPABASE_URL')!
const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const supabase = createClient(supabaseUrl, supabaseKey)

function json(data: any, status = 200) {
  return new Response(JSON.stringify(data), {
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    status,
  })
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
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
      return json({ status: 'ok', timestamp: Date.now() })
    }

    // Site Config
    if (path === '/api/config') {
      if (method === 'GET') {
        const { data } = await supabase.from('site_config').select('*').order('updated_at', { ascending: false }).limit(1).single()
        return json(data || { announcement: 'Welcome to Focus Flow v1.0!', maintenanceMode: false, globalTheme: 'default', isDark: true })
      }
      if (method === 'PUT') {
        const body = await req.json()
        const { data: existing } = await supabase.from('site_config').select('*').limit(1).single()
        const merged = { ...existing, ...body }
        delete merged.id
        delete merged.created_at
        delete merged.updated_at
        const { data, error } = await supabase.from('site_config').update(merged).eq('id', existing.id).select().single()
        if (error) return json({ error: error.message }, 500)
        return json({ success: true, config: data })
      }
    }

    // Users
    if (path === '/api/users') {
      if (method === 'GET') {
        const email = url.searchParams.get('email')
        let query = supabase.from('users').select('*')
        if (email) query = query.ilike('email', email)
        const { data, error } = await query
        if (error) return json({ error: error.message }, 500)
        return json(data || [])
      }
      if (method === 'POST') {
        const body = await req.json()
        const { name, email, password } = body
        if (!email) return json({ error: 'Email required' }, 400)
        const { data: existing } = await supabase.from('users').select('*').ilike('email', email).maybeSingle()
        if (existing) return json(existing, 200)
        // users.id is BIGINT, so a numeric id is required.
        const id = Date.now() * 1000 + Math.floor(Math.random() * 1000)
        const { data, error } = await supabase.from('users').insert({
          id,
          name: name || '',
          email: email.toLowerCase(),
          password_hash: password || '',
        }).select().single()
        if (error) return json({ error: error.message }, 500)
        return json({ ...data, createdAt: data.created_at }, 201)
      }
    }

    // User by ID
    if (path.match(/^\/api\/users\/[^/]+$/)) {
      const id = path.split('/').pop()!
      if (method === 'DELETE') {
        const { error } = await supabase.from('users').delete().eq('id', id)
        if (error) return json({ error: error.message }, 500)
        return json({ success: true })
      }
    }

    // Tasks
    if (path === '/api/tasks') {
      if (method === 'GET') {
        const { data, error } = await supabase.from('tasks').select('*')
        if (error) return json({ error: error.message }, 500)
        return json(data || [])
      }
      if (method === 'POST') {
        const body = await req.json()
        // tasks.id is BIGINT, so only numeric ids are accepted.
        const id = Number(body.id) || Date.now()
        const { data, error } = await supabase.from('tasks').insert({
          id,
          text: body.text || '',
          completed: Boolean(body.completed),
          active: Boolean(body.active),
          user_id: body.user_id ?? null,
        }).select().single()
        if (error) return json({ error: error.message }, 500)
        return json(data, 201)
      }
    }

    // Task by ID
    if (path.match(/^\/api\/tasks\/[^/]+$/)) {
      const id = path.split('/').pop()!
      if (method === 'PUT') {
        const body = await req.json()
        const patch: Record<string, unknown> = {}
        for (const key of ['text', 'completed', 'active', 'user_id']) {
          if (key in body) patch[key] = body[key]
        }
        const { data, error } = await supabase.from('tasks').update(patch).eq('id', id).select().single()
        if (error) return json({ error: error.message }, 500)
        return json(data)
      }
      if (method === 'DELETE') {
        const { error } = await supabase.from('tasks').delete().eq('id', id)
        if (error) return json({ error: error.message }, 500)
        return json({ success: true })
      }
    }

    // Logs
    if (path === '/api/logs') {
      if (method === 'GET') {
        const { data, error } = await supabase.from('logs').select('*')
        if (error) return json({ error: error.message }, 500)
        return json(data || [])
      }
      if (method === 'POST') {
        const body = await req.json()
        // logs.id is BIGINT and the table uses snake_case column names.
        const id = Number(body.id) || Date.now()
        const { data, error } = await supabase.from('logs').insert({
          id,
          date: body.date || new Date().toISOString().split('T')[0],
          timestamp: body.timestamp || new Date().toISOString(),
          duration: Number(body.duration) || 0,
          duration_hours: Number(body.duration_hours ?? body.durationHours) || 0,
          task_id: body.task_id ?? body.taskId ?? null,
          task_text: body.task_text ?? body.taskText ?? null,
          completed: Boolean(body.completed),
          task_completed: Boolean(body.task_completed ?? body.taskCompleted),
          user_id: body.user_id ?? null,
        }).select().single()
        if (error) return json({ error: error.message }, 500)
        return json(data, 201)
      }
    }

    // Admin endpoints
    if (path === '/api/admin/wipe' && method === 'DELETE') {
      await supabase.from('logs').delete().neq('id', 0)
      await supabase.from('tasks').delete().neq('id', 0)
      await supabase.from('users').delete().neq('id', 0)
      return json({ success: true, message: 'All user data wiped' })
    }

    if (path === '/api/admin/logs' && method === 'DELETE') {
      await supabase.from('logs').delete().neq('id', 0)
      return json({ success: true })
    }

    return json({ error: 'Not found' }, 404)
  } catch (error: any) {
    console.error('API Error:', error)
    return json({ error: error?.message || 'Internal server error' }, 500)
  }
})
