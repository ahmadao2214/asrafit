/**
 * The Chalk Clap + Wipe engine behind the finish strip's Pure Board.
 *
 * Framework-free and deterministic for a given random source: the renderers
 * (`components/board/ChalkClapBoard.tsx` on Skia, `.web.tsx` on a canvas)
 * sample each card's hero glyphs into points, feed pointer events in, step the
 * simulation at 60 Hz and draw what it holds. The engine never draws.
 *
 * - The board opens with two pre-loaded palms clapping into card 0.
 * - A drag (more than 6 pt) wipes: striated dabs, clear circles, and the dust
 *   pushed aside, which then pulls back into the digits.
 * - Holding still for 340 ms (or 140 ms with two fingers) chalks up a palm;
 *   letting go (or flicking, or bringing two loaded fingers together) claps,
 *   and every clap after the opening one silently moves to the next card.
 * - Once every grain rests, `settled` turns true so the renderer can stop its
 *   frame loop until the next touch.
 */

export type Point = readonly [number, number]

/** Grain alpha buckets, drawn as four batches per colour. */
export const ALPHA = [0.3, 0.52, 0.76, 0.95] as const

/** One simulation step: the engine runs at a fixed 60 Hz. */
export const STEP_MS = 1000 / 60

/** A single-finger hold longer than this chalks up a palm (forgiving enough for slow wipes). */
export const HOLD_MS = 340

/** Two fingers landing together chalk up faster for a two-handed clap. */
export const TWO_FINGER_HOLD_MS = 140

/** A move further than this from the touch-down point locks into a wipe. */
export const WIPE_SLOP = 6

/** After the last clap, the board can rest once this much time has passed. */
export const SETTLE_MS = 3400

/** Where the hero's baseline sits, as a fraction of the board height. */
export const HERO_BASELINE = 0.63
/** The eyebrow's baseline, as a fraction of the board height. */
export const EYEBROW_BASELINE = 0.17
/** The unit's baseline, as a fraction of the board height. */
export const UNIT_BASELINE = 0.8
export const EYEBROW_SIZE = 11
export const UNIT_SIZE = 19

export interface Grain {
  x: number
  y: number
  vx: number
  vy: number
  /** Angle and radius in the palm. */
  a: number
  rr: number
  /** 0: words colour; 1: marker. */
  c: 0 | 1
  /** Alpha bucket into `ALPHA`. */
  b: 0 | 1 | 2 | 3
  /** Square size, in points. */
  s: number
  dead: boolean
  tx?: number
  ty?: number
  /** Clap time and per-grain pull delay. */
  ct?: number
  d?: number
  fall?: boolean
  fade?: number
  mote?: boolean
  hold?: number
  jx?: number
  jy?: number
}

export interface Dab {
  x: number
  y: number
  w: number
  h: number
  a: number
  born: number
  life: number
}

export interface Wipe {
  x: number
  y: number
  r: number
  born: number
  life: number
}

type HandMode = 'pending' | 'stir' | 'load' | 'done'

interface Stria {
  off: number
  th: number
  a: number
}

interface Hand {
  x: number
  y: number
  sx: number
  sy: number
  t0: number
  born: number
  mode: HandMode
  grains: Grain[]
  vx: number
  vy: number
  acc: number
  demo?: boolean
  stri?: Stria[]
  lstri?: Stria[]
}

export type PointerType = 'down' | 'move' | 'up' | 'cancel'

export interface ChalkClapOptions {
  width: number
  height: number
  /** Chalkboard (dark) or whiteboard. */
  dark: boolean
  /** Sampled glyph points of each card's hero, in deck order. Never empty. */
  slides: readonly (readonly Point[])[]
  reduceMotion?: boolean
  /** Defaults to Math.random; tests pass a seeded one. */
  random?: () => number
  /** A clap landed on `index` (fires for the opening clap too). */
  onClap?: (index: number) => void
  /** The active card changed. */
  onSlideChange?: (index: number) => void
  /**
   * Start settled on this card, with no opening clap: a board rebuilt for a
   * new size keeps the card the athlete is on.
   */
  startAt?: number
}

