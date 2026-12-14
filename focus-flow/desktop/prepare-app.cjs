// Copies the desktop web build (dist-desktop, built with a relative base) into
// desktop/app for electron-builder to bundle, and removes the PWA service-worker
// registration (service workers do not apply to the packaged desktop app).
const fs = require('fs')
const path = require('path')

const root = path.join(__dirname, '..')
const src = path.join(root, 'dist-desktop')
const dest = path.join(__dirname, 'app')

if (!fs.existsSync(path.join(src, 'index.html'))) {
  console.error(`Missing ${src}. Build it first:  npm run build:desktop  (from focus-flow/)`)
  process.exit(1)
}

fs.rmSync(dest, { recursive: true, force: true })
fs.cpSync(src, dest, { recursive: true })

// Strip the PWA service-worker registration; file:// has no service worker.
const indexPath = path.join(dest, 'index.html')
const html = fs.readFileSync(indexPath, 'utf8')
const cleaned = html.replace(/<script id="vite-plugin-pwa:register-sw"[^>]*><\/script>/, '')
fs.writeFileSync(indexPath, cleaned)

// Remove SW/runtime files the packaged app never loads.
for (const name of ['sw.js', 'registerSW.js', 'manifest.webmanifest']) {
  fs.rmSync(path.join(dest, name), { force: true })
}
for (const name of fs.readdirSync(dest)) {
  if (name.startsWith('workbox-')) fs.rmSync(path.join(dest, name), { force: true })
}

console.log('Prepared desktop app bundle at desktop/app')
