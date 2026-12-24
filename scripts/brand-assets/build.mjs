// Draws the AsraFit app icon, Android adaptive foreground, web favicon and
// splash outline, and writes their editable SVG sources.
//
//   node scripts/brand-assets/build.mjs            write assets/images/*
//   node scripts/brand-assets/build.mjs --check    fail if any file is out of date
//
// The approved identity: the R01 "Starting line" AF (DESIGN.md, "App icon and
// launch"). Its colours are fixed here, because changing the icon or the launch
// art needs a native build. The F is the app's accent, Ember, and build.test.mjs
// keeps the two the same. The icon is the filled mark. The splash is the chalk
// outline only, drawn by a seeded generator, so the grain is the same on every
// run.
//

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { PNG } from 'pngjs'

const ROOT = fileURLToPath(new URL('../../', import.meta.url))

// ── identity ───────────────────────────────────────────────────────────────
export const COLORS = {
  board: '#1b1511', // icon tile (boardSurface)
  chalk: '#ede7df', // the A
  marker: '#fb5d35', // the F
  splash: '#110c08', // splash background (instrumentBackground)
}

/** The launch outline on the light ground: ink and the light accent. */
export const WHITEBOARD_OUTLINE = { chalk: '#25211d', marker: '#a92f0d' }

// The approved mark on its 100-unit grid.
export const MARK_SVG_PATHS = {
  a: 'M12 77L42 23H55L60 77H46.5L45.5 65H32L25 77ZM36 54H45L44 38Z',
  f: 'M62 23H90L83 35H63ZM64 44H79L72 56H65Z',
}
// Shared by the editable artwork and the animated chalk masks.
const outline = JSON.parse(readFileSync(ROOT + 'assets/images/brand/outline.json', 'utf8'))
const OUTLINES = outline.map(({ color, width, points }) => [color, width, points])
// The same closed paths supply both the solid silhouette and the outline.
export const MARK = ['chalk', 'marker'].map((color) => ({
  color,
  rings: OUTLINES.filter(([ink]) => ink === color).map(([, , points]) => points.slice(0, -1)),
}))
export const CHALK_SEED = 128539

// Android shows a 72dp window of a 108dp layer, and guarantees only the
// centred 66dp circle. The mark's farthest point from (50,50) is 48.3 units,
// so 100 units span 640px of 1024 keeps it inside that circle with margin.
export const ADAPTIVE_GRID_PX = 640
export const SPLASH_WIDTH_PT = 150

// ── chalk deposits ─────────────────────────────────────────────────────────
/** Returns [x, y, alpha, size, color] squares on a 1000-unit paper. */
export function chalkDeposits(paths = OUTLINES, seedStart = CHALK_SEED) {
  let seed = seedStart
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  const deposits = []
  paths.forEach(([color, width, points], index) => {
    let L = 0
    const segments = []
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1],
        b = points[i],
        dx = b[0] - a[0],
        dy = b[1] - a[1],
        length = Math.hypot(dx, dy)
      segments.push({ a, dx, dy, length, off: L })
      L += length
    }
    const tracks = Math.ceil(width * 11)
    const fibers = Array.from({ length: tracks }, () => ({
      offset: rand() - 0.5,
      grain: rand() * 6.28,
      shade: 0.6 + 0.4 * rand(),
      lead: rand(),
    }))
    let seg = 0
    const steps = Math.ceil(L * 11)
    for (let k = 0; k <= steps; k++) {
      const u = k / steps,
        d = L * u
      while (seg + 1 < segments.length && segments[seg + 1].off < d) seg++
      const s = segments[seg],
        f = (d - s.off) / s.length
      const x = s.a[0] + s.dx * f,
        y = s.a[1] + s.dy * f
      const wav =
        (Math.sin(1.34 * d + index) * 0.034 +
          Math.sin(0.54 * d) * 0.064 +
          Math.sin(0.18 * d) * 0.077) *
        0.68
      const dx = s.dx / s.length,
        dy = s.dy / s.length
      const press = 1
      for (let j = 0; j < tracks; j++) {
        const strand = fibers[j],
          z = (j + strand.offset + 0.5) / tracks - 0.5
        const edge = Math.abs(z) * 2
        if (rand() < (edge > 0.92 ? 0.24 : 0.035)) continue
        const dry =
          (Math.sin(strand.grain + d * 0.43) + Math.sin(strand.grain * 5 + d * 0.9)) * 0.052
        const across = width * press * z + wav + dry + (rand() - 0.5) * 0.12
        const along = (strand.lead - 0.5) * 0.32 + (rand() - 0.5) * 0.11
        const px = x - dy * across + dx * along,
          py = y + dx * across + dy * along
        const amount = Math.min(1, (0.47 + 0.5 * rand()) * strand.shade * (edge > 0.9 ? 0.74 : 1))
        deposits.push([px * 10, py * 10, amount, 1.26 + rand() * 0.76, color])
      }
      // A small amount of broken chalk at the margins of the stroke.
      if (rand() < 0.67) {
        const offset = (rand() > 0.5 ? 1 : -1) * (width * press * 0.5 + rand() ** 2 * 0.49)
        deposits.push([
          (x - dy * offset) * 10,
          (y + dx * offset) * 10,
          0.1 + rand() * 0.39,
          0.65 + rand() * 1.46,
          color,
        ])
      }
    }
  })
  return deposits
}