export interface ChalkClap {
  readonly width: number
  readonly height: number
  pointer(type: PointerType, id: string | number, x: number, y: number): void
  /** Advance the simulation to time `t` (ms). Call at `STEP_MS` intervals. */
  step(t: number): void
  /** Jump to the next card with no motion (screen readers, keyboard, Reduce Motion). */
  next(): void
  /**
   * A new deck for the same board, mid-flight: the dust on screen, any wipe or
   * chalk-up in progress, and the card shown all stay; `activeIndex` is that
   * card's place in the new deck. The next clap moves on through the new deck.
   * Nothing claps, so nothing buzzes.
   */
  updateSlides(next: readonly (readonly Point[])[], activeIndex: number): void
  /** The opening clap has landed, or a finger or screen reader has used the board. */
  engaged(): boolean
  /** The grains to draw this frame: loose dust and any palm being chalked. */
  grains(): Grain[]
  dabs(): readonly Dab[]
  wipes(): readonly Wipe[]
  now(): number
  activeIndex(): number
  /** How much of the eyebrow and unit to show, 0..1. */
  labelAlpha(): number
  /** Nothing moves: the frame loop can pause until the next pointer event. */
  settled(): boolean
  /** Pointer counts held right now. */
  activeTouches(): number
}

export const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v)

const hash = (x: number, y: number) => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453
  return s - Math.floor(s)
}

function vnoise(x: number, y: number) {
  const xi = Math.floor(x)
  const yi = Math.floor(y)
  const xf = x - xi
  const yf = y - yi
  const u = xf * xf * (3 - 2 * xf)
  const v = yf * yf * (3 - 2 * yf)
  const a = hash(xi, yi)
  const b = hash(xi + 1, yi)
  const c = hash(xi, yi + 1)
  const d = hash(xi + 1, yi + 1)
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
}

/** Slate-tooth noise: where chalk catches on the board. */
export const tooth = (x: number, y: number) =>
  0.6 * vnoise(x / 6, y / 1.7) + 0.4 * vnoise(x / 1.6, y / 1.6)

/** Turbulent drift angle at a point and time. */
export function flow(x: number, y: number, t: number) {
  return (
    Math.sin(x * 0.012 + t * 0.0009) * 1.7 +
    Math.cos(y * 0.014 - t * 0.0007) * 1.7 +
    Math.sin((x + y) * 0.006 + t * 0.0004)
  )
}

/**
 * Glyph points from an RGBA buffer (`width × height`, 4 bytes a pixel): every
 * `step`th pixel whose alpha is over 110. Never empty.
 */
export function samplePoints(
  rgba: ArrayLike<number>,
  width: number,
  height: number,
  step = 2
): Point[] {
  const out: Point[] = []
  for (let j = 0; j < height; j += step) {
    for (let i = 0; i < width; i += step) {
      if (rgba[(j * width + i) * 4 + 3] > 110) out.push([i, j])
    }
  }
  if (!out.length) out.push([width / 2, height / 2])
  return out
}

/** A seeded random source (mulberry32), for tests and stable stories. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Grains on the board at once, for a board of this size. */
export const grainBudget = (width: number, height: number) => Math.round((width * height) / 30)

