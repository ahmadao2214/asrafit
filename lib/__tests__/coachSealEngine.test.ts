import { STEP_MS } from '../coachSealEngine'
import {
  DRAG_SLOP,
  ENTRANCE_MS,
  EYEBROW_BASELINE,
  EYEBROW_SPACING,
  HERO_MAX_WIDTH,
  LABEL_MIN_SIZE,
  LANDING_MS,
  LOCK_MS,
  SEAL_INNER_RADIUS,
  SEAL_OVERLAP,
  TICK_COUNT,
  UNIT_BASELINE,
  UNIT_SPACING,
  chordWidth,
  createCoachSeal,
  createSealFrameLoop,
  easeOutCubic,
  eraserSweeps,
  heroLayout,
  labelLayout,
  lcg,
  odometerColumns,
  polar,
  radialTicks,
  scallopRadius,
  sealRing,
  sealScale,
  slateTooth,
  smoothstep,
  splitLabel,
  understrokeLength,
  understrokePoints,
  wrapIndex,
  type CoachSealOptions,
  type LockReason,
  type Measure,
} from '../coachSealEngine'

function seal(options: Partial<CoachSealOptions> = {}) {
  const locks: [number, LockReason][] = []
  const changes: number[] = []
  const sim = createCoachSeal({
    slideCount: 3,
    onLock: (index, reason) => locks.push([index, reason]),
    onSlideChange: (index) => changes.push(index),
    ...options,
  })
  let t = sim.now()
  /** Step the seal 60 times a second for `ms`. */
  const run = (ms: number) => {
    const end = t + ms
    while (t + STEP_MS <= end + 1e-9) {
      t += STEP_MS
      sim.step(t)
    }
  }
  return { sim, locks, changes, run }
}

/**
 * Advance widths close to the real faces': Barlow Condensed Bold digits ~0.5
 * em, Plus Jakarta Sans Bold capitals ~0.72 em.
 */
const measure: Measure = (text, size) => {
  let width = 0
  for (const letter of text) {
    if (/\d/.test(letter)) width += 0.52 * size
    else if (letter === ' ') width += 0.28 * size
    else if (/[.,·/]/.test(letter)) width += 0.3 * size
    else if (/[MW]/.test(letter)) width += 0.9 * size
    else width += 0.72 * size
  }
  return width
}