// ── raster ─────────────────────────────────────────────────────────────────
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)

/** A straight-alpha float RGBA canvas. */
function canvas(w, h, fill) {
  const px = new Float64Array(w * h * 4)
  if (fill) {
    const [r, g, b] = rgb(fill)
    for (let i = 0; i < w * h; i++) px.set([r, g, b, 1], i * 4)
  }
  return { w, h, px }
}

function over(c, i, [r, g, b], a) {
  if (a <= 0) return
  const p = c.px,
    o = i * 4,
    da = p[o + 3],
    oa = a + da * (1 - a)
  p[o] = (r * a + p[o] * da * (1 - a)) / oa
  p[o + 1] = (g * a + p[o + 1] * da * (1 - a)) / oa
  p[o + 2] = (b * a + p[o + 2] * da * (1 - a)) / oa
  p[o + 3] = oa
}

/** Fill even-odd polygons with 16×16 supersampled coverage. */
function fillRings(c, rings, color, scale, ox, oy) {
  const S = 16
  const edges = []
  for (const ring of rings)
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i],
        b = ring[(i + 1) % ring.length]
      edges.push([ox + a[0] * scale, oy + a[1] * scale, ox + b[0] * scale, oy + b[1] * scale])
    }
  const ys = edges.flatMap((e) => [e[1], e[3]])
  const y0 = Math.max(0, Math.floor(Math.min(...ys))),
    y1 = Math.min(c.h, Math.ceil(Math.max(...ys)))
  const cover = new Float64Array(c.w)
  const col = rgb(color)
  for (let y = y0; y < y1; y++) {
    cover.fill(0)
    for (let sy = 0; sy < S; sy++) {
      const yy = y + (sy + 0.5) / S
      const xs = []
      for (const [ax, ay, bx, by] of edges)
        if (ay <= yy !== by <= yy) xs.push(ax + ((yy - ay) / (by - ay)) * (bx - ax))
      xs.sort((p, q) => p - q)
      for (let k = 0; k + 1 < xs.length; k += 2) {
        // Sample S points per pixel across the span.
        const from = Math.max(0, Math.ceil(xs[k] * S - 0.5)),
          to = Math.min(c.w * S - 1, Math.floor(xs[k + 1] * S - 0.5))
        for (let sx = from; sx <= to; sx++) cover[(sx / S) | 0] += 1 / (S * S)
      }
    }
    for (let x = 0; x < c.w; x++) if (cover[x]) over(c, y * c.w + x, col, Math.min(1, cover[x]))
  }
}

function drawMark(c, scale, ox, oy) {
  for (const { color, rings } of MARK) fillRings(c, rings, COLORS[color], scale, ox, oy)
}

/** Area-coverage fillRect with globalAlpha, like canvas 2D. */
function fillRect(c, x, y, d, alpha, col) {
  const x0 = Math.max(0, Math.floor(x)),
    x1 = Math.min(c.w, Math.ceil(x + d)),
    y0 = Math.max(0, Math.floor(y)),
    y1 = Math.min(c.h, Math.ceil(y + d))
  for (let py = y0; py < y1; py++) {
    const cy = Math.min(py + 1, y + d) - Math.max(py, y)
    for (let px = x0; px < x1; px++) {
      const cx = Math.min(px + 1, x + d) - Math.max(px, x)
      over(c, py * c.w + px, col, alpha * cx * cy)
    }
  }
}

/** Box-filter downsample in premultiplied space (canvas drawImage, high quality). */
function downsample(src, w, h) {
  const out = canvas(w, h)
  const fx = src.w / w,
    fy = src.h / h
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let r = 0,
        g = 0,
        b = 0,
        a = 0,
        n = 0
      const sx0 = x * fx,
        sx1 = sx0 + fx,
        sy0 = y * fy,
        sy1 = sy0 + fy
      for (let sy = Math.floor(sy0); sy < Math.ceil(sy1); sy++) {
        const wy = Math.min(sy + 1, sy1) - Math.max(sy, sy0)
        for (let sx = Math.floor(sx0); sx < Math.ceil(sx1); sx++) {
          const wgt = wy * (Math.min(sx + 1, sx1) - Math.max(sx, sx0))
          const o = (sy * src.w + sx) * 4,
            pa = src.px[o + 3] * wgt
          r += src.px[o] * pa
          g += src.px[o + 1] * pa
          b += src.px[o + 2] * pa
          a += pa
          n += wgt
        }
      }
      const o = (y * w + x) * 4
      if (a > 0) out.px.set([r / a, g / a, b / a, a / n], o)
    }
  return out
}

