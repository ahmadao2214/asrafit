import { readFileSync } from 'node:fs'
import { PNG } from 'pngjs'
import { COLORS, MARK_SVG_PATHS } from '../scripts/brand-assets/build.mjs'
import { TERMS_VERSION } from '../lib/legal'

const read = (path) => readFileSync(new URL(path, import.meta.url))

test('the install dialog, favicon and touch icon use the native artwork', () => {
  for (const [target, source] of [
    ['icon.png', '../assets/images/icon.png'],
    ['af.svg', '../assets/images/brand/asrafit-icon.svg'],
    ['af.png', '../public/apple-touch-icon.png'],
  ]) {
    expect(read('assets/' + target).equals(read(source))).toBe(true)
  }
  expect(read('index.html').toString()).toMatch(
    /<dialog id="access"[^]*?<img src="\/assets\/icon.png"/
  )
})

// No script draws the picture shown beside a shared link, so check its F here.
test('the link preview draws the F in the icon’s color', () => {
  const { width, data } = PNG.sync.read(read('assets/asrafit.png'))
  const colors = new Set()
  for (let y = 85; y < 125; y++)
    for (let x = 58; x < 96; x++)
      colors.add('#' + data.subarray((y * width + x) * 4, (y * width + x) * 4 + 3).toString('hex'))
  expect(colors).toContain(COLORS.marker)
  expect(colors).not.toContain('#d8875b')
})

test.each([
  '.',
  'privacy',
  'terms',
  'privacy/' + TERMS_VERSION,
  'terms/' + TERMS_VERSION,
  'support',
  'refunds',
  'delete-account',
])('%s uses the filled AF paths and links both browser icons', (path) => {
  const page = read(path + '/index.html').toString()
  for (const d of Object.values(MARK_SVG_PATHS)) expect(page).toContain(`d="${d}"`)
  expect(page).toContain('rel="icon" href="/assets/af.svg"')
  expect(page).toContain('rel="apple-touch-icon" href="/assets/af.png"')
})
