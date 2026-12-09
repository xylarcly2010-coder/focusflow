# Starts the VANTA Studio stack:
#   - Cutline Studio AI backend -> http://localhost:8787  (Gemini + Hugging Face text-to-video)
#   - vstudio adapter API        -> http://localhost:8000  (generate / transcribe / export)
#   - VANTA Studio frontend      -> http://localhost:3000
#
# The adapter talks to the AI backend on :8787, so all three must run.
#
# Usage (PowerShell):  .\scripts\start_studio.ps1

$ErrorActionPreference = "Stop"

$projectRoot = Split-Path -Parent $PSScriptRoot
$workspaceRoot = Split-Path -Parent $projectRoot
$frontendDir = Join-Path $workspaceRoot "video-studio"

$venvPython = Join-Path $projectRoot ".venv\Scripts\python.exe"
if (-not (Test-Path $venvPython)) {
    $venvPython = "python"
    Write-Host "No .venv found - using the system Python (real ASR needs the venv)." -ForegroundColor Yellow
}

function Test-Port([int]$Port) {
    return [bool](Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue)
}

# --- AI render backend (real video generation) --------------------------------
if (-not (Test-Port 8787)) {
    Write-Host "Starting the AI render backend on http://localhost:8787" -ForegroundColor Cyan
    Start-Process -FilePath "node" `
        -ArgumentList "server/index.js" `
        -WorkingDirectory $workspaceRoot `
        -RedirectStandardOutput (Join-Path $workspaceRoot "ai-backend.log") `
        -RedirectStandardError (Join-Path $workspaceRoot "ai-backend.err.log")
} else {
    Write-Host "AI render backend already running on port 8787" -ForegroundColor DarkGray
}

# --- vstudio adapter (the editor API) ------------------------------------------
if (-not (Test-Port 8000)) {
    Write-Host "Starting the vstudio adapter on http://localhost:8000" -ForegroundColor Cyan
    Start-Process -FilePath $venvPython `
        -ArgumentList "-m", "uvicorn", "src.vstudio.api_adapter:app", "--port", "8000" `
        -WorkingDirectory $projectRoot `
        -RedirectStandardOutput (Join-Path $projectRoot "adapter.log") `
        -RedirectStandardError (Join-Path $projectRoot "adapter.err.log")
} else {
    Write-Host "Adapter already running on port 8000" -ForegroundColor DarkGray
}

# --- frontend ------------------------------------------------------------------
if (-not (Test-Port 3000)) {
    Write-Host "Starting VANTA Studio on http://localhost:3000" -ForegroundColor Cyan
    # npx is a .cmd shim on Windows - Start-Process needs the full name.
    $npx = if (Get-Command npx.cmd -ErrorAction SilentlyContinue) { "npx.cmd" } else { "npx" }
    Start-Process -FilePath $npx `
        -ArgumentList "serve", ".", "-p", "3000" `
        -WorkingDirectory $frontendDir `
        -RedirectStandardOutput (Join-Path $frontendDir "frontend.log") `
        -RedirectStandardError (Join-Path $frontendDir "frontend.err.log")
} else {
    Write-Host "Frontend already running on port 3000" -ForegroundColor DarkGray
}

Start-Sleep -Seconds 3

Write-Host ""
Write-Host "Studio:          http://localhost:3000" -ForegroundColor Green
Write-Host "Editor API:      http://localhost:8000/api/health" -ForegroundColor Green
Write-Host "AI render API:   http://localhost:8787/api/health" -ForegroundColor Green
Write-Host ""
Write-Host "Check the video providers before rendering:"
Write-Host "  Invoke-RestMethod http://localhost:8000/api/health | ConvertTo-Json -Depth 4"