describe('easing and geometry', () => {
  it('eases and smooths within 0..1', () => {
    expect(easeOutCubic(-1)).toBe(0)
    expect(easeOutCubic(2)).toBe(1)
    expect(easeOutCubic(0.5)).toBeCloseTo(0.875)
    expect(smoothstep(0.5)).toBeCloseTo(0.5)
    expect(smoothstep(3)).toBe(1)
  })

  it('measures angles clockwise from 12 o’clock', () => {
    const [x, y] = polar(0, 10)
    expect(x).toBeCloseTo(0)
    expect(y).toBeCloseTo(-10)
    const [x2, y2] = polar(Math.PI / 2, 10)
    expect(x2).toBeCloseTo(10)
    expect(y2).toBeCloseTo(0)
  })

  it('wraps an index without ever dividing by zero', () => {
    expect(wrapIndex(-1, 3)).toBe(2)
    expect(wrapIndex(3, 3)).toBe(0)
    expect(wrapIndex(5, 1)).toBe(0)
    expect(wrapIndex(5, 0)).toBe(0)
  })

  it('draws a 15-lobe scallop between ~87 and ~95 units', () => {
    let low = Infinity
    let high = -Infinity
    let peaks = 0
    let previous = scallopRadius(-0.001)
    let rising = scallopRadius(0) > previous
    for (let i = 0; i <= 3600; i++) {
      const r = scallopRadius((i / 3600) * Math.PI * 2)
      low = Math.min(low, r)
      high = Math.max(high, r)
      const up = r > previous
      if (rising && !up) peaks++
      rising = up
      previous = r
    }
    expect(low).toBeGreaterThan(85)
    expect(high).toBeLessThan(96)
    expect(peaks).toBe(15)
    expect(scallopRadius(1, 2)).toBeCloseTo(scallopRadius(1) * 2)
    // Lettering's limit sits inside the stroke everywhere
    expect(SEAL_INNER_RADIUS + 2).toBeLessThan(low)
  })

  it('closes the seal past 12 o’clock and drifts the closing stretch outward', () => {
    const full = sealRing(Math.PI * 2, false)
    expect(full.length).toBe(Math.ceil(Math.PI * 2 * 175) + 1)
    const closure = sealRing(SEAL_OVERLAP, true)
    const [x, y] = closure[closure.length - 1]
    const end = Math.hypot(x, y)
    expect(end - scallopRadius(SEAL_OVERLAP)).toBeCloseTo(1.7)
  })

  it('scales the reference board to the strip and centres the seal', () => {
    const fit = sealScale(339, 232)
    expect(fit.scale).toBeCloseTo(232 / 236)
    expect(fit.cx).toBe(169.5)
    expect(fit.cy).toBe(116)
    // A wide board's texture covers all of it
    const wide = sealScale(700, 232)
    expect(wide.halfWidth * 2 * wide.scale).toBeCloseTo(700)
  })

  it('generates the same texture for the same seed', () => {
    const a = eraserSweeps(170, 118, true, lcg(5484))
    const b = eraserSweeps(170, 118, true, lcg(5484))
    expect(a).toEqual(b)
    expect(a).toHaveLength(9)
    expect(a[0].strands).toHaveLength(42)
    // Strands are faint: chalk at most 1.4%, marker 0.9%
    expect(Math.max(...a.flatMap((s) => s.strands.map((x) => x.alpha)))).toBeLessThanOrEqual(0.014)
    const light = eraserSweeps(170, 118, false, lcg(5484))
    expect(Math.max(...light.flatMap((s) => s.strands.map((x) => x.alpha)))).toBeLessThanOrEqual(
      0.009
    )
    expect(slateTooth(170, 118, lcg(1))).toHaveLength(26000)
  })
})

describe('odometerColumns', () => {
  it('rolls each digit into its value between 100 and 520 ms and keeps punctuation still', () => {
    const start = odometerColumns('7,485', 0)
    expect(start.map((c) => c.isDigit)).toEqual([true, false, true, true, true])
    // The comma never moves
    expect(start[1]).toEqual({ char: ',', isDigit: false, offsetY: 0, nextChar: null })
    // Three places to roll for the first digit, four for the second
    expect(start[0].char).toBe('4')
    expect(start[2].char).toBe('0')
    const done = odometerColumns('7,485', 520)
    expect(done.map((c) => c.char).join('')).toBe('7,485')
    expect(done.every((c) => c.offsetY === 0 && c.nextChar === null)).toBe(true)
  })

  it('shows the digit above while a column is between places', () => {
    const mid = odometerColumns('240', 250)
    const rolling = mid.filter((c) => c.offsetY > 0)
    expect(rolling.length).toBeGreaterThan(0)
    for (const column of rolling) {
      expect(column.offsetY).toBeLessThan(1)
      expect(column.nextChar).toBe(String((Number(column.char) + 9) % 10))
    }
  })

  it('staggers digits 22 ms apart', () => {
    // At 110 ms the first digit has started rolling, the fourth not yet
    const early = odometerColumns('1234', 110)
    const later = odometerColumns('1234', 300)
    expect(early[0].char).not.toBe(later[0].char)
  })
})

