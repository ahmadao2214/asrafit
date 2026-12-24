// The streak screen's picture: a burning ball, or the runner, that a finger can hold, wind up and
// throw. It comes from the streak design, where every number here was tuned by playing with it.
import runner from './runner.json'

/**
 * @param root the streak screen, which the thrown ball bounces around in
 * @param canvas where the picture rests
 * @param sports the demo's sports, for their balls
 * @param pictures the runner's two sheets for each board
 */
export function makeStreak(root, { canvas, sports, pictures }) {
  const REST = 6.2
  /* ── The app's own hand (lib/calendarInk.ts), drawing to canvas ── */
  function hand(seed) {
    let s = Math.imul(seed ^ 2654435769, 2654435761) >>> 0
    const next = () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0
      return s / 4294967296
    }
    next()
    next()
    return next
  }
  function curve(P, step = 2.5) {
    const out = []
    for (let i = 0; i < P.length - 1; i++) {
      const a = P[i - 1] ?? P[i],
        b = P[i],
        c = P[i + 1],
        d = P[i + 2] ?? c,
        n = Math.max(2, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / step))
      for (let k = 0; k < n; k++) {
        const t = k / n,
          f = (x) =>
            0.5 *
            (2 * b[x] +
              (c[x] - a[x]) * t +
              (2 * a[x] - 5 * b[x] + 4 * c[x] - d[x]) * t * t +
              (3 * b[x] - a[x] - 3 * c[x] + d[x]) * t * t * t)
        out.push([f(0), f(1)])
      }
    }
    out.push(P[P.length - 1])
    return out
  }
  /** One stroke. `to` 0..1 draws only its start; `taper` px at each end. */
  function ink(g, P, w, seed, color, { to = 1, alpha = 1, taper = 4, smooth = true } = {}) {
    if (to <= 0) return
    let L = smooth ? curve(P) : P.flatMap((p, i) => (i ? curve([P[i - 1], p]).slice(1) : [p]))
    if (to < 1) L = L.slice(0, Math.max(2, Math.ceil(L.length * to)))
    const chalk = !S.light,
      r = hand(seed),
      n = L.length,
      A = [],
      B = [],
      skip = [],
      s1 = r() * 6,
      s2 = r() * 6
    for (let i = 0; i < n; i++) {
      const p = L[Math.max(0, i - 1)],
        q = L[Math.min(n - 1, i + 1)],
        dx = q[0] - p[0],
        dy = q[1] - p[1],
        l = Math.hypot(dx, dy) || 1,
        nx = -dy / l,
        ny = dx / l
      let h =
        (w / 2) *
        (chalk
          ? 1 + 0.15 * Math.sin(i * 0.11 + s1) + 0.09 * Math.sin(i * 0.37 + s2)
          : 0.8 +
            0.36 * Math.abs(Math.sin(Math.atan2(dy, dx) - 0.55)) +
            0.05 * Math.sin(i * 0.09 + s1))
      h *= Math.min(1, 0.4 + i / taper) * Math.min(1, 0.4 + (n - 1 - i) / taper)
      const ro = (chalk ? 0.55 : 0.16) * Math.min(1, w / 3),
        [x, y] = L[i],
        o = h + (r() - 0.5) * ro,
        u = h + (r() - 0.5) * ro
      A.push([x + nx * o, y + ny * o])
      B.push([x - nx * u, y - ny * u])
      if (chalk && r() < 0.08 + 0.42 * Math.max(0, Math.sin(i * 0.13 + s2))) {
        const f = (r() < 0.5 ? -1 : 1) * h * (0.25 + 0.75 * r()),
          e = 1 + r() * 3.4
        skip.push([x + nx * f, y + ny * f, (dx / l) * e, (dy / l) * e])
      }
    }
    g.save()
    g.globalAlpha *= alpha
    g.fillStyle = color
    g.beginPath()
    A.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p)))
    for (let i = n - 1; i >= 0; i--) g.lineTo(...B[i])
    g.closePath()
    g.fill()
    if (skip.length) {
      g.strokeStyle = C.bg
      g.lineWidth = 0.65
      g.lineCap = 'round'
      g.beginPath()
      for (const [x, y, a, b] of skip) {
        g.moveTo(x, y)
        g.lineTo(x + a, y + b)
      }
      g.stroke()
    }
    g.restore()
  }
  const KIT = Object.fromEntries(
    Object.values(sports).map((s) => [
      s.slug,
      s.mark.map((l) => ({
        ...l,
        p: new Path2D(l.d),
      })),
    ])
  )
  const DARK = {
    words: '#ede7df',
    bg: '#110c08',
    marker: '#fb5d35',
    hot: ['#e74416', '#fb5d35', '#fca48d'],
    smoke: '#ede7df',
  }
  const LITE = {
    words: '#25211d',
    bg: '#fdf7f1',
    marker: '#a92f0d',
    hot: ['#a92f0d', '#e0491f', '#f59a78'],
    smoke: '#25211d',
  }
  let C = DARK
  const still = matchMedia('(prefers-reduced-motion:reduce)')
  const out = (t) => 1 - (1 - t) ** 3.2
  const io = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2)
  const cl = (t, a = 0, b = 1) => Math.max(a, Math.min(b, t))
  const mix = (a, b, k) => a + (b - a) * k
  const buzz = (n) => {
    try {
      navigator.vibrate?.(n)
    } catch {}
  }
  /* The same athlete, three workouts a week. n = workouts kept, old = the run before a drop. */

  const S = {
    sport: 'soccer',
    light: false,
  }
  let CUR = {
    n: 17,
  }
  const st = () => ({
    ...CUR,
  })
  function fit(cv) {
    const d = Math.min(3, devicePixelRatio || 1)
    const W = cv.clientWidth,
      H = cv.clientHeight
    if (cv.width !== Math.round(W * d) || cv.height !== Math.round(H * d)) {
      cv.width = Math.round(W * d)
      cv.height = Math.round(H * d)
    }
    const g = cv.getContext('2d')
    g.setTransform(d, 0, 0, d, 0, 0)
    return {
      g,
      W,
      H,
      d,
    }
  }
  let raf = 0
  /** Runs step(ms) until it returns true. A new run replaces the last. */
  function run(step, end) {
    cancelAnimationFrame(raf)
    const t0 = performance.now()
    const f = (now) => {
      if (step(now - t0)) end?.()
      else raf = requestAnimationFrame(f)
    }
    raf = requestAnimationFrame(f)
  }

  /** The athlete's own ball or kit, in the words colour. */
  function kit(g, sport, x, y, z, rot = 0, { a = 1, seam = C.bg, body = C.words } = {}) {
    g.save()
    g.globalAlpha *= a
    g.translate(x, y)
    g.rotate(rot)
    g.scale(z / 38, z / 38)
    g.translate(-50, -50)
    for (const p of KIT[sport]) {
      g.lineCap = 'round'
      g.setLineDash(p.dash || [])
      if (p.kind === 'body') {
        g.fillStyle = body
        g.fill(p.p, p.evenOdd ? 'evenodd' : 'nonzero')
      } else if (p.kind === 'patch') {
        g.fillStyle = seam
        g.fill(p.p, p.evenOdd ? 'evenodd' : 'nonzero')
      } else {
        g.strokeStyle = p.kind === 'ink' ? body : seam
        g.lineWidth = p.fine ? 2.4 : p.kind === 'ink' ? 4 : 3.4
        g.stroke(p.p)
      }
    }
    g.restore()
  }

  /* ══ Keep it up: every sport keeps something going ══ */
  const span = (f) =>
    Array.from(
      {
        length: 25,
      },
      (_, k) => f(k / 24)
    )

  /* ══ Fire, drawn by hand: chalk strokes redrawn ten times a second ══ */
  function flame(g, x, y, w, h, t, seed, { round = 0, a = 1, tongues = 0 } = {}) {
    const f = Math.floor(t * 11),
      K = tongues || cl(Math.round(w / 17), 2, 7)
    for (let L = 0; L < 3; L++) {
      const W = w * [1, 0.74, 0.45][L],
        Hh = h * [1, 0.7, 0.4][L],
        lay = [],
        M = K + (L === 1 ? 1 : 0)
      /* tongues: each rises, leans and falls on its own clock */
      for (let k = 0; k < M; k++) {
        const r = hand(seed + L * 97 + k * 13),
          sp = 2.2 + 2.4 * r(),
          ph = r() * 6.28,
          c = M === 1 ? 0 : mix(-0.72, 0.72, k / (M - 1)) + (r() - 0.5) * 0.14
        lay.push({
          c,
          wd: 1.5 / M + 0.1,
          ht:
            (1 - 0.62 * c * c) *
            (0.66 + 0.34 * Math.sin(t * sp + ph) * (0.5 + 0.5 * Math.sin(t * sp * 0.43 + ph * 2))),
          lean: Math.sin(t * sp * 0.8 + ph) * 0.5 - c * 0.35,
        })
      }
      const P = []
      const jr = hand(seed + f * 7 + L)
      const base = 0.3
      P.push([x - W, y - Hh * 0.02])
      for (const T of lay) {
        const tipx = x + W * (T.c + T.lean * 0.3),
          tipy = y - Hh * T.ht,
          l = x + W * (T.c - T.wd * 0.62),
          r2 = x + W * (T.c + T.wd * 0.62),
          vy = y - Hh * T.ht * base
        P.push([l, vy, 'v'], [tipx + (jr() - 0.5) * 3, tipy + (jr() - 0.5) * 5, 't'], [r2, vy, 'v'])
      }
      P.push([x + W, y - Hh * 0.02])
      g.save()
      g.globalAlpha *= a
      g.fillStyle = C.hot[L]
      g.beginPath()
      const depth = round ? round * 0.62 * [1, 0.8, 0.6][L] : 3
      g.moveTo(x - W * 0.8, y + depth * 0.4)
      g.quadraticCurveTo(
        x - W * 1.12,
        y - Hh * 0.08,
        lay[0] ? x + W * (lay[0].c - lay[0].wd * 0.5) : x,
        y - Hh * lay[0].ht * 0.34
      )
      lay.forEach((T, k) => {
        const tx = x + W * (T.c + T.lean * 0.32) + (jr() - 0.5) * 3,
          ty = y - Hh * T.ht,
          lx = x + W * (T.c - T.wd * 0.5),
          rx = x + W * (T.c + T.wd * 0.5),
          n = lay[k + 1],
          ry = y - Hh * (n ? Math.min(T.ht, n.ht) * 0.46 : T.ht * 0.34)
        g.bezierCurveTo(
          lx - W * 0.02,
          y - Hh * T.ht * 0.62,
          tx - W * T.lean * 0.22,
          y - Hh * T.ht * 0.74,
          tx,
          ty
        )
        g.bezierCurveTo(
          tx - W * T.lean * 0.1 + W * 0.03,
          y - Hh * T.ht * 0.72,
          rx + W * 0.05,
          y - Hh * T.ht * 0.66,
          rx,
          ry
        )
      })
      g.quadraticCurveTo(x + W * 1.12, y - Hh * 0.08, x + W * 0.8, y + depth * 0.4)
      g.quadraticCurveTo(x, y + depth * 1.5, x - W * 0.8, y + depth * 0.4)
      g.fill()
      /* chalk grain: a few dry strokes along each tongue */
      if (L < 2)
        for (const [k, T] of lay.entries())
          for (let j = 0; j < 3; j++) {
            const r = hand(seed + k * 31 + j * 7 + L * 3 + f * (j + 1)),
              q = T.c + (r() - 0.5) * T.wd * 0.7,
              y0 = y - Hh * T.ht * (0.12 + 0.2 * r()),
              y1 = y - Hh * T.ht * (0.6 + 0.3 * r()),
              tx = T.c + T.lean * 0.32
            ink(
              g,
              [
                [x + W * q, y0],
                [x + W * mix(q, tx, 0.4), (y0 + y1) / 2],
                [x + W * mix(q, tx, 0.8), y1],
              ],
              1.5 + r() * 1.6,
              seed + k * 9 + j + f,
              L ? C.hot[2] : C.hot[1],
              {
                alpha: 0.55,
                taper: 8,
              }
            )
          }
      g.restore()
    }
  }
  const sparks = (g, x, y, w, h, t, n, seed) => {
    for (let i = 0; i < n; i++) {
      const r = hand(seed + i * 19),
        T = 1.1 + 1.3 * r(),
        k = ((t + r() * T) % T) / T,
        sx = (r() - 0.5) * w * 1.5
      g.globalAlpha = (1 - k) * 0.95
      g.fillStyle = C.hot[i % 3]
      g.beginPath()
      g.arc(
        x + sx * (0.4 + k) + Math.sin(k * 9 + i) * 7,
        y - h * (0.35 + k * 1.05),
        1 + 1.5 * r() * (1 - k),
        0,
        7
      )
      g.fill()
    }
    g.globalAlpha = 1
  }
  const smoke = (g, x, y, h, t, a = 0.4) => {
    for (let j = 0; j < 2; j++)
      ink(
        g,
        Array.from(
          {
            length: 9,
          },
          (_, k) => [x + j * 7 + Math.sin(k * 0.85 - t * 2.2 + j) * (2 + k * 1.7), y - (k * h) / 8]
        ),
        3 - j,
        31 + j,
        C.smoke,
        {
          alpha: a * (j ? 0.6 : 1),
          taper: 26,
        }
      )
  }
  /** Ideas that stay alive on screen: redraw until told to stop. */

  /* ══ Fire follows the move ══ */

  /** The fire moves for two and a half seconds, dies down to its resting shape and stops. Nothing runs after that. */
  const settle = (self, f) =>
    run((ms) => {
      const k = still.matches ? 1 : cl(ms / 2400)
      f(REST - 2.4 * (1 - k) ** 2)
      return k >= 1
    })
  /** Fire along a path, tail to head. One filled shape per colour, so it costs three fills a frame. */
  function trail(g, P, w, len, t, seed, { from = 0, a = 1, gap = 0, keep = [] } = {}) {
    const D = [0]
    for (let i = 1; i < P.length; i++)
      D.push(D[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]))
    const total = D[D.length - 1]
    if (total < 8) return
    const at = (u) => {
      const d = u * total
      let i = 1
      while (i < D.length - 1 && D[i] < d) i++
      const f = (d - D[i - 1]) / (D[i] - D[i - 1] || 1)
      return [mix(P[i - 1][0], P[i][0], f), mix(P[i - 1][1], P[i][1], f)]
    }
    const f = Math.floor(t * 11)
    for (let L = 0; L < 3; L++) {
      const u0 = mix(from, 1, [0, 0.3, 0.58][L]),
        W = w * [1, 0.66, 0.34][L],
        Ln = len * [1, 0.68, 0.4][L],
        n = Math.max(4, Math.round(((1 - u0) * total) / 12)),
        jr = hand(seed + f * 7 + L)
      g.save()
      g.globalAlpha *= a
      g.fillStyle = C.hot[L]
      g.beginPath()
      const up = [],
        dn = [],
        st = []
      for (let i = 0; i <= n; i++) {
        const u = mix(u0, 1, i / n),
          k = i / n,
          p = at(u),
          q = at(Math.min(1, u + 0.03)),
          o = at(Math.max(0, u - 0.03)),
          dx = q[0] - o[0],
          dy = q[1] - o[1],
          l = Math.hypot(dx, dy) || 1,
          h =
            W *
            0.5 *
            (0.12 + 0.88 * Math.sin(Math.PI * 0.5 * Math.min(1, k * 1.25))) *
            (k > 0.86 ? Math.sqrt(Math.max(0.05, 1 - ((k - 0.86) / 0.14) ** 2)) : 1)
        st.push({
          p,
          tx: dx / l,
          ty: dy / l,
          h,
          k,
        })
        up.push([p[0] - (dy / l) * h, p[1] + (dx / l) * h])
        dn.push([p[0] + (dy / l) * h, p[1] - (dx / l) * h])
      }
      up.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p)))
      for (let i = n; i >= 0; i--) g.lineTo(...dn[i])
      g.closePath()
      /* licks peel off backwards and up, wound the same way as the band so they join it */
      st.forEach((s, i) => {
        const r = hand(seed + L * 97 + i * 13),
          ph = r() * 6.28,
          sp = 2.4 + 2.6 * r(),
          side = i % 2 ? 1 : -1,
          big = i % 3 === 1 ? 1.25 : 0.55,
          b = 0.7 + 0.3 * Math.sin(t * sp + ph),
          z =
            Ln *
            (0.3 + 0.7 * s.k) *
            (0.6 + 0.5 * r()) *
            b *
            big *
            Math.min(
              1,
              ...keep.map((c) =>
                cl((Math.hypot(s.p[0] - c[0], s.p[1] - c[1]) - c[2] * 0.55) / (c[2] * 1.3), 0.12, 1)
              )
            )
        if (gap && r() < gap) return
        let nx = -s.ty,
          ny = s.tx
        if (ny > 0) {
          nx = -nx
          ny = -ny
        }
        /* the upper side */
        const top = side > 0 || big > 1 ? 1 : -0.7
        nx *= top
        ny *= top
        const bx = s.p[0] + nx * s.h * 0.25,
          by = s.p[1] + ny * s.h * 0.25,
          v = [-s.tx * 0.9 + nx * 0.35, -s.ty * 0.9 + ny * 0.35 - 0.5],
          m = Math.hypot(...v) || 1,
          vx = v[0] / m,
          vy = v[1] / m,
          q = Math.max(2.6, Math.min(s.h * 1.05, z * 0.42)),
          cx = vy * q,
          cy = -vx * q
        const curl = Math.sin(t * sp * 0.7 + ph) * z * 0.16 - z * 0.1,
          ex = bx + vx * z + (jr() - 0.5) * 3,
          ey = by + vy * z - Math.abs(curl) + (jr() - 0.5) * 3
        g.moveTo(bx - cx, by - cy)
        g.bezierCurveTo(
          bx - cx * 1.15 + vx * z * 0.35,
          by - cy * 1.15 + vy * z * 0.35,
          bx - cx * 0.2 + vx * z * 0.7,
          by - cy * 0.2 + vy * z * 0.7,
          ex,
          ey
        )
        g.bezierCurveTo(
          bx + cx * 0.55 + vx * z * 0.6,
          by + cy * 0.55 + vy * z * 0.6,
          bx + cx * 1.2 + vx * z * 0.3,
          by + cy * 1.2 + vy * z * 0.3,
          bx + cx,
          by + cy
        )
        g.closePath()
      })
      g.fill('nonzero')
      if (L < 1)
        for (let j = 0; j < Math.round(n * 0.7); j++) {
          const r = hand(seed + j * 31 + f),
            u = mix(u0, 1, r()),
            p = at(u),
            q = at(Math.max(0, u - 0.12)),
            o = (r() - 0.5) * W * 0.7
          ink(
            g,
            [
              [p[0], p[1] + o],
              [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2 + o * 0.8],
              [q[0], q[1] + o * 0.5],
            ],
            1.1 + r() * 1.2,
            seed + j,
            C.hot[1],
            {
              alpha: 0.6,
              taper: 8,
            }
          )
        }
      g.restore()
    }
  }
  /** Growth on a log scale: 3 workouts is 0, 17 is about half, 90 is full. */

  const grown_ = (n) => (n < 3 ? 0 : Math.min(1, Math.log(n / 2.6) / Math.log(90 / 2.6)))
  const move = {
    name: 'Athletes',
    enter() {
      Object.assign(this, fit(canvas))
      const s = st()
      canvas.setAttribute(
        'aria-label',
        s.gone ? 'The fire is out' : s.n < 3 ? 'Not lit yet' : 'On fire'
      )
      settle(this, (t) => this.scene(s, t))
    },
    draw() {
      this.enter()
    },
    tap() {
      const s = st()
      buzz(12)
      if (s.gone) return
      this.play(
        {
          ...s,
        },
        () => this.enter()
      )
    },
    grow() {
      const s = st()
      this.play(
        {
          ...s,
          gone: false,
          risk: false,
        },
        () => this.enter()
      )
    },
  }

  /* ══ The kit thrown, fire streaming behind it ══ */
  const comet = {
    name: 'Thrown',
    path(x, y, fl, W) {
      return span((u) => [mix(W * 0.06, x, u), mix(fl - 10, y, 1 - (1 - u) ** 2.1)])
    },
    scene(s, t, { u = 1, n = s.n, pw = 1 } = {}) {
      const { g, W, H } = this,
        fl = H - 26,
        q = grown_(n),
        R = Math.min(34, H * 0.15)
      g.clearRect(0, 0, W, H)
      ink(
        g,
        [
          [24, fl + 2],
          [W * 0.3, fl + 1],
          [W * 0.7, fl + 3],
          [W - 24, fl + 1],
        ],
        2.2,
        9,
        C.words,
        {
          alpha: 0.7,
          taper: 20,
        }
      )
      const x = W * 0.68,
        y = H * 0.43,
        full = this.path(x, y, fl, W),
        P = full.slice(0, Math.max(3, Math.ceil(full.length * u))),
        e = P[P.length - 1]
      if ((s.old && n < 3) || s.gone)
        for (let k = 0; k < 5; k++)
          ink(
            g,
            full.map(([a, b]) => [a + (k - 2) * 3, b + (k - 2) * 5]),
            9,
            k * 5 + 3,
            C.smoke,
            {
              alpha: 0.075,
              taper: 20,
            }
          )
      if (s.gone) {
        kit(g, S.sport, W * 0.5, fl - R, R, 0.5)
        smoke(g, x, y, Math.min(80, y - 8), t, 0.42)
        return
      }
      if (n < 3) {
        for (let k = 0; k < n; k++)
          ink(
            g,
            P.map(([a, b]) => [a, b + (k - 0.5 * (n - 1)) * 13]),
            2.8,
            k * 5 + 3,
            C.words,
            {
              alpha: 0.75,
              taper: 16,
            }
          )
      } else {
        trail(
          g,
          P,
          (s.risk ? 13 : mix(24, 62, q)) * pw * cl(H / 230, 0.7, 1),
          (s.risk ? 16 : mix(20, 88, q)) * pw * cl(H / 250, 0.55, 1),
          t,
          7,
          {
            from: s.risk ? 0.7 : mix(0.74, 0.04, q),
            gap: s.risk ? 0.45 : 0,
          }
        )
        if (s.risk) smoke(g, x - 54, y + 14, 70, t, 0.5)
        else sparks(g, x - 60, y + 40, 90, 80, t, Math.round(3 + 13 * q), 5)
      }
      kit(g, S.sport, e[0], e[1], R, S.sport === 'badminton' ? -2.35 : 0.35 + (u - 1) * 5)
    },
    enter() {
      Object.assign(this, fit(canvas))
      const s = st()
      settle(this, (t) => this.scene(s, t))
    },
    draw() {
      this.enter()
    },
    tap() {
      const s = st()
      if (s.gone) return
      Object.assign(this, fit(canvas))
      run(
        (ms) => {
          this.scene(s, ms / 1000 + 3, {
            u: out(cl(ms / 620)),
            pw: mix(1.4, 1, cl((ms - 500) / 500)),
          })
          return ms > 1050
        },
        () => this.enter()
      )
    },
    grow() {
      this.tap()
    },
  }

  /* The runner is the whole athlete. Every other sport is its ball. */
  const BODY = ['running']
  const me = () => (BODY.includes(S.sport) ? move : comet)

  /* ══ The app's own animation figure, photographed from the app's drawing code ══ */
  const PIC = {}
  const WM = 2.8
  const HM = 2.5
  const board = () => (S.light ? 'whiteboard' : 'chalkboard')
  const pic = (url) =>
    (PIC[url] ??= fetch(url)
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(url))))
      .then(createImageBitmap)
      .then((b) => (PIC[url] = b))
      .catch((error) => {
        delete PIC[url]
        throw error
      }))
  const wanted = () => (BODY.includes(S.sport) ? Object.values(pictures[board()]) : [])
  const ready = () => wanted().every((url) => PIC[url] instanceof ImageBitmap)
  const stamp = (g, b, i, cols, w, h, [x, y], z) =>
    g.drawImage(
      b,
      (i % cols) * w,
      Math.floor(i / cols) * h,
      w,
      h,
      x - (WM * z) / 2,
      y - (HM * z) / 2,
      WM * z,
      HM * z
    )

  /* ══ The hidden toy: it's yours to play with once it's still ══
   A ball: bat it, carry it, throw it round the whole screen. The runner: hold to wind it up, let go.
   Every touch adds heat. Enough of it, fast enough, and the fire goes white. */
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
  const blend = (a, b, k) => {
    const x = rgb(a),
      y = rgb(b)
    return (
      '#' +
      x
        .map((v, i) =>
          Math.round(mix(v, y[i], k))
            .toString(16)
            .padStart(2, '0')
        )
        .join('')
    )
  }
  const WHITE = () =>
    S.light ? ['#e0491f', '#ffc79a', '#fffaf2'] : ['#fb5d35', '#ffd2b3', '#fffdf8']
  const HEAT = 7
  const hotly = (h, f) => {
    const o = C.hot,
      k = io(cl((h - 3) / (HEAT - 3)))
    if (k > 0) {
      const w = WHITE()
      C.hot = o.map((c, i) => blend(c, w[i], k))
    }
    f()
    C.hot = o
  }
  /* How the real one behaves: bounce, weight, air, grip on the ground, and its shape. */
  const FEEL = {
    basketball: {
      e: 0.8,
    },
    soccer: {
      e: 0.72,
    },
    volleyball: {
      e: 0.74,
      air: 0.5,
    },
    football: {
      e: 0.62,
      odd: 1,
      flat: 0.66,
      aim: 0.1,
    },
    baseball: {
      e: 0.5,
      give: 0.05,
    },
    softball: {
      e: 0.46,
      give: 0.05,
    },
    tennis: {
      e: 0.78,
    },
    pickleball: {
      e: 0.66,
      air: 0.8,
      give: 0.05,
    },
    badminton: {
      e: 0.16,
      air: 4.2,
      aim: -2.1,
      give: 0.05,
    },
  }
  const clock = (e) => (e.timeStamp ? e.timeStamp / 1000 : performance.now() / 1000)
  /** How fast the finger was really going when it let go: distance along its own path, newest movement counting most, and which way it was still turning. So a flick out of a circle keeps its full speed and leaves along the circle's edge. */
  const letGo = (K, now) => {
    const z = K[K.length - 1]
    if (!z || now - z[0] > 0.06) return [0, 0]
    let Q = K.filter((q) => z[0] - q[0] <= 0.07)
    if (Q.length < 3) Q = K.slice(-3)
    if (Q.length < 2) return [0, 0]
    /* steps long enough to have a direction */
    const C_ = [z]
    for (let i = Q.length - 2; i >= 0; i--) {
      const c = C_[C_.length - 1]
      if (Math.hypot(c[1] - Q[i][1], c[2] - Q[i][2]) >= 5 || i === 0) C_.push(Q[i])
    }
    C_.reverse()
    const seg = []
    for (let i = 1; i < C_.length; i++) {
      const a = C_[i - 1],
        b = C_[i],
        l = Math.hypot(b[1] - a[1], b[2] - a[2])
      if (l > 0.5)
        seg.push({
          l,
          h: Math.atan2(b[2] - a[2], b[1] - a[1]),
          t: b[0],
          d: b[0] - a[0],
        })
    }
    if (!seg.length) return [0, 0]
    let th = 0,
      n = 0
    for (let i = 1; i < seg.length; i++) {
      const w = 1 / (1 + ((z[0] - seg[i].t) * 30) ** 2)
      th += w * cl(turn(seg[i - 1].h, seg[i].h), -1.6, 1.6)
      n += w
    }
    th = n ? th / n : 0
    const bow = Math.abs(th) > 0.01 ? th / 2 / Math.sin(th / 2) : 1
    let S_ = 0,
      A = 0,
      B = 0,
      X = 0,
      Y = 0,
      W_ = 0
    const pts = [[seg[0].t - seg[0].d - z[0], 0]]
    for (const q of seg) pts.push([q.t - z[0], (S_ += q.l * bow)])
    for (const [t, d] of pts) {
      const w = 1 / (1 + (t * 28) ** 2)
      W_ += w
      X += w * t
      Y += w * d
      A += w * t * t
      B += w * t * d
    }
    const den = W_ * A - X * X,
      v = den > 1e-12 ? Math.max(0, (W_ * B - X * Y) / den) : S_ / Math.max(0.008, -pts[0][0]),
      h = seg[seg.length - 1].h + th / 2
    return [Math.cos(h) * v, Math.sin(h) * v]
  }
  const feel = () => ({
    e: 0.7,
    air: 0.12,
    flat: 1,
    give: 0.1,
    ...FEEL[S.sport],
  })
  const toy = {
    on: false,
    heat: 0,
    stop() {
      this.on = false
      this.held = null
      this.heat = 0
      this.a = null
      this.b = null
      this.cv?.remove()
      this.cv = null
      backOff()
    },
    can() {
      return !still.matches && canvas && !st().gone && ready()
    },
    at(e) {
      const r = root.getBoundingClientRect(),
        c = canvas.getBoundingClientRect()
      return {
        t: clock(e),
        more: (e.getCoalescedEvents?.() || []).map((q) => [
          clock(q),
          q.clientX - r.left,
          q.clientY - r.top,
        ]),
        x: e.clientX - r.left,
        y: e.clientY - r.top,
        ox: c.left - r.left,
        oy: c.top - r.top,
      }
    },
    kind() {
      return BODY.includes(S.sport) ? 'body' : 'ball'
    },
    hit(e) {
      if (!this.can()) return false
      const p = this.at(e),
        k = this.kind()
      if (k === 'ball') {
        const b = this.b,
          q = b ? b.p : home(p)
        return Math.hypot(p.x - q[0], p.y - q[1]) < Math.max(76, ballR() * 1.9)
      }
      const x = p.x - p.ox,
        y = p.y - p.oy,
        { W, H } = me()
      if (x < 0 || y < 0 || x > W || y > H) return false
      return actHit(x, y)
    },
    down(e) {
      const k = this.kind()
      buzz(8)
      this.held = {
        id: e.pointerId,
        t: performance.now(),
        moved: 0,
        k,
        sx: e.clientX,
        sy: e.clientY,
      }
      if (k === 'ball') ballDown(this.at(e))
      else actDown(this.at(e))
    },
    move(e) {
      const h = this.held
      if (!h || h.id !== e.pointerId) return
      h.moved = Math.max(h.moved, Math.hypot(e.clientX - h.sx, e.clientY - h.sy))
      if (h.k === 'ball') ballMove(this.at(e))
      else if (h.k === 'body') actMove(this.at(e))
    },
    up(e) {
      const h = this.held
      if (!h || h.id !== e.pointerId) return
      this.held = null
      const tap = h.moved < 9 && performance.now() - h.t < 230
      if (h.k === 'ball') ballUp(tap, this.at(e))
      else if (h.k === 'body') actUp(tap)
    },
    warm(n) {
      const was = this.heat
      this.heat = Math.min(HEAT + 2.5, this.heat + n)
      if (was < HEAT && this.heat >= HEAT) {
        buzz([20, 30, 50])
        this.pop = 1
      }
    },
  }

  /** A burst of fire: it leaps out, then burns away from the middle. `dir` opens it away from a wall. */
  function blaze(g, x, y, r, k, t, seed, dir) {
    if (k >= 1 || r < 8) return
    const f = Math.floor(t * 11),
      grow = out(cl(k * 1.7)),
      hole = cl((k - 0.2) / 0.8) ** 1.25,
      at = (a, q) => [x + Math.cos(a) * q, y + Math.sin(a) * q]
    g.save()
    if (hole > 0.01) {
      g.beginPath()
      g.rect(x - r * 3, y - r * 3, r * 6, r * 6)
      const n = 22
      for (let i = 0; i <= n; i++) {
        const h = hand(seed + (i % n) * 3)(),
          a = (-i / n) * 6.283,
          q = r * 1.5 * hole * (i % 2 ? 0.62 + 0.2 * h : 0.86 + 0.3 * h)
        if (i) g.quadraticCurveTo(...at(a + 0.143, q * 0.8), ...at(a, q))
        else g.moveTo(...at(a, q))
      }
      g.closePath()
      g.clip('evenodd')
    }
    for (let L = 0; L < 3; L++) {
      const M = [19, 15, 11][L],
        jr = hand(seed + f * 5 + L),
        R = r * [1, 0.68, 0.38][L] * (0.3 + 0.7 * grow),
        T = []
      for (let i = 0; i < M; i++) {
        const h = hand(seed + L * 31 + i * 7),
          a = ((i + (h() - 0.5) * 0.55) / M) * 6.283,
          face = dir === undefined ? 1 : 0.3 + 0.7 * Math.max(0, Math.cos(a - dir)),
          up = 1 + 0.34 * Math.max(0, -Math.sin(a)) - 0.12 * Math.max(0, Math.sin(a)),
          big = i % 3 === 0 ? 1.12 : i % 3 === 1 ? 0.8 : 0.6
        T.push({
          a,
          z: R * (0.7 + 0.36 * h()) * big * face * up * (1 + (jr() - 0.5) * 0.14),
          v: R * face * (0.4 + 0.08 * h()),
          c: (h() - 0.5) * 0.5 + Math.cos(a) * -0.22 + 0.1 * Math.sin(t * 5 + i),
        })
      }
      /* each tongue leans and curls the way the rest of our fire does */
      g.fillStyle = C.hot[L]
      g.beginPath()
      T.forEach((p, i) => {
        const n = T[(i + 1) % M],
          na = n.a + (i === M - 1 ? 6.283 : 0),
          w = (na - p.a) / 2,
          l = i ? T[i - 1] : T[M - 1],
          la = l.a - (i ? 0 : 6.283),
          tip = at(p.a + p.c * 0.5, p.z)
        if (!i) g.moveTo(...at((la + p.a) / 2, (l.v + p.v) / 2))
        const b = (p.a - la) / 2
        g.bezierCurveTo(
          ...at(p.a - b * 0.75, p.v * 1.35),
          ...at(p.a + p.c * 0.1 - b * 0.12, p.z * 0.72),
          ...tip
        )
        g.bezierCurveTo(
          ...at(p.a + p.c * 0.35 + w * 0.2, p.z * 0.66),
          ...at(p.a + w * 0.95, p.v * 1.3),
          ...at(p.a + w, (p.v + n.v) / 2)
        )
      })
      g.closePath()
      g.fill()
      if (L < 2)
        for (let q = 0; q < 10; q++) {
          const h = hand(seed + q * 13 + f),
            a = h() * 6.283,
            u = R * (0.35 + 0.3 * h())
          ink(
            g,
            [at(a, u), at(a + 0.05, u * 1.25), at(a + 0.02, u * 1.5)],
            1.6 + 1.6 * h(),
            q + f,
            C.hot[L + 1],
            {
              alpha: 0.55,
              taper: 8,
            }
          )
        }
    }
    g.restore()
  }
  /** The whole screen takes the hit. */
  let shook = 0
  const quake = (p) => {
    if (p < 1.2) return
    const now = performance.now()
    if (now - shook < 90) return
    shook = now
    const n = 5,
      F = [
        {
          transform: 'none',
        },
      ]
    for (let i = 0; i < n; i++) {
      const d = p * (1 - i / n),
        a = i * 2.4 + p
      F.push({
        transform: `translate(${(Math.cos(a) * d).toFixed(1)}px,${(Math.sin(a) * d).toFixed(1)}px)`,
      })
    }
    F.push({
      transform: 'none',
    })
    for (const e of [root.querySelector('.body'), BK?.c])
      e?.animate?.(F, {
        duration: 170 + p * 14,
        easing: 'linear',
      })
  }
  /* ── the ball ── */
  const ballR = () => Math.min(34, me().H * 0.15)
  const home = ({ ox, oy }) => {
    const { W, H } = me()
    return [ox + W * 0.68, oy + H * 0.43]
  }
  const G_ = 1750
  function ballStart(o) {
    if (toy.b) return
    const ph = root,
      cv = document.createElement('canvas')
    cv.style.cssText =
      'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:3'
    cv.setAttribute('aria-hidden', 'true')
    ph.append(cv)
    toy.cv = cv
    const f = fit(cv),
      h = home(o),
      m = me(),
      full = comet.path(m.W * 0.68, m.H * 0.43, m.H - 26, m.W).map(([x, y]) => [x + o.ox, y + o.oy])
    toy.b = {
      f,
      p: [...h],
      v: [0, 0],
      rot: S.sport === 'badminton' ? -2.35 : 0.35,
      w: 0,
      sq: 0,
      sa: 0,
      hist: full.slice(4).map(([x, y], i, a) => ({
        x,
        y,
        t: -0.62 * (1 - i / (a.length - 1)),
      })),
      T: 0,
      E: 0,
      sp: 0,
      booms: [],
      last: 0,
      rest: 0,
      mode: 'free',
      touch: 0,
      lines: [],
      dust: [],
      bump: 0,
    }
    toy.on = true
    let then = performance.now()
    run(
      () => {
        const now = performance.now(),
          dt = Math.min(0.034, (now - then) / 1000)
        then = now
        if (!toy.b) return true
        ballStep(dt)
        return !toy.b
      },
      () => {}
    )
  }
  function ballDown(o) {
    ballStart(o)
    const b = toy.b
    b.mode = 'held'
    b.grab = [b.p[0] - o.x, b.p[1] - o.y]
    b.trk = [[o.t, o.x, o.y]]
    b.v = [0, 0]
    b.sq = 0.1
    b.sa = Math.PI / 2
    b.lx = o.x
  }
  function ballMove(o) {
    const b = toy.b
    if (!b) return
    b.want = [o.x + b.grab[0], o.y + b.grab[1]]
    const L = b.trk[b.trk.length - 1]
    for (const q of o.more.length ? o.more : [[o.t, o.x, o.y]]) if (q[0] > L[0]) b.trk.push(q)
    b.trk = b.trk.slice(-48)
  }
  function ballUp(tap, o) {
    const b = toy.b
    if (!b) return
    b.mode = 'free'
    b.want = null
    b.touch = b.T
    b.rest = 0
    toy.warm(1)
    buzz(14)
    if (tap) {
      const F = feel(),
        dx = (b.p[0] - o.x) / ballR(),
        up = Math.min(
          960,
          Math.sqrt(2 * G_ * Math.max(90, me().H * 0.46)) * (F.air > 2 ? 1.75 : F.glide ? 0.8 : 1)
        )
      b.v = [cl(dx * 190 + (hand(Math.round(b.T * 997) + 3)() - 0.5) * 120, -330, 330), -up]
      b.w = b.v[0] / 26 + (b.v[0] < 0 ? -3 : 3)
      b.sq = 0.22
      b.sa = Math.PI / 2
      return
    }
    b.v = letGo(b.trk, o.t)
    const s = Math.hypot(...b.v),
      top = me().W * 16
    if (s > top) b.v = b.v.map((q) => (q * top) / s)
    b.w = b.v[0] / 42
    b.flung = s
  }
  /** The solid things on the screen: its edges, the chalk floor, the number and the tab bar. */
  function world(b) {
    const ph = root.getBoundingClientRect(),
      c = canvas.getBoundingClientRect(),
      tb = root.querySelector('.tabs').getBoundingClientRect(),
      n = root.querySelector('.cnt .n'),
      q = n?.getBoundingClientRect()
    return {
      W: b.f.W,
      line: c.bottom - ph.top - 26,
      floor: tb.top - ph.top,
      o: {
        ox: c.left - ph.left,
        oy: c.top - ph.top,
      },
      box: q && {
        l: -200,
        r: q.right - ph.left,
        t: q.top - ph.top + 4,
        b: q.bottom - ph.top - 4,
        el: n,
      },
    }
  }
  function smack(b, x, y, nx, ny, sp, on) {
    const k = cl(sp / 900)
    if (k < 0.09) return
    const F_ = cl(sp / me().W / 9) * (0.35 + amp(b.E))
    if (F_ > 0.16 && b.booms.length < 4) {
      b.booms.push({
        x,
        y,
        r: 26 + 120 * Math.min(1.5, F_),
        t: 0,
        l: 0.24 + 0.2 * Math.min(1, F_),
        s: Math.round(b.T * 100),
        a: Math.atan2(ny, nx),
      })
      quake(Math.min(7, F_ * 6))
    }
    b.sq = Math.max(b.sq, feel().give * (0.5 + k * 1.1))
    b.sa = Math.atan2(ny, nx)
    buzz(Math.round(4 + k * 12))
    const r = hand(Math.round(b.T * 1000))
    for (let i = 0; i < Math.round(4 + k * 12); i++) {
      const a = Math.atan2(ny, nx) + (r() - 0.5) * 2.6,
        v = (30 + 150 * r()) * k
      b.dust.push({
        x,
        y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        t: 0,
        l: 0.25 + 0.3 * r(),
        z: 0.8 + 1.3 * r(),
      })
    }
    if (on === 'line')
      b.lines.push({
        x,
        k: k * 11,
        t: 0,
      })
    if (on === 'box') {
      const el = world(b).box.el
      el.animate?.(
        [
          {
            transform: 'none',
          },
          {
            transform: `translate(${-nx * 7 * k}px,${-ny * 9 * k}px) rotate(${(nx || 0.3) * -3 * k}deg)`,
            offset: 0.22,
          },
          {
            transform: `translate(${nx * 2 * k}px,${ny * 3 * k}px)`,
            offset: 0.55,
          },
          {
            transform: 'none',
          },
        ],
        {
          duration: 420,
          easing: 'ease-out',
        }
      )
    }
  }
  /** Energy to size: always more for more, gently slowing near the top so it never runs out. */
  const amp = (E) => E / (1 + E * 0.16)
  function ballStep(dt) {
    const b = toy.b,
      F = feel(),
      R = ballR(),
      w = world(b)
    b.T += dt
    if (b.mode === 'held') {
      b.hold = (b.hold || 0) + dt
      if (b.hold > 0.25 && toy.heat < HEAT + 1) toy.warm(dt * 2.9)
    } else {
      b.hold = 0
      toy.heat = Math.max(0, toy.heat - dt * (toy.heat >= HEAT ? 0.75 : 0.55))
    }
    {
      const sp = Math.hypot(...b.v),
        want =
          (b.mode === 'held' ? mix(0.5, 1, cl(b.hold / 1.6)) : 0.34) *
          (1 - cl((sp - 90) / 420)) *
          (b.mode === 'land' || b.mode === 'home' ? 0 : 1)
      b.fl = mix(b.fl || 0, want, 1 - Math.exp(-dt * (want > (b.fl || 0) ? 9 : 14)))
    }
    b.sq *= Math.exp(-dt * 11)
    /* the fire is energy: it takes in speed for as long as the speed lasts, and leaks it slowly */
    b.sp = mix(b.sp, Math.hypot(...b.v), 1 - Math.exp(-dt * 12))
    const u = b.mode === 'held' || b.mode === 'free' ? b.sp / w.W : 0
    b.E = Math.max(
      0,
      b.E +
        dt *
          ((b.mode === 'held' ? 0.19 : 0.1) * Math.max(0, u - 0.8) -
            (b.mode === 'home' ? 1.6 : 0.36) * b.E)
    )
    if (b.E > 0.25) toy.heat = Math.max(toy.heat, Math.min(HEAT + 2, 3 + b.E * 3.4))
    if (b.E >= 1.2 && !b.lit) {
      b.lit = 1
      toy.pop = toy.pop || 1
      buzz([20, 30, 50])
    }
    if (b.E < 0.6) b.lit = 0
    for (const q of b.booms) q.t += dt
    b.booms = b.booms.filter((q) => q.t < q.l)
    if (b.mode === 'held') {
      const o = [...b.p]
      if (b.want)
        b.p = [cl(b.want[0], R * 0.6, w.W - R * 0.6), cl(b.want[1], R * 0.6, w.floor - R * F.flat)]
      const vx = (b.p[0] - o[0]) / dt,
        vy = (b.p[1] - o[1]) / dt
      b.v = [vx, vy]
      b.rot +=
        F.aim !== undefined && Math.hypot(vx, vy) > 240
          ? turn(b.rot, Math.atan2(vy, vx) + F.aim) * Math.min(1, dt * 14)
          : F.glide || F.slide
            ? -b.rot * dt * 8
            : ((vx * dt) / R) * 0.35
    } else if (b.mode === 'free') {
      for (let s = 0; s < 4; s++) ballMoveStep(b, dt / 4, F, R, w)
      const slow = Math.hypot(...b.v) < 46 && b.ground
      b.rest = slow ? b.rest + dt : 0
      if (b.rest > 0.55 || b.T - b.touch > 7) {
        b.mode = 'home'
        b.h0 = b.T
        b.from = [...b.p]
        b.r0 = b.rot
        buzz(8)
      }
    } else if (b.mode === 'home') {
      const h = home(w.o),
        L = 0.72,
        k = cl((b.T - b.h0) / L),
        u = k,
        q = 1 - u,
        far = Math.max(110, me().W * 0.42),
        A = b.from,
        B = [mix(A[0], w.o.ox + me().W * 0.1, 0.55), Math.min(A[1], w.line - R) - 26],
        D = [h[0] - far, h[1] + me().H * 0.13]
      b.p = [0, 1].map(
        (i) => q * q * q * A[i] + 3 * q * q * u * B[i] + 3 * q * u * u * D[i] + u * u * u * h[i]
      )
      const end = S.sport === 'badminton' ? -2.35 : 0.35
      b.rot =
        b.r0 +
        turn(b.r0, end) * io(k) +
        (F.aim === undefined && F.flat === 1 ? Math.PI * 2 * out(k) : 0)
      if (k >= 1) {
        b.mode = 'land'
        b.l0 = b.T
        b.snap = resample(
          tail(
            b.hist.map((q) => [q.x, q.y]),
            150
          ),
          25
        )
        b.rot = end
      }
    }
    const e_ = amp(b.E),
      HL = 0.3 + 0.34 * e_
    b.hist.push({
      x: b.p[0],
      y: b.p[1],
      t: b.T,
    })
    b.hist = b.hist.filter((q) => b.T - q.t < HL)
    for (const d of b.dust) {
      d.t += dt
      d.x += d.vx * dt
      d.y += d.vy * dt
      d.vy += 260 * dt
    }
    b.dust = b.dust.filter((d) => d.t < d.l)
    for (const l of b.lines) l.t += dt
    b.lines = b.lines.filter((l) => l.t < 0.7)
    ballDraw(b, F, R, w)
  }
  const turn = (a, b) => {
    let d = (b - a) % (Math.PI * 2)
    if (d > Math.PI) d -= Math.PI * 2
    if (d < -Math.PI) d += Math.PI * 2
    return d
  }
  function ballMoveStep(b, dt, F, R, w) {
    const v = b.v,
      ry = R * F.flat
    let sp = Math.hypot(...v),
      g = G_
    if (F.glide && !b.ground) g = G_ * mix(0.62, 0.16, cl(Math.abs(v[0]) / 700))
    v[1] += g * dt
    const air = F.air * (F.air > 2 ? cl(sp / 500, 0.25, 2.2) : 1)
    v[0] *= Math.exp(-air * dt)
    v[1] *= Math.exp(-air * dt * (v[1] > 0 && F.air > 2 ? 1.5 : 1))
    if (F.air > 2 && v[1] > 330) v[1] = 330
    const y0 = b.p[1]
    b.p[0] += v[0] * dt
    b.p[1] += v[1] * dt
    b.ground = false
    const spin = () => {
        b.w = mix(b.w, v[0] / R, 0.55)
      },
      odd = (k) => {
        if (F.odd && k > 150) {
          const r = hand(Math.round(b.T * 7919))
          v[0] += (r() - 0.45) * k * 0.95
          v[1] *= 0.55 + 0.75 * r()
          b.w += (r() - 0.5) * 22
        }
      }
    const landOn = (y, on) => {
      const k = v[1]
      b.p[1] = y - ry
      if (k > 70) {
        v[1] = -k * F.e
        smack(b, b.p[0], y, 0, -1, k, on)
        odd(k)
        spin()
        if (!F.slide) v[0] *= 0.93
      } else {
        v[1] = 0
        b.ground = true
        v[0] *= Math.exp(-dt * (F.slide ? 0.75 : F.flat < 1 ? 4 : 1.5))
        b.w = F.flat < 1 ? b.w * Math.exp(-dt * 9) : v[0] / R
      }
    }
    if (b.p[1] + ry > w.line && y0 + ry <= w.line + 2 && v[1] >= 0) landOn(w.line, 'line')
    else if (b.p[1] - ry < w.line + 2 && y0 - ry >= w.line && v[1] < 0) {
      b.p[1] = w.line + 2 + ry
      smack(b, b.p[0], w.line, 0, 1, -v[1], 'line')
      v[1] *= -F.e
    }
    if (b.p[1] + ry > w.floor) landOn(w.floor, '')
    if (b.p[1] - ry < 0) {
      b.p[1] = ry
      smack(b, b.p[0], 0, 0, 1, -v[1])
      v[1] = Math.abs(v[1]) * F.e
    }
    if (b.p[0] - R < 0) {
      b.p[0] = R
      smack(b, 0, b.p[1], 1, 0, -v[0])
      v[0] = Math.abs(v[0]) * F.e
      b.w *= -0.6
    }
    if (b.p[0] + R > w.W) {
      b.p[0] = w.W - R
      smack(b, w.W, b.p[1], -1, 0, v[0])
      v[0] = -Math.abs(v[0]) * F.e
      b.w *= -0.6
    }
    const q = w.box
    if (q && b.p[1] > w.line) {
      const cx = cl(b.p[0], q.l, q.r),
        cy = cl(b.p[1], q.t, q.b),
        dx = b.p[0] - cx,
        dy = b.p[1] - cy,
        d = Math.hypot(dx, dy)
      if (d < R * 0.96) {
        let nx = dx / d,
          ny = dy / d
        if (!d) {
          nx = 1
          ny = 0
          b.p[0] = q.r + R
        } else {
          b.p[0] = cx + nx * R * 0.96
          b.p[1] = cy + ny * R * 0.96
        }
        const vn = v[0] * nx + v[1] * ny
        if (vn < 0) {
          smack(b, cx, cy, nx, ny, -vn, 'box')
          const e = -vn > 70 ? F.e : 0
          v[0] -= (1 + e) * vn * nx
          v[1] -= (1 + e) * vn * ny
          if (ny < -0.9 && !e) {
            b.ground = true
            v[0] *= Math.exp(-dt * 3)
          }
        }
      }
    }
    b.p[0] = cl(b.p[0], R, w.W - R)
    b.p[1] = cl(b.p[1], ry, w.floor - ry)
    sp = Math.hypot(...v)
    if (F.aim !== undefined && !b.ground && sp > 120)
      b.rot +=
        turn(b.rot, Math.atan2(v[1], v[0]) + F.aim) * Math.min(1, dt * (F.odd ? 5 : 13)) +
        (F.odd ? b.w * dt * 0.35 : 0)
    else if (F.aim !== undefined && F.odd)
      b.rot += turn(b.rot, Math.abs(turn(0, b.rot)) < 1.57 ? 0 : Math.PI) * Math.min(1, dt * 7)
    else if (F.glide)
      b.rot += turn(b.rot, cl(v[0] / 2600, -0.3, 0.3) * (b.ground ? 0 : 1)) * Math.min(1, dt * 8)
    else if (F.slide)
      b.rot += b.ground
        ? turn(b.rot, Math.abs(turn(0, b.rot)) < 1.57 ? 0 : Math.PI) * Math.min(1, dt * 14)
        : b.w * dt * 0.5
    else if (F.aim !== undefined) b.rot += turn(b.rot, -2.75) * Math.min(1, dt * 8)
    else b.rot += b.w * dt
  }
  function ballDraw(b, F, R, w) {
    const m = me(),
      { g, W, H } = b.f,
      s = st(),
      q = grown_(s.n),
      hot = toy.heat,
      t = REST - 2.4 + b.T
    Object.assign(m, fit(canvas))
    m.g.clearRect(0, 0, m.W, m.H)
    const fl = m.H - 26
    /* the chalk line rings where it was hit */
    const y = (x) =>
      b.lines.reduce(
        (a, l) =>
          a +
          l.k *
            Math.exp(-l.t * 6.5) *
            Math.cos(l.t * 46) *
            Math.exp(-(((x + w.o.ox - l.x) / 62) ** 2)),
        0
      )
    const floor = b.lines.length
      ? Array.from({ length: 25 }, (_, i) => {
          const x = mix(24, m.W - 24, i / 24)
          return [x, fl + 1.5 + y(x)]
        })
      : [
          [24, fl + 2],
          [m.W * 0.3, fl + 1],
          [m.W * 0.7, fl + 3],
          [m.W - 24, fl + 1],
        ]
    ink(m.g, floor, 2.2, 9, C.words, { alpha: 0.7, taper: 20 })
    g.clearRect(0, 0, W, H)
    const full = comet
      .path(m.W * 0.68, m.H * 0.43, fl, m.W)
      .map(([x, y]) => [x + w.o.ox, y + w.o.oy])
    const rise = (q) => {
      const a = b.T - q.t
      return [q.x + Math.sin(q.t * 17) * a * 9, q.y - (a * a * 250 + a * 60) / (1 + b.E)]
    }
    const land = b.mode === 'land' ? io(cl((b.T - b.l0) / 0.42)) : 0
    let P = b.mode === 'land' ? b.snap : b.hist.map(rise)
    if (P.length < 2) P = [[b.p[0], b.p[1] - 9], [...b.p]]
    if (b.mode !== 'land')
      P = tail(
        P,
        mix(120, 185, q) * cl(m.H / 230, 0.7, 1) + toy.heat * 5 + me().W * 0.85 * amp(b.E)
      )
    const N = 25 + Math.round(20 * Math.min(1.6, b.E)) * (b.mode !== 'land')
    P = resample(P, N)
    P[P.length - 1] = [...b.p]
    if (b.mode === 'land')
      P = P.map((p, i) => [mix(p[0], full[i][0], land), mix(p[1], full[i][1], land)])
    const am = amp(b.E) * (1 - land),
      pw = 1 + 0.3 * cl(hot / HEAT) * (1 - land) + 0.5 * am,
      k0 = cl(m.H / 230, 0.7, 1),
      k1 = cl(m.H / 250, 0.55, 1),
      from = mix(mix(0.3, 0.0, q), mix(0.74, 0.04, q), land)
    hotly(hot * (1 - land), () => {
      trail(
        g,
        P,
        mix(26, 62, q) * pw * k0,
        mix(22, 88, q) * pw * k1 * mix(0.8, 1, land) * (1 + 1.15 * am),
        t,
        7,
        {
          from,
        }
      )
      if (b.fl > 0.03)
        flame(
          g,
          b.p[0],
          b.p[1] + R * 0.55,
          R * (1.02 + 0.42 * b.fl),
          R * (1.2 + 5.2 * b.fl * b.fl) * mix(0.75, 1, q),
          t,
          7,
          {
            round: R,
          }
        )
      const e = P[P.length - 1],
        a = P[P.length >> 1]
      sparks(
        g,
        mix(a[0], e[0], 0.5),
        mix(a[1], e[1], 0.5) + 20,
        70 + 90 * am,
        80 + 140 * am,
        t,
        Math.round(3 + 13 * q + (hot >= HEAT ? 14 : hot) * (1 - land) + 22 * am),
        5
      )
      for (const q of b.booms) blaze(g, q.x, q.y, q.r, q.t / q.l, t, q.s, q.a)
    })
    if (toy.pop) {
      ring(g, b, toy.pop, 40)
      toy.pop -= 0.045
      if (toy.pop <= 0) toy.pop = 0
    }
    g.fillStyle = C.words
    for (const d of b.dust) {
      g.globalAlpha = (1 - d.t / d.l) * 0.8
      g.beginPath()
      g.arc(d.x, d.y, d.z, 0, 7)
      g.fill()
    }
    g.globalAlpha = 1
    g.save()
    g.translate(...b.p)
    const sp = Math.hypot(...b.v),
      str = b.mode === 'free' && F.give > 0.1 ? cl((sp - 700) / 9000, 0, 0.09) : 0
    if (b.sq > 0.004) {
      if (b.mode === 'free') g.translate(-Math.cos(b.sa) * R * b.sq, -Math.sin(b.sa) * R * b.sq)
      g.rotate(b.sa)
      g.scale(1 - b.sq, 1 + b.sq * 0.7)
      g.rotate(-b.sa)
    } else if (str) {
      const a = Math.atan2(b.v[1], b.v[0])
      g.rotate(a)
      g.scale(1 + str, 1 - str)
      g.rotate(-a)
    }
    kit(g, S.sport, 0, 0, R, b.rot)
    g.restore()
    if (b.mode === 'land' && b.T - b.l0 >= 0.42) {
      toy.b = null
      toy.on = false
      toy.cv?.remove()
      toy.cv = null
      setTimeout(() => toy.on || me().enter(), 0)
      comet.scene.call(m, s, t)
    }
  }
  const ring = (g, b, k, r0 = 14) => {
    const r = r0 + (1 - k) * 92,
      n = 11
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.283 + 0.2,
        c = Math.cos(a),
        q = Math.sin(a)
      ink(
        g,
        [
          [b.p[0] + c * r * 0.72, b.p[1] + q * r * 0.72],
          [b.p[0] + c * r * 1.08, b.p[1] + q * r * 1.08],
        ],
        3.2,
        i + 3,
        C.words,
        {
          alpha: k,
          taper: 3,
        }
      )
    }
  }
  const tail = (P, L) => {
    const o = [P[P.length - 1]]
    let d = 0
    for (let i = P.length - 2; i >= 0; i--) {
      const a = o[o.length - 1],
        c = P[i],
        l = Math.hypot(a[0] - c[0], a[1] - c[1])
      if (d + l >= L) {
        const f = (L - d) / (l || 1)
        o.push([mix(a[0], c[0], f), mix(a[1], c[1], f)])
        break
      }
      d += l
      o.push(c)
    }
    return o.reverse()
  }
  const resample = (P, n) => {
    const D = [0]
    for (let i = 1; i < P.length; i++)
      D.push(D[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]))
    const L = D[D.length - 1] || 1
    let i = 1
    return Array.from(
      {
        length: n,
      },
      (_, k) => {
        const d = (k / (n - 1)) * L
        while (i < P.length - 1 && D[i] < d) i++
        const f = cl((d - D[i - 1]) / (D[i] - D[i - 1] || 1))
        return [mix(P[i - 1][0], P[i][0], f), mix(P[i - 1][1], P[i][1], f)]
      }
    )
  }

  /* ── the athlete ── */
  /** A sheet the size of the screen, behind the words and the athlete, for fire too big for its box. */
  let BK = null
  const back = () => {
    if (BK) return BK
    const ph = root,
      c = document.createElement('canvas')
    c.style.cssText =
      'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:0'
    c.setAttribute('aria-hidden', 'true')
    ph.prepend(c)
    const d = Math.min(2, devicePixelRatio || 1),
      W = ph.clientWidth,
      H = ph.clientHeight
    c.width = W * d
    c.height = H * d
    const g = c.getContext('2d')
    g.setTransform(d, 0, 0, d, 0, 0)
    return (BK = {
      c,
      g,
      W,
      H,
    })
  }
  const backOff = () => {
    BK?.c.remove()
    BK = null
    const n = root.querySelector('.cnt')
    if (n) n.style.transform = ''
  }
  const FULL = 3.2 /* seconds to a full wind-up */

  /** Where the picture sits on the screen, whatever the shake is doing to it. */
  const cvAt = () => {
    let e = canvas,
      x = 0,
      y = 0
    const ph = root
    while (e && e !== ph) {
      x += e.offsetLeft
      y += e.offsetTop
      e = e.offsetParent
    }
    return [x, y]
  }
  const onScreen = (p) => {
    const [x, y] = cvAt()
    return [p[0] + x, p[1] + y]
  }

  /** The same fire again on the full-screen sheet, so a tall flame carries on past the edge of its box. */

  /* ── hands on: only a touch that lands on the picture is ours; anywhere else still scrolls ── */
  const pad = root
  pad.addEventListener(
    'touchstart',
    (e) => {
      if (e.touches.length === 1 && toy.hit(e.touches[0])) e.preventDefault()
    },
    {
      passive: false,
    }
  )
  pad.addEventListener('pointerdown', (e) => {
    if (toy.held || !e.isPrimary || e.button || !toy.hit(e)) return
    e.preventDefault()
    try {
      pad.setPointerCapture(e.pointerId)
    } catch {}
    toy.down(e)
  })
  pad.addEventListener('pointermove', (e) => toy.move(e))
  pad.addEventListener('pointerup', (e) => toy.up(e))
  pad.addEventListener('pointercancel', (e) => toy.up(e))
  move.scene = function (s, t, o) {
    actScene(this, s, t, o?.A ? o : { n: o?.n, pw: o?.pw })
  }
  move.play = () => actOnce()

  /* The run: up and over the hill, and back to the start line. The longer the hold, the faster it goes. */
  const LAP = 5.3
  const TAU = Math.PI * 2
  const sm = (x) => {
    x = cl(x)
    return x * x * (3 - 2 * x)
  }
  const wrapT = (x, p) => ((x % p) + p) % p
  const PLAY = {
    running: {
      loop: 20,
      per: 0.61,
      cyc: 2.65,
    },
  }
  const actFr = () => runner.frames
  /** Which picture, and how far it has been carried, at a point in the move. */

  /** A joint in the world, with the extra height and turns the fire gave it. */

  /** The hill: one long rise and fall every lap. */
  const hill = (X) => 0.27 * (1 - Math.cos((TAU * X) / LAP))
  const HILL0 = LAP * 0.27
  /** The view rises with a big jump. */

  const actGeo = (m) => {
    const { W, H } = m
    let z, o, b
    z = Math.min((H - 46) / 2.35, 112)
    o = W * 0.6
    b = H - 34
    m.z = z
    m.P = (p) => [o + p[0] * z, b - p[1] * z]
  }
  const REST_A = () => ({
    f: 0,
    c: 0,
    ch: 0,
    dist: 0,
    X: 0,
    v: 0,
    fire: 1,
  })
  /** Where the runner is on the screen, in metres from their usual place. */
  const spot = (A) => wrapT(A.X + LAP * 0.6, LAP) - LAP * 0.6
  const scrollOf = (A) => A.dist - A.X
  function celDraw(g, i, at, z, rot, big) {
    const m = runner,
      h = m.big.indexOf(i),
      { frames, big: large } = pictures[board()]
    g.save()
    g.translate(...at)
    if (rot) g.rotate(-rot)
    if (h >= 0 && big) stamp(g, PIC[large], h, m.big.length, 952, 850, [0, 0], z)
    else stamp(g, PIC[frames], i, 6, 504, 450, [0, 0], z)
    g.restore()
  }
  /** The same fire everywhere: chalk lines before it lights, a trail once it does, smoke when it's out. */
  function burn(g, P, s, t, { n = s.n, pw = 1, from, ground = 0, keep = [], H = move.H } = {}) {
    if (P.length < 3) return
    const q = grown_(n)
    if (s.gone) {
      for (let k = 0; k < 5; k++)
        ink(
          g,
          P.map(([x, y], j) => [x + (k - 2) * 3.2, y + (k - 2) * 3.4 * Math.sin(j * 0.4)]),
          7,
          k * 5 + 3,
          C.smoke,
          {
            alpha: 0.075,
            taper: 20,
          }
        )
      const e = P[P.length - 1]
      smoke(g, e[0] - 6, e[1], Math.min(80, e[1] - 10), t, 0.42)
      return
    }
    if (n < 3) {
      for (let k = 0; k < n; k++)
        ink(
          g,
          P.map(([x, y], j) => {
            const a = P[Math.max(0, j - 1)],
              b = P[Math.min(P.length - 1, j + 1)],
              l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
              o = (k - 0.5 * (n - 1)) * 8
            return [x - ((b[1] - a[1]) / l) * o, y + ((b[0] - a[0]) / l) * o - (ground ? 7 : 0)]
          }),
          2.6,
          k * 5 + 3,
          C.words,
          {
            alpha: 0.75,
            taper: 16,
          }
        )
      return
    }
    const w = (s.risk ? 9 : mix(ground ? 18 : 15, ground ? 46 : 48, q)) * pw,
      len = (s.risk ? 15 : mix(24, 96, q)) * pw * cl(H / 270, 0.55, 1)
    trail(g, P, w, len, t, 7, {
      from: s.risk ? 0.62 : (from ?? mix(0.55, 0, q)),
      gap: s.risk ? 0.45 : 0,
      keep,
    })
    const e = P[P.length - 1],
      b = P[Math.floor(P.length * 0.6)]
    if (s.risk) smoke(g, b[0], b[1] - 4, Math.min(70, b[1] - 10), t, 0.5)
    else sparks(g, (e[0] + b[0]) / 2, (e[1] + b[1]) / 2 + 10, 60, 70, t, Math.round(3 + 13 * q), 5)
  }

  /** Water in front of the athlete: what's under it shows through, faintly. */

  /** One picture. A is where the move has got to. */
  function actScene(m, s, t, { A = REST_A(), pw = 1, n = s.n, only } = {}) {
    const { g, W, H } = m,
      k = S.sport,
      p = PLAY[k]
    if (!only) g.clearRect(0, 0, W, H)
    actGeo(m)
    const P = m.P,
      z = m.z,
      w = C.words,
      q = grown_(n),
      sh = A.shake || 0,
      jx = sh ? Math.sin(A.T * 71) * sh : 0,
      sq = 1 - (A.sq || 0),
      fire = A.fire ?? 1,
      fr = actFr()
    const wound = A.ch || 0,
      gather = (x, y, wd = 1) => {
        if (wound < 0.02) return
        flame(g, x, y, mix(15, 44, wound) * wd, mix(34, 150, out(wound)), t, 11, {
          round: 0,
        })
        sparks(g, x, y, 70 * wd, 110, t, Math.round(20 * wound), 9)
      }
    const body = (at, i, rot, big) => {
      if (only === 'fire') return
      g.save()
      g.translate(jx + (A.off ? A.off[0] : 0), A.off ? A.off[1] : 0)
      if (sq !== 1) {
        const fy = P([0, 0])[1]
        g.translate(at[0], fy)
        g.scale(1 / Math.sqrt(sq), sq)
        g.translate(-at[0], -fy)
      }
      celDraw(g, i, at, z, rot, big)
      g.restore()
    }
    {
      const Sx = scrollOf(A),
        x0 = spot(A),
        i = Math.round(wrapT(A.dist / p.cyc, 1) * p.loop) % p.loop,
        F = fr[i],
        gr = (x) => hill(x + Sx + HILL0),
        v = A.v || 0
      /* everything behind the athlete */
      if (only !== 'athlete') {
        hills(g, W, H, P, z, Sx)
      }
      const L = mix(1.0, 2.5, q) * (1 + 0.35 * Math.min(2.6, v)),
        feet = -0.2
      if (only !== 'athlete' && fire > 0.02)
        for (const c of [0, -LAP, LAP]) {
          const X = x0 + c
          if (o_(P([X + feet, 0])[0] - L * z, P([X + feet, 0])[0], W)) continue
          const T = []
          for (let j = 0; j <= 26; j++) {
            const x = X + feet - L * (1 - j / 26),
              y = gr(x) + 0.075
            T.push(P([x, y]))
          }
          const clipTo = () => {
            g.beginPath()
            {
              g.moveTo(-900, -1200)
              g.lineTo(W + 900, -1200)
              const a = P([0, 0])[0]
              for (let x = W + 900; x >= -900; x -= 16) g.lineTo(x, P([0, gr((x - a) / z)])[1] + 1)
              g.closePath()
            }
            g.clip()
          }
          g.save()
          clipTo()
          burn(g, T, s, t, {
            n,
            pw: pw * fire * (1 + 0.16 * Math.min(2.6, v)),
            ground: 1,
            from: s.risk ? undefined : mix(0.34, 0, q),
          })
          if (!s.gone) {
            const e = P([X + feet, gr(X + feet)])
            gather(e[0] - 6, e[1] + 3, 1)
          }
          g.restore()
        }
      if (only === 'fire') return
      for (const c of [0, -LAP, LAP]) {
        const X = x0 + c,
          at = P([X, 0])
        if (at[0] < -z * 1.5 || at[0] > W + z * 1.5) continue
        let y = F.c[1] + 0.0
        {
          const a = F.ball_l,
            b = F.ball_r,
            e = Math.exp(-a[1] * 24),
            f = Math.exp(-b[1] * 24)
          y += (gr(X + a[0] - F.c[0]) * e + gr(X + b[0] - F.c[0]) * f) / (e + f)
        }
        body(P([X, y]), i, 0, i === 0)
      }
      if (v > 1.2) {
        const r = hand(Math.floor(t * 12) + 5)
        for (let j = 0; j < Math.round(v * 3); j++) {
          const y = r() * H * 0.7 + 8,
            x = r() * W
          ink(
            g,
            [
              [x, y],
              [x - 30 - (40 * r() * v) / 2, y],
            ],
            1.6,
            j + 4,
            w,
            {
              alpha: 0.35,
              taper: 12,
            }
          )
        }
      }
    }
  }
  const o_ = (a, b, W) => b < -60 || a > W + 60
  /** The course: a hill that rolls by, pines a way off, grass at the feet. */
  function hills(g, W, H, P, z, Sx) {
    const w = C.words,
      a = P([0, 0])[0],
      top = (X) => P([0, hill(X + Sx + HILL0)])[1]
    const far = Sx * 0.5
    for (let j = -3; j < 6; j++) {
      const X = (j * LAP) / 4 - wrapT(far, LAP / 2) + 0.35,
        x = a + X * z,
        h = (0.62 + (0.26 * ((wrapT(j, 2) * 7) % 3)) / 2) * z,
        y = P([0, hill(X + Sx + HILL0)])[1] + 2
      if (x < -40 || x > W + 40) continue
      ink(
        g,
        [
          [x, y],
          [x, y - h * 0.2],
        ],
        2.6,
        j + 20,
        w,
        {
          alpha: 0.34,
        }
      )
      for (let q = 0; q < 3; q++) {
        const b = y - h * (0.16 + q * 0.25),
          r = h * (0.25 - 0.06 * q)
        ink(
          g,
          [
            [x - r, b],
            [x, b - h * 0.34],
            [x + r, b],
          ],
          2.4,
          j * 3 + q + 30,
          w,
          {
            alpha: 0.34,
            taper: 4,
          }
        )
      }
    }
    const L = []
    for (let x = -14; x <= W + 14; x += 9) L.push([x, top((x - a) / z) + 2])
    ink(g, L, 3, 9, w, {
      alpha: 0.85,
      taper: 14,
    })
    for (let j = 0; j < 16; j++) {
      const X = wrapT((j * LAP) / 16 - Sx, LAP) - a / z - 0.2,
        x = a + X * z
      if (x < -10 || x > W + 10) continue
      const y = top(X) + 1,
        r = hand(j * 9 + 17),
        l = 5 + 6 * r()
      for (const d of [-1, 0, 1])
        ink(
          g,
          [
            [x + d * 2, y],
            [x + d * 5, y - l * (d ? 0.7 : 1)],
          ],
          1.7,
          j * 3 + d + 4,
          w,
          {
            alpha: 0.6,
            taper: 3,
          }
        )
    }
  }
  /** The lane rope on the far side. */

  /* ── playing it ── */
  function actStart() {
    if (toy.a) return
    back()
    toy.on = true
    toy.a = {
      act: 1,
      ...REST_A(),
      mode: 'rest',
      off: [0, 0],
      want: [0, 0],
      T: 0,
      aura: 0,
      sq: 0,
      sv: 0,
      burst: 0,
      stop: 0,
      booms: [],
      bits: [],
      beat: 0,
      quiet: 0,
      q: 0,
      pulse: 0,
    }
    let then = performance.now()
    run(() => {
      const now = performance.now(),
        dt = Math.min(0.034, (now - then) / 1000)
      then = now
      if (!toy.a) return true
      actStep(dt)
      return !toy.a
    })
  }
  function actDown(o) {
    actStart()
    const a = toy.a
    a.quiet = 0
    a.o = [o.x, o.y]
    if (a.mode === 'go') {
      a.again = true
      return
    }
    a.mode = 'load'
    a.h = 0
    a.ch = 0
    a.beat = 0
    a.c = 0
  }
  function actMove(o) {
    const a = toy.a
    if (!a?.o) return
    const d = [o.x - a.o[0], o.y - a.o[1]],
      l = Math.hypot(...d) || 1,
      r = 34 * (1 - Math.exp(-l / 80))
    a.want = [(d[0] / l) * r, Math.min(0, (d[1] / l) * r)]
  }
  function actUp() {
    const a = toy.a
    if (!a) return
    a.want = [0, 0]
    a.quiet = 0
    if (a.again) {
      a.again = false
      a.q = 1
      toy.warm(1)
      return
    }
    if (a.mode !== 'load') return
    actGo(a, Math.max(0.1, a.ch))
  }
  function actGo(a, c) {
    const p = PLAY[S.sport]
    a.c = c
    a.mode = 'go'
    a.t = 0
    a.ch = 0
    a.beat = 0
    toy.warm(1 + c * 8)
    buzz(Math.round(18 + 30 * c))
    {
      const u = LAP,
        laps = c < 0.3 ? 0 : c < 0.75 ? 1 : 2
      a.d0 = a.dist
      a.X = 0
      a.D = Math.ceil((a.dist + 0.01) / u) * u - a.dist + u + laps * LAP
      if (a.D < u * 1.15) a.D += u
      a.laps = laps
      a.dur = (2.1 * a.D) / ((p.cyc / p.per) * (1.7 + 2 * c))
      if (c > 0.18) {
        a.stop = 0.012 + 0.1 * c
        a.wait = 1
      } else {
        a.burst = 0.5
        a.sv = 1.2
      }
    }
  }
  /** The finish calls this: the same move, done once by itself. */
  function actOnce(c = 0.12) {
    actStart()
    const a = toy.a
    a.f = 0
    a.auto = 1
    actGo(a, c)
  }
  function actStep(dt) {
    const a = toy.a,
      p = PLAY[S.sport],
      h = toy.held
    if (a.stop > 0) {
      a.stop -= dt
      if (a.stop <= 0) actBoom(a)
      else return
    }
    a.T += dt
    toy.heat = Math.max(0, toy.heat - dt * (toy.heat >= HEAT ? 0.75 : 0.5) * (a.quiet > 1 ? 3 : 1))
    a.burst *= Math.exp((-dt * 3.4) / (1 + 2.2 * (a.c || 0)))
    a.aura = mix(a.aura, a.ch, 1 - Math.exp(-dt * (a.ch > a.aura ? 14 : 11)))
    for (const q of a.booms) q.t += dt
    a.booms = a.booms.filter((q) => q.t < q.l)
    for (const q of a.bits) {
      q.t += dt
      q.x += q.vx * dt
      q.y += q.vy * dt
      q.vy += 620 * dt
      q.vx *= Math.exp(-dt * 0.9)
      if (q.y > q.fl && q.vy > 0) {
        q.y = q.fl
        q.vy *= -0.42
        q.vx *= 0.7
      }
    }
    a.bits = a.bits.filter((q) => q.t < q.l)
    {
      const b = [0.01, 0.34, 0.67, 1].filter((k) => a.ch >= k).length
      if (b > a.beat) {
        a.beat = b
        if (b > 1) {
          buzz(b === 4 ? [30, 30, 60] : 12 + b * 8)
          a.pulse = 1
          if (b === 4) toy.pop = 1
        }
      }
      a.pulse = Math.max(0, a.pulse - dt * 3)
    }
    a.sv += (-700 * a.sq - 17 * a.sv) * dt
    a.sq += a.sv * dt
    for (const j of [0, 1])
      a.off[j] = mix(
        a.off[j],
        a.mode === 'load' ? a.want[j] : 0,
        1 - Math.exp(-dt * (a.mode === 'go' ? 26 : 16))
      )
    Object.assign(move, fit(canvas))
    actGeo(move)
    {
      const V = p.cyc / p.per
      if (a.mode === 'load') {
        a.h += dt
        if (a.h > 0.2) a.ch = Math.min(1, a.ch + dt / FULL)
        a.v = mix(a.v, 0.7 + 2.3 * a.ch, 1 - Math.exp(-dt * 7))
        a.dist += a.v * V * dt
      } else if (a.mode === 'go') {
        a.t += dt
        const u = cl(a.t / a.dur),
          e = 1 - (1 - u) ** 2.1,
          was = a.dist
        a.dist = a.d0 + a.D * e
        a.X = a.laps * LAP * sm(e / 0.94)
        a.v = mix(a.v, (a.dist - was) / dt / V, 1 - Math.exp(-dt * 14))
        if (u >= 1) {
          a.dist = 0
          a.X = 0
          a.v = 0
          a.mode = 'rest'
          a.quiet = 0
          a.sv = 0.5
        }
      } else a.v = 0
    }
    if (a.mode === 'rest') {
      a.fire = Math.min(1, a.fire + dt * 3.2)
    }
    if (a.q && a.mode === 'rest') {
      a.q = 0
      actGo(a, 0.12)
    }
    a.quiet = h || a.mode !== 'rest' ? 0 : a.quiet + dt
    actDraw(a)
    if (a.quiet > 0.7 && a.burst < 0.03 && !a.booms.length && !a.bits.length && toy.heat < 2.2) {
      toy.a = null
      toy.on = false
      toy.heat = 0
      backOff()
      setTimeout(() => toy.on || move.enter(), 0)
    }
  }
  const hitAt = (a) => {
    return move.P([spot(a) - 0.25, hill(scrollOf(a) + HILL0 - 0.25) + 0.05])
  }
  function actBoom(a) {
    const c = a.c || 0
    a.wait = 0
    a.burst = 0.35 + 3 * c
    const o = hitAt(a),
      p = onScreen(o),
      B = back(),
      r = hand(Math.round(a.T * 100)),
      dir = undefined
    if (c > 0.05) {
      a.booms.push({
        x: p[0],
        y: p[1],
        r: 46 + B.W * 1.05 * c,
        t: 0,
        l: 0.36 + 0.62 * c,
        s: Math.round(a.T * 10),
        dir,
      })
      if (c > 0.6)
        a.booms.push({
          x: p[0],
          y: p[1],
          r: B.W * 1.5 * c,
          t: -0.16,
          l: 0.5 + 0.5 * c,
          s: 7,
          wave: 1,
        })
    }
    const n = Math.round(110 * c * c + 10 * c)
    for (let i = 0; i < n; i++) {
      const h = r() * TAU,
        v = (120 + 620 * r()) * (0.35 + 0.75 * c)
      a.bits.push({
        x: p[0],
        y: p[1],
        vx: Math.cos(h) * v,
        vy: Math.sin(h) * v - 190 * c,
        t: 0,
        l: 0.7 + 1.5 * r() * (0.4 + c),
        z: 1.4 + 3.2 * r() * (0.5 + c * 0.6),
        k: i % 3,
        fl: root.querySelector('.tabs').offsetTop - 3,
      })
    }
    /* the splash itself: chalk water, thrown up and falling back */

    quake(2 + 13 * c)
    const el = root.querySelector('.cnt .n')
    if (c > 0.25)
      el?.animate?.(
        [
          {
            transform: 'none',
          },
          {
            transform: `translateY(${-34 * c}px) rotate(${-5 * c}deg)`,
            offset: 0.3,
            easing: 'ease-in',
          },
          {
            transform: `translateY(${3 * c}px)`,
            offset: 0.72,
          },
          {
            transform: 'none',
          },
        ],
        {
          duration: 460,
          easing: 'cubic-bezier(.2,.8,.3,1)',
        }
      )
  }
  function actDraw(a) {
    const s = {
        ...st(),
      },
      t = REST - 2.4 + a.T,
      hot = toy.heat + a.ch * 7.4,
      c = a.aura,
      B = back(),
      g = B.g,
      k = S.sport,
      p = PLAY[k],
      big = 1 + 1.4 * (1 - Math.exp(-a.burst * 0.55)) + 0.45 * cl(toy.heat / HEAT)
    a.shake = a.ch > 0 ? 0.6 + a.ch * 3.2 : 0
    g.clearRect(0, 0, B.W, B.H)
    const mid = move.P([spot(a), hill(scrollOf(a) + HILL0)]),
      o = onScreen(mid)
    hotly(hot, () => {
      if (c > 0.02) {
        const h = Math.min(o[1] + 30, mix(36, o[1] * 1.12, c ** 1.15)),
          w = mix(24, B.W * 0.4, c) * (1 + 0.12 * a.pulse)
        flame(g, o[0], o[1] + 2, w, h * (1 + 0.14 * a.pulse), t * (1 + 0.5 * c), 29, {
          round: 0,
        })
        sparks(g, o[0], o[1] - 20, w * 1.7, h, t, Math.round(46 * c), 13)
        const l = [o[0], o[1] - 0.5 * move.z],
          n = Math.round(6 + 12 * c)
        for (let j = 0; j < n; j++) {
          const r = hand(j * 17 + 3),
            q = 1 - ((a.T * (1 + 1.2 * c) + r()) % 1),
            h = r() * TAU,
            d = 30 + q * (70 + 130 * c)
          ink(
            g,
            [
              [l[0] + Math.cos(h) * d, l[1] + Math.sin(h) * d],
              [
                l[0] + Math.cos(h) * (d + 10 + 18 * c * q),
                l[1] + Math.sin(h) * (d + 10 + 18 * c * q),
              ],
            ],
            2.4,
            j + 3,
            C.words,
            {
              alpha: 0.75 * c * (1 - q) * Math.min(1, q * 5),
              taper: 3,
            }
          )
        }
      }
      for (const q of a.booms) {
        if (q.t < 0) continue
        if (q.wave) {
          const u = q.t / q.l,
            R = q.r * out(u),
            n = 40
          for (let j = 0; j < n; j++) {
            const h = (j / n) * TAU
            ink(
              g,
              [
                [q.x + Math.cos(h) * R, q.y + Math.sin(h) * R],
                [q.x + Math.cos(h + 0.05) * R * 1.01, q.y + Math.sin(h + 0.05) * R * 1.01],
              ],
              4 * (1 - u) + 1,
              j + 3,
              C.words,
              {
                alpha: (1 - u) * 0.7,
                taper: 3,
              }
            )
          }
        } else blaze(g, q.x, q.y, q.r, q.t / q.l, t, q.s, q.dir)
      }
      /* the same picture carries on past the edges of its box, so nobody is cut off at the top of a jump */
      const G = move.g,
        [x, y] = cvAt(),
        cv = {
          width: move.W,
          height: move.H,
        }
      g.save()
      g.beginPath()
      g.rect(0, 0, B.W, B.H)
      g.rect(x, y, cv.width, cv.height)
      g.clip('evenodd')
      g.translate(x, y)
      move.g = g
      try {
        actScene(move, s, t, {
          A: a,
          pw: big,
          only: 'fire',
        })
        actScene(move, s, t, {
          A: a,
          only: 'athlete',
        })
      } finally {
        move.g = G
        g.restore()
      }
      for (const q of a.bits) {
        const u = 1 - q.t / q.l
        g.fillStyle = q.k === 3 ? C.words : C.hot[q.k]
        g.globalAlpha = Math.min(1, u * 2.4)
        const l = Math.min(9, Math.hypot(q.vx, q.vy) * 0.016)
        g.save()
        g.translate(q.x, q.y)
        g.rotate(Math.atan2(q.vy, q.vx))
        g.beginPath()
        g.ellipse(0, 0, q.z * u + 0.6 + l * 0.5, q.z * u * 0.62 + 0.5, 0, 0, 7)
        g.fill()
        g.restore()
      }
      g.globalAlpha = 1
      actScene(move, s, t, {
        A: a,
        pw: big,
      })
    })
    const n = root.querySelector('.cnt')
    if (n)
      n.style.transform =
        c > 0.5 && a.ch > 0
          ? `translate(${(Math.sin(a.T * 83) * (c - 0.5) * 3.4).toFixed(1)}px,${(Math.cos(a.T * 97) * (c - 0.5) * 2.4).toFixed(1)}px)`
          : ''
    if (toy.pop) {
      ring(
        move.g,
        {
          p: [mid[0], mid[1] - 0.8 * move.z],
        },
        toy.pop,
        64
      )
      toy.pop -= 0.045
      if (toy.pop <= 0) toy.pop = 0
    }
  }
  function actHit(x, y) {
    Object.assign(move, fit(canvas))
    actGeo(move)
    const z = move.z,
      c = move.P([spot(toy.a ?? REST_A()), 1.1]),
      rx = 0.62,
      ry = 1.15
    return Math.abs(x - c[0]) < rx * z + 8 && Math.abs(y - c[1]) < ry * z + 8
  }
  let shown = false
  let picTries = 0
  let picRetry = 0
  const draw = () => {
    C = S.light ? LITE : DARK
    if (!shown || !canvas.clientWidth) return
    if (!ready()) {
      Promise.all(wanted().map(pic)).then(
        () => {
          picTries = 0
          draw()
        },
        () => {
          if (!shown) return
          clearTimeout(picRetry)
          // Stay on the streak after a drop: show(true) will not run again.
          picRetry = setTimeout(draw, picTries++ < 5 ? 3000 : 60000)
        }
      )
      return
    }
    const m = me()
    Object.assign(m, fit(canvas))
    m.scene(st(), REST)
  }
  return {
    set(o) {
      toy.stop()
      cancelAnimationFrame(raf)
      Object.assign(S, o)
      draw()
    },
    /** A new count. `grow` plays it in, otherwise it is just there. */
    week(s, grow) {
      const same = JSON.stringify(s) === JSON.stringify(CUR)
      if (same && !grow) return
      CUR = s
      if (toy.on && !s.gone) return
      toy.stop()
      cancelAnimationFrame(raf)
      C = S.light ? LITE : DARK
      if (grow && !still.matches && ready()) me().grow()
      else draw()
    },
    show(on) {
      if (on === shown) return
      shown = on
      if (on) draw()
      else {
        clearTimeout(picRetry)
        toy.stop()
        cancelAnimationFrame(raf)
      }
    },
    warm() {
      wanted().forEach((url) => Promise.resolve(pic(url)).catch(() => {}))
    },
    redraw() {
      if (!toy.on) draw()
    },
    get playing() {
      return toy.on
    },
  }
}
