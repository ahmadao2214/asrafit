import { add, clamp, ease, mix, mul, unit, type Vec3 } from './space'

/** Lines and profiles that shapes are made from. */

/** A few points into many, passing through each. */
export const smoothPath = (p: Vec3[], w: number[], per: number): [Vec3[], number[]] => {
  const P: Vec3[] = []
  const W: number[] = []
  const g = (i: number) => clamp(i, 0, p.length - 1)
  for (let i = 0; i < p.length - 1; i++) {
    for (let k = 0; k < per; k++) {
      const t = k / per
      const f = (a: number, b: number, c: number, d: number) =>
        b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)))
      const [a, b, c, d] = [g(i - 1), i, i + 1, g(i + 2)]
      P.push([0, 1, 2].map((x) => f(p[a][x], p[b][x], p[c][x], p[d][x])) as Vec3)
      W.push(f(w[a], w[b], w[c], w[d]))
    }
  }
  P.push(p.at(-1)!)
  W.push(w.at(-1)!)
  return [P, W]
}

export const smoothCurve = (p: Vec3[], n = 6): Vec3[] => {
  const o: Vec3[] = []
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[Math.max(0, i - 1)]
    const b = p[i]
    const c = p[i + 1]
    const d = p[Math.min(p.length - 1, i + 2)]
    for (let k = 0; k < n; k++) {
      const t = k / n
      const f = (q: number) =>
        0.5 *
        (2 * b[q] +
          (c[q] - a[q]) * t +
          (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t +
          (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t * t * t)
      o.push([f(0), f(1), f(2)])
    }
  }
  o.push(p[p.length - 1])
  return o
}

export const bend = (a: Vec3, b: Vec3, c: Vec3, n = 12): Vec3[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n
    return add(add(mul(a, (1 - t) * (1 - t)), mul(b, 2 * t * (1 - t))), mul(c, t * t))
  })

export const ramp = (k: [number, number][], t: number) => {
  for (let i = 1; i < k.length; i++) {
    if (t <= k[i][0]) {
      const [a, x] = k[i - 1]
      const [b, y] = k[i]
      return mix(x, y, ease((t - a) / (b - a)))
    }
  }
  return k[k.length - 1][1]
}

/** An egg-like profile from bottom to top, for turning. */
export const domeProfile = (
  r: number,
  h: number,
  a0: number,
  a1: number,
  n = 10
): [number, number][] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = a0 + ((a1 - a0) * i) / n
    return [Math.max(0.0005, r * Math.cos(a)), h * Math.sin(a)]
  })

export const roundedRect = (w: number, h: number, r: number, n = 7): [number, number][] =>
  [
    [1, -1, -90],
    [1, 1, 0],
    [-1, 1, 90],
    [-1, -1, 180],
  ].flatMap(([a, b, d]) =>
    Array.from({ length: n }, (_, i): [number, number] => {
      const t = ((d + (i / (n - 1)) * 90) * Math.PI) / 180
      return [a * (w - r) + Math.cos(t) * r, b * (h - r) + Math.sin(t) * r]
    })
  )

/** The one curve that runs around a tennis ball and a baseball. */
export const ballSeam = (r: number, A: number, n = 72): Vec3[] =>
  Array.from({ length: n }, (_, i) => {
    const t = (i / n) * Math.PI * 4
    const a = Math.PI / 2 - (Math.PI / 2 - A) * Math.cos(t)
    const b = t / 2 + A * Math.sin(2 * t)
    return [r * Math.sin(a) * Math.cos(b), r * Math.sin(a) * Math.sin(b), r * Math.cos(a)]
  })

export const spreadDirections = (n: number): Vec3[] =>
  Array.from({ length: n }, (_, i) => {
    const z = 1 - (2 * i + 1) / n
    const a = i * 2.39996
    const r = Math.sqrt(1 - z * z)
    return [r * Math.cos(a), r * Math.sin(a), z] as Vec3
  })