function encodePNG({ w, h, px }, { opaque = false } = {}) {
  const data = Buffer.alloc(px.length)
  for (let i = 0; i < data.length; i++) data[i] = Math.round(Math.min(1, px[i]) * 255)
  return PNG.sync.write({ width: w, height: h, data }, { colorType: opaque ? 2 : 6 })
}

// Compression differs between Node and Bun. Compare decoded pixels.
export function isCurrent(rel, current, bytes) {
  if (!current) return false
  if (!rel.endsWith('.png')) return current.equals(bytes)
  try {
    const a = PNG.sync.read(current)
    const b = PNG.sync.read(bytes)
    return (
      a.width === b.width &&
      a.height === b.height &&
      a.colorType === b.colorType &&
      a.data.equals(b.data)
    )
  } catch {
    return false
  }
}

// ── outputs ────────────────────────────────────────────────────────────────
export function icon(size = 1024) {
  const c = canvas(size, size, COLORS.board)
  drawMark(c, size / 100, 0, 0)
  return c
}

export function adaptiveForeground(size = 1024) {
  const c = canvas(size, size)
  const scale = (ADAPTIVE_GRID_PX / 1024) * (size / 100)
  drawMark(c, scale, (size - 100 * scale) / 2, (size - 100 * scale) / 2)
  return c
}

export function splashOutline(colors = COLORS, px = SPLASH_WIDTH_PT * 3) {
  const paper = canvas(1000, 1000)
  for (const [x, y, a, d, color] of chalkDeposits()) fillRect(paper, x, y, d, a, rgb(colors[color]))
  return downsample(paper, px, px)
}

const iconSvg = () =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="1024" height="1024">
  <title>AsraFit app icon: Starting line AF, Basketball Chalkboard</title>
  <rect width="100" height="100" fill="${COLORS.board}"/>
  <path fill="${COLORS.chalk}" fill-rule="evenodd" d="${MARK_SVG_PATHS.a}"/>
  <path fill="${COLORS.marker}" fill-rule="evenodd" d="${MARK_SVG_PATHS.f}"/>
</svg>
`
const outlineSvg = () =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="150" height="150">
  <title>AsraFit splash: chalk writing paths (the PNG grain comes from scripts/brand-assets/build.mjs, seed ${CHALK_SEED})</title>
${OUTLINES.map(
  ([color, width, pts]) =>
    `  <polyline fill="none" stroke="${COLORS[color]}" stroke-width="${width}" stroke-linejoin="miter" points="${pts.map((p) => p.join(',')).join(' ')}"/>`
).join('\n')}
</svg>
`

export function outputs() {
  const outline = splashOutline()
  return {
    'assets/images/icon.png': encodePNG(icon(), { opaque: true }),
    'assets/images/adaptive-icon.png': encodePNG(adaptiveForeground()),
    'public/apple-touch-icon.png': encodePNG(icon(180), { opaque: true }),
    'assets/images/favicon.png': encodePNG(icon(48), { opaque: true }),
    // Without an image Expo SDK 58 leaves the iOS storyboard on systemBackgroundColor.
    'assets/images/launch-ground.png': encodePNG(canvas(1, 1, COLORS.splash), { opaque: true }),
    'assets/images/splash-icon.png': encodePNG(outline),
    'assets/images/splash-whiteboard.png': encodePNG(splashOutline(WHITEBOARD_OUTLINE)),
    'assets/images/brand/asrafit-icon.svg': Buffer.from(iconSvg()),
    'assets/images/brand/asrafit-splash-outline.svg': Buffer.from(outlineSvg()),
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const check = process.argv.includes('--check')
  const stale = []
  for (const [rel, bytes] of Object.entries(outputs())) {
    const file = ROOT + rel
    if (check) {
      let current
      try {
        current = readFileSync(file)
      } catch {}
      if (!isCurrent(rel, current, bytes)) stale.push(rel)
    } else {
      mkdirSync(dirname(file), { recursive: true })
      writeFileSync(file, bytes)
      console.log('wrote', rel)
    }
  }
  if (stale.length) {
    console.error(`Out of date: ${stale.join(', ')}. Run node scripts/brand-assets/build.mjs`)
    process.exit(1)
  }
}
