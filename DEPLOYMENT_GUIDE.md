# Focus Flow Deployment Guide

This guide walks you through deploying the Focus Flow ecosystem (3 frontend apps + 1 API) to **GitHub**, **Supabase**, and **Vercel**.

## Architecture Overview

```
┌─────────────────────────────────────────────────────────────────┐
│                        GitHub Repository                         │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐              │
│  │ focus-flow  │  │ focus-admin │  │focus-landing│              │
│  │   (Vercel)  │  │   (Vercel)  │  │   (Vercel)  │              │
│  └──────┬──────┘  └──────┬──────┘  └──────┬──────┘              │
│         │                │                │                      │
│         └────────────────┼────────────────┘                      │
│                          ▼                                       │
│              ┌─────────────────────┐                              │
│              │   Supabase Project   │                              │
│              │  ┌───────────────┐   │                              │
│              │  │ Edge Functions │   │                              │
│              │  │   /api/*       │   │                              │
│              │  └───────┬────────┘   │                              │
│              │          ▼            │                              │
│              │  ┌───────────────┐   │                              │
│              │  │ PostgreSQL DB  │   │                              │
│              │  │ (Tables + RLS) │   │                              │
│              │  └───────────────┘   │                              │
│              └─────────────────────┘                              │
└─────────────────────────────────────────────────────────────────┘
```

---

## Prerequisites

