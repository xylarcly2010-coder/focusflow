// Copies the built Focus Flow app to the repository root so that Vercel
// projects building from the repo root (whose preset expects ./dist) succeed.
const fs = require('fs')
const path = require('path')

const src = path.join(__dirname, '..', 'focus-flow', 'dist')
const dest = path.join(__dirname, '..', 'dist')

if (!fs.existsSync(src)) {
  console.error(`Build output not found: ${src}`)
  process.exit(1)
}

fs.rmSync(dest, { recursive: true, force: true })
fs.cpSync(src, dest, { recursive: true })
console.log(`Copied ${src} -> ${dest}`)
