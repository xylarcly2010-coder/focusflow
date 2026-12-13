const sharp = require('sharp')

const svg = Buffer.from(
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

const sizes = [72, 96, 128, 144, 152, 192, 384, 512]

async function main() {
  for (const size of sizes) {
    await sharp(svg).resize(size, size).png().toFile(`public/icons/icon-${size}x${size}.png`)
    console.log(`wrote icon-${size}x${size}.png`)
  }
}

main().catch((e) => { console.error(e); process.exit(1) })
