#!/usr/bin/env bun
// Renders the beta flyer and social image from flyer.html and social.html.
// Usage: bun marketing/flyers/beta-2026-12/build.mjs [proof-dir]
// Needs Google Chrome installed (playwright-core drives it). Writes qr.svg, flyer.pdf, flyer.png
// and social-square.png next to this file. With proof-dir it also writes the option B previews there.
import { writeFileSync, mkdirSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'
import { renderQrSvg } from '../../../landing/qr.mjs'

// The flyer referral the landing page already records (landing/README.md, docs/ASRAFIT_BETA_CUTOVER.md).
export const QR_TARGET = 'https://asrafit.app/?ref=gym-flyer'

const dir = fileURLToPath(new URL('.', import.meta.url))
const at = (name) => pathToFileURL(dir + name).href
const proofDir = process.argv[2]

writeFileSync(
  dir + 'qr.svg',
  renderQrSvg(QR_TARGET, {
    margin: 4,
    size: 512,
    fg: '#000000',
    bg: '#ffffff',
    label: `QR code for ${QR_TARGET}`,
  }) + '\n'
)

const browser = await chromium.launch({ channel: 'chrome' })
const render = async (url, { width, height, scale, png, pdf }) => {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale })
  await page.goto(url, { waitUntil: 'load' })
  await page.evaluate(() => document.fonts.ready)
  const families = await page.evaluate(() =>
    [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family)
  )
  if (!families.includes('Barlow') || !families.includes('Archivo'))
    throw new Error(`Fonts not loaded: ${families}`)
  if (png) await page.screenshot({ path: png, fullPage: false })
  if (pdf) await page.pdf({ path: pdf, preferCSSPageSize: true, printBackground: true })
  await page.close()
}

// US Letter at 96 CSS px per inch: 816 x 1056. Scale 2.5 gives a 240 dpi PNG.
const letter = { width: 816, height: 1056, scale: 2.5 }
await render(at('flyer.html'), { ...letter, png: dir + 'flyer.png', pdf: dir + 'flyer.pdf' })
await render(at('social.html'), {
  width: 540,
  height: 540,
  scale: 2,
  png: dir + 'social-square.png',
})

if (proofDir) {
  mkdirSync(proofDir, { recursive: true })
  await render(at('flyer.html') + '?copy=b', {
    ...letter,
    scale: 1.25,
    png: `${proofDir}/flyer-option-b.png`,
  })
  await render(at('social.html') + '?copy=b', {
    width: 540,
    height: 540,
    scale: 2,
    png: `${proofDir}/social-square-option-b.png`,
  })
}
await browser.close()
console.log(`Rendered flyer.pdf, flyer.png and social-square.png. QR -> ${QR_TARGET}`)
