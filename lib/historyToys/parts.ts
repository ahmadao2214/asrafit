import { CREAM } from './colors'
import { ramp, smoothCurve } from './curves'
import { Shape, type Color } from './shape'
import type { Stage } from './stage'
import {
  PI,
  add,
  apply,
  applyDirection,
  clamp,
  cross,
  ease,
  identity,
  lengthOf,
  mix,
  mul,
  sub,
  unit,
  type Mat4,
  type Vec3,
} from './space'

/** One colour, or one for each place on a surface. */
export type Paint = Color | ((u: number, v: number) => Color)

/** The line the scene stands on. Returns what draws it. */
export const floorLine = (stage: Stage, half: number, x = 0) => {
  const line = new Shape()
    .box([x, 0, -0.004], [half, 0.004, 0.003], CREAM, identity(), 0.001)
    .mesh()
  return () => stage.draw(line, identity(), { flat: stage.thread, edge: 0, alpha: 0.4 })
}

/** A flat plate cut to an outline (counter-clockwise, no deep notches), with a small bevel. */
export const plate = (
  g: Shape,
  p: [number, number][],
  z0: number,
  z1: number,
  c: Vec3,
  m: Mat4 = identity(),
  side = c,
  e = Math.min(0.012, (z1 - z0) / 3)
) => {
  const n = p.length
  const mx = p.reduce((s, q) => s + q[0], 0) / n
  const my = p.reduce((s, q) => s + q[1], 0) / n
  const out = p.map((_, i) => {
    const a = p[(i + n - 1) % n]
    const b = p[(i + 1) % n]
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
    return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l]
  })
  const rows: [number, number, number][] = [
    [e, z0, -0.7],
    [0, z0 + e, 0],
    [0, z1 - e, 0],
    [e, z1, 0.7],
  ]
  const base = g.positions.length
  for (const [i0, z, nz] of rows) {
    p.forEach((q, i) =>
      g.vertex(
        apply(m, [q[0] - out[i][0] * i0, q[1] - out[i][1] * i0, z]),
        applyDirection(m, unit([out[i][0], out[i][1], nz])),
        side
      )
    )
  }
  for (let r = 0; r < 3; r++) {
    for (let i = 0; i < n; i++) {
      const a = base + r * n + i
      const b = base + r * n + ((i + 1) % n)
      g.indices.push(a, b, a + n, a + n, b, b + n)
    }
  }
  for (const s of [0, 1]) {
    const o = g.vertex(apply(m, [mx, my, s ? z1 : z0]), applyDirection(m, [0, 0, s ? 1 : -1]), c)
    const k = g.positions.length
    p.forEach((q, i) =>
      g.vertex(
        apply(m, [q[0] - out[i][0] * e, q[1] - out[i][1] * e, s ? z1 : z0]),
        applyDirection(m, [0, 0, s ? 1 : -1]),
        c
      )
    )
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n
      if (s) {
        g.indices.push(o, k + i, k + j)
      } else {
        g.indices.push(o, k + j, k + i)
      }
    }
  }
  return g
}

/** Stuffed: square-ish from above, fat in the middle, pinched at the corners. */
export const pillow = (w: number, d: number, h: number, c: Vec3) => {
  const g = new Shape()
  const n = 14
  for (const s of [1, -1]) {
    const base = g.positions.length
    const P = (u: number, v: number): Vec3 => [
      w * u * (1 - 0.1 * (1 - v * v)),
      d * v * (1 - 0.1 * (1 - u * u)),
      s * h * ((1 - u ** 4) * (1 - v ** 4)) ** 0.5,
    ]
    for (let j = 0; j <= n; j++) {
      for (let i = 0; i <= n; i++) {
        const u = -1 + (i / n) * 2
        const v = -1 + (j / n) * 2
        const q = 0.03
        const U = clamp(u, -0.95, 0.95)
        const Y = clamp(v, -0.95, 0.95)
        g.vertex(
          P(u, v),
          mul(unit(cross(sub(P(U + q, Y), P(U - q, Y)), sub(P(U, Y + q), P(U, Y - q)))), s),
          c
        )
      }
    }
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const a = base + j * (n + 1) + i
        const b = a + n + 1
        if (s > 0) {
          g.indices.push(a, a + 1, b + 1, a, b + 1, b)
        } else {
          g.indices.push(a, b + 1, a + 1, a, b, b + 1)
        }
      }
    }
  }
  return g
}

/** A tube whose colors change in clean rings. */
export const stripedTube = (p: Vec3[], w: number[], c: (i: number) => Vec3, n = 22) => {
  const t = new Shape().tube(p, (i) => w[i], CREAM, false, n)
  const g = new Shape()
  const q = n + 1
  for (let i = 0; i < p.length - 1; i++) {
    const b = g.positions.length
    for (const e of [i, i + 1]) {
      for (let k = 0; k <= n; k++) {
        g.vertex(t.positions[e * q + k], t.normals[e * q + k], c(i))
      }
    }
    for (let k = 0; k < n; k++) {
      g.indices.push(b + k, b + k + 1, b + k + q, b + k + q, b + k + 1, b + k + 1 + q)
    }
  }
  return g
}

