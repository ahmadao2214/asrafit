// Draws the sport marks and writes lib/sportMarks.ts.
//
//   node scripts/sport-marks/build.mjs            write lib/sportMarks.ts
//   node scripts/sport-marks/build.mjs --check    fail if the file is out of date
//
// Every mark sits on a 100-unit grid. Balls are real spheres, turned a little
// and projected, so a seam curves the way it does on the ball. A ball drawn
// dead-on and symmetric reads as a badge. The soccer and football numbers are
// the owner's picks.
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const OUT = fileURLToPath(new URL('../../lib/sportMarks.ts', import.meta.url))

// ── numbers and paths ──────────────────────────────────────────────────────
const f = (n) => String(Math.round(n * 10) / 10)
const toD = (pts, close = false) =>
  pts.map((p, i) => `${i ? 'L' : 'M'}${f(p[0])} ${f(p[1])}`).join('') + (close ? 'Z' : '')
const ring = (cx, cy, r) =>
  `M${f(cx - r)} ${f(cy)}A${f(r)} ${f(r)} 0 1 0 ${f(cx + r)} ${f(cy)}A${f(r)} ${f(r)} 0 1 0 ${f(cx - r)} ${f(cy)}Z`
const spinner = (deg, cx = 50, cy = 50) => {
  const a = (deg * Math.PI) / 180
  return ([x, y]) => [
    cx + (x - cx) * Math.cos(a) - (y - cy) * Math.sin(a),
    cy + (x - cx) * Math.sin(a) + (y - cy) * Math.cos(a),
  ]
}
/** Sample a quadratic or cubic curve, so a drawn shape can be turned as points. */
const curve = (pts, n = 16) =>
  Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n,
      m = 1 - t
    if (pts.length === 3)
      return [0, 1].map((k) => m * m * pts[0][k] + 2 * m * t * pts[1][k] + t * t * pts[2][k])
    return [0, 1].map(
      (k) =>
        m * m * m * pts[0][k] +
        3 * m * m * t * pts[1][k] +
        3 * m * t * t * pts[2][k] +
        t * t * t * pts[3][k]
    )
  })
const ellipse = (cx, cy, rx, ry, from = 0, to = 360, n = 48) =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = ((from + ((to - from) * i) / n) * Math.PI) / 180
    return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)]
  })

// Layers. `body` takes the outline and the fill. `ink` is an outline with no
// fill. `seam` is a line on the body. `patch` is a filled detail on the body.
const body = (d, evenOdd = false) => ({ kind: 'body', d, ...(evenOdd ? { evenOdd: true } : {}) })
const ink = (d) => ({ kind: 'ink', d })
const seam = (d, extra = {}) => ({ kind: 'seam', d, ...extra })
const patch = (d) => ({ kind: 'patch', d })

// ── a ball, turned ─────────────────────────────────────────────────────────
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k]
const mix = (a, b, t) => add(a, mul(sub(b, a), t))
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]
const norm = (a) => mul(a, 1 / (Math.hypot(a[0], a[1], a[2]) || 1))
const arc = (a, b, n = 6) => Array.from({ length: n + 1 }, (_, i) => norm(mix(a, b, i / n)))