describe('understrokePoints and radialTicks', () => {
  it('draws nothing before the understroke starts, and the whole width at 1', () => {
    expect(understrokePoints(80, 0, true)).toEqual([])
    const full = understrokePoints(80, 1, false)
    expect(full).toHaveLength(65)
    expect(full[0][0]).toBeCloseTo(-40)
    expect(full[64][0]).toBeCloseTo(40)
    expect(full[0][1]).toBeCloseTo(60)
    const half = understrokePoints(80, 0.5, false, 2)
    expect(half[64][0]).toBeCloseTo(0)
    expect(half[0][1]).toBeCloseTo(120)
  })

  it('sizes the understroke to the unit, within 42 and 118', () => {
    expect(understrokeLength(10)).toBe(42)
    expect(understrokeLength(60)).toBeCloseTo(67.2)
    expect(understrokeLength(200)).toBe(118)
  })

  it('flares twelve ticks out of the seal and retracts them within 200 ms', () => {
    expect(radialTicks(0)).toEqual([])
    expect(radialTicks(LANDING_MS)).toEqual([])
    const flare = radialTicks(60)
    expect(flare).toHaveLength(TICK_COUNT)
    for (const tick of flare) {
      const [a, , c] = tick.points
      expect(Math.hypot(...c)).toBeGreaterThan(Math.hypot(...a))
      expect(Math.hypot(...a)).toBeGreaterThanOrEqual(97 - 1e-9)
      expect(tick.alpha).toBeGreaterThan(0)
    }
    expect(flare.filter((t) => t.words)).toHaveLength(4)
    // Late in their life the ticks have faded and pulled back in
    const late = radialTicks(190)
    expect(late.length).toBeLessThan(TICK_COUNT)
    expect(Math.max(0, ...late.map((t) => t.alpha))).toBeLessThan(0.1)
  })
})