/** A soft limb: a tube through the points, with its own thickness at each and round ends. */
export const limb = (g: Shape, p: Vec3[], r: number[], c: Vec3, n = 16) => {
  const N = 6
  const q = smoothCurve(p, N)
  const R = q.map((_, i) => {
    const u = i / N
    const a = Math.min(r.length - 1, Math.floor(u))
    return mix(r[a], r[Math.min(r.length - 1, a + 1)], ease(u - a))
  })
  const cap = (e: Vec3, from: Vec3, rr: number) =>
    [0.25, 0.5, 0.75, 1, 1.2, 1.36, 1.565].map((a) => ({
      a,
      d: unit(sub(e, from)),
      p: add(e, mul(unit(sub(e, from)), rr * Math.sin(a))),
      r: rr * Math.cos(a),
    }))
  const A = cap(q[0], q[1], R[0]).reverse()
  const B = cap(q[q.length - 1], q[q.length - 2], R[R.length - 1])
  const P = [...A.map((k) => k.p), ...q, ...B.map((k) => k.p)]
  const W = [...A.map((k) => k.r), ...R, ...B.map((k) => k.r)]
  const s = g.positions.length
  g.tube(P, (i) => W[i], c, false, n)
  ;[...A.map((k, i) => ({ ...k, i })), ...B.map((k, i) => ({ ...k, i: P.length - 7 + i }))].forEach(
    ({ a, d, i }) => {
      for (let k = 0; k <= n; k++) {
        const v = s + i * (n + 1) + k
        g.normals[v] = add(mul(g.normals[v], Math.cos(a)), mul(d, Math.sin(a)))
      }
    }
  )
  return g
}

/** A curved sheet with a thickness, seen from both sides. */
export const sheet = (
  g: Shape,
  nu: number,
  nv: number,
  f: (u: number, v: number) => Vec3,
  c: Vec3 | ((u: number, v: number) => Vec3),
  th = 0.004,
  back: Vec3 | null = null
) => {
  const P: Vec3[] = []
  const N: Vec3[] = []
  const n = (i: number, j: number) => j * (nu + 1) + i
  const e = 1e-3
  const col = (u: number, v: number) => (typeof c === 'function' ? c(u, v) : c)
  for (let j = 0; j <= nv; j++) {
    for (let i = 0; i <= nu; i++) {
      const u = i / nu
      const v = j / nv
      const u0 = clamp(u, e, 1 - e)
      const v0 = clamp(v, e, 1 - e)
      P.push(f(u, v))
      N.push(unit(cross(sub(f(u0 + e, v0), f(u0 - e, v0)), sub(f(u0, v0 + e), f(u0, v0 - e)))))
    }
  }
  for (const s of [1, -1]) {
    const b = g.positions.length
    P.forEach((p, k) =>
      g.vertex(
        add(p, mul(N[k], th * s)),
        mul(N[k], s),
        s < 0 && back ? back : col((k % (nu + 1)) / nu, Math.floor(k / (nu + 1)) / nv)
      )
    )
    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nu; i++) {
        const q = [n(i, j), n(i + 1, j), n(i + 1, j + 1), n(i, j + 1)].map((k) => k + b)
        if (s > 0) {
          g.indices.push(q[0], q[1], q[2], q[0], q[2], q[3])
        } else {
          g.indices.push(q[0], q[2], q[1], q[0], q[3], q[2])
        }
      }
    }
  }
  const rim: [number, number][] = []
  for (let i = 0; i < nu; i++) {
    rim.push([n(i, 0), n(i + 1, 0)], [n(i + 1, nv), n(i, nv)])
  }
  for (let j = 0; j < nv; j++) {
    rim.push([n(nu, j), n(nu, j + 1)], [n(0, j + 1), n(0, j)])
  }
  for (const [a, b] of rim) {
    const o = unit(cross(sub(P[b], P[a]), N[a]))
    const q = [
      add(P[a], mul(N[a], -th)),
      add(P[b], mul(N[b], -th)),
      add(P[b], mul(N[b], th)),
      add(P[a], mul(N[a], th)),
    ].map((p, k) =>
      g.vertex(
        p,
        o,
        col(
          ((k === 0 || k === 3 ? a : b) % (nu + 1)) / nu,
          Math.floor((k === 0 || k === 3 ? a : b) / (nu + 1)) / nv
        )
      )
    )
    g.indices.push(q[0], q[1], q[2], q[0], q[2], q[3])
  }
  return g
}