function ball({ tip = 0, turn = 0, spin = 0, cx = 50, cy = 50, r = 38 } = {}) {
  const [a, b, c] = [tip, turn, spin].map((d) => (d * Math.PI) / 180)
  const rotate = (p) => {
    let [x, y, z] = p
    ;[x, z] = [x * Math.cos(b) + z * Math.sin(b), -x * Math.sin(b) + z * Math.cos(b)]
    ;[y, z] = [y * Math.cos(a) - z * Math.sin(a), y * Math.sin(a) + z * Math.cos(a)]
    ;[x, y] = [x * Math.cos(c) - y * Math.sin(c), x * Math.sin(c) + y * Math.cos(c)]
    return [x, y, z]
  }
  const flat = (p) => [cx + r * p[0], cy - r * p[1]]
  const rim = (p, q) => {
    const m = mix(p, q, p[2] / (p[2] - q[2]))
    const l = Math.hypot(m[0], m[1]) || 1
    return [m[0] / l, m[1] / l, 0]
  }
  /** The parts of a line on the ball that face the viewer. */
  const line = (points) => {
    const pts = points.map(rotate)
    const runs = []
    let run = []
    pts.forEach((p, i) => {
      const prev = pts[i - 1]
      if (prev && prev[2] >= 0 !== p[2] >= 0) {
        run.push(flat(rim(prev, p)))
        if (p[2] < 0) {
          runs.push(run)
          run = []
        }
      }
      if (p[2] >= 0) run.push(flat(p))
    })
    runs.push(run)
    return runs
      .filter((x) => x.length > 1)
      .map((x) => toD(x))
      .join('')
  }
  /** A filled patch, cut where the ball turns away. The cut follows the rim. */
  const area = (loop) => {
    const pts = loop.map(rotate)
    const out = []
    pts.forEach((p, i) => {
      const next = pts[(i + 1) % pts.length]
      if (p[2] >= 0) out.push({ xy: flat(p) })
      if (p[2] >= 0 !== next[2] >= 0) out.push({ xy: flat(rim(p, next)), rim: true })
    })
    if (out.length < 3) return ''
    let d = `M${f(out[0].xy[0])} ${f(out[0].xy[1])}`
    for (let i = 1; i <= out.length; i++) {
      const p = out[i - 1],
        q = out[i % out.length]
      if (p.rim && q.rim) {
        const way = (p.xy[0] - cx) * (q.xy[1] - cy) - (p.xy[1] - cy) * (q.xy[0] - cx)
        d += `A${f(r)} ${f(r)} 0 0 ${way > 0 ? 1 : 0} ${f(q.xy[0])} ${f(q.xy[1])}`
      } else if (i < out.length) d += `L${f(q.xy[0])} ${f(q.xy[1])}`
    }
    return d + 'Z'
  }
  /** Small round marks on the facing side, such as dimples. */
  const dots = (points, size) =>
    points
      .map(rotate)
      .filter((p) => p[2] > 0.25)
      .map((p) => ring(flat(p)[0], flat(p)[1], size * (0.55 + 0.45 * p[2])))
      .join('')
  /** Short ticks across a line, such as stitches. */
  const ticks = (points, every, half) => {
    let d = ''
    for (let i = every; i < points.length - 1; i += every) {
      const p = points[i]
      const side = norm(cross(p, norm(sub(points[i + 1], points[i - 1]))))
      const ends = [norm(add(p, mul(side, half))), norm(add(p, mul(side, -half)))].map(rotate)
      if (ends.every((e) => e[2] > 0.06)) d += toD(ends.map(flat))
    }
    return d
  }
  /** Round holes of angular radius `deg` on the facing side, foreshortened toward the rim. */
  const holes = (points, deg) => {
    const a = (deg * Math.PI) / 180
    return points
      .map(rotate)
      .filter((p) => p[2] > Math.sin(a) + 0.06)
      .map((p) => {
        const [x, y] = flat(mul(p, Math.cos(a)))
        const long = r * Math.sin(a)
        const across = Math.hypot(p[0], p[1]) || 1
        const [dx, dy] = [(-p[1] / across) * long, (-p[0] / across) * long]
        const radii = `${f(long)} ${f(long * p[2])} ${f((Math.atan2(dy, dx) * 180) / Math.PI)}`
        const [from, to] = [`${f(x - dx)} ${f(y - dy)}`, `${f(x + dx)} ${f(y + dy)}`]
        return `M${from}A${radii} 1 0 ${to}A${radii} 1 0 ${from}Z`
      })
      .join('')
  }
  return { outline: ring(cx, cy, r), line, area, dots, holes, ticks }
}

/** A circle on the ball: where the plane `normal · p = offset` cuts it. */
function slice(normal, offset = 0, n = 96) {
  const axis = norm(normal)
  const u = norm(cross(axis, Math.abs(axis[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]))
  const w = cross(axis, u)
  const k = Math.sqrt(1 - offset * offset)
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = (i / n) * Math.PI * 2
    return add(mul(axis, offset), add(mul(u, k * Math.cos(t)), mul(w, k * Math.sin(t))))
  })
}

/** The one seam that runs all the way round a baseball or a tennis ball. */
function stitchedSeam(n = 240) {
  const A = 0.44
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = (i / n) * Math.PI * 4
    const a = Math.PI / 2 - (Math.PI / 2 - A) * Math.cos(t)
    const b = t / 2 + A * Math.sin(2 * t)
    return [Math.sin(a) * Math.cos(b), Math.sin(a) * Math.sin(b), Math.cos(a)]
  })
}

