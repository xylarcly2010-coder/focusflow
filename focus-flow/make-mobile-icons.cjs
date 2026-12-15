// Generates native launcher icons and splash screens for the Capacitor
// iOS/Android projects from the PWA icon assets in public/icons.
// Run: node make-mobile-icons.cjs  (from the focus-flow directory)
const sharp = require('sharp')
const { mkdirSync } = require('node:fs')
const { join } = require('node:path')

const root = process.cwd()
const src = {
  tile: join(root, 'public/icons/maskable-512x512.png'), // solid square tile
  logo: join(root, 'public/icons/icon-512x512.png'),      // rounded logo tile
}
const BG = { r: 0x1e, g: 0x1b, b: 0x4b }

async function main() {
  // 1024 square app tile for iOS (AppIcon.png)
  await sharp(src.tile).resize(1024, 1024).png()
    .toFile(join(root, 'ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon.png'))
  console.log('wrote iOS AppIcon.png')

  // iOS splash: square canvas, background color, logo centered at 40% size
  const logo40 = await sharp(src.logo).resize(1093, 1093).png().toBuffer()
  for (const name of ['splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png']) {
    await sharp({ create: { width: 2732, height: 2732, channels: 4, background: BG } })
      .composite([{ input: logo40, gravity: 'center' }])
      .png()
      .toFile(join(root, `ios/App/App/Assets.xcassets/Splash.imageset/${name}`))
  }
  console.log('wrote iOS splash images')

  // Android legacy launcher (full tile) + adaptive foreground (logo inside the 66% safe zone)
  const android = {
    'mipmap-mdpi': 48,
    'mipmap-hdpi': 72,
    'mipmap-xhdpi': 96,
    'mipmap-xxhdpi': 144,
    'mipmap-xxxhdpi': 192,
  }
  for (const [dir, px] of Object.entries(android)) {
    const out = join(root, 'android/app/src/main/res', dir)
    mkdirSync(out, { recursive: true })
    await sharp(src.tile).resize(px, px).png().toFile(join(out, 'ic_launcher.png'))
    const canvas = Math.round(px * 1.5)
    const safe = Math.round((px * 0.72) / 0.66)
    const logo = await sharp(src.logo).resize(Math.min(safe, canvas), Math.min(safe, canvas)).png().toBuffer()
    await sharp({
      create: { width: canvas, height: canvas, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
    })
      .composite([{ input: logo, gravity: 'center' }])
      .png()
      .toFile(join(out, 'ic_launcher_foreground.png'))
  }
  console.log('wrote Android launcher icons')

  // Android splash: 1920x1080, background color, logo centered
  await sharp({ create: { width: 1920, height: 1080, channels: 4, background: BG } })
    .composite([{ input: await sharp(src.logo).resize(324, 324).png().toBuffer(), gravity: 'center' }])
    .png()
    .toFile(join(root, 'android/app/src/main/res/drawable/splash.png'))
  console.log('wrote Android splash')
}

main().catch((e) => { console.error(e); process.exit(1) })