/** A flat round mark lying on a ball. */
export const mark = (
  g: Shape,
  d: Vec3,
  r: number,
  size: number,
  c: Vec3,
  n = 10,
  sc: Vec3 = [1, 1, 1]
) => {
  d = unit(d)
  const x = unit(cross(Math.abs(d[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1], d))
  const y = cross(d, x)
  const on = (q: Vec3) => {
    const u = mul(unit(q), r)
    return [u[0] * sc[0], u[1] * sc[1], u[2] * sc[2]] as Vec3
  }
  const o = g.vertex(on(d), d, c)
  const s = g.positions.length
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * PI * 2
    g.vertex(on(add(d, add(mul(x, Math.cos(a) * size), mul(y, Math.sin(a) * size)))), d, c)
  }
  for (let i = 0; i < n; i++) {
    g.indices.push(o, s + i, s + i + 1)
  }
  return g
}

/** A blade of grass, turned to face the camera. */
export const blade = (
  g: Shape,
  b: Vec3,
  up: Vec3,
  bend: Vec3,
  w: number,
  side: Vec3,
  c: Vec3,
  n = 4
) => {
  const face = unit(cross(side, up))
  const base = g.positions.length
  // The four corners of its cross-section: which way each points, and its share of the width
  const corners = [
    { out: side, share: 1 },
    { out: face, share: 0.35 },
    { out: mul(side, -1), share: 1 },
    { out: mul(face, -1), share: 0.35 },
  ].map(({ out, share }) => ({ out, share, normal: unit(add(out, mul(face, -0.5))) }))
  for (let i = 0; i <= n; i++) {
    const t = i / n
    const x = b[0] + up[0] * t + bend[0] * t * t
    const y = b[1] + up[1] * t + bend[1] * t * t
    const z = b[2] + up[2] * t + bend[2] * t * t
    const wide = w * (1 - t * t * 0.94) * (0.75 + 0.6 * t * (1 - t))
    const color = mul(c, 0.86 + 0.2 * t)
    for (const { out, share, normal } of corners) {
      const k = wide * share
      g.vertex([x + out[0] * k, y + out[1] * k, z + out[2] * k], normal, color)
      g.outline!.push(out)
    }
  }
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 4; k++) {
      const a = base + i * 4 + k
      const q = base + i * 4 + ((k + 1) % 4)
      g.indices.push(a, a + 4, q, q, a + 4, q + 4)
    }
  }
}

export function skin(
  g: Shape,
  nu: number,
  nv: number,
  f: (u: number, v: number) => Vec3,
  c: Paint,
  o: { loop?: boolean; thin?: number; m?: Mat4 } = {}
) {
  const m = o.m
  const w = nu + 1
  const P: Vec3[] = []
  const N: Vec3[] = []
  for (let j = 0; j <= nv; j++) {
    for (let i = 0; i <= nu; i++) {
      const p = f(i / nu, j / nv)
      P.push(m ? apply(m, p) : p)
    }
  }
  for (let j = 0; j <= nv; j++) {
    for (let i = 0; i <= nu; i++) {
      const l = o.loop ? (i + nu - 1) % nu : Math.max(0, i - 1)
      const r = o.loop ? (i + 1) % nu : Math.min(nu, i + 1)
      const d = Math.max(0, j - 1)
      const e = Math.min(nv, j + 1)
      let n = cross(sub(P[j * w + r], P[j * w + l]), sub(P[e * w + i], P[d * w + i]))
      if (lengthOf(n) < 1e-10) {
        const q = j === 0 ? 1 : nv - 1
        let s: Vec3 = [0, 0, 0]
        for (let k = 0; k < nu; k++) {
          s = add(s, P[q * w + k])
        }
        n = sub(P[j * w + i], mul(s, 1 / nu))
      }
      N.push(unit(n))
    }
  }
  const rim = (i: number, j: number): Vec3 => {
    const p = P[j * w + i]
    const a =
      i === 0 ? sub(p, P[j * w + 1]) : i === nu ? sub(p, P[j * w + i - 1]) : ([0, 0, 0] as Vec3)
    const b =
      j === 0 ? sub(p, P[w + i]) : j === nv ? sub(p, P[(j - 1) * w + i]) : ([0, 0, 0] as Vec3)
    return add(unit(a), unit(b))
  }
  for (const s of o.thin ? [1, -1] : [1]) {
    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nu; i++) {
        const col = typeof c === 'function' ? c((i + 0.5) / nu, (j + 0.5) / nv) : c
        const q = [
          [i, j],
          [i + 1, j],
          [i + 1, j + 1],
          [i, j + 1],
        ].map(([a, b]) => {
          const k = b * w + a
          const n = mul(N[k], s)
          const id = g.vertex(o.thin ? add(P[k], mul(n, o.thin)) : P[k], n, col)
          if (g.outline) g.outline.push(o.thin ? unit(add(rim(a, b), mul(n, 0.06))) : n)
          return id
        })
        if (s > 0) {
          g.indices.push(q[0], q[1], q[2], q[0], q[2], q[3])
        } else {
          g.indices.push(q[0], q[2], q[1], q[0], q[3], q[2])
        }
      }
    }
  }
  return g
}