describe('lettering inside the seal', () => {
  /** Every line's lettering, squeezed, stays inside the seal at its baseline. */
  const inside = (layout: ReturnType<typeof labelLayout>) =>
    layout.lines.every(
      (line) => line.width * layout.squeeze <= chordWidth(line.baseline, layout.size) + 1e-6
    )

  it.each([
    'TOTAL VOLUME',
    'LOWER BODY FOUNDATION',
    'UPPER BODY B - DELOAD',
    'NEW EST. 1RM · BACK SQUAT',
    'TOP SET · TRAP BAR DEADLIFT',
    'NEW BEST · ROMANIAN DEADLIFT',
    'GPP · WEEK 4',
    'WEEK 12 COMPLETE',
  ])('fits the eyebrow %s inside the scallop', (eyebrow) => {
    const layout = labelLayout(eyebrow, measure, {
      baseline: EYEBROW_BASELINE,
      spacing: EYEBROW_SPACING,
      wrap: true,
    })
    expect(inside(layout)).toBe(true)
    expect(layout.size).toBeGreaterThanOrEqual(LABEL_MIN_SIZE)
    expect(layout.lines.length).toBeLessThanOrEqual(2)
    // Wrapped lines read top to bottom and keep every word
    const words = (text: string) => text.split(/ · | /)
    expect(layout.lines.flatMap((l) => words(l.text))).toEqual(words(eyebrow))
    // Never over the hero
    for (const line of layout.lines) expect(line.baseline).toBeLessThan(-36)
  })

  it('keeps a short eyebrow on one line at full size', () => {
    const layout = labelLayout('TOTAL VOLUME', measure, {
      baseline: EYEBROW_BASELINE,
      spacing: EYEBROW_SPACING,
      wrap: true,
    })
    expect(layout.lines).toHaveLength(1)
    expect(layout.size).toBe(11)
    expect(layout.lines[0].baseline).toBe(EYEBROW_BASELINE)
  })

  it('wraps a long eyebrow at the dot', () => {
    expect(splitLabel('NEW EST. 1RM · BACK SQUAT')).toEqual(['NEW EST. 1RM', 'BACK SQUAT'])
    expect(splitLabel('LOWER BODY FOUNDATION')).toEqual(['LOWER BODY', 'FOUNDATION'])
    expect(splitLabel('DELOAD')).toBeNull()
  })

  it.each(['LB MOVED', 'SETS LOGGED', 'SESSIONS', 'THIS WEEK', 'REPS LOGGED', 'EXERCISES', 'LB'])(
    'fits the unit %s on one line under the hero',
    (unit) => {
      const layout = labelLayout(unit, measure, {
        baseline: UNIT_BASELINE,
        spacing: UNIT_SPACING,
        wrap: false,
      })
      expect(layout.lines).toHaveLength(1)
      expect(inside(layout)).toBe(true)
    }
  )

  it('squeezes, as a last resort, a single word too long for any size', () => {
    const layout = labelLayout('SUPERCALIFRAGILISTICEXPIALIDOCIOUS', measure, {
      baseline: UNIT_BASELINE,
      spacing: UNIT_SPACING,
      wrap: false,
    })
    expect(layout.size).toBe(LABEL_MIN_SIZE)
    expect(layout.squeeze).toBeLessThan(1)
    expect(inside(layout)).toBe(true)
  })

  it.each(['7,485', '14.2K', '152.5', '100.25', '3 / 3', '5 / 5', '240', '16', '0'])(
    'fits the hero %s across the seal’s waist',
    (hero) => {
      const layout = heroLayout(hero, measure)
      expect(layout.total * layout.squeeze).toBeLessThanOrEqual(HERO_MAX_WIDTH + 1e-6)
      expect(layout.squeeze).toBeGreaterThanOrEqual(0.82 - 1e-9)
      // The hero's corners stay inside the scallop
      const halfWidth = (layout.total * layout.squeeze) / 2
      const corner = Math.hypot(halfWidth, layout.clipTop)
      expect(corner).toBeLessThan(scallopRadius(Math.atan2(halfWidth, -layout.clipTop)))
      // Digits share one cell, so they roll in place
      const digitCells = Array.from(hero)
        .map((letter, i) => (/\d/.test(letter) ? layout.cells[i] : null))
        .filter((cell): cell is number => cell !== null)
      expect(new Set(digitCells).size).toBeLessThanOrEqual(1)
    }
  )

  it('runs short heroes bigger, as the prototype does', () => {
    expect(heroLayout('240', measure).size).toBe(84)
    expect(heroLayout('3 / 3', measure).size).toBe(80)
    expect(heroLayout('7,485', measure).size).toBeLessThanOrEqual(75)
    // Fixed prototype odometer window keeps rolling 80–84 pt digits clear of the unit line
    for (const hero of ['240', '16', '3 / 3', '7,485']) {
      const box = heroLayout(hero, measure)
      expect([hero, box.clipTop, box.clipHeight]).toEqual([hero, -36, 73])
    }
  })

  it('still lays out with a face that measures nothing (fonts still loading)', () => {
    const layout = heroLayout('7,485', () => 0)
    expect(layout.squeeze).toBe(1)
    expect(Number.isFinite(layout.baseline)).toBe(true)
    const label = labelLayout('TOTAL VOLUME', () => 0, {
      baseline: EYEBROW_BASELINE,
      spacing: EYEBROW_SPACING,
      wrap: true,
    })
    expect(label.lines).toHaveLength(1)
  })
})

