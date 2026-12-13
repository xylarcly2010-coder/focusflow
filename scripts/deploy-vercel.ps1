# Trigger production deployments for the three remaining Vercel projects
# using the current HEAD. Requires the daily deploy quota to be available
# (the Vercel free-tier quota resets daily).
#
# Usage: powershell -File scripts/deploy-vercel.ps1

$repo = Split-Path -Parent $PSScriptRoot
$tokenFile = Join-Path $env:TEMP 'oc_vercel_token.txt'

if (-not (Test-Path $tokenFile)) {
  throw "Token file not found: $tokenFile"
}
$token = (Get-Content $tokenFile -Raw).Trim()
$headers = @{
  Authorization = "Bearer $token"
  'Content-Type'  = 'application/json'
}

$sha = (git -C $repo rev-parse HEAD).Trim()
Write-Host "Deploying commit $sha"

$projects = @(
  @{ name = 'xcs';              projectId = 'prj_vI3RW8Smiy5ZUOS98IF61Joy9EWk' }
  @{ name = 'focusflow-68ic';   projectId = 'prj_mTlaUR2JHt6I9EwLX9cTuFA3n6kp' }
  @{ name = 'focusflow-w82m';   projectId = 'prj_dwY0wjdKQZ7S0IP1F1WqNffgj6HU' }
)

foreach ($p in $projects) {
  $body = @{
    name       = $p.name
    project    = $p.name
    target     = 'production'
    gitSource  = @{
      type = 'github'
      ref  = 'main'
      sha  = $sha
      repoId = 1490498067
    }
  } | ConvertTo-Json -Depth 5

  try {
    $r = Invoke-RestMethod -Method Post -Uri 'https://api.vercel.com/v13/deployments?skipAutoDetectionConfirmation=1' -Headers $headers -Body $body
    Write-Host ("{0}: deployment {1} state={2}" -f $p.name, $r.id, $r.readyState)
  } catch {
    Write-Host ("{0}: ERROR {1}" -f $p.name, $_.ErrorDetails.Message)
  }
}
