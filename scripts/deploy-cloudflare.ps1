# Deploy Focus Flow to Cloudflare Pages (direct upload fallback).
#
# Credentials (in order of precedence):
#   1. $env:CLOUDFLARE_API_TOKEN / $env:CLOUDFLARE_ACCOUNT_ID
#   2. %TEMP%\oc_cloudflare_token.txt  and  %TEMP%\oc_cloudflare_account_id.txt
#
# Usage:
#   powershell -NoProfile -File scripts\deploy-cloudflare.ps1            # build + upload
#   powershell -NoProfile -File scripts\deploy-cloudflare.ps1 -SkipBuild # upload existing dist

param(
    [switch]$SkipBuild
)

$ErrorActionPreference = "Stop"

$root      = Split-Path $PSScriptRoot -Parent
$appDir    = Join-Path $root "focus-flow"
$tokenFile = Join-Path $env:TEMP "oc_cloudflare_token.txt"
$acctFile  = Join-Path $env:TEMP "oc_cloudflare_account_id.txt"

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

# --- Build ---
if (-not $SkipBuild) {
    Write-Host "Building focus-flow..."
    Push-Location $appDir
    try {
        & npm run build
        if ($LASTEXITCODE -ne 0) { throw "npm run build failed with exit code $LASTEXITCODE" }
    } finally {
        Pop-Location
    }
}

# --- Upload ---
$dist = Join-Path $appDir "dist"
if (-not (Test-Path (Join-Path $dist "index.html"))) {
    throw "'$dist\index.html' not found. Run without -SkipBuild to build first."
}

Write-Host "Deploying to Cloudflare (project: focus-flow)..."
# Uses assets.directory from the repo-root wrangler.json. Run from repo root.
Set-Location $root
& wrangler deploy
if ($LASTEXITCODE -ne 0) {
    throw "wrangler deploy failed with exit code $LASTEXITCODE"
}
Write-Host "Deployed to https://focus-flow.xylarcly2010.workers.dev"
