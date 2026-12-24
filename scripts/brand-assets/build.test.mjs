import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { PNG } from 'pngjs'
import { sportTheme } from '../../lib/sportTokens'
import {
  ADAPTIVE_GRID_PX,
  COLORS,
  MARK,
  SPLASH_WIDTH_PT,
  WHITEBOARD_OUTLINE,
  chalkDeposits,
  isCurrent,
  outputs,
} from './build.mjs'

const ROOT = fileURLToPath(new URL('../../', import.meta.url))
const built = outputs()

function decode(buf) {
  const { width: w, height: h, data, colorType } = PNG.sync.read(buf)
  const at = (x, y) => Array.from(data.subarray((y * w + x) * 4, (y * w + x + 1) * 4))
  return { w, h, ch: colorType === 6 ? 4 : 3, at }
}
const hex = ([r, g, b]) => '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')

describe('brand assets', () => {
  it('committed files match the generator', () => {
    const stale = Object.entries(built)
      .filter(([rel, bytes]) => !isCurrent(rel, readFileSync(ROOT + rel), bytes))
      .map(([rel]) => rel)
    expect(stale).toEqual([])
  })

  it('starts on plain Chalkboard with no native logo', () => {
    const { expo } = JSON.parse(readFileSync(ROOT + 'app.json', 'utf8'))
    const [, splash] = expo.plugins.find((p) => p[0] === 'expo-splash-screen')
    expect(splash.backgroundColor).toBe(COLORS.splash)
    expect(expo.android.adaptiveIcon.backgroundColor).toBe(COLORS.board)
    expect(splash.image).toBeUndefined()
    const ground = decode(built[splash.ios.image.slice(2)])
    expect([ground.w, ground.h, ground.ch]).toEqual([1, 1, 3])
    expect(hex(ground.at(0, 0))).toBe(COLORS.splash)
  })
  it('keeps the approved mark and colors', () => {
    expect(COLORS).toEqual({
      board: '#1b1511',
      chalk: '#ede7df',
      marker: '#fb5d35',
      splash: '#110c08',
    })
    const svg = built['assets/images/brand/asrafit-icon.svg'].toString()
    expect(svg).toContain('M12 77L42 23H55L60 77H46.5L45.5 65H32L25 77ZM36 54H45L44 38Z')
    expect(svg).toContain('M62 23H90L83 35H63ZM64 44H79L72 56H65Z')
  })

  it("draws the F in the app's accent, on both grounds", () => {
    expect(COLORS.marker).toBe(sportTheme('basketball', 'chalkboard').marker.hex)
    expect(WHITEBOARD_OUTLINE.marker).toBe(sportTheme('basketball', 'whiteboard').marker.hex)
  })

  it('iOS icon is an opaque 1024 board tile with the filled mark', () => {
    const png = decode(built['assets/images/icon.png'])
    expect([png.w, png.h, png.ch]).toEqual([1024, 1024, 3])
    expect(hex(png.at(5, 5))).toBe(COLORS.board)
    expect(hex(png.at(205, 717))).toBe(COLORS.chalk) // A left leg
    expect(hex(png.at(415, 512))).toBe(COLORS.board) // A counter
    expect(hex(png.at(768, 297))).toBe(COLORS.marker) // F top arm
  })

  it('web favicon is opaque 48px', () => {
    const png = decode(built['assets/images/favicon.png'])
    expect([png.w, png.h, png.ch]).toEqual([48, 48, 3])
    expect(hex(png.at(0, 0))).toBe(COLORS.board)
  })

  it('Android foreground stays inside the 66dp safe circle', () => {
    const png = decode(built['assets/images/adaptive-icon.png'])
    expect([png.w, png.h, png.ch]).toEqual([1024, 1024, 4])
    const safe = (33 / 108) * 1024
    let outside = 0,
      inked = 0
    for (let y = 0; y < 1024; y++)
      for (let x = 0; x < 1024; x++)
        if (png.at(x, y)[3]) {
          inked++
          if (Math.hypot(x + 0.5 - 512, y + 0.5 - 512) > safe) outside++
        }
    expect(outside).toBe(0)
    expect(inked).toBeGreaterThan(50000)
    expect(ADAPTIVE_GRID_PX).toBe(640)
  })

  it('splash is a transparent 150pt chalk outline with no fill', () => {
    const png = decode(built['assets/images/splash-icon.png'])
    expect([png.w, png.h, png.ch]).toEqual([SPLASH_WIDTH_PT * 3, SPLASH_WIDTH_PT * 3, 4])
    const g = (u, v) => png.at(Math.floor(u * 4.5), Math.floor(v * 4.5))
    expect(g(2, 2)[3]).toBe(0) // corner
    expect(g(22.5, 70)[3]).toBe(0) // inside the A's left leg: outline only
    expect(g(75, 29)[3]).toBe(0) // inside the F's top arm
    expect(g(48.5, 23)[3]).toBeGreaterThan(80) // A top edge has chalk
    expect(g(76, 23)[3]).toBeGreaterThan(80) // F top edge has chalk
  })

  it('chalk grain is seeded and repeatable', () => {
    const a = chalkDeposits(),
      b = chalkDeposits()
    expect(a.length).toBe(b.length)
    expect(a.slice(0, 50)).toEqual(b.slice(0, 50))
    expect(new Set(a.map((d) => d[4]))).toEqual(new Set(MARK.map((m) => m.color)))
  })
})