export function createChalkClap(options: ChalkClapOptions): ChalkClap {
  const { width: W, height: H, dark } = options
  // Replaced in place when late data adds cards (`updateSlides`)
  let slides = options.slides
  const R = options.random ?? Math.random
  const reduce = Boolean(options.reduceMotion)
  if (!slides.length) throw new Error('createChalkClap needs at least one slide')

  const MAX = grainBudget(W, H)
  /** Every user clap carries enough chalk to spell a crisp next card, even after a brisk hold. */
  const MIN_CLAP_GRAINS = Math.round(MAX * 0.72)
  const RATE = MAX / (1300 / STEP_MS)
  const PSTEP = 2
  const TF = 0.74
  const HOLD_DM = 0.86
  const cx = W * 0.5
  const cy = H * 0.82

  let activeIdx = 0
  let clapsFired = 0
  let touched = false
  let P: Grain[] = []
  let now = 0
  let clapT = -1e9
  let lastLoad = 0
  let boil = -1
  let dabs: Dab[] = []
  let wipes: Wipe[] = []
  let motes = 0
  const hands = new Map<string | number, Hand>()

  const gauss = () => {
    let u = 0
    let v = 0
    while (!u) u = R()
    while (!v) v = R()
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)
  }
  const bucket = (): Grain['b'] => {
    const r = R()
    return r < 0.12 ? 0 : r < 0.32 ? 1 : r < 0.64 ? 2 : 3
  }
  const grainSize = () => (dark ? 1.15 : 1.0) + R() * 0.9
  const shuffle = <T>(a: T[]) => {
    for (let i = a.length - 1; i > 0; i--) {
      const j = (R() * (i + 1)) | 0
      const tmp = a[i]
      a[i] = a[j]
      a[j] = tmp
    }
    return a
  }
  const pickPts = (pts: readonly Point[], n: number): Point[] => {
    const src =
      n <= pts.length
        ? shuffle(pts.slice()).slice(0, n)
        : Array.from({ length: n }, () => pts[(R() * pts.length) | 0])
    return src.map((q) => [q[0] + (R() - 0.5) * PSTEP, q[1] + (R() - 0.5) * PSTEP] as const)
  }

  const newGrain = (x: number, y: number): Grain => ({
    x,
    y,
    vx: 0,
    vy: 0,
    a: R() * 6.2832,
    rr: Math.sqrt(R()),
    c: 0,
    b: bucket(),
    s: R() < 0.04 ? 2.3 + R() : grainSize(),
    dead: false,
  })
  const radius = (h: Hand) => 5 + 26 * Math.sqrt(h.grains.length / MAX)
  const loading = () => [...hands.values()].filter((h) => h.mode === 'load')
  const held = () => loading().reduce((n, h) => n + h.grains.length, 0)
  const striations = (offsets: number[], alpha: number, jitter = 1): Stria[] =>
    offsets.map((o) => ({
      off: o + gauss() * jitter,
      th: 0.6 + R() * 1.3,
      a: alpha * (0.55 + R() * 0.6),
    }))
  const spread = (width: number, n: number) =>
    Array.from({ length: n }, (_, i) => (n === 1 ? 0 : (i / (n - 1) - 0.5) * width))

  function addDabs(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    stri: Stria[],
    life = 1700,
    skip = 0.34
  ) {
    const dx = x1 - x0
    const dy = y1 - y0
    const L = Math.hypot(dx, dy)
    if (L < 0.5) return
    const px = -dy / L
    const py = dx / L
    const steps = Math.ceil(L / 1.4)
    const speed = clamp(L / 18)
    for (let i = 1; i <= steps; i++) {
      const qx = x0 + (dx * i) / steps
      const qy = y0 + (dy * i) / steps
      for (const s of stri) {
        if (s.a < 0.01) continue
        const x = qx + px * s.off
        const y = qy + py * s.off
        const n = tooth(x, y)
        if (n < skip + speed * 0.12) continue
        dabs.push({
          x,
          y,
          w: 1.1 + R() * 1.8,
          h: s.th,
          a: s.a * (0.5 + 0.6 * n),
          born: now,
          life: life * (0.8 + R() * 0.5),
        })
      }
    }
    if (dabs.length > 5500) dabs.splice(0, dabs.length - 5500)
  }

  function mote(x: number, y: number) {
    if (motes > 1100) return
    motes++
    P.push({
      x,
      y,
      vx: gauss() * 0.25,
      vy: -0.05 - R() * 0.2,
      a: 0,
      rr: 0,
      c: 0,
      b: R() < 0.5 ? 0 : 1,
      s: 0.9 + R() * 0.9,
      dead: false,
      mote: true,
      fade: now + 700 + R() * 1300,
    })
  }

  /** Old dust drops off the board while a palm chalks up. */
  function crumble() {
    for (const p of P) {
      if (p.dead || p.fall || p.mote) continue
      p.fall = true
      p.tx = undefined
      p.vx += (R() - 0.5) * 1.2
      p.vy -= R() * 1.5
      p.fade = now + 500 + R() * 900
    }
  }

  function setActive(index: number) {
    if (index === activeIdx) return
    activeIdx = index
    options.onSlideChange?.(index)
  }

  function clap(grains: Grain[], fvx = 0, fvy = 0, ox = cx, oy = cy) {
    if (!grains.length) return
    const burst = grains.slice()
    if (burst.length < MIN_CLAP_GRAINS) {
      const r0 = 5 + 26 * Math.sqrt(MIN_CLAP_GRAINS / MAX)
      for (let k = burst.length; k < MIN_CLAP_GRAINS; k++) {
        const g = newGrain(ox, oy)
        g.x = ox + Math.cos(g.a) * g.rr * r0
        g.y = oy + Math.sin(g.a) * g.rr * r0
        burst.push(g)
      }
    }
    const n = burst.length
    // Every clap after the opening one moves to the next card
    if (clapsFired > 0) setActive((activeIdx + 1) % slides.length)
    clapsFired++
    const pts = slides[activeIdx]
    const nT = Math.round(n * TF)
    const tg = pickPts(pts, nT)
    const power = 0.45 + 0.75 * clamp(n / MAX)
    const fsp = Math.hypot(fvx, fvy)
    const fling = fsp > 3
    const base = fling ? Math.atan2(fvy, fvx) : -Math.PI / 2
    const arc = fling ? Math.PI * 0.7 : Math.PI * 1.6
    const boost = fling ? 1 + Math.min(1.5, fsp / 12) : 1
    burst.forEach((p, i) => {
      const ang = base + (R() - 0.5) * arc
      const sp = (0.15 + Math.pow(R(), 0.6)) * W * 0.028 * power * boost
      p.vx = Math.cos(ang) * sp
      p.vy = Math.sin(ang) * sp * 0.8
      p.ct = now
      p.fall = false
      p.hold = 0
      p.fade = undefined
      p.mote = false
      p.tx = undefined
      const t = i < nT ? tooth(tg[i][0], tg[i][1]) : 0
      if (i < nT && t > 0.2) {
        p.tx = tg[i][0]
        p.ty = tg[i][1]
        p.d = (p.tx / W) * 300 + R() * 300
        p.b = t > 0.6 ? 3 : t > 0.45 ? 2 : t > 0.32 ? 1 : 0
      } else {
        p.fade = now + 1200 + R() * 2400
      }
      P.push(p)
    })
    clapT = now
    lastLoad = n
    options.onClap?.(activeIdx)
  }

  /** The card's dust, already resting in its digits: no burst, no motion. */
  function snapTo(index: number, notify = true) {
    hands.clear()
    dabs = []
    wipes = []
    motes = 0
    P = []
    const pts = slides[index]
    const n = Math.round(MAX * TF)
    const tg = pickPts(pts, n)
    for (let i = 0; i < n; i++) {
      const [x, y] = tg[i]
      const t = tooth(x, y)
      if (t <= 0.2) continue
      const g = newGrain(x, y)
      g.tx = x
      g.ty = y
      g.c = 1
      g.ct = -1e9
      g.d = 0
      g.b = t > 0.6 ? 3 : t > 0.45 ? 2 : t > 0.32 ? 1 : 0
      P.push(g)
    }
    clapT = -1e9
    lastLoad = MAX
    clapsFired = Math.max(1, clapsFired)
    if (notify) setActive(index)
    else activeIdx = index
  }

  /**
   * A cancelled chalk-up (the system took the touch) leaves the board empty:
   * the card's dust drifts back into its digits, on the same card.
   */
  function reform() {
    const pts = slides[activeIdx]
    const n = Math.round(MAX * TF)
    const tg = pickPts(pts, n)
    for (let i = 0; i < n; i++) {
      const [x, y] = tg[i]
      const t = tooth(x, y)
      if (t <= 0.2) continue
      const g = newGrain(x + gauss() * 10, y + gauss() * 10)
      g.tx = x
      g.ty = y
      g.ct = now - 1020
      g.d = R() * 200
      g.b = t > 0.6 ? 3 : t > 0.45 ? 2 : t > 0.32 ? 1 : 0
      P.push(g)
    }
    clapT = now - 2000
    lastLoad = MAX
  }

  function near(
    x: number,
    y: number,
    r: number,
    fn: (p: Grain, d: number, ex: number, ey: number) => void
  ) {
    for (const p of P) {
      if (p.dead || p.mote || p.fall) continue
      const ex = p.x - x
      const ey = p.y - y
      const d2 = ex * ex + ey * ey
      if (d2 < r * r) fn(p, Math.sqrt(d2) || 1, ex, ey)
    }
  }

  function drag(h: Hand, x0: number, y0: number, x1: number, y1: number) {
    const dx = x1 - x0
    const dy = y1 - y0
    const L = Math.hypot(dx, dy)
    if (L < 0.3) return
    const ux = dx / L
    const uy = dy / L
    h.stri = h.stri ?? striations(spread(16, 6), dark ? 0.42 : 0.26)
    addDabs(x0, y0, x1, y1, h.stri, 2000)
    for (let s = 0; s < L; s += 4) {
      wipes.push({
        x: x0 + ux * s,
        y: y0 + uy * s,
        r: 9 + R() * 3,
        born: now,
        life: 1400 + R() * 600,
      })
    }
    if (wipes.length > 900) wipes.splice(0, wipes.length - 900)
    near(x1, y1, 44, (p, d, ex, ey) => {
      const f = 1 - d / 44
      p.vx += (ex / d) * f * 1.5 + dx * 0.06 * f
      p.vy += (ey / d) * f * 1.5 + dy * 0.06 * f
      p.hold = now + 600 + R() * 700
    })
  }

  function release(id: string | number, type: 'up' | 'cancel') {
    const h = hands.get(id)
    if (!h) return
    if (h.mode === 'load') {
      if (type === 'up') clap(h.grains, h.vx, h.vy, h.x, h.y)
      else {
        h.grains.forEach((g) => {
          g.fall = true
          g.fade = now + 600
          P.push(g)
        })
        hands.delete(id)
        const othersLoading = [...hands.values()].some((other) => other.mode === 'load')
        const hero = P.some((p) => !p.dead && !p.fall && p.tx !== undefined)
        if (!othersLoading && !hero) reform()
        return
      }
    } else if (h.mode === 'pending' && type === 'up') {
      // A quick tap puffs the dust away from the finger
      for (const p of P) {
        if (p.dead) continue
        const dx = p.x - h.x
        const dy = p.y - h.y
        const d = Math.hypot(dx, dy) || 1
        if (d < 60) {
          const f = (1 - d / 60) * 5
          p.vx += (dx / d) * f
          p.vy += (dy / d) * f
        }
      }
    }
    hands.delete(id)
  }

  function spawnOpeningClap() {
    for (const [k, h] of hands) if (h.demo) hands.delete(k)
    ;(['demoA', 'demoB'] as const).forEach((id, i) => {
      const h: Hand = {
        demo: true,
        born: now,
        t0: now,
        x: cx + (i ? 1 : -1) * W * 0.18,
        y: cy,
        sx: 0,
        sy: 0,
        mode: 'load',
        grains: [],
        vx: 0,
        vy: 0,
        acc: 0,
      }
      const half = Math.floor(MAX / 2)
      const r0 = 5 + 26 * Math.sqrt(half / MAX)
      // Pre-loaded across the palm on frame 0, never a pinpoint
      for (let k = 0; k < half; k++) {
        const g = newGrain(h.x, h.y)
        g.x = h.x + Math.cos(g.a) * g.rr * r0
        g.y = h.y + Math.sin(g.a) * g.rr * r0
        h.grains.push(g)
      }
      hands.set(id, h)
    })
  }

  if (options.startAt !== undefined)
    snapTo(Math.min(Math.max(0, options.startAt), slides.length - 1), false)
  else if (reduce) snapTo(0)
  else spawnOpeningClap()

  return {
    width: W,
    height: H,
    pointer(type, id, x, y) {
      if (type === 'down') touched = true
      if (reduce) {
        // Reduce Motion: a tap moves to the next card with no motion; drags stay calm
        if (type === 'down')
          hands.set(id, {
            x,
            y,
            sx: x,
            sy: y,
            t0: now,
            born: now,
            mode: 'pending',
            grains: [],
            vx: 0,
            vy: 0,
            acc: 0,
          })
        else if (type === 'move') {
          const h = hands.get(id)
          if (h && Math.hypot(x - h.sx, y - h.sy) > WIPE_SLOP) h.mode = 'stir'
        } else {
          const h = hands.get(id)
          hands.delete(id)
          if (h && type === 'up' && h.mode === 'pending') snapTo((activeIdx + 1) % slides.length)
        }
        return
      }
      if (type === 'down') {
        // A finger landing before the opening palms meet brings them together:
        // they clap on the next step, where the clap is seen (and felt) once
        for (const h of hands.values()) {
          if (!h.demo) continue
          h.x = cx
          h.born = -1e9
        }
        hands.set(id, {
          x,
          y,
          sx: x,
          sy: y,
          t0: now,
          born: now,
          mode: 'pending',
          grains: [],
          vx: 0,
          vy: 0,
          acc: 0,
        })
        return
      }
      const h = hands.get(id)
      if (!h) return
      if (type === 'move') {
        const ox = h.x
        const oy = h.y
        h.vx = x - ox
        h.vy = y - oy
        h.x = x
        h.y = y
        if (h.mode === 'pending' && Math.hypot(x - h.sx, y - h.sy) > WIPE_SLOP) {
          h.mode = 'stir'
          drag(h, h.sx, h.sy, x, y)
        } else if (h.mode === 'stir') drag(h, ox, oy, x, y)
        else if (h.mode === 'load' && !h.demo) {
          h.lstri = h.lstri ?? striations(spread(radius(h) * 0.9, 3), dark ? 0.22 : 0.14)
          addDabs(ox, oy, x, y, h.lstri)
        }
        return
      }
      release(id, type)
    },

    step(t) {
      now = t
      if (reduce) return
      const bf = Math.floor(t / 83)
      const reboil = bf !== boil
      boil = bf
      const liveFingers = [...hands.values()].filter((h) => !h.demo).length
      const holdMs = liveFingers >= 2 ? TWO_FINGER_HOLD_MS : HOLD_MS
      for (const h of hands.values()) {
        if (h.mode === 'pending' && t - h.t0 > holdMs) {
          h.mode = 'load'
          crumble()
        }
        if (h.demo && t - h.born > 160) h.x += (cx - h.x) * 0.18
        if (h.mode === 'load') {
          if (!h.demo) {
            h.acc += RATE
            while (h.acc >= 1 && held() < MAX) {
              h.acc -= 1
              h.grains.push(newGrain(h.x, h.y))
            }
            if (held() >= MAX) h.acc = 0
            h.vx *= 0.6
            h.vy *= 0.6
          }
          const r = radius(h)
          const wob = 1 + Math.sin(t * 0.02) * 0.04
          for (const g of h.grains) {
            if (reboil) {
              g.jx = gauss() * 0.7
              g.jy = gauss() * 0.7
            }
            const gx = h.x + Math.cos(g.a) * g.rr * r * wob + (g.jx ?? 0)
            const gy = h.y + Math.sin(g.a) * g.rr * r * wob + (g.jy ?? 0)
            g.x += (gx - g.x) * 0.3
            g.y += (gy - g.y) * 0.3
          }
        }
      }
      // Two loaded palms (or the opening pair) meeting is a clap
      const L = loading()
      if (L.length >= 2) {
        const [a, b] = L
        if (Math.hypot(a.x - b.x, a.y - b.y) < radius(a) + radius(b) + 8) {
          clap(
            a.grains.concat(b.grains),
            (a.vx + b.vx) / 2,
            (a.vy + b.vy) / 2,
            (a.x + b.x) / 2,
            (a.y + b.y) / 2
          )
          a.grains = []
          b.grains = []
          a.mode = 'done'
          b.mode = 'done'
          for (const [k, h] of hands) if (h.demo) hands.delete(k)
        }
      }
      if (dabs.length) {
        const keep: Dab[] = []
        for (const d of dabs) {
          const age = (now - d.born) / d.life
          if (age >= 1) {
            if (R() < 0.35) mote(d.x, d.y)
            continue
          }
          if (age > 0.55 && R() < 0.012) mote(d.x, d.y)
          keep.push(d)
        }
        dabs = keep
      }
      if (wipes.length) wipes = wipes.filter((w) => now - w.born < w.life)
      for (const p of P) {
        if (p.dead) continue
        if (p.mote) {
          const a = flow(p.x, p.y, t)
          p.vx += Math.cos(a) * 0.025
          p.vy += Math.sin(a) * 0.025 + 0.008
          p.vx *= 0.96
          p.vy *= 0.96
          p.x += p.vx
          p.y += p.vy
          if (now > (p.fade ?? 0)) {
            p.dead = true
            motes--
          }
          continue
        }
        if (p.fall) {
          p.vy += 0.18
          p.vx *= 0.98
          p.x += p.vx
          p.y += p.vy
          if ((p.fade && now > p.fade) || p.y > H + 20) p.dead = true
          continue
        }
        const a = flow(p.x, p.y, t)
        const drift = p.tx !== undefined ? 0.3 : 1
        p.vx += Math.cos(a) * 0.05 * drift
        p.vy += (Math.sin(a) * 0.05 - 0.008) * drift
        const k =
          p.tx !== undefined
            ? clamp((now - (p.ct ?? 0) - 1020 - (p.d ?? 0)) / 660) *
              (p.hold ? clamp((now - p.hold) / 900) : 1)
            : 0
        if (k > 0 && p.tx !== undefined && p.ty !== undefined) {
          p.vx += (p.tx - p.x) * 0.02 * k
          p.vy += (p.ty - p.y) * 0.02 * k
          const dm = 0.9 - 0.14 * k
          p.vx *= dm
          p.vy *= dm
          if (now > (p.ct ?? 0) + 2200 + (p.tx / W) * 440) p.c = 1
        } else {
          const dm = (p.hold ?? 0) > now ? HOLD_DM : 0.955
          p.vx *= dm
          p.vy *= dm
        }
        if (p.fade && now > p.fade) p.dead = true
        p.x += p.vx
        p.y += p.vy
      }
      if (P.length > MAX * 2.5) P = P.filter((p) => !p.dead)
    },

    next() {
      touched = true
      snapTo((activeIdx + 1) % slides.length)
    },

    updateSlides(next, activeIndex) {
      if (!next.length) return
      slides = next
      activeIdx = Math.min(Math.max(0, activeIndex), next.length - 1)
    },

    engaged: () => touched || clapsFired > 0,

    grains() {
      const all: Grain[] = []
      for (const p of P) if (!p.dead) all.push(p)
      for (const h of hands.values()) if (h.mode === 'load') for (const g of h.grains) all.push(g)
      return all
    },
    dabs: () => dabs,
    wipes: () => wipes,
    now: () => now,
    activeIndex: () => activeIdx,
    labelAlpha() {
      if (loading().length > 0) return 0
      return clamp((now - clapT - 2350) / 380) * clamp(lastLoad / (MAX * 0.25))
    },
    settled() {
      if (hands.size || dabs.length || wipes.length || motes > 0) return false
      if (now - clapT <= SETTLE_MS) return false
      for (const p of P) {
        if (p.dead) continue
        if (p.mote || p.fall || p.fade !== undefined || p.tx === undefined) return false
        if (p.hold && now < p.hold + 900) return false
        if (p.vx * p.vx + p.vy * p.vy > 0.01) return false
      }
      return true
    },
    activeTouches: () => [...hands.values()].filter((h) => !h.demo).length,
  }
}

