# Starts the Focus Flow dev server detached (so it survives this shell).
# Exits immediately if something is already listening on port 5173.

$repo = 'C:\Users\xylar\OneDrive\Documents\Default Project\focus-flow'

$tcp = New-Object System.Net.Sockets.TcpClient
try {
  $tcp.Connect('localhost', 5173)
  Write-Host 'Dev server already running on port 5173'
  exit 0
} catch {
  Start-Process -FilePath 'powershell.exe' -ArgumentList @(
    '-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command',
    "Set-Location '$repo'; npm run dev -- --port 5173 --strictPort --host"
  ) -WindowStyle Hidden -PassThru | Out-Null
  Write-Host 'Dev server starting (detached)'
}