describe('createCoachSeal', () => {
  it('opens over 860 ms and locks once at 660 ms', () => {
    const { sim, locks, run } = seal()
    expect(sim.settled()).toBe(false)
    expect(sim.engaged()).toBe(false)
    expect(sim.state().phase).toBe('entrance')
    expect(sim.state().sealSweep).toBe(0)
    run(LOCK_MS - 20)
    expect(locks).toEqual([])
    expect(sim.engaged()).toBe(false)
    run(40)
    expect(locks).toEqual([[0, 'entrance']])
    expect(sim.engaged()).toBe(true)
    run(ENTRANCE_MS)
    expect(locks).toHaveLength(1)
    expect(sim.settled()).toBe(true)
    const rest = sim.state()
    expect(rest.phase).toBe('settled')
    expect(rest.elapsed).toBe(ENTRANCE_MS)
    expect(rest.sealSweep).toBeCloseTo(Math.PI * 2 + SEAL_OVERLAP)
    expect(rest.closureSweep).toBeCloseTo(Math.PI * 2)
    expect(rest.understrokeProgress).toBe(1)
    expect(rest.labelAlpha).toBe(1)
    expect(rest.washBloom).toBe(1)
    expect(rest.washPulse).toBeCloseTo(0)
    expect(rest.angle).toBe(0)
  })

  it('follows the opening timeline: wash, odometer, seal, ticks', () => {
    const { sim, run } = seal()
    run(200)
    let s = sim.state()
    expect(s.washBloom).toBeGreaterThan(0.5)
    expect(s.washPulse).toBeGreaterThan(0)
    expect(s.sealSweep).toBe(0)
    expect(s.labelAlpha).toBe(1)
    run(360)
    s = sim.state()
    expect(s.sealSweep).toBeGreaterThan(0)
    expect(s.sealSweep).toBeLessThan(Math.PI * 2)
    expect(s.closureSweep).toBeLessThanOrEqual(0)
    run(150)
    s = sim.state()
    // Ticks flare right after the lock
    expect(s.tickTime).toBeGreaterThan(0)
    expect(s.tickTime).toBeLessThan(LANDING_MS)
    expect(radialTicks(s.tickTime).length).toBeGreaterThan(0)
  })

  it('starts settled under Reduce Motion, never locks and never runs frames', () => {
    const { sim, locks, changes, run } = seal({ reduceMotion: true })
    expect(sim.settled()).toBe(true)
    expect(sim.state().elapsed).toBe(ENTRANCE_MS)
    expect(sim.engaged()).toBe(false)
    run(2000)
    expect(locks).toEqual([])
    // A tap jumps straight to the next card
    sim.pointer('down', 1, 100, 100)
    expect(sim.settled()).toBe(true)
    sim.pointer('up', 1, 100, 100)
    expect(sim.activeIndex()).toBe(1)
    expect(changes).toEqual([1])
    expect(sim.state().angle).toBe(0)
    // Keys jump too
    expect(sim.prev()).toBe(true)
    expect(sim.activeIndex()).toBe(0)
    expect(locks).toEqual([])
    expect(sim.engaged()).toBe(true)
  })

  it('commits a velocity flick under Reduce Motion using pointer timestamps while keeping RAF off', () => {
    const { sim, changes, locks } = seal({ reduceMotion: true })
    sim.pointer('down', 1, 100, 100, 1000)
    sim.pointer('move', 1, 139, 100, 1050)
    sim.pointer('up', 1, 139, 100, 1050)
    expect(sim.now()).toBe(0)
    expect(sim.settled()).toBe(true)
    expect(sim.activeIndex()).toBe(1)
    expect(changes).toEqual([1])
    expect(locks).toEqual([])
  })

  it('starts settled on a card with no opening, no lock and no change', () => {
    const { sim, locks, changes, run } = seal({ startAt: 2 })
    expect(sim.settled()).toBe(true)
    expect(sim.activeIndex()).toBe(2)
    expect(sim.engaged()).toBe(true)
    run(2000)
    expect(locks).toEqual([])
    expect(changes).toEqual([])
    expect(sim.state().displayIndex).toBe(2)
  })

  it('flips forward on a tap, showing the next card past a quarter turn, then lands with one lock', () => {
    const { sim, locks, changes, run } = seal()
    run(1000)
    locks.length = 0
    sim.pointer('down', 1, 100, 100)
    expect(sim.settled()).toBe(false)
    sim.pointer('up', 1, 101, 101)
    // The card commits at once (labels and screen readers move with it)
    expect(sim.activeIndex()).toBe(1)
    expect(changes).toEqual([1])
    expect(sim.state().displayIndex).toBe(0)
    run(250)
    const mid = sim.state()
    expect(Math.abs(mid.angle)).toBeGreaterThan(Math.PI / 2)
    expect(mid.displayIndex).toBe(1)
    expect(Math.abs(mid.rotation)).toBeLessThanOrEqual(Math.PI / 2)
    run(250)
    expect(locks).toEqual([[1, 'flip']])
    const landing = sim.state()
    expect(landing.phase).toBe('flip')
    expect(landing.tickTime).toBeGreaterThanOrEqual(0)
    expect(landing.tickTime).toBeLessThan(LANDING_MS)
    run(400)
    expect(sim.settled()).toBe(true)
    expect(sim.state().angle).toBe(0)
    expect(sim.state().displayIndex).toBe(1)
    expect(locks).toHaveLength(1)
  })

  it('turns with a drag and flips back on a long drag to the left', () => {
    const { sim, locks, changes, run } = seal()
    run(1000)
    locks.length = 0
    sim.pointer('down', 4, 200, 100)
    run(32)
    sim.pointer('move', 4, 180, 100)
    const s = sim.state()
    expect(s.phase).toBe('drag')
    expect(s.angle).toBeLessThan(0)
    expect(Math.abs(s.angle)).toBeLessThan(Math.PI / 2)
    expect(s.displayIndex).toBe(0)
    run(200)
    sim.pointer('move', 4, 60, 100)
    expect(sim.state().angle).toBeLessThan(-Math.PI / 2)
    // Past a quarter turn the face shows the card it is turning to
    expect(sim.state().displayIndex).toBe(2)
    sim.pointer('up', 4, 60, 100)
    expect(changes).toEqual([2])
    run(800)
    expect(locks).toEqual([[2, 'flip']])
    expect(sim.activeIndex()).toBe(2)
    expect(sim.settled()).toBe(true)
  })

  it('springs home from a short, slow drag with no change and no lock', () => {
    const { sim, locks, changes, run } = seal()
    run(1000)
    locks.length = 0
    sim.pointer('down', 1, 100, 100)
    run(500)
    sim.pointer('move', 1, 130, 100)
    run(500)
    sim.pointer('up', 1, 130, 100)
    expect(changes).toEqual([])
    expect(sim.settled()).toBe(false)
    run(400)
    expect(sim.settled()).toBe(true)
    expect(locks).toEqual([])
    expect(sim.activeIndex()).toBe(0)
  })

  it('commits a short drag when it is flicked', () => {
    const { sim, changes, run } = seal()
    run(1000)
    sim.pointer('down', 1, 100, 100)
    run(STEP_MS)
    sim.pointer('move', 1, 108, 100)
    run(STEP_MS)
    sim.pointer('move', 1, 130, 100)
    sim.pointer('up', 1, 130, 100)
    expect(changes).toEqual([1])
  })

  it('cancels a drag (the system took the gesture) with no change and no lock', () => {
    const { sim, locks, changes, run } = seal()
    run(1000)
    locks.length = 0
    sim.pointer('down', 1, 100, 100)
    run(400)
    sim.pointer('cancel', 1, 100, 100)
    run(400)
    expect(changes).toEqual([])
    expect(locks).toEqual([])
    expect(sim.settled()).toBe(true)
  })

  it('tracks only the finger that started the drag', () => {
    const { sim, changes, run } = seal()
    run(1000)
    sim.pointer('down', 1, 100, 100)
    sim.pointer('down', 2, 300, 100)
    sim.pointer('move', 2, 0, 100)
    expect(sim.state().angle).toBe(0)
    sim.pointer('up', 2, 0, 100)
    expect(sim.dragging()).toBe(true)
    expect(changes).toEqual([])
    sim.pointer('up', 1, 100, 100)
    expect(changes).toEqual([1])
  })

  it('keeps velocity finite when moves land in the same instant', () => {
    const { sim, run } = seal()
    run(1000)
    sim.pointer('down', 1, 100, 100)
    sim.pointer('move', 1, 150, 100)
    sim.pointer('move', 1, 160, 100)
    sim.pointer('up', 1, 160, 100)
    run(1000)
    const s = sim.state()
    expect(Number.isFinite(s.angle)).toBe(true)
    expect(sim.settled()).toBe(true)
  })

  it('scales drag travel by the board’s unit', () => {
    const { sim } = seal({ unit: 2 })
    sim.pointer('down', 1, 0, 0)
    sim.pointer('move', 1, 2 * (DRAG_SLOP - 1), 0)
    expect(sim.state().angle).toBe(0)
    sim.pointer('move', 1, 2 * (DRAG_SLOP + 1), 0)
    expect(sim.state().angle).toBeGreaterThan(0)
  })

  it('cuts the opening short on a touch, without a lock, and counts as engaged', () => {
    const { sim, locks, run } = seal()
    run(200)
    sim.pointer('down', 1, 100, 100)
    expect(sim.engaged()).toBe(true)
    expect(sim.state().elapsed).toBe(ENTRANCE_MS)
    sim.pointer('cancel', 1, 100, 100)
    run(1000)
    expect(locks).toEqual([])
    expect(sim.settled()).toBe(true)
  })

  it('lands a flip cut short by the next touch, with its one lock', () => {
    const { sim, locks, changes, run } = seal()
    run(1000)
    locks.length = 0
    sim.next()
    run(100)
    expect(locks).toEqual([])
    sim.pointer('down', 1, 100, 100)
    expect(locks).toEqual([[1, 'flip']])
    sim.pointer('up', 1, 100, 100)
    run(1000)
    expect(changes).toEqual([1, 2])
    expect(locks).toEqual([
      [1, 'flip'],
      [2, 'flip'],
    ])
  })

  it('steps with keys (animated) and screen readers (motionless)', () => {
    const { sim, locks, changes, run } = seal()
    run(1000)
    locks.length = 0
    // A screen reader: a jump, no lock
    expect(sim.next(false)).toBe(true)
    expect(sim.settled()).toBe(true)
    expect(changes).toEqual([1])
    expect(locks).toEqual([])
    // A key: a flip, back to the first card, with a lock
    expect(sim.prev()).toBe(true)
    expect(sim.settled()).toBe(false)
    run(1000)
    expect(changes).toEqual([1, 0])
    expect(locks).toEqual([[0, 'flip']])
    // Nothing steps mid-drag
    sim.pointer('down', 1, 0, 0)
    expect(sim.next()).toBe(false)
  })

  it('never leaves a one-card deck: taps and drags spring home, steps do nothing', () => {
    const { sim, locks, changes, run } = seal({ slideCount: 1 })
    run(1000)
    locks.length = 0
    expect(sim.next()).toBe(false)
    expect(sim.prev(false)).toBe(false)
    sim.pointer('down', 1, 100, 100)
    sim.pointer('up', 1, 100, 100)
    expect(sim.settled()).toBe(true)
    sim.pointer('down', 1, 100, 100)
    run(50)
    sim.pointer('move', 1, 300, 100)
    expect(sim.state().displayIndex).toBe(0)
    sim.pointer('up', 1, 300, 100)
    for (let i = 0; i < 30; i++) {
      run(STEP_MS)
      expect(sim.state().displayIndex).toBe(0)
    }
    expect(sim.activeIndex()).toBe(0)
    expect(changes).toEqual([])
    expect(locks).toEqual([])
  })

  it('takes a new deck mid-drag without moving off the card or locking', () => {
    const { sim, locks, changes, run } = seal()
    run(1000)
    locks.length = 0
    sim.next(false)
    sim.pointer('down', 5, 40, 60)
    sim.pointer('move', 5, 120, 60)
    run(100)
    // Late data: a five-card deck where the card shown is now at 3
    sim.updateSlides(5, 3)
    expect(sim.activeIndex()).toBe(3)
    expect(sim.dragging()).toBe(true)
    expect(sim.slideCount()).toBe(5)
    run(1000)
    expect(locks).toEqual([])
    sim.pointer('move', 5, 200, 60)
    sim.pointer('up', 5, 200, 60)
    run(1000)
    expect(changes).toEqual([1, 4])
    expect(locks).toEqual([[4, 'flip']])
  })

  it('keeps the outgoing face on its card when late cards are inserted mid-flip', () => {
    // 3-card deck [volume(0), sets(1), topSet(2)]: flip topSet -> volume
    const { sim, run } = seal({ startAt: 2 })
    expect(sim.next()).toBe(true)
    run(50)
    expect(sim.outgoingIndex()).toBe(2)
    expect(sim.activeIndex()).toBe(0)
    expect(sim.state().displayIndex).toBe(2)
    // Late data inserts [pr, week] at the front -> volume is 2, topSet is 4
    sim.updateSlides(5, 2, 4)
    expect(sim.state().displayIndex).toBe(4)
    run(220)
    expect(Math.abs(sim.state().angle)).toBeGreaterThan(Math.PI / 2)
    expect(sim.state().displayIndex).toBe(2)
  })

  it('clamps a new deck’s index and survives a deck of one', () => {
    const { sim } = seal()
    sim.updateSlides(2, 7)
    expect(sim.activeIndex()).toBe(1)
    sim.updateSlides(0, 0)
    expect(sim.slideCount()).toBe(1)
    expect(sim.next()).toBe(false)
  })
})