// ── soccer: the real 32 panels ─────────────────────────────────────────────
const PHI = (1 + Math.sqrt(5)) / 2
const ICO = []
for (const a of [-1, 1]) for (const b of [-PHI, PHI]) ICO.push([0, a, b], [a, b, 0], [b, 0, a])
const SOCCER_SEAMS = []
const SOCCER_PATCHES = []
for (let i = 0; i < 12; i++) {
  const friends = []
  for (let j = 0; j < 12; j++) {
    const d = sub(ICO[i], ICO[j])
    if (i !== j && Math.abs(dot(d, d) - 4) < 0.01) friends.push(j)
  }
  const axis = norm(ICO[i])
  const u = norm(cross(axis, Math.abs(axis[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]))
  const w = cross(axis, u)
  const corners = friends
    .map((j) => mix(ICO[i], ICO[j], 1 / 3))
    .map((q) => ({ q, angle: Math.atan2(dot(sub(q, ICO[i]), w), dot(sub(q, ICO[i]), u)) }))
    .sort((p, q) => p.angle - q.angle)
    .map((c) => c.q)
  const loop = []
  corners.forEach((q, k) => {
    const edge = arc(q, corners[(k + 1) % 5])
    SOCCER_SEAMS.push(edge)
    loop.push(...edge.slice(0, -1))
  })
  SOCCER_PATCHES.push(loop)
  for (const j of friends)
    if (j > i) SOCCER_SEAMS.push(arc(mix(ICO[i], ICO[j], 1 / 3), mix(ICO[i], ICO[j], 2 / 3)))
}

// ── oval balls ─────────────────────────────────────────────────────────────
function oval({ tip, full, lift, laces = 0, laceLen = 0, stripe = 0, tilt, secondLift }) {
  const L = 42
  const place = spinner(tilt)
  const at = ([x, y]) => place([50 + x, 50 + y])
  const edge = (t, side) => {
    const m = 1 - t
    return [
      -L * m * m * m - 3 * L * tip * m * m * t + 3 * L * tip * m * t * t + L * t * t * t,
      side * full * 4 * m * t,
    ]
  }
  const top = Array.from({ length: 41 }, (_, i) => edge(i / 40, -1))
  const bottom = Array.from({ length: 41 }, (_, i) => edge(1 - i / 40, 1))
  const edgeAt = (x) =>
    Math.abs(top.reduce((best, p) => (Math.abs(p[0] - x) < Math.abs(best[0] - x) ? p : best))[1])
  const longSeam = (bow) => (t) => {
    const m = 1 - t
    return [m * m * (-L + 3) + t * t * (L - 3), 2 * m * t * -2 * bow]
  }
  const seamAt = longSeam(lift)
  const layers = [body(toD([...top, ...bottom.slice(1, -1)].map(at), true))]
  if (stripe) {
    layers.push(
      seam(
        [-1, 1]
          .map((side) => {
            const x = side * stripe * L,
              y = edgeAt(x)
            return toD(
              curve(
                [
                  [x, -y],
                  [x - side * 4, 0],
                  [x, y],
                ],
                12
              ).map(at)
            )
          })
          .join('')
      )
    )
  }
  layers.push(seam(toD(Array.from({ length: 31 }, (_, i) => seamAt(i / 30)).map(at))))
  if (secondLift !== undefined)
    layers.push(
      seam(toD(Array.from({ length: 31 }, (_, i) => longSeam(secondLift)(i / 30)).map(at)))
    )
  if (laces) {
    layers.push(
      seam(
        Array.from({ length: laces }, (_, i) => {
          const t = 0.5 + (i - (laces - 1) / 2) * 0.068
          const p = seamAt(t),
            q = seamAt(t + 0.01)
          const dx = q[0] - p[0],
            dy = q[1] - p[1],
            d = Math.hypot(dx, dy) || 1,
            h = laceLen / 2
          return toD(
            [
              [p[0] + (dy / d) * h, p[1] - (dx / d) * h],
              [p[0] - (dy / d) * h, p[1] + (dx / d) * h],
            ].map(at)
          )
        }).join('')
      )
    )
  }
  return layers
}

// ── the marks ──────────────────────────────────────────────────────────────
function basketball() {
  // The two side seams sit on circles that lean toward the viewer, so each
  // one bows in toward the middle the way it does on the ball.
  const b = ball({ tip: -10, turn: -14, spin: 10 })
  const sides = [slice([0.9, 0, 0.44], 0.5), slice([-0.9, 0, 0.44], 0.5)]
  return [
    body(b.outline),
    seam([slice([1, 0, 0]), slice([0, 1, 0]), ...sides].map(b.line).join('')),
  ]
}

function soccer() {
  const b = ball({ tip: -19, turn: -29, spin: 15 })
  return [
    body(b.outline),
    patch(SOCCER_PATCHES.map(b.area).join('')),
    seam(SOCCER_SEAMS.map(b.line).join(''), { fine: true }),
  ]
}

function stitched(turns, stitches) {
  const b = ball(turns)
  const line = stitchedSeam()
  const layers = [body(b.outline), seam(b.line(line))]
  if (stitches) layers.push(seam(b.ticks(line, stitches, 0.085), { fine: true }))
  return layers
}

function volleyball() {
  const b = ball({ tip: 28, turn: -38, spin: 6 })
  const lines = []
  const span = Array.from({ length: 25 }, (_, i) => -1 + i / 12)
  for (let i = 0; i < 3; i++) {
    const j = (i + 1) % 3,
      k = (i + 2) % 3
    for (const s of [-1, 1]) {
      for (const side of [-1, -1 / 3, 1 / 3, 1]) {
        if (Math.abs(side) === 1 && s === -1) continue // each cube edge once
        lines.push(
          span.map((t) => {
            const p = [0, 0, 0]
            p[i] = s
            p[j] = t
            p[k] = side
            return norm(p)
          })
        )
      }
    }
    // The four edges that run along axis i.
    for (const u of [-1, 1])
      for (const v of [-1, 1])
        lines.push(
          span.map((t) => {
            const p = [0, 0, 0]
            p[i] = t
            p[j] = u
            p[k] = v
            return norm(p)
          })
        )
  }
  return [body(b.outline), seam(lines.map(b.line).join(''))]
}

function cricket() {
  const b = ball({ tip: -24, turn: 30, spin: -20 })
  return [
    body(b.outline),
    seam(b.line(slice([1, 0, 0]))),
    seam([0.13, -0.13].map((o) => b.line(slice([1, 0, 0], o))).join(''), {
      fine: true,
      dash: [1.2, 2.2],
    }),
  ]
}

function golf() {
  const b = ball({ tip: -12, turn: 18, cx: 50, cy: 38, r: 27 })
  const dimples = Array.from({ length: 64 }, (_, i) => {
    const y = 1 - (2 * (i + 0.5)) / 64,
      k = Math.sqrt(1 - y * y),
      t = i * Math.PI * (3 - Math.sqrt(5))
    return [k * Math.cos(t), y, k * Math.sin(t)]
  })
  return [ink('M41 68H59L52.5 75V93H47.5V75Z'), body(b.outline), patch(b.dots(dimples, 1.5))]
}

/** A perforated ball: rings of round holes about one axis, as they are moulded. */
function pickleball() {
  const b = ball({ tip: 24, turn: 12, spin: -18 })
  const rings = [
    [0, 1],
    [38, 6],
    [74, 10],
    [110, 10],
  ]
  const centres = rings.flatMap(([from, count], k) =>
    Array.from({ length: count }, (_, i) => {
      const a = (from * Math.PI) / 180
      const t = ((i + (k % 2) / 2) / count) * Math.PI * 2
      return [Math.sin(a) * Math.cos(t), Math.sin(a) * Math.sin(t), Math.cos(a)]
    })
  )
  return [body(b.outline), patch(b.holes(centres, 9.5))]
}

function lacrosse() {
  const at = (p) => spinner(36, 44, 46)([44 + p[0], 46 + p[1]])
  const head = [
    ...curve([
      [-15, -30],
      [0, -40],
      [15, -30],
    ]),
    ...curve([
      [15, -30],
      [22, -6],
      [5, 14],
    ]),
    [4, 22],
    [-4, 22],
    ...curve([
      [-5, 14],
      [-22, -6],
      [-15, -30],
    ]),
  ]
  const net = [
    [
      [-13, -26],
      [7, 8],
    ],
    [
      [-4, -34],
      [14, -8],
    ],
    [
      [6, -35],
      [17, -20],
    ],
    [
      [13, -26],
      [-7, 8],
    ],
    [
      [4, -34],
      [-14, -8],
    ],
    [
      [-6, -35],
      [-17, -20],
    ],
  ]
  return [
    body(toD(head.map(at), true)),
    seam(net.map((l) => toD(l.map(at))).join(''), { fine: true }),
    body(
      toD(
        [
          [-3, 22],
          [3, 22],
          [3, 52],
          [-3, 52],
        ].map(at),
        true
      )
    ),
    body(ring(82, 26, 5.5)),
  ]
}

function fieldHockey() {
  const stick = [
    [68, 8],
    [76, 11],
    ...curve([
      [48, 74],
      [43, 90],
      [29, 88],
    ]),
    ...curve([
      [29, 88],
      [15, 85],
      [18, 70],
    ]),
    [25, 69],
    ...curve([
      [25, 69],
      [25, 80],
      [32, 80],
    ]),
    ...curve([
      [32, 80],
      [38, 79],
      [40, 71],
    ]),
  ]
  return [body(toD(stick, true)), seam('M62 22L70 25M59 28L67 31'), body(ring(72, 80, 7))]
}

function iceHockey() {
  const turn = spinner(-10)
  const side = [...ellipse(50, 42, 36, 13, 180, 360, 24), ...ellipse(50, 60, 36, 13, 0, 180, 24)]
  return [
    body(toD(side.map(turn), true)),
    seam(toD(ellipse(50, 42, 36, 13, 0, 180, 24).map(turn))),
    seam(
      [26, 38, 50, 62, 74]
        .map((x) => {
          const y = 42 + 13 * Math.sqrt(1 - ((x - 50) / 36) ** 2)
          return toD(
            [
              [x, y + 5],
              [x, y + 13],
            ].map(turn)
          )
        })
        .join(''),
      { fine: true }
    ),
  ]
}

function badminton() {
  const turn = spinner(24)
  const skirt = [
    [39, 60],
    [23, 20],
    ...curve([
      [23, 20],
      [50, 8],
      [77, 20],
    ]),
    [61, 60],
  ]
  const cork = [[39, 60], [61, 60], ...ellipse(50, 66, 11, 13, 0, 180, 16)]
  return [
    body(toD(skirt.map(turn), true)),
    body(toD(cork.map(turn), true)),
    seam(
      [
        [
          [44.5, 60],
          [36, 15.5],
        ],
        [
          [50, 60],
          [50, 14],
        ],
        [
          [55.5, 60],
          [64, 15.5],
        ],
      ]
        .map((l) => toD(l.map(turn)))
        .join(''),
      { fine: true }
    ),
    seam(
      toD(
        curve([
          [33.5, 46],
          [50, 51],
          [66.5, 46],
        ]).map(turn)
      )
    ),
  ]
}

function ultimate() {
  const turn = spinner(-16)
  return [
    ink(toD([[12, 50], ...ellipse(50, 56, 38, 14, 180, 0, 24), [88, 50]].map(turn))),
    body(toD(ellipse(50, 50, 38, 14).map(turn), true)),
    seam(toD(ellipse(50, 49, 29, 9.5).map(turn), true)),
    seam(toD(ellipse(50, 48.5, 10, 3.2).map(turn), true), { fine: true }),
  ]
}

function swimming() {
  const turn = spinner(-8)
  const lens = (cx) => toD(ellipse(cx, 50, 17, 13).map(turn), true)
  return [
    ink(
      toD(
        curve([
          [45, 47],
          [50, 43],
          [55, 47],
        ]).map(turn)
      ) +
        toD(
          [
            [12, 46],
            [3, 40],
          ].map(turn)
        ) +
        toD(
          [
            [88, 46],
            [97, 40],
          ].map(turn)
        )
    ),
    body(lens(29)),
    body(lens(71)),
    seam(
      toD(
        curve([
          [20, 47],
          [23, 41],
          [31, 41],
        ]).map(turn)
      ) +
        toD(
          curve([
            [62, 47],
            [65, 41],
            [73, 41],
          ]).map(turn)
        ),
      { fine: true }
    ),
  ]
}

function diving() {
  // A springboard over water. The board dips at the free end.
  const board = [
    [8, 30],
    ...curve([
      [8, 30],
      [50, 30],
      [84, 36],
    ]),
    [84, 41],
    ...curve([
      [84, 41],
      [50, 36],
      [8, 36],
    ]),
  ]
  return [
    ink('M20 36V66M32 36V66M14 66H38'),
    body(toD(board, true)),
    ink('M6 82Q16 75 26 82T46 82T66 82T86 82T94 80M22 92Q32 85 42 92T62 92T78 92'),
    body(ring(84, 58, 3)),
  ]
}

function shoe(lugs) {
  const turn = spinner(lugs ? -6 : -3)
  const upper = [
    [10, 66],
    [12, 44],
    ...curve([
      [12, 44],
      [14, 37],
      [21, 38],
    ]),
    [30, 41],
    ...curve([
      [30, 41],
      [36, 51],
      [46, 48],
    ]),
    [58, 39],
    ...curve([
      [58, 39],
      [65, 44],
      [70, 52],
    ]),
    ...curve([
      [70, 52],
      [86, 54],
      [90, 63],
    ]),
    ...curve([
      [90, 63],
      [92, 70],
      [88, 70],
    ]),
    [13, 70],
    ...curve(
      [
        [13, 70],
        [10, 70],
        [10, 66],
      ],
      4
    ),
  ]
  const layers = [
    body(toD(upper.map(turn), true)),
    seam(
      toD(
        curve([
          [10.5, 62],
          [50, 66],
          [90, 63],
        ]).map(turn)
      )
    ),
    seam(
      toD(
        curve([
          [22, 57],
          [40, 60],
          [53, 49],
        ]).map(turn)
      )
    ),
    seam(
      [
        [
          [48, 47],
          [54, 53],
        ],
        [
          [53, 43.5],
          [59, 49.5],
        ],
        [
          [58, 40],
          [64, 46],
        ],
      ]
        .map((l) => toD(l.map(turn)))
        .join(''),
      { fine: true }
    ),
  ]
  if (lugs)
    layers.unshift(
      ink(
        [18, 30, 42, 54, 66, 78]
          .map((x) =>
            toD(
              [
                [x, 70],
                [x - 2, 76],
              ].map(turn)
            )
          )
          .join('')
      )
    )
  return layers
}

/**
 * Track is the stadium oval Azhar approved (Figma `Icon/Sport/Track`,
 * 28-unit art scaled to this grid), drawn in one colour like every other
 * mark: the track is the body, the infield is a hole in it, and the lane line
 * and the finish line are seams.
 */
function trackOval() {
  const k = 100 / 28
  const stadium = (x0, y0, x1, y1, r) =>
    `M${f((x0 + r) * k)} ${f(y0 * k)}H${f((x1 - r) * k)}A${f(r * k)} ${f(r * k)} 0 0 1 ${f((x1 - r) * k)} ${f(y1 * k)}H${f((x0 + r) * k)}A${f(r * k)} ${f(r * k)} 0 0 1 ${f((x0 + r) * k)} ${f(y0 * k)}Z`
  return [
    body(stadium(1.4, 4.8, 26.6, 23.2, 9.2) + stadium(6.8, 10.2, 21.2, 17.8, 3.8), true),
    seam(stadium(4.1, 7.5, 23.9, 20.5, 6.5)),
    seam(
      `M${f(17.6 * k)} ${f(5.2 * k)}V${f(10.2 * k)}M${f(17.6 * k)} ${f(17.8 * k)}V${f(22.8 * k)}`
    ),
  ]
}

function gymnastics() {
  const rings = (cx) => ring(cx, 68, 15) + ring(cx, 68, 10.5)
  return [ink('M33 53V10M67 53V10M22 10H78'), body(rings(33), true), body(rings(67), true)]
}

function cheerleading() {
  const puffs = 11
  let d = ''
  for (let i = 0; i < puffs; i++) {
    const a = (i / puffs) * Math.PI * 2,
      b = ((i + 1) / puffs) * Math.PI * 2
    const p = [50 + 30 * Math.cos(a), 48 + 30 * Math.sin(a)],
      q = [50 + 30 * Math.cos(b), 48 + 30 * Math.sin(b)]
    d += `${i ? '' : `M${f(p[0])} ${f(p[1])}`}A9.5 9.5 0 0 1 ${f(q[0])} ${f(q[1])}`
  }
  const strands = Array.from({ length: 9 }, (_, i) => {
    const a = ((i + 0.4) / 9) * Math.PI * 2,
      bend = a + 0.35
    return toD(
      curve(
        [
          [50 + 7 * Math.cos(a), 48 + 7 * Math.sin(a)],
          [50 + 16 * Math.cos(bend), 48 + 16 * Math.sin(bend)],
          [50 + 25 * Math.cos(a), 48 + 25 * Math.sin(a)],
        ],
        8
      )
    )
  }).join('')
  return [body(d + 'Z'), seam(strands, { fine: true })]
}

function wrestling() {
  return [
    ink('M27 44.6A24 24 0 0 1 73 44.6M32 47A19.5 19.5 0 0 1 68 47M31 70Q50 84 69 70'),
    body(ring(26, 58, 14)),
    body(ring(74, 58, 14)),
    seam(ring(26, 58, 6.5) + ring(74, 58, 6.5), { fine: true }),
  ]
}

function martialArts() {
  const turn = spinner(-7)
  const box = (x0, y0, x1, y1) =>
    toD(
      [
        [x0, y0],
        [x1, y0],
        [x1, y1],
        [x0, y1],
      ].map(turn),
      true
    )
  return [
    body(box(7, 40, 93, 53)),
    seam(
      toD(
        [
          [10, 46.5],
          [39, 46.5],
        ].map(turn)
      ) +
        toD(
          [
            [61, 46.5],
            [90, 46.5],
          ].map(turn)
        ),
      { fine: true, dash: [2.2, 2] }
    ),
    body(
      toD(
        [
          [44, 55],
          [52, 56],
          [35, 88],
          [25, 83],
        ].map(turn),
        true
      )
    ),
    body(
      toD(
        [
          [48, 56],
          [56, 55],
          [75, 83],
          [65, 88],
        ].map(turn),
        true
      )
    ),
    patch(
      toD(
        [
          [29.5, 75],
          [39, 80],
          [35, 88],
          [25, 83],
        ].map(turn),
        true
      )
    ),
    body(box(41, 37, 59, 56)),
  ]
}

function weightlifting() {
  const turn = spinner(-12)
  const plate = (x0, x1, half) =>
    toD(
      [
        [x0, 50 - half],
        [x1, 50 - half],
        [x1, 50 + half],
        [x0, 50 + half],
      ].map(turn),
      true
    )
  return [
    ink(
      toD(
        [
          [4, 50],
          [96, 50],
        ].map(turn)
      )
    ),
    body(plate(18, 25, 25)),
    body(plate(27, 32, 18)),
    body(plate(75, 82, 25)),
    body(plate(68, 73, 18)),
  ]
}

function generalFitness() {
  const bell = [
    ...curve([
      [31, 52],
      [22, 64],
      [28, 78],
    ]),
    ...curve([
      [28, 78],
      [32, 88],
      [42, 88],
    ]),
    [58, 88],
    ...curve([
      [58, 88],
      [68, 88],
      [72, 78],
    ]),
    ...curve([
      [72, 78],
      [78, 64],
      [69, 52],
    ]),
    ...curve([
      [69, 52],
      [60, 45],
      [50, 45],
    ]),
    ...curve([
      [50, 45],
      [40, 45],
      [31, 52],
    ]),
  ]
  const handle = [
    ...curve(
      [
        [32, 52],
        [22, 12],
        [78, 12],
        [68, 52],
      ],
      24
    ),
    [60, 50],
    ...curve(
      [
        [60, 50],
        [66, 24],
        [34, 24],
        [40, 50],
      ],
      24
    ),
  ]
  return [
    body(toD(handle, true)),
    body(toD(bell, true)),
    seam(
      toD(
        curve([
          [34, 72],
          [32, 60],
          [41, 54],
        ])
      )
    ),
  ]
}

export const MARKS = {
  basketball: basketball(),
  soccer: soccer(),
  'track-sprints-jumps': trackOval(),
  football: oval({
    tip: 0.5,
    full: 21.5,
    lift: 2,
    laces: 4,
    laceLen: 10.5,
    stripe: 0.72,
    tilt: -35,
  }),
  baseball: stitched({ tip: 32, turn: 10, spin: 14 }, 7),
  softball: stitched({ tip: 8, turn: 84, spin: -14 }, 9),
  volleyball: volleyball(),
  tennis: stitched({ tip: 30, turn: 90, spin: 20 }, 0),
  badminton: badminton(),
  pickleball: pickleball(),
  lacrosse: lacrosse(),
  'field-hockey': fieldHockey(),
  rugby: oval({ tip: 0.74, full: 25, lift: 7, secondLift: -4, tilt: -30 }),
  'ultimate-frisbee': ultimate(),
  cricket: cricket(),
  'ice-hockey': iceHockey(),
  swimming: swimming(),
  diving: diving(),
  'track-distance': shoe(false),
  'cross-country': shoe(true),
  golf: golf(),
  wrestling: wrestling(),
  'martial-arts': martialArts(),
  gymnastics: gymnastics(),
  cheerleading: cheerleading(),
  weightlifting: weightlifting(),
  'general-fitness': generalFitness(),
}

/** A plain ball: nothing on it but a short shine line. */
function plainBall() {
  const b = ball({ tip: 0, turn: 0 })
  return [body(b.outline), seam(b.line(slice([-0.52, 0.6, 0.6], 0.9)))]
}

function golfBall() {
  const b = ball({ tip: -12, turn: 18 })
  const dimples = Array.from({ length: 64 }, (_, i) => {
    const y = 1 - (2 * (i + 0.5)) / 64,
      k = Math.sqrt(1 - y * y),
      t = i * Math.PI * (3 - Math.sqrt(5))
    return [k * Math.cos(t), y, k * Math.sin(t)]
  })
  return [body(b.outline), patch(b.dots(dimples, 2.1))]
}

/**
 * What sits on a board beside the athlete: the ball, puck, disc or shuttle
 * alone. A mark that shows a stick or a tee has a plainer drawing here.
 */
export const BALLS = {
  basketball: MARKS.basketball,
  soccer: MARKS.soccer,
  football: MARKS.football,
  baseball: MARKS.baseball,
  softball: MARKS.softball,
  volleyball: MARKS.volleyball,
  tennis: MARKS.tennis,
  badminton: MARKS.badminton,
  pickleball: MARKS.pickleball,
  lacrosse: plainBall(),
  'field-hockey': golfBall(),
  rugby: MARKS.rugby,
  'ultimate-frisbee': MARKS['ultimate-frisbee'],
  cricket: MARKS.cricket,
  'ice-hockey': MARKS['ice-hockey'],
  golf: golfBall(),
}

/**
 * The longest single stroke in a path, for drawing it on. A little over is
 * fine: a dash that is too long only finishes early, one too short leaves a gap.
 */
export function strokeLength(d) {
  let longest = 0
  let total = 0
  let at = [0, 0]
  let start = at
  let control = at
  const to = (point, length = Math.hypot(point[0] - at[0], point[1] - at[1])) => {
    total += length
    longest = Math.max(longest, total)
    at = point
  }
  for (const [, command, rest] of d.matchAll(/([A-Z])([^A-Z]*)/g)) {
    const n = (rest.match(/-?[\d.]+/g) ?? []).map(Number)
    if (command === 'M') {
      at = start = n
      total = 0
    } else if (command === 'L') to(n)
    else if (command === 'H') to([n[0], at[1]])
    else if (command === 'V') to([at[0], n[0]])
    else if (command === 'Z') to(start)
    else if (command === 'Q' || command === 'T') {
      // No curve is longer than the way round by its control point.
      const next =
        command === 'Q' ? n.slice(0, 2) : [2 * at[0] - control[0], 2 * at[1] - control[1]]
      const end = n.slice(-2)
      const by = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])
      to(end, by(at, next) + by(next, end))
      control = next
    } else if (command === 'A') {
      const r = Math.max(n[0], n[1])
      const end = n.slice(-2)
      const chord = Math.hypot(end[0] - at[0], end[1] - at[1])
      const angle = 2 * Math.asin(Math.min(1, chord / (2 * r)))
      to(end, r * (n[3] ? 2 * Math.PI - angle : angle))
    } else throw new Error(`No length for ${command} in ${d}`)
  }
  return Math.ceil(longest * 1.02)
}

