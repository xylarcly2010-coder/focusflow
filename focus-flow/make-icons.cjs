const sharp = require('sharp')

const iconSvg = Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#667eea"/>
        <stop offset="1" stop-color="#764ba2"/>
      </linearGradient>
    </defs>
    <rect width="512" height="512" rx="96" fill="url(#g)"/>
    <circle cx="256" cy="256" r="168" fill="none" stroke="white" stroke-width="24"/>
    <text x="256" y="330" font-size="210" text-anchor="middle">🍅</text>
  </svg>`
)

// Maskable icons must fill the whole square; keep the glyph inside the safe zone.
const maskableSvg = Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#667eea"/>
        <stop offset="1" stop-color="#764ba2"/>
      </linearGradient>
    </defs>
    <rect width="512" height="512" fill="url(#g)"/>
    <circle cx="256" cy="256" r="128" fill="none" stroke="white" stroke-width="20"/>
    <text x="256" y="312" font-size="160" text-anchor="middle">🍅</text>
  </svg>`
)

const sizes = [72, 96, 128, 144, 152, 192, 384, 512]

async function main() {
  for (const size of sizes) {
    await sharp(iconSvg).resize(size, size).png().toFile(`public/icons/icon-${size}x${size}.png`)
    console.log(`wrote icon-${size}x${size}.png`)
  }

  for (const size of [192, 512]) {
    await sharp(maskableSvg).resize(size, size).png().toFile(`public/icons/maskable-${size}x${size}.png`)
    console.log(`wrote maskable-${size}x${size}.png`)
  }

  // iOS home-screen icon (no transparency, Apple rounds it itself)
  await sharp(iconSvg)
    .resize(180, 180)
    .flatten({ background: '#667eea' })
    .png()
    .toFile('public/icons/apple-touch-icon.png')
  console.log('wrote apple-touch-icon.png')
}

main().catch((e) => { console.error(e); process.exit(1) })
