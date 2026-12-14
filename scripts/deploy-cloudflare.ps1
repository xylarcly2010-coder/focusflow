# Deploy Focus Flow apps (main, landing, admin console) to Cloudflare.
#
# Credentials (in order of precedence):
#   1. $env:CLOUDFLARE_API_TOKEN / $env:CLOUDFLARE_ACCOUNT_ID
#   2. %TEMP%\oc_cloudflare_token.txt  and  %TEMP%\oc_cloudflare_account_id.txt
#
# Usage:
#   powershell -NoProfile -File scripts\deploy-cloudflare.ps1                 # build + deploy all 3
#   powershell -NoProfile -File scripts\deploy-cloudflare.ps1 -SkipBuild      # upload existing dists
#   powershell -NoProfile -File scripts\deploy-cloudflare.ps1 -App focus-landing,focus-admin

param(
    [switch]$SkipBuild,
    [string[]]$App
)

$ErrorActionPreference = "Stop"

$root      = Split-Path $PSScriptRoot -Parent
$tokenFile = Join-Path $env:TEMP "oc_cloudflare_token.txt"
$acctFile  = Join-Path $env:TEMP "oc_cloudflare_account_id.txt"

$apps = [ordered]@{
    "focus-flow"    = @{ config = "wrangler.json";         dir = "focus-flow";    url = "https://focus-flow.xylarcly2010.workers.dev" }
    "focus-landing" = @{ config = "wrangler-landing.json"; dir = "focus-landing"; url = "https://focus-landing.xylarcly2010.workers.dev" }
    "focus-admin"   = @{ config = "wrangler-admin.json";   dir = "focus-admin";   url = "https://focus-admin.xylarcly2010.workers.dev" }
}

if ($App.Count -eq 0) { $App = @($apps.Keys) } else { $App = @($App -split ',') }
foreach ($a in $App) {
    if (-not $apps.Contains($a)) { throw "Unknown app '$a'. Valid: $($apps.Keys -join ', ')" }
}

# --- API token ---
$token = $env:CLOUDFLARE_API_TOKEN
if (-not $token -and (Test-Path $tokenFile)) {
    $token = (Get-Content $tokenFile -Raw).Trim()
}
if (-not $token) {
    throw "No Cloudflare API token found. Set CLOUDFLARE_API_TOKEN or create '$tokenFile'."
}
$env:CLOUDFLARE_API_TOKEN = $token

# --- Account ID (resolve once via API if not cached) ---
$account = $env:CLOUDFLARE_ACCOUNT_ID
if (-not $account -and (Test-Path $acctFile)) {
    $account = (Get-Content $acctFile -Raw).Trim()
}
if (-not $account) {
    Write-Host "Resolving account ID via Cloudflare API..."
    $accounts = Invoke-RestMethod -Uri "https://api.cloudflare.com/client/v4/accounts?per_page=50" `
        -Headers @{ "Authorization" = "Bearer $token" }
    $account = ($accounts.result | Select-Object -First 1 -ExpandProperty id)
    if ($account) {
        Set-Content -Path $acctFile -Value $account -Encoding ascii
    }
}
if (-not $account) {
    throw "Could not resolve a Cloudflare account ID with this token."
}
$env:CLOUDFLARE_ACCOUNT_ID = $account

foreach ($name in $App) {
    $cfg  = $apps[$name]
    $dir  = Join-Path $root $cfg.dir

    # --- Build ---
    if (-not $SkipBuild) {
        Write-Host "Building $name..."
        Push-Location $dir
        try {
            if (-not (Test-Path (Join-Path $dir "node_modules"))) {
                & npm install --no-audit --no-fund
                if ($LASTEXITCODE -ne 0) { throw "npm install failed for $name" }
            }
            & npm run build
            if ($LASTEXITCODE -ne 0) { throw "npm run build failed for $name" }
        } finally {
            Pop-Location
        }
    }

    $dist = Join-Path $dir "dist"
    if (-not (Test-Path (Join-Path $dist "index.html"))) {
        throw "'$dist\index.html' not found. Run without -SkipBuild to build first."
    }

    # --- Upload ---
    Write-Host "Deploying $name to Cloudflare (config: $($cfg.config))..."
    Set-Location $root
    & wrangler deploy -c $cfg.config
    if ($LASTEXITCODE -ne 0) {
        throw "wrangler deploy failed for $name with exit code $LASTEXITCODE"
    }
    Write-Host "Deployed $name to $($cfg.url)"
}