describe('createSealFrameLoop', () => {
  function fakeFrames(start = 5000) {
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
      run(max = 1000) {
        let ran = 0
        while (queued && ran < max) {
          const cb = queued
          queued = null
          t += STEP_MS
          cb(t)
          ran++
        }
        return ran
      },
      requests: () => requests,
      pending: () => queued !== null,
      jump(delta: number) {
        t += delta
      },
    }
  }

  it('runs the opening from frame timestamps and rests once it settles', () => {
    const frames = fakeFrames()
    const locks: number[] = []
    const sim = createCoachSeal({ slideCount: 3, onLock: (i) => locks.push(i) })
    let draws = 0
    const loop = createSealFrameLoop({
      seal: sim,
      draw: () => draws++,
      scheduler: frames.scheduler,
    })
    loop.wake()
    const ran = frames.run()
    expect(ran).toBeGreaterThan(40)
    expect(ran).toBeLessThan(60)
    expect(locks).toEqual([0])
    expect(sim.settled()).toBe(true)
    expect(loop.running()).toBe(false)
    // At rest, no frames at all
    expect(frames.run()).toBe(0)
    expect(draws).toBe(ran)
    loop.stop()
  })

  it('advances one step on the first frame after a wake or long pause, and stop cancels a pending frame', () => {
    const frames = fakeFrames(5_000_000)
    const sim = createCoachSeal({ slideCount: 3 })
    const loop = createSealFrameLoop({ seal: sim, draw: () => {}, scheduler: frames.scheduler })

    loop.wake()
    frames.run(1)
    expect(loop.time()).toBeCloseTo(STEP_MS)
    expect(frames.pending()).toBe(true)

    frames.run()
    expect(sim.settled()).toBe(true)
    expect(loop.running()).toBe(false)
    expect(frames.pending()).toBe(false)

    // Waking after a long pause still advances one step, never a jump
    const settledAt = loop.time()
    frames.jump(60_000)
    sim.next()
    loop.wake()
    frames.run(1)
    expect(loop.time()).toBeCloseTo(settledAt + STEP_MS)
    expect(frames.pending()).toBe(true)

    loop.stop()
    expect(loop.running()).toBe(false)
    expect(frames.pending()).toBe(false)
    loop.wake()
    expect(frames.pending()).toBe(false)
  })

  it('schedules nothing for a seal that starts settled', () => {
    const frames = fakeFrames()
    const sim = createCoachSeal({ slideCount: 3, reduceMotion: true })
    const loop = createSealFrameLoop({ seal: sim, draw: () => {}, scheduler: frames.scheduler })
    expect(loop.running()).toBe(false)
    expect(frames.requests()).toBe(0)
    loop.stop()
  })
})
