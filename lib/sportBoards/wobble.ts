import type { Box, Pt } from './types'

// The coach's hand from play-reference.html, without the DOM. The reference
// sampled paths with getTotalLength; this samples them in plain math so iOS,
// Android, web and the Node checker all draw the same points.

export type SamplePt = Pt & { s: number; tx: number; ty: number; nx: number; ny: number }
export type Sampled = { pts: SamplePt[]; L: number; closed: boolean }

/** Park–Miller, as in the reference. Same seed, same hand. */
export function seededRandom(seed: number): () => number {
  let state = Math.max(1, Math.floor(Math.abs(seed)) % 2147483647)
  return () => {
    state = (state * 16807) % 2147483647
    return state / 2147483647
  }
}

type Cmd = { op: string; args: number[] }

function tokenize(d: string): Cmd[] {
  const out: Cmd[] = []
  const re = /([MLHVQCAZmlhvqcaz])([^MLHVQCAZmlhvqcaz]*)/g
  let m: RegExpExecArray | null
  while ((m = re.exec(d))) {
    const nums = (m[2].match(/-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) ?? []).map(Number)
    out.push({ op: m[1], args: nums })
  }
  return out
}

const ARITY: Record<string, number> = { M: 2, L: 2, H: 1, V: 1, Q: 4, C: 6, A: 7, Z: 0 }

/** SVG endpoint arc to points (SVG 1.1 F.6.5). */
function arcPoints(
  p0: Pt,
  rx: number,
  ry: number,
  phiDeg: number,
  large: number,
  sweep: number,
  p1: Pt
): Pt[] {
  if (rx === 0 || ry === 0) return [p1]
  const phi = (phiDeg * Math.PI) / 180
  const cos = Math.cos(phi)
  const sin = Math.sin(phi)
  const dx = (p0.x - p1.x) / 2
  const dy = (p0.y - p1.y) / 2
  const x1 = cos * dx + sin * dy
  const y1 = -sin * dx + cos * dy
  rx = Math.abs(rx)
  ry = Math.abs(ry)
  const lambda = (x1 * x1) / (rx * rx) + (y1 * y1) / (ry * ry)
  if (lambda > 1) {
    rx *= Math.sqrt(lambda)
    ry *= Math.sqrt(lambda)
  }
  const num = rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1
  const den = rx * rx * y1 * y1 + ry * ry * x1 * x1
  const coef = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, num / den))
  const cx1 = (coef * rx * y1) / ry
  const cy1 = (-coef * ry * x1) / rx
  const cx = cos * cx1 - sin * cy1 + (p0.x + p1.x) / 2
  const cy = sin * cx1 + cos * cy1 + (p0.y + p1.y) / 2
  const angle = (ux: number, uy: number, vx: number, vy: number) => {
    const a = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy)
    return a
  }
  const t1 = angle(1, 0, (x1 - cx1) / rx, (y1 - cy1) / ry)
  let dt = angle((x1 - cx1) / rx, (y1 - cy1) / ry, (-x1 - cx1) / rx, (-y1 - cy1) / ry)
  if (!sweep && dt > 0) dt -= 2 * Math.PI
  if (sweep && dt < 0) dt += 2 * Math.PI
  const n = Math.max(4, Math.ceil((Math.abs(dt) * Math.max(rx, ry)) / 0.75))
  const pts: Pt[] = []
  for (let i = 1; i <= n; i++) {
    const t = t1 + (dt * i) / n
    const ex = rx * Math.cos(t)
    const ey = ry * Math.sin(t)
    pts.push({ x: cos * ex - sin * ey + cx, y: sin * ex + cos * ey + cy })
  }
  pts[pts.length - 1] = { ...p1 }
  return pts
}

function curvePoints(at: (t: number) => Pt, estimate: number): Pt[] {
  const n = Math.max(4, Math.ceil(estimate / 0.75))
  const pts: Pt[] = []
  for (let i = 1; i <= n; i++) pts.push(at(i / n))
  return pts
}

const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y)

/**
 * A path as dense polylines, one per subpath. Absolute and relative
 * M L H V Q C A Z are understood (the boards author absolute paths).
 */
export function flatten(d: string): { pts: Pt[]; closed: boolean }[] {
  const subpaths: { pts: Pt[]; closed: boolean }[] = []
  let cur: { pts: Pt[]; closed: boolean } | null = null
  let p: Pt = { x: 0, y: 0 }
  let start: Pt = { x: 0, y: 0 }
  for (const { op, args } of tokenize(d)) {
    const upper = op.toUpperCase()
    const rel = op !== upper
    const arity = ARITY[upper]
    if (upper === 'Z') {
      if (cur) {
        if (dist(p, start) > 1e-6) cur.pts.push({ ...start })
        cur.closed = true
      }
      p = { ...start }
      continue
    }
    for (let i = 0; i + arity <= args.length; i += arity) {
      const a = args.slice(i, i + arity)
      const ox = rel ? p.x : 0
      const oy = rel ? p.y : 0
      let cmd = upper
      if (cmd === 'M' && i > 0) cmd = 'L'
      if (cmd === 'M') {
        p = { x: a[0] + ox, y: a[1] + oy }
        start = { ...p }
        cur = { pts: [{ ...p }], closed: false }
        subpaths.push(cur)
        continue
      }
      if (!cur) {
        cur = { pts: [{ ...p }], closed: false }
        subpaths.push(cur)
      }
      if (cmd === 'L' || cmd === 'H' || cmd === 'V') {
        const next =
          cmd === 'L'
            ? { x: a[0] + ox, y: a[1] + oy }
            : cmd === 'H'
              ? { x: a[0] + ox, y: p.y }
              : { x: p.x, y: a[0] + oy }
        cur.pts.push(next)
        p = next
      } else if (cmd === 'Q') {
        const c = { x: a[0] + ox, y: a[1] + oy }
        const e = { x: a[2] + ox, y: a[3] + oy }
        const s = p
        cur.pts.push(
          ...curvePoints(
            (t) => ({
              x: (1 - t) * (1 - t) * s.x + 2 * (1 - t) * t * c.x + t * t * e.x,
              y: (1 - t) * (1 - t) * s.y + 2 * (1 - t) * t * c.y + t * t * e.y,
            }),
            dist(s, c) + dist(c, e)
          )
        )
        p = e
      } else if (cmd === 'C') {
        const c1 = { x: a[0] + ox, y: a[1] + oy }
        const c2 = { x: a[2] + ox, y: a[3] + oy }
        const e = { x: a[4] + ox, y: a[5] + oy }
        const s = p
        cur.pts.push(
          ...curvePoints(
            (t) => {
              const u = 1 - t
              return {
                x: u * u * u * s.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * e.x,
                y: u * u * u * s.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * e.y,
              }
            },
            dist(s, c1) + dist(c1, c2) + dist(c2, e)
          )
        )
        p = e
      } else if (cmd === 'A') {
        const e = { x: a[5] + ox, y: a[6] + oy }
        cur.pts.push(...arcPoints(p, a[0], a[1], a[2], a[3], a[4], e))
        p = e
      }
    }
  }
  return subpaths
}