/** The hero's font size on a board, by card kind: short numbers run bigger. */
export const HERO_SIZE_FACTOR = {
  pr: 0.5,
  topSet: 0.5,
  volume: 0.4,
  sets: 0.54,
  reps: 0.5,
  exercises: 0.43,
  week: 0.43,
} as const

export function heroFontSize(kind: keyof typeof HERO_SIZE_FACTOR, width: number, height: number) {
  return Math.min(width * HERO_SIZE_FACTOR[kind], height * 0.56)
}

/** Count, per 4×4 cell, the grains and dabs that make the board's haze. */
export function hazeCells(
  width: number,
  height: number,
  grains: readonly Grain[],
  dabs: readonly Dab[]
) {
  const cw = Math.ceil(width / 4)
  const ch = Math.ceil(height / 4)
  const cells = new Uint16Array(cw * ch)
  const add = (x: number, y: number) => {
    const i = Math.floor(x / 4)
    const j = Math.floor(y / 4)
    if (i < 0 || j < 0 || i >= cw || j >= ch) return
    cells[j * cw + i]++
  }
  for (const p of grains) add(p.x, p.y)
  for (const d of dabs) add(d.x, d.y)
  return { cols: cw, rows: ch, cells }
}

/** Schedules one frame; RN and the browser both pass a `performance.now()` timestamp. */
export type FrameScheduler = {
  request: (callback: (timestamp: number) => void) => number
  cancel: (handle: number) => void
}

export interface FrameLoop {
  /** Run frames until the board settles. Safe to call while running. */
  wake(): void
  stop(): void
  running(): boolean
  /** Simulation time, in ms. */
  time(): number
}

/**
 * Steps a board at a fixed 60 Hz from frame timestamps and draws each frame,
 * stopping once the board settles. Only frame timestamps are compared with
 * each other (never `Date.now()`), and the first frame after a wake advances
 * one step, so a pause never turns into a jump.
 */
export function createFrameLoop(input: {
  sim: ChalkClap
  draw: () => void
  scheduler: FrameScheduler
}): FrameLoop {
  const { sim, draw, scheduler } = input
  let simT = sim.now()
  let acc = 0
  let lastMs: number | null = null
  let handle: number | null = null
  let stopped = false

  const frame = (nowMs: number) => {
    handle = null
    if (stopped) return
    const dt = lastMs === null ? STEP_MS : Math.max(0, Math.min(50, nowMs - lastMs))
    lastMs = nowMs
    acc += dt
    while (acc >= STEP_MS - 1e-9) {
      simT += STEP_MS
      sim.step(simT)
      acc -= STEP_MS
    }
    draw()
    // Rest once the dust has settled: no frames until the next touch
    if (sim.settled()) {
      lastMs = null
      return
    }
    handle = scheduler.request(frame)
  }

  return {
    wake() {
      if (stopped || handle !== null) return
      lastMs = null
      acc = 0
      handle = scheduler.request(frame)
    },
    stop() {
      stopped = true
      if (handle !== null) scheduler.cancel(handle)
      handle = null
    },
    running: () => handle !== null,
    time: () => simT,
  }
}
