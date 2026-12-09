# Verifies the full render pipeline end to end:
#   editor API -> real text-to-video model -> MP4 -> export with captions.
#
# Usage (PowerShell):  .\scripts\verify_pipeline.ps1
#                      .\scripts\verify_pipeline.ps1 -Prompt "A lone cyclist in neon Tokyo" -Duration 5

param(
    [string]$Prompt = "A lone cyclist weaving through neon Tokyo streets at midnight",
    [int]$Duration = 5,
    [string]$Aspect = "9:16"
)

$ErrorActionPreference = "Stop"

$projectRoot = Split-Path -Parent $PSScriptRoot
$venvPython = Join-Path $projectRoot ".venv\Scripts\python.exe"
if (-not (Test-Path $venvPython)) {
    Write-Host "No .venv found - using the system Python." -ForegroundColor Yellow
    $venvPython = "python"
}

Write-Host ""
Write-Host "Studio stack" -ForegroundColor Cyan
Write-Host "  editor API:     http://localhost:8000"
Write-Host "  AI render API:  http://localhost:8787"
Write-Host "  frontend:       http://localhost:3000"
Write-Host ""

& $venvPython (Join-Path $PSScriptRoot "verify_pipeline.py") `
    --prompt $Prompt --duration $Duration --aspect $Aspect

exit $LASTEXITCODE
