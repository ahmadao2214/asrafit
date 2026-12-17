#!/usr/bin/env node
// Usage: node landing/scripts/generate-flyer-qr.mjs [base-url] [ref]
import { writeFileSync } from 'node:fs'
import pngjs from 'pngjs'
import { ACCESS_CONFIG } from '../config.mjs'
import { encodeQr, renderQrSvg } from '../qr.mjs'

const baseUrl = (process.argv[2] || ACCESS_CONFIG.landingUrl).replace(/\/+$/, '')
const ref = process.argv[3] || 'gym-flyer'
const target = `${baseUrl}/?ref=${encodeURIComponent(ref)}`
const margin = 4
const svg = renderQrSvg(target, {
  size: 512,
  margin,
  label: `AsraFit gym flyer QR code (${target})`,
  className: 'flyer-qr',
})

// Rasterize at print resolution with crisp, opaque pixels and a quiet zone.
const { size, modules } = encodeQr(target)
const width = 1024
const png = new pngjs.PNG({ width, height: width })
const toModule = (pixel) => Math.floor(((pixel + 0.5) * (size + 2 * margin)) / width) - margin
for (let y = 0; y < width; y++) {
  const row = modules[toModule(y)]
  for (let x = 0; x < width; x++) {
    png.data.writeUInt32BE(row?.[toModule(x)] ? 0x0b1220ff : 0xffffffff, (y * width + x) * 4)
  }
}
writeFileSync(new URL('../assets/flyer-qr.svg', import.meta.url), `${svg}\n`)
writeFileSync(new URL('../assets/flyer-qr.png', import.meta.url), pngjs.PNG.sync.write(png))
console.log(`Wrote flyer-qr.svg and flyer-qr.png -> ${target}`)