/** Resample a polyline at an even spacing, with tangents and normals. */
export function resample(dense: Pt[], step = 3, closed = false): Sampled {
  const cum = [0]
  for (let i = 1; i < dense.length; i++) cum.push(cum[i - 1] + dist(dense[i - 1], dense[i]))
  const L = cum[cum.length - 1]
  const n = Math.max(2, Math.ceil(L / step))
  const pts: SamplePt[] = []
  const at = (s: number): Pt => {
    let lo = 1
    let hi = cum.length - 1
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (cum[mid] < s) lo = mid + 1
      else hi = mid
    }
    const j = lo
    const seg = cum[j] - cum[j - 1] || 1
    const t = Math.min(1, Math.max(0, (s - cum[j - 1]) / seg))
    return {
      x: dense[j - 1].x + (dense[j].x - dense[j - 1].x) * t,
      y: dense[j - 1].y + (dense[j].y - dense[j - 1].y) * t,
    }
  }
  for (let i = 0; i <= n; i++) {
    const s = (L * i) / n
    const q = at(s)
    const a = at(Math.max(0, s - 0.6))
    const b = at(Math.min(L, s + 0.6))
    const dx = b.x - a.x
    const dy = b.y - a.y
    const m = Math.hypot(dx, dy) || 1
    pts.push({ x: q.x, y: q.y, s, tx: dx / m, ty: dy / m, nx: -dy / m, ny: dx / m })
  }
  return { pts, L, closed }
}

/** A single-subpath SVG path, sampled every `step` board units. */
export function sample(d: string, step = 3): Sampled {
  const [first] = flatten(d)
  if (!first || first.pts.length < 2) return { pts: [], L: 0, closed: false }
  return resample(first.pts, step, first.closed)
}

export function polylineLength(pts: readonly Pt[]): number {
  let L = 0
  for (let i = 1; i < pts.length; i++) L += dist(pts[i - 1], pts[i])
  return L
}

export const toD = (pts: readonly Pt[]) =>
  pts.length ? 'M' + pts.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('L') : ''

/** The reference's two-sine chalk wobble along the normal, plus overshoot at open ends. */
export function wobble(
  pts: readonly SamplePt[],
  amp: number,
  rnd: () => number,
  overshoot = 0
): SamplePt[] {
  const f1 = 18 + rnd() * 14
  const f2 = 7 + rnd() * 5
  const p1 = rnd() * 6.28
  const p2 = rnd() * 6.28
  const out = pts.map((p) => {
    const o = amp * (0.65 * Math.sin(p.s / f1 + p1) + 0.35 * Math.sin(p.s / f2 + p2))
    return { ...p, x: p.x + p.nx * o, y: p.y + p.ny * o }
  })
  if (overshoot && out.length > 1) {
    const a = out[0]
    const b = out[out.length - 1]
    out.unshift({ ...a, x: a.x - a.tx * overshoot, y: a.y - a.ty * overshoot })
    out.push({ ...b, x: b.x + b.tx * overshoot, y: b.y + b.ty * overshoot })
  }
  return out
}

/** The wavy dribble from the reference: a sine that fades in and out at the ends. */
export function dribble(pts: readonly SamplePt[], L: number): SamplePt[] {
  return pts.map((p) => {
    const fade = Math.min(1, (L - p.s) / 14, p.s / 6)
    const o = 3.4 * Math.sin((p.s * 2 * Math.PI) / 11) * fade
    return { ...p, x: p.x + p.nx * o, y: p.y + p.ny * o }
  })
}

export function boundsOf(pts: readonly Pt[]): Box {
  let x0 = Infinity
  let y0 = Infinity
  let x1 = -Infinity
  let y1 = -Infinity
  for (const p of pts) {
    if (p.x < x0) x0 = p.x
    if (p.y < y0) y0 = p.y
    if (p.x > x1) x1 = p.x
    if (p.y > y1) y1 = p.y
  }
  return { x0, y0, x1, y1 }
}

/** Every point of a path string, for bounds. */
export function pathPoints(d: string): Pt[] {
  return flatten(d).flatMap((s) => s.pts)
}

/** Points of a `d` built by toD (M x yLx y…), without re-sampling. */
export function parsePolyline(d: string): Pt[] {
  return flatten(d).flatMap((s) => s.pts)
}