/** A patch has no stroke, and a dashed seam can't be drawn on. */
const withLength = (l) => (l.kind === 'patch' || l.dash ? l : { ...l, len: strokeLength(l.d) })

export function source() {
  const table = (marks, drawn = (l) => l) =>
    Object.entries(marks)
      .map(([slug, layers]) => {
        const rows = layers
          .filter((l) => l.d)
          .map((l) => `    ${JSON.stringify(drawn(l))},`)
          .join('\n')
        return `  ${JSON.stringify(slug)}: [\n${rows}\n  ],`
      })
      .join('\n')
  const entries = table(MARKS, withLength)
  return `// Generated by scripts/sport-marks/build.mjs. Do not edit by hand.
// Change the drawing there, then run: node scripts/sport-marks/build.mjs
import type { SportSlug } from './sportTokens'

/**
 * One layer of a sport mark, on a 100-unit grid.
 * - \`body\`: the shape. It takes the outline and, on a filled mark, the fill.
 * - \`ink\`: an outline with no fill, such as a strap or a bar.
 * - \`seam\`: a line on the body. \`fine\` is the thinner line.
 * - \`patch\`: a filled detail on the body, such as a soccer panel.
 */
export type SportMarkLayer = {
  kind: 'body' | 'ink' | 'seam' | 'patch'
  d: string
  evenOdd?: boolean
  fine?: boolean
  dash?: readonly [number, number]
  /** At least the length of its longest stroke, for drawing it on. */
  len?: number
}

/** The grid every mark is drawn on. */
export const SPORT_MARK_GRID = 100

export const SPORT_MARKS: Readonly<Record<SportSlug, readonly SportMarkLayer[]>> = {
${entries}
}

/** The radius of a round ball on the grid. A board scales a ball by this. */
export const SPORT_BALL_RADIUS = 38

/**
 * The ball, puck, disc or shuttle alone, for the sports whose board carries
 * one. Same grid and layers as a mark.
 */
export const SPORT_BALLS: Readonly<Partial<Record<SportSlug, readonly SportMarkLayer[]>>> = {
${table(BALLS)}
}
`
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const next = source()
  if (process.argv.includes('--check')) {
    if (readFileSync(OUT, 'utf8') !== next) {
      console.error('lib/sportMarks.ts is out of date. Run: node scripts/sport-marks/build.mjs')
      process.exit(1)
    }
  } else {
    writeFileSync(OUT, next)
    console.log(`Wrote ${OUT}`)
  }
}
