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

function cricketBall() {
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

/**
 * A bat, because the ball alone was not known for cricket: a long flat blade
 * with a square toe, its shoulders, the splice running into it, and a thin
 * handle with a grip. The ball it plays is small beside it.
 */
function cricket() {
  const at = (p) => spinner(33, 45, 49)([45 + p[0], 49 + p[1]])
  const [grip, blade, top, toe] = [4, 10.8, -47, 46]
  const right = [
    ...curve(
      [
        [0, top],
        [grip, top],
        [grip, top + 4],
      ],
      6
    ),
    ...curve([
      [grip, -19],
      [grip + 0.5, -13],
      [blade, -9],
    ]),
    [blade + 0.5, toe - 5],
    ...curve(
      [
        [blade + 0.5, toe - 5],
        [blade, toe],
        [blade - 5, toe],
      ],
      6
    ),
  ]
  const left = right.map(([x, y]) => [-x, y]).reverse()
  const bands = [-40, -33, -26].map((y) => [
    [-grip, y + 1.5],
    [grip, y - 1.5],
  ])
  const splice = [
    [-3.4, -14],
    [0, 8],
    [3.4, -14],
  ]
  const b = ball({ tip: -24, turn: 30, spin: -20, cx: 80, cy: 78, r: 8.5 })
  return [
    body(toD([...right, ...left.slice(0, -1)].map(at), true)),
    seam(bands.map((l) => toD(l.map(at))).join('')),
    seam(toD(splice.map(at))),
    body(b.outline),
    seam(b.line(slice([1, 0, 0]))),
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

/** A lane rope on the water. `lib/laneRope.ts` moves these same lines. */
function swimming() {
  const water = (y, x0, x1) => {
    const pts = []
    for (let x = x0; x <= x1; x += 3) pts.push([x, y - 4 * Math.sin(((x - x0) / 16) * Math.PI)])
    return toD(pts)
  }
  const float = (x) => `M${x - 6} 37H${x + 6}V55H${x - 6}Z`
  return [
    ink('M3 46H95'),
    body([18, 38, 62, 82].map(float).join('')),
    ink(water(68, 4, 97)),
    ink(water(82, 12, 90)),
  ]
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

/** The rings, each on a strap of its own so it can swing alone. */
function gymnastics() {
  const hung = (cx) => [
    ink(`M${cx} 4V48`),
    body(ring(cx, 68, 19) + ring(cx, 68, 12), true),
    body(`M${cx - 5.5} 38H${cx + 5.5}V54H${cx - 5.5}Z`),
  ]
  return [...hung(28), ...hung(72)]
}

/** Two pom-poms, shaken. Azhar picked these outlines, so they are kept as drawn. */
function cheerleading() {
  return [
    body(
      'M47.3 28Q53.4 27.4 60.1 28.5L58.7 34.6Q52.1 36.8 47.3 36Q48.6 37.1 53.4 38.8L50.4 42.9Q44.2 43.2 43.6 43.1Q47.2 47.5 50.6 53L45 55.4Q38.9 51.7 37 47.7Q36.9 49.7 35.1 55.5L30.1 54.6Q29.2 49.6 29 48.7Q27.5 53.8 25.9 59.8L20.6 56.8Q19.5 49.4 21.5 45.8Q20.3 46.3 16.2 49.5L13.8 45.3Q16.1 40.2 16.1 39.8Q10.8 41.6 4 41.5L4 35.4Q9.8 32.4 14.2 32Q12.4 31.3 7.4 28.1L9.9 23.6Q15.2 24.1 16.1 24.2Q11.3 20.6 6.7 15.8L11.7 12.1Q18.4 14.4 21.5 18.2Q21.6 17.2 20.5 12.2L25.2 11.5Q28.7 15.5 29 15.3Q29.1 9 31.2 2.4L37.1 4.5Q38.4 11.4 37 16.3Q38.2 15.2 42.2 11.4L45.5 15.1Q43.8 20.2 43.6 20.9Q48.8 17.4 56.2 16.5L57.5 22.7Q52.1 26.3 47.3 28Z'
    ),
    seam(
      'M36 31.1Q41.8 31.2 49 31.9M34.4 35.8Q37.5 40.6 41.7 46.5M29.9 37Q27.7 42.3 25.7 49.2M26.1 33.4Q20.4 33.9 13.4 36M26.8 29.2Q22.6 25.2 17.3 20.4M31.1 26.9Q32.4 21.3 33.2 14.1M35.1 29Q40.3 26.5 47.3 24.4'
    ),
    body(
      'M84.9 61.8Q91.4 61.2 98.4 63L96.9 69.3Q90.1 71 84.9 70.2Q85.9 71.2 90.5 73.9L87.3 77.9Q81.4 77.4 81 77.5Q85.1 82.4 87.2 89.5L81.1 91.7Q76.4 86.8 74.2 82.2Q73.8 83.2 75.8 87.9L70.8 87.9Q66.3 83.1 65.9 83.2Q64.4 88.2 61.7 94.1L56.5 90.9Q56.2 83.8 58.1 80.3Q56.8 80.9 52.8 84.4L50.2 80.1Q52.5 74.5 52.6 74.1Q46.3 76.3 40.2 79.5L39.5 72.9Q45.2 66.5 50.6 66Q49.9 65.3 45.7 59.4L48.7 55.4Q52.6 58.3 52.6 57.9Q48.1 54.5 44.8 47.8L50.1 44.5Q55.3 48.3 58.1 51.7Q58.3 50.7 58.7 44.8L63.6 44.4Q65.6 49 65.9 48.8Q66.2 43.4 68.9 37L74.7 39.2Q75.2 45.7 74.2 49.8Q75.2 49 79.3 45.2L82.7 48.9Q80.9 54.1 81 54.5Q86.6 50.8 94.2 49.6L95.6 56Q90.1 60.1 84.9 61.8Z'
    ),
    seam(
      'M73.2 65.1Q79.1 65.2 86.6 66.3M71.5 69.9Q74.5 75.1 78 81.7M66.9 71.2Q64.7 76.6 61.9 83.6M63.1 68Q57.3 69.3 50.4 72.1M63.7 62.9Q59.7 58.6 54.8 52.9M68 60.7Q69.2 54.9 70.7 47.6M72.3 63Q77.8 60.6 84.8 58'
    ),
  ]
}

/** The mat from above: its circle and the starting ring. */
function wrestling() {
  return [body('M10 10H90V90H10Z'), seam(ring(50, 50, 30)), seam(ring(50, 50, 11))]
}

/** A wrapped fist, thrown side-on: the thumb folds over the fingers, and three bands run round the hand. */
function martialArts() {
  return [
    body(
      'M5 38Q5 35 8 34.8L16 34.3Q23 33.8 28.5 29L36 22.2Q41 17.8 48 16.8L64 14.2Q72.5 13 75.5 20.5H80.5Q88 20.5 88 28.3Q88 36 81.5 36H88Q95.5 36 95.5 43.7Q95.5 51.3 88 51.3H85.5Q92.5 51.3 92.5 58.8Q92.5 66 85.5 66H80Q86.5 66 86.5 73Q86.5 80 79.5 80H54Q41 80 32.5 74.5L29 72.2Q23 68.5 16 68.2L8 67.8Q5 67.6 5 65Z'
    ),
    // The thumb, then the fingers it folds over.
    seam(
      'M75.5 20.5Q77.8 26 77.6 34L77.3 44.5Q76.8 53.5 68.5 53.2Q60.8 52.8 60.8 45Q60.8 40 58.5 36'
    ),
    seam(
      'M81.5 36H77.5M58.5 36H54.5Q47 36 47 43.7Q47 51.3 54.5 51.3H63.2M88 51.3H74.7M85.5 66H55.5M54.5 51.3Q48 51.3 48 58.7Q48 66 55.5 66Q49.5 66 49.5 73Q49.5 77.5 52 80'
    ),
    seam('M42.5 18.2L36.1 76.5'),
    seam('M29.9 27.7L24.5 69.9'),
    seam('M17.5 34.1L12.5 68'),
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

/** A running shoe pushing off, heel up. */
function runningShoe() {
  return [
    body(
      'M14.8 43.1L15.5 41L16.3 39L17.2 37.2L18.2 35.6L19.3 34L20.4 32.4L21.5 30.8L22.5 29.1L23.3 27.2L24.1 25.2L24.6 23L24.9 20.4L25.5 19L26.1 17.9L26.9 17L27.7 16.4L28.6 16L29.5 15.9L30.3 16L31.1 16.4L31.9 17L32.5 17.8L32.9 18.8L33.2 20.1L33.6 22.1L34.4 24L35.4 25.7L36.6 27.2L38.1 28.5L39.7 29.5L41.4 30.3L43.3 30.7L45.2 30.8L47.2 30.6L49.3 30.1L51.3 29.1L56.4 24.4L57.2 24L57.9 23.8L58.7 23.7L59.5 23.8L60.3 24L61 24.3L61.7 24.7L62.3 25.3L62.8 26L63.2 26.7L63.5 27.6L63.6 28.6L63.9 31.6L64.4 34.5L65.2 37.3L66.2 40L67.4 42.5L68.8 45L70.4 47.4L72.1 49.7L74 51.9L76.1 54.1L78.3 56.2L80.6 58.3L82.3 59.8L83.8 61.3L85.1 62.8L86.1 64.2L86.9 65.6L87.6 67L88 68.3L88.2 69.7L88.2 71.1L88.1 72.4L87.7 73.9L87.1 75.3Z'
    ),
    body(
      'M13.5 41.5L87.5 74.5L88.2 75.1L88.6 75.7L88.9 76.4L89.1 77L89.1 77.7L88.9 78.4L88.6 79L88.2 79.6L87.6 80.2L87 80.7L86.2 81.2L85.3 81.6L83.4 82.4L81.4 82.9L79.3 83.3L77.2 83.4L75.1 83.3L72.9 83.1L70.6 82.6L68.3 82L66 81.2L63.6 80.2L61.2 79.1L58.8 77.8L55.8 76L52.9 74.4L50.3 72.9L47.8 71.6L45.4 70.5L43.2 69.5L41 68.6L38.8 67.9L36.6 67.2L34.4 66.7L32.2 66.3L29.9 65.9L27.6 65.4L25.4 64.8L23.2 64.1L21.1 63.3L19.1 62.5L17.2 61.7L15.4 60.7L13.7 59.8L12.1 58.7L10.7 57.7L9.5 56.5L8.4 55.4L7.8 54L7.5 52.6L7.3 51.1L7.3 49.6L7.6 48.1L8 46.7L8.5 45.4L9.2 44.3L10.1 43.2L11.1 42.4L12.3 41.9L13.5 41.5Z'
    ),
    seam(
      'M29.5 48.7L31.5 48.7L33.5 48.5L35.5 48.2L37.5 47.6L39.5 46.9L41.5 46.1L43.4 45L45.2 43.8L47 42.4L48.7 40.9L50.2 39.2L51.7 37.4M60.6 62.5L61.7 61.8L63 61.1L64.3 60.6L65.7 60.1L67.2 59.7L68.8 59.4L70.5 59.1L72.3 59L74.1 58.9L76.1 58.9L78.1 59L80.2 59.2'
    ),
    seam('M58.7 37.5L66.6 35.5M61.6 44.3L69.6 42.3M65.4 50.5L72.9 48.4'),
    seam(
      'M16.1 51.7L20.1 52.9L24 54.2L27.9 55.7L31.6 57.3L35.4 58.9L39.1 60.6L42.7 62.3L46.3 63.9L49.9 65.5L53.4 67L57 68.3L60.5 69.5L62.3 70.1L64 70.6L65.7 71.3L67.4 71.9L69.1 72.5L70.7 73.2L72.3 73.8L73.8 74.5L75.3 75.1L76.7 75.7L78.1 76.3L79.4 76.9'
    ),
  ]
}

/** A running shoe side-on with its laces, for the broken kit to undo. */
function lacedShoe() {
  const turn = spinner(-3)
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
  return [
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
}

/** A sprint shoe, spikes down. */
function spikedShoe() {
  return [
    body(
      'M11.5 58.4L11.1 56.1L11.1 54L11.2 51.9L11.5 49.9L11.8 48L12.2 46.1L12.5 44.1L12.7 42.1L12.8 40L12.6 37.8L12.2 35.5L11.5 33L11.4 31.5L11.5 30.1L11.8 29L12.4 28.1L13 27.4L13.8 26.9L14.7 26.7L15.6 26.7L16.5 26.9L17.4 27.4L18.2 28.2L19 29.3L20.3 31L21.8 32.5L23.4 33.6L25.2 34.5L27 35.1L29 35.4L30.9 35.3L32.8 35L34.7 34.3L36.5 33.3L38.2 31.9L39.7 30.2L42.5 23.6L43 23L43.6 22.4L44.3 22L45.1 21.8L45.9 21.6L46.7 21.6L47.5 21.8L48.3 22L49.1 22.4L49.8 23L50.4 23.7L50.9 24.6L52.4 27.3L54.1 29.7L56 32L58 34.1L60.2 36L62.6 37.7L65 39.3L67.7 40.7L70.4 42L73.2 43.2L76.1 44.3L79.1 45.2L81.4 46L83.4 46.7L85.2 47.6L86.7 48.4L88.1 49.4L89.2 50.4L90.2 51.5L91 52.7L91.6 54L92 55.3L92.2 56.8L92.3 58.4Z'
    ),
    body(
      'M9.6 57.5L92.3 57.5L93.2 57.8L93.9 58.1L94.4 58.6L94.8 59.2L95.1 59.8L95.2 60.5L95.2 61.2L95.1 62L94.8 62.7L94.4 63.5L93.9 64.3L93.2 65L91.8 66.5L90.1 67.9L88.3 69.1L86.4 70.1L84.4 70.9L82.2 71.6L79.9 72.1L77.5 72.4L75 72.6L72.4 72.7L69.7 72.7L66.9 72.5L63.3 72.1L60 71.7L56.9 71.5L54 71.3L51.4 71.2L48.8 71.2L46.4 71.3L44.1 71.5L41.8 71.8L39.5 72.3L37.3 72.8L35 73.4L32.6 73.9L30.3 74.2L28 74.5L25.7 74.7L23.5 74.7L21.3 74.7L19.3 74.6L17.3 74.4L15.4 74.1L13.6 73.7L12 73.1L10.5 72.5L9.4 71.5L8.5 70.3L7.7 69L7.1 67.6L6.7 66.1L6.5 64.6L6.5 63.2L6.7 61.8L7.1 60.5L7.7 59.3L8.5 58.3L9.6 57.5Z'
    ),
    seam(
      'M27.4 57.5L29.3 56.7L31.1 55.7L32.8 54.5L34.5 53.2L36.1 51.7L37.5 50.1L38.9 48.3L40.1 46.4L41.2 44.4L42.1 42.3L42.9 40L43.4 37.7M62.2 57.5L63 56.3L63.9 55.2L64.9 54.1L66 53.1L67.2 52.1L68.6 51.1L70 50.2L71.6 49.3L73.3 48.5L75.1 47.7L77.1 46.9L79.1 46.2'
    ),
    seam('M50 34.9L56.6 29.7M55.6 40.1L62.2 34.9M61.8 44.3L67.9 39.1'),
    seam(
      'M16.2 65.9L20.4 65.3L24.6 64.9L28.8 64.7L33 64.6L37.2 64.6L41.3 64.6L45.4 64.7L49.4 64.7L53.4 64.7L57.4 64.6L61.2 64.4L65 64L66.9 63.8L68.8 63.6L70.7 63.5L72.5 63.4L74.3 63.3L76.1 63.2L77.8 63.2L79.5 63.1L81.2 63.1L82.8 63.1L84.3 63.1L85.7 63.1'
    ),
    ink('M59.4 74.4L58.5 80M68.8 74.9L68.8 80.5M78.2 73.4L79.1 79.1'),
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
  running: runningShoe(),
  golf: golf(),
  wrestling: wrestling(),
  'martial-arts': martialArts(),
  gymnastics: gymnastics(),
  cheerleading: cheerleading(),
  weightlifting: weightlifting(),
  'general-fitness': generalFitness(),
}

/**
 * What travels between the positions of a sport whose own mark can't: the
 * track is an oval, so a sprint shoe runs for it.
 */
export const MOVERS = { 'track-sprints-jumps': spikedShoe() }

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
  cricket: cricketBall(),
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
  const rows = (layers, indent) =>
    layers
      .filter((l) => l.d)
      .map((l) => `${indent}${JSON.stringify(l)},`)
      .join('\n')
  const table = (marks, drawn = (l) => l) =>
    Object.entries(marks)
      .map(
        ([slug, layers]) => `  ${JSON.stringify(slug)}: [\n${rows(layers.map(drawn), '    ')}\n  ],`
      )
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

/** What travels between a sport's positions, where that isn't its mark. */
export const SPORT_MOVERS: Readonly<Partial<Record<SportSlug, readonly SportMarkLayer[]>>> = {
${table(MOVERS)}
}

/** Running's shoe flat on the ground, laces up, for the broken kit. */
export const LACED_SHOE: readonly SportMarkLayer[] = [
${rows(lacedShoe(), '  ')}
]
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