- [GitHub](https://github.com) account
- [Supabase](https://supabase.com) account
- [Vercel](https://vercel.com) account (or Netlify)
- [Node.js](https://nodejs.org) 20+ installed locally

---

## Step 1: Push to GitHub

### 1.1 Initialize Git Repository

```bash
cd "C:\Users\xylar\OneDrive\Documents\Default Project"
git init
git add .
git commit -m "Initial commit: Focus Flow ecosystem"
```

### 1.2 Create GitHub Repository

1. Go to [GitHub](https://github.com/new)
2. Create a new repository named `focus-flow`
3. Don't initialize with README (we already have one)
4. Push your code:

```bash
git remote add origin https://github.com/YOUR_USERNAME/focus-flow.git
git branch -M main
git push -u origin main
```

---

## Step 2: Set Up Supabase

### 2.1 Create Supabase Project

1. Go to [Supabase Dashboard](https://app.supabase.com)
2. Click "New Project"
3. Choose organization, name it `focus-flow`
4. Set a strong database password
5. Select region closest to your users
6. Wait for project to be ready (~2 minutes)

### 2.2 Run Database Schema

1. In Supabase Dashboard, go to **SQL Editor**
2. Copy contents of `supabase/schema.sql`
3. Paste and click "Run"
4. Verify tables created: `site_config`, `users`, `tasks`, `logs`

### 2.3 Deploy Edge Function

```bash
# Install Supabase CLI
npm install -g supabase

# Login
supabase login

# Link to your project
supabase link --project-ref YOUR_PROJECT_REF

# Deploy the API function
supabase functions deploy api
```

### 2.4 Set Environment Variables for Edge Function

In Supabase Dashboard → **Edge Functions** → **api** → **Settings** → **Environment Variables**:

| Variable | Value |
|----------|-------|
| `SUPABASE_URL` | `https://your-project-ref.supabase.co` |
| `SUPABASE_SERVICE_ROLE_KEY` | Your service role key (from Settings → API) |
| `CORS_ORIGIN` | `https://your-frontend-domain.vercel.app` |

### 2.5 Get API URL

Your API will be available at:
```
https://your-project-ref.supabase.co/functions/v1/api
```

---

## Step 3: Deploy Frontend Apps to Vercel

### 3.1 Connect Vercel to GitHub

1. Go to [Vercel Dashboard](https://vercel.com/dashboard)
2. Click "Add New..." → "Project"
3. Import your GitHub repository `focus-flow`

### 3.2 Configure Each App

You'll need to create **3 separate Vercel projects** (one for each app):

#### Focus Flow (Main App)
- **Framework Preset**: Vite
- **Root Directory**: `focus-flow`
- **Build Command**: `npm run build`
- **Output Directory**: `dist`
- **Environment Variables**:
  - `VITE_API_URL` = `https://your-project-ref.supabase.co/functions/v1/api`

#### Focus Admin
- **Framework Preset**: Vite
- **Root Directory**: `focus-admin`
- **Build Command**: `npm run build`
- **Output Directory**: `dist`
- **Environment Variables**:
  - `VITE_API_URL` = `https://your-project-ref.supabase.co/functions/v1/api`

#### Focus Landing
- **Framework Preset**: Vite
- **Root Directory**: `focus-landing`
- **Build Command**: `npm run build`
- **Output Directory**: `dist`
- **Environment Variables**:
  - `VITE_API_URL` = `https://your-project-ref.supabase.co/functions/v1/api`

### 3.3 Deploy

Click "Deploy" for each project. Vercel will:
1. Clone the repository
2. Install dependencies
3. Build the app
4. Deploy to a `.vercel.app` domain

---

## Step 4: Configure Custom Domains (Optional)

### 4.1 Add Custom Domains in Vercel

For each Vercel project:
1. Go to Project Settings → Domains
2. Add your custom domain (e.g., `focus.yourdomain.com`, `admin.yourdomain.com`, `yourdomain.com`)
3. Follow Vercel's DNS instructions

### 4.2 Update CORS in Supabase

In Supabase Edge Function environment variables, update `CORS_ORIGIN` to include all your frontend domains:
```
CORS_ORIGIN=https://focus.yourdomain.com,https://admin.yourdomain.com,https://yourdomain.com
```

---

## Step 5: Set Up GitHub Actions CI/CD

### 5.1 Add Repository Secrets

Go to GitHub Repository → Settings → Secrets and variables → Actions → New repository secret:

| Secret Name | Value |
|-------------|-------|
| `VERCEL_TOKEN` | From [Vercel Account Settings](https://vercel.com/account/tokens) |
| `VERCEL_ORG_ID` | From `vercel inspect` or project settings |
| `VERCEL_PROJECT_ID_FLOW` | Focus Flow project ID |
| `VERCEL_PROJECT_ID_ADMIN` | Focus Admin project ID |
| `VERCEL_PROJECT_ID_LANDING` | Focus Landing project ID |
| `SUPABASE_ACCESS_TOKEN` | From [Supabase Access Tokens](https://app.supabase.com/account/tokens) |
| `SUPABASE_PROJECT_REF` | Your Supabase project reference |

### 5.2 Enable GitHub Actions

The workflow at `.github/workflows/ci-cd.yml` will:
- Run on every push to main/develop
- Build all 3 frontend apps
- Test the API
- Deploy to Vercel on main branch
- Deploy Edge Functions to Supabase on main branch

---

## Step 6: Local Development with Production Config

### 6.1 Create Local Environment Files

```bash
# Focus Flow
cp focus-flow/.env.example focus-flow/.env.local
# Edit focus-flow/.env.local with your Supabase API URL

# Focus Admin
cp focus-admin/.env.example focus-admin/.env.local

# Focus Landing
cp focus-landing/.env.example focus-landing/.env.local
```

### 6.2 Run Locally

```bash
# Terminal 1: API Server
cd api-server && npm run dev

# Terminal 2: Focus Flow
cd focus-flow && npm run dev

# Terminal 3: Focus Admin
cd focus-admin && npm run dev

# Terminal 4: Focus Landing
cd focus-landing && npm run dev
```

---

## Step 7: Verify Deployment

### 7.1 Check Health Endpoints

```bash
# API Health
curl https://your-project-ref.supabase.co/functions/v1/api/api/health

# Site Config
curl https://your-project-ref.supabase.co/functions/v1/api/api/config
```

### 7.2 Test Frontend Apps

Visit each Vercel deployment URL and verify:
- ✅ Landing page loads
- ✅ Sign up / Login works
- ✅ Timer, Tasks, Calendar work
- ✅ Settings theme picker works
- ✅ Admin dashboard loads (when logged in as admin)

---

## Troubleshooting

### Common Issues

| Issue | Solution |
|-------|----------|
| CORS errors | Check `CORS_ORIGIN` in Supabase Edge Function matches frontend URLs exactly |
| API 404 | Ensure Edge Function is deployed and path matches `/functions/v1/api/api/*` |
| Build fails | Check Node.js version (20+) and clear npm cache |
| Database errors | Verify schema ran correctly in Supabase SQL Editor |
| Auth not working | Check Supabase Auth settings and RLS policies |

### Debug Commands

```bash
# Check Edge Function logs
supabase functions logs api --project-ref YOUR_PROJECT_REF

# Test API locally
curl http://localhost:3001/api/health

# Verify build output
cd focus-flow && npm run build && ls dist/
```

---

## Production Checklist

- [ ] GitHub repository created and code pushed
- [ ] Supabase project created
- [ ] Database schema applied
- [ ] Edge Function deployed
- [ ] Environment variables set in Supabase
- [ ] 3 Vercel projects created and deployed
- [ ] Custom domains configured (optional)
- [ ] GitHub Actions secrets added
- [ ] CI/CD pipeline passing
- [ ] CORS configured correctly
- [ ] All apps accessible and functional

---

## Cost Estimation

| Service | Free Tier | Paid Tier |
|---------|-----------|-----------|
| GitHub | Unlimited public repos | $4/month for private |
| Supabase | 500MB DB, 2M Edge Function invocations | $25/month for 8GB DB |
| Vercel | 100GB bandwidth, unlimited personal | $20/month for team |

**Estimated monthly cost for production**: $0-25/month depending on usage.

---

## Support

- [Supabase Docs](https://supabase.com/docs)
- [Vercel Docs](https://vercel.com/docs)
- [GitHub Actions Docs](https://docs.github.com/en/actions)
- Focus Flow Issues: [GitHub Issues](https://github.com/YOUR_USERNAME/focus-flow/issues)