import {
  HOLD_MS,
  SETTLE_MS,
  STEP_MS,
  createChalkClap,
  createFrameLoop,
  grainBudget,
  hazeCells,
  heroFontSize,
  samplePoints,
  seededRandom,
  type ChalkClap,
  type Point,
} from '../chalkClapEngine'

const W = 339
const H = 232

/** A block of glyph points standing in for a sampled hero. */
const block = (x0: number, y0: number, w: number, h: number): Point[] => {
  const out: Point[] = []
  for (let y = y0; y < y0 + h; y += 2) for (let x = x0; x < x0 + w; x += 2) out.push([x, y])
  return out
}
const SLIDES = [block(110, 80, 60, 60), block(180, 80, 60, 60), block(140, 40, 40, 40)]

function board(options: Partial<Parameters<typeof createChalkClap>[0]> = {}) {
  const claps: number[] = []
  const changes: number[] = []
  const sim = createChalkClap({
    width: W,
    height: H,
    dark: true,
    slides: SLIDES,
    random: seededRandom(7),
    onClap: (index) => claps.push(index),
    onSlideChange: (index) => changes.push(index),
    ...options,
  })
  let t = 0
  const run = (ms: number) => {
    const end = t + ms
    while (t < end) {
      t += STEP_MS
      sim.step(t)
    }
  }
  return { sim, claps, changes, run, time: () => t }
}

const inBlock = (sim: ChalkClap, pts: readonly Point[]) => {
  const xs = pts.map((p) => p[0])
  const ys = pts.map((p) => p[1])
  const [x0, x1, y0, y1] = [
    Math.min(...xs) - 4,
    Math.max(...xs) + 4,
    Math.min(...ys) - 4,
    Math.max(...ys) + 4,
  ]
  const grains = sim.grains().filter((p) => p.tx !== undefined)
  const inside = grains.filter((p) => p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1)
  return inside.length / Math.max(1, grains.length)
}

/** Hold a finger still past the hold time, then let go: a clap. */
function holdAndClap(b: ReturnType<typeof board>, id = 1) {
  b.sim.pointer('down', id, W / 2, H * 0.8)
  b.run(HOLD_MS + 600)
  b.sim.pointer('up', id, W / 2, H * 0.8)
}

describe('createChalkClap', () => {
  it('opens with two pre-loaded palms that clap into card 0 and settle into its digits', () => {
    const b = board()
    // Frame 0: the palms hold the whole budget, spread across their radius
    const first = b.sim.grains()
    expect(first.length).toBe(2 * Math.floor(grainBudget(W, H) / 2))
    const xs = new Set(first.map((p) => Math.round(p.x)))
    expect(xs.size).toBeGreaterThan(20)
    b.run(800)
    expect(b.claps).toEqual([0])
    expect(b.changes).toEqual([])
    b.run(SETTLE_MS + 1200)
    expect(b.sim.activeIndex()).toBe(0)
    expect(inBlock(b.sim, SLIDES[0])).toBeGreaterThan(0.95)
    // Settled dust has crossed into the marker colour, and the labels are up
    const targeted = b.sim.grains().filter((p) => p.tx !== undefined)
    expect(targeted.every((p) => p.c === 1)).toBe(true)
    expect(b.sim.labelAlpha()).toBeGreaterThan(0.2)
  })

  it('cycles the deck on every later clap and wraps around', () => {
    const b = board()
    b.run(800)
    holdAndClap(b)
    expect(b.sim.activeIndex()).toBe(1)
    b.run(400)
    holdAndClap(b)
    expect(b.sim.activeIndex()).toBe(2)
    b.run(400)
    holdAndClap(b)
    expect(b.sim.activeIndex()).toBe(0)
    expect(b.changes).toEqual([1, 2, 0])
    expect(b.claps).toEqual([0, 1, 2, 0])
    b.run(SETTLE_MS + 1500)
    expect(inBlock(b.sim, SLIDES[0])).toBeGreaterThan(0.9)
  })

  it('still forms a dense next card and full labels after a brisk hold just past HOLD_MS', () => {
    const b = board()
    b.run(SETTLE_MS + 1200)
    b.sim.pointer('down', 1, W / 2, H * 0.75)
    // Just 80 ms past the hold threshold (~6% of a full load)
    b.run(HOLD_MS + 80)
    b.sim.pointer('up', 1, W / 2, H * 0.75)
    expect(b.sim.activeIndex()).toBe(1)
    expect(b.claps).toEqual([0, 1])
    b.run(SETTLE_MS + 1500)
    const targeted = b.sim.grains().filter((p) => p.tx !== undefined)
    expect(targeted.length).toBeGreaterThan(grainBudget(W, H) * 0.4)
    expect(inBlock(b.sim, SLIDES[1])).toBeGreaterThan(0.9)
    expect(b.sim.labelAlpha()).toBe(1)
  })

  it('brings the opening palms together when a finger lands early, and claps once, on the next step', () => {
    const b = board()
    b.run(50)
    b.sim.pointer('down', 1, 20, 20)
    // Nothing fires on the finger itself: the clap is on the next step, where it is seen
    expect(b.claps).toEqual([])
    b.run(STEP_MS)
    expect(b.claps).toEqual([0])
    b.sim.pointer('up', 1, 20, 20)
    b.run(1000)
    expect(b.claps).toEqual([0])
    expect(b.sim.activeIndex()).toBe(0)
  })

  it('reforms the card when a chalk-up is cancelled, without moving on', () => {
    const b = board()
    b.run(SETTLE_MS + 1200)
    b.sim.pointer('down', 1, W / 2, H * 0.8)
    b.run(HOLD_MS + 400)
    // The chalk-up crumbled the digits
    expect(b.sim.grains().some((p) => !p.fall && p.tx !== undefined)).toBe(false)
    b.sim.pointer('cancel', 1, W / 2, H * 0.8)
    expect(b.sim.activeIndex()).toBe(0)
    expect(b.claps).toEqual([0])
    b.run(SETTLE_MS + 1500)
    expect(inBlock(b.sim, SLIDES[0])).toBeGreaterThan(0.95)
    expect(b.sim.grains().filter((p) => p.tx !== undefined).length).toBeGreaterThan(500)
    expect(b.sim.labelAlpha()).toBeGreaterThan(0.2)
    expect(b.sim.settled()).toBe(true)
  })

  it('starts settled on a given card, with no opening clap and no slide change', () => {
    const b = board({ startAt: 2 })
    expect(b.sim.activeIndex()).toBe(2)
    expect(b.claps).toEqual([])
    expect(b.changes).toEqual([])
    expect(inBlock(b.sim, SLIDES[2])).toBe(1)
    expect(b.sim.settled()).toBe(true)
    // The next clap moves on from there
    holdAndClap(b)
    expect(b.sim.activeIndex()).toBe(0)
  })

  it('wipes on a drag: dabs, clear circles, and dust pushed aside that pulls back', () => {
    const b = board()
    b.run(SETTLE_MS + 1200)
    const before = new Map(b.sim.grains().map((p) => [p, [p.x, p.y]]))
    b.sim.pointer('down', 1, 90, 110)
    for (let x = 90; x <= 250; x += 6) {
      b.sim.pointer('move', 1, x, 110)
      b.run(STEP_MS)
    }
    expect(b.sim.dabs().length).toBeGreaterThan(0)
    expect(b.sim.wipes().length).toBeGreaterThan(0)
    const moved = [...before].filter(([p, [x, y]]) => Math.hypot(p.x - x, p.y - y) > 2)
    expect(moved.length).toBeGreaterThan(50)
    expect(b.sim.settled()).toBe(false)
    b.sim.pointer('up', 1, 250, 110)
    // A wipe is not a clap
    expect(b.sim.activeIndex()).toBe(0)
    expect(b.claps).toEqual([0])
    b.run(6000)
    expect(inBlock(b.sim, SLIDES[0])).toBeGreaterThan(0.9)
  })

  it('lets a hesitant or slow drag enter wipe instead of hijacking it into a clap', () => {
    const b = board()
    b.run(SETTLE_MS + 1200)
    b.sim.pointer('down', 1, 90, 110)
    // Pause 220 ms (past the old 140 ms hair-trigger) before starting a gentle wipe
    b.run(220)
    expect(b.sim.grains().some((p) => p.fall)).toBe(false)
    b.sim.pointer('move', 1, 98, 110)
    b.run(STEP_MS)
    expect(b.sim.dabs().length).toBeGreaterThan(0)
    // Even if the finger pauses mid-wipe past HOLD_MS, it stays in wipe and never claps
    b.run(HOLD_MS + 300)
    b.sim.pointer('move', 1, 200, 110)
    b.run(STEP_MS)
    b.sim.pointer('up', 1, 200, 110)
    expect(b.sim.activeIndex()).toBe(0)
    expect(b.claps).toEqual([0])
  })

  it('chalks up on a hold: the old dust crumbles and the palm loads', () => {
    const b = board()
    b.run(SETTLE_MS + 1200)
    b.sim.pointer('down', 1, W / 2, H * 0.8)
    b.run(HOLD_MS - 40)
    expect(b.sim.grains().some((p) => p.fall)).toBe(false)
    b.run(400)
    const grains = b.sim.grains()
    expect(grains.some((p) => p.fall)).toBe(true)
    expect(grains.some((p) => p.tx === undefined && !p.fall)).toBe(true)
    expect(b.sim.labelAlpha()).toBe(0)
  })

  it('claps when two loaded fingers come together', () => {
    const b = board()
    b.run(800)
    b.sim.pointer('down', 1, 80, 150)
    b.sim.pointer('down', 2, 260, 150)
    b.run(HOLD_MS + 500)
    for (let i = 0; i < 30 && b.sim.activeIndex() === 0; i++) {
      b.sim.pointer('move', 1, 80 + i * 4, 150)
      b.sim.pointer('move', 2, 260 - i * 4, 150)
      b.run(STEP_MS)
    }
    expect(b.sim.activeIndex()).toBe(1)
  })

  it('settles so the frame loop can rest, and wakes on the next touch', () => {
    const b = board()
    b.run(1000)
    expect(b.sim.settled()).toBe(false)
    b.run(SETTLE_MS + 2000)
    expect(b.sim.settled()).toBe(true)
    b.sim.pointer('down', 1, 30, 30)
    expect(b.sim.settled()).toBe(false)
    expect(b.sim.activeTouches()).toBe(1)
  })

  it('moves to the next card with no motion for screen readers and keyboards', () => {
    const b = board()
    b.run(500)
    b.sim.next()
    expect(b.sim.activeIndex()).toBe(1)
    expect(b.changes).toEqual([1])
    expect(inBlock(b.sim, SLIDES[1])).toBe(1)
    expect(b.sim.labelAlpha()).toBe(1)
    expect(b.sim.settled()).toBe(true)
  })

  describe('under Reduce Motion', () => {
    it('shows card 0 settled at once, with no burst', () => {
      const b = board({ reduceMotion: true })
      expect(b.claps).toEqual([])
      expect(inBlock(b.sim, SLIDES[0])).toBe(1)
      expect(b.sim.grains().every((p) => p.vx === 0 && p.vy === 0 && p.c === 1)).toBe(true)
      expect(b.sim.labelAlpha()).toBe(1)
      expect(b.sim.settled()).toBe(true)
    })

    it('moves to the next card on a tap, and stays calm on a drag', () => {
      const b = board({ reduceMotion: true })
      b.sim.pointer('down', 1, 50, 50)
      b.sim.pointer('move', 1, 120, 50)
      b.sim.pointer('up', 1, 120, 50)
      expect(b.sim.activeIndex()).toBe(0)
      expect(b.sim.dabs()).toHaveLength(0)
      b.sim.pointer('down', 1, 50, 50)
      b.run(500)
      b.sim.pointer('up', 1, 50, 50)
      expect(b.sim.activeIndex()).toBe(1)
      expect(b.sim.grains().every((p) => p.vx === 0 && p.vy === 0)).toBe(true)
    })
  })
})

describe('updateSlides', () => {
  it('takes a new deck mid-wipe: same card, same dust, no clap, and the next clap moves through it', () => {
    const b = board()
    b.run(SETTLE_MS + 1200)
    expect(b.sim.engaged()).toBe(true)
    holdAndClap(b)
    b.run(SETTLE_MS + 1200)
    expect(b.sim.activeIndex()).toBe(1)
    // A wipe in progress
    b.sim.pointer('down', 7, 90, 110)
    b.sim.pointer('move', 7, 140, 110)
    b.run(STEP_MS)
    const grains = b.sim.grains().length
    const dabs = b.sim.dabs().length
    // Late data puts two cards in front: the card shown is now at index 3
    const next = [
      block(20, 20, 30, 30),
      block(60, 20, 30, 30),
      block(200, 20, 30, 30),
      SLIDES[1],
      SLIDES[2],
    ]
    b.sim.updateSlides(next, 3)
    expect(b.sim.activeIndex()).toBe(3)
    expect(b.sim.grains().length).toBe(grains)
    expect(b.sim.dabs().length).toBe(dabs)
    b.sim.pointer('move', 7, 200, 110)
    b.sim.pointer('up', 7, 200, 110)
    b.run(1000)
    expect(b.claps).toEqual([0, 1])
    expect(b.changes).toEqual([1])
    holdAndClap(b)
    expect(b.sim.activeIndex()).toBe(4)
  })

  it('is not engaged until the opening clap lands or the board is used', () => {
    const b = board()
    expect(b.sim.engaged()).toBe(false)
    b.run(50)
    expect(b.sim.engaged()).toBe(false)
    b.sim.pointer('down', 1, 10, 10)
    expect(b.sim.engaged()).toBe(true)
    const quiet = board()
    quiet.sim.next()
    expect(quiet.sim.engaged()).toBe(true)
  })
})

describe('samplePoints', () => {
  it('keeps every other pixel whose alpha is over 110, and is never empty', () => {
    const w = 6
    const h = 4
    const rgba = new Uint8Array(w * h * 4)
    const set = (x: number, y: number, a: number) => (rgba[(y * w + x) * 4 + 3] = a)
    set(0, 0, 255)
    set(2, 2, 111)
    set(4, 2, 110)
    set(1, 1, 255)
    expect(samplePoints(rgba, w, h)).toEqual([
      [0, 0],
      [2, 2],
    ])
    expect(samplePoints(new Uint8Array(w * h * 4), w, h)).toEqual([[3, 2]])
  })
})

describe('heroFontSize and hazeCells', () => {
  it('sizes short heroes bigger, capped by the board height', () => {
    expect(heroFontSize('sets', W, H)).toBeCloseTo(Math.min(W * 0.54, H * 0.56))
    expect(heroFontSize('volume', 500, H)).toBeCloseTo(H * 0.56)
    expect(heroFontSize('volume', 200, H)).toBeCloseTo(80)
  })

  it('counts grains per 4×4 cell and ignores what is off the board', () => {
    const grain = (x: number, y: number) =>
      ({ x, y, vx: 0, vy: 0, a: 0, rr: 0, c: 0, b: 0, s: 1, dead: false }) as const
    const { cols, rows, cells } = hazeCells(
      8,
      8,
      [grain(1, 1), grain(2, 3), grain(5, 5), grain(-1, 2)],
      []
    )
    expect([cols, rows]).toEqual([2, 2])
    expect([...cells]).toEqual([2, 0, 0, 1])
  })
})

describe('createFrameLoop', () => {
  /** RN and the browser pass a boot-relative `performance.now()`, nowhere near `Date.now()`. */
  function fakeFrames(start = 100) {
    let queued: ((t: number) => void) | null = null
    let t = start
    let requests = 0
    return {
      scheduler: {
        request: (cb: (t: number) => void) => {
          queued = cb
          requests++
          return requests
        },
        cancel: () => {
          queued = null
        },
      },
      /** Run queued frames, 60 a second, until none is queued or `max` have run. */
      run(max: number) {
        let ran = 0
        while (queued && ran < max) {
          const cb = queued
          queued = null
          t += 1000 / 60
          cb(t)
          ran++
        }
        return ran
      },
      pending: () => queued !== null,
    }
  }

  it('steps the board from boot-relative frame timestamps: it claps, settles and stops', () => {
    const claps: number[] = []
    const sim = createChalkClap({
      width: W,
      height: H,
      dark: true,
      slides: SLIDES,
      random: seededRandom(3),
      onClap: (i) => claps.push(i),
    })
    const frames = fakeFrames(100)
    let draws = 0
    const loop = createFrameLoop({ sim, draw: () => draws++, scheduler: frames.scheduler })
    loop.wake()
    frames.run(60)
    expect(loop.time()).toBeGreaterThan(900)
    expect(claps).toEqual([0])
    const ran = frames.run(2000)
    expect(ran).toBeLessThan(2000)
    expect(sim.settled()).toBe(true)
    expect(loop.running()).toBe(false)
    expect(frames.pending()).toBe(false)
    expect(draws).toBe(60 + ran)
  })

  it('advances one step on the first frame after a wake, never a jump', () => {
    const sim = createChalkClap({ width: W, height: H, dark: true, slides: SLIDES, startAt: 0 })
    const frames = fakeFrames(5_000_000)
    const loop = createFrameLoop({ sim, draw: () => {}, scheduler: frames.scheduler })
    loop.wake()
    frames.run(1)
    expect(loop.time()).toBeCloseTo(STEP_MS)
    expect(loop.running()).toBe(false)
    // Waking again after a long pause still advances one step
    sim.pointer('down', 1, 10, 10)
    loop.wake()
    frames.run(1)
    expect(loop.time()).toBeCloseTo(2 * STEP_MS)
    loop.stop()
    expect(frames.pending()).toBe(false)
  })
})
