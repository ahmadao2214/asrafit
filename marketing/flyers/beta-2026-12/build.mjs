#!/usr/bin/env bun
// Renders the beta flyer and social image from flyer.html and social.html.
// Usage: bun marketing/flyers/beta-2026-12/build.mjs [proof-dir]
// Needs Google Chrome installed (playwright-core drives it). Writes qr.svg and both versions of the
// flyer (PDF + PNG) and social square next to this file. With proof-dir it also writes the copy-option previews there.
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
  await page.evaluate(() => {
    for (const image of document.images) {
      if (!image.naturalWidth) throw new Error(`Missing artwork: ${image.src}`)
    }
    const sheet = document.querySelector('.sheet')
    const footer = document.querySelector('.cta').getBoundingClientRect()
    const bottom =
      sheet.getBoundingClientRect().bottom - parseFloat(getComputedStyle(sheet).paddingBottom)
    if (footer.bottom > bottom + 0.5)
      throw new Error(`Footer crosses the bottom margin: ${location.href}`)
    for (const chip of document.querySelectorAll('.groups i')) {
      const bounds = chip.getBoundingClientRect()
      const column = chip.closest('li, .who').getBoundingClientRect()
      if (bounds.right > column.right + 0.5 || bounds.bottom > column.bottom + 0.5)
        throw new Error(`Age group overflows: ${location.href}`)
    }
  })
  if (png) await page.screenshot({ path: png, fullPage: false })
  if (pdf) await page.pdf({ path: pdf, preferCSSPageSize: true, printBackground: true })
  await page.close()
}

// US Letter at 96 CSS px per inch: 816 x 1056. Scale 2.5 gives a 240 dpi PNG.
// Two versions of each: with the "Free for up to six weeks" line, and without it (?free=0).
const letter = { width: 816, height: 1056, scale: 2.5 }
const square = { width: 540, height: 540, scale: 2 }
for (const [suffix, query] of [
  ['', ''],
  ['-no-free', '?free=0'],
]) {
  await render(at('flyer.html') + query, {
    ...letter,
    png: dir + `flyer${suffix}.png`,
    pdf: dir + `flyer${suffix}.pdf`,
  })
  await render(at('social.html') + query, { ...square, png: dir + `social-square${suffix}.png` })
}

// Preview each copy choice in isolation. The social square omits the print introduction.
if (proofDir) {
  mkdirSync(proofDir, { recursive: true })
  const preview = { ...letter, scale: 1.25 }
  for (const n of [1, 2, 3]) {
    await render(at('flyer.html') + `?body=${n}`, {
      ...preview,
      png: `${proofDir}/flyer-body-${n}.png`,
    })
    await render(at('flyer.html') + `?age=${n}`, {
      ...preview,
      png: `${proofDir}/flyer-age-${n}.png`,
    })
    await render(at('social.html') + `?age=${n}`, {
      ...square,
      png: `${proofDir}/social-age-${n}.png`,
    })
  }
}
await browser.close()
console.log(
  `Rendered flyer(.pdf/.png), flyer-no-free(.pdf/.png), social-square(-no-free).png. QR -> ${QR_TARGET}`
)
