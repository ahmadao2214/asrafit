import { BOARD_INK } from '../boardInk/pen'
import type { Pen } from '../boardInk/pen'
import type { KitBoard, KitMoment } from '../brokenKit'
import { KIT_FIX_MS, KIT_REST_MS, drawBrokenKit } from '../brokenKit'
import type { SportSlug } from '../sportTokens'
import { ALL_SPORTS } from '../sportTokens'

const SPORTS: readonly SportSlug[] = ALL_SPORTS
const PHONE: KitBoard = {
  width: 390,
  floor: 366,
  colors: BOARD_INK.chalkboard,
  ground: '#110c08',
}
const BOARDS: readonly KitBoard[] = [
  PHONE,
  { ...PHONE, width: 320, floor: 220 },
  { ...PHONE, width: 820, floor: 500, colors: BOARD_INK.whiteboard, ground: '#fdf7f1' },
]

type Matrix = [number, number, number, number, number, number]
interface Box {
  left: number
  right: number
  top: number
  bottom: number
}

/** One stroke, fill or clip: how it was drawn, and where on the board. */
interface Mark {
  how: string
  xs: number[]
  ys: number[]
}

/** A pen that writes down where every mark lands, and stops at anything a real pen can't draw. */
class RecordingPen implements Pen {
  marks: Mark[] = []
  /** What shows on the board, line widths included and clipping applied. */
  seen: Box = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity }
  depth = 0
  strokeStyle = ''
  fillStyle = ''
  lineWidth = 1
  private at: Matrix = [1, 0, 0, 1, 0, 0]
  private clipBox: Box = { left: -Infinity, right: Infinity, top: -Infinity, bottom: Infinity }
  private saved: { at: Matrix; clipBox: Box; style: [string, string, number] }[] = []
  private last: [number, number] = [0, 0]
  private xs: number[] = []
  private ys: number[] = []

  save() {
    this.depth++
    this.saved.push({
      at: this.at,
      clipBox: this.clipBox,
      style: [this.strokeStyle, this.fillStyle, this.lineWidth],
    })
  }
  restore() {
    this.depth--
    const saved = this.saved.pop()
    if (!saved) throw new Error('restore without a save')
    this.at = saved.at
    this.clipBox = saved.clipBox
    ;[this.strokeStyle, this.fillStyle, this.lineWidth] = saved.style
  }
  translate(x: number, y: number) {
    this.turn([1, 0, 0, 1, x, y])
  }
  rotate(angle: number) {
    this.turn([Math.cos(angle), Math.sin(angle), -Math.sin(angle), Math.cos(angle), 0, 0])
  }
  scale(x: number, y: number) {
    this.turn([x, 0, 0, y, 0, 0])
  }
  beginPath() {
    this.xs = []
    this.ys = []
  }
  moveTo(x: number, y: number) {
    this.add(x, y)
  }
  lineTo(x: number, y: number) {
    this.add(x, y)
  }
  quadraticCurveTo(cx: number, cy: number, x: number, y: number) {
    const [fromX, fromY] = this.last
    this.bezierCurveTo(
      fromX + ((cx - fromX) * 2) / 3,
      fromY + ((cy - fromY) * 2) / 3,
      x + ((cx - x) * 2) / 3,
      y + ((cy - y) * 2) / 3,
      x,
      y
    )
  }
  bezierCurveTo(ax: number, ay: number, bx: number, by: number, x: number, y: number) {
    const [fromX, fromY] = this.last
    for (let i = 1; i <= 12; i++) {
      const share = i / 12
      const back = 1 - share
      const mix = (from: number, a: number, b: number, to: number) =>
        back ** 3 * from +
        3 * back * back * share * a +
        3 * back * share * share * b +
        share ** 3 * to
      this.add(mix(fromX, ax, bx, x), mix(fromY, ay, by, y))
    }
  }
  arc(x: number, y: number, radius: number, from: number, to: number, back = false) {
    if (back && to > from) to -= Math.PI * 2
    this.ellipse(x, y, radius, radius, 0, from, to)
  }
  ellipse(
    x: number,
    y: number,
    radiusX: number,
    radiusY: number,
    rotation: number,
    from: number,
    to: number
  ) {
    if (!(radiusX >= 0 && radiusY >= 0)) throw new Error(`radius ${radiusX}, ${radiusY}`)
    for (let i = 0; i <= 16; i++) {
      const angle = from + ((to - from) * i) / 16
      const across = Math.cos(angle) * radiusX
      const down = Math.sin(angle) * radiusY
      this.add(
        x + across * Math.cos(rotation) - down * Math.sin(rotation),
        y + across * Math.sin(rotation) + down * Math.cos(rotation)
      )
    }
  }
  roundRect(x: number, y: number, width: number, height: number, radius: number) {
    if (!(width >= 0 && height >= 0 && radius >= 0)) throw new Error('a box inside out')
    this.add(x, y)
    this.add(x + width, y)
    this.add(x + width, y + height)
    this.add(x, y + height)
  }
  closePath() {}
  svgPath(d: string) {
    this.beginPath()
    if (/[^MLHVCQZ\d\s.,-]/.test(d)) throw new Error(`not a path: ${d.slice(0, 60)}`)
    for (const [, command, rest] of d.matchAll(/([MLHVCQZ])([^MLHVCQZ]*)/g)) {
      const numbers = (rest.match(/-?\d*\.?\d+/g) ?? []).map(Number)
      const next = () => numbers.shift() ?? NaN
      if (command === 'H') this.add(next(), this.last[1])
      if (command === 'V') this.add(this.last[0], next())
      while (numbers.length > 0) {
        if (command === 'C') this.bezierCurveTo(next(), next(), next(), next(), next(), next())
        else if (command === 'Q') this.quadraticCurveTo(next(), next(), next(), next())
        else this.add(next(), next())
      }
    }
  }
  stroke() {
    if (!(this.lineWidth > 0)) throw new Error(`line width ${this.lineWidth}`)
    const scale = Math.hypot(this.at[0], this.at[1])
    this.mark(`stroke ${this.strokeStyle}`, (this.lineWidth * scale) / 2)
  }
  fill(rule = 'nonzero') {
    this.mark(`fill ${this.fillStyle} ${rule}`, 0)
  }
  clip() {
    const path = boxAround(this.xs, this.ys)
    this.clipBox = {
      left: Math.max(this.clipBox.left, path.left),
      right: Math.min(this.clipBox.right, path.right),
      top: Math.max(this.clipBox.top, path.top),
      bottom: Math.min(this.clipBox.bottom, path.bottom),
    }
  }
  setLineDash(pattern: readonly number[]) {
    if (!pattern.every((length) => length > 0)) throw new Error(`dash ${pattern.join(' ')}`)
  }

  private turn([a, b, c, d, e, f]: Matrix) {
    const [ma, mb, mc, md, me, mf] = this.at
    this.at = [
      ma * a + mc * b,
      mb * a + md * b,
      ma * c + mc * d,
      mb * c + md * d,
      ma * e + mc * f + me,
      mb * e + md * f + mf,
    ]
    if (!this.at.every(Number.isFinite)) throw new Error(`moved to ${this.at.join(' ')}`)
  }
  private add(x: number, y: number) {
    const [a, b, c, d, e, f] = this.at
    const boardX = a * x + c * y + e
    const boardY = b * x + d * y + f
    if (!Number.isFinite(boardX) || !Number.isFinite(boardY)) throw new Error(`point ${x}, ${y}`)
    this.last = [x, y]
    this.xs.push(boardX)
    this.ys.push(boardY)
  }
  private mark(how: string, reach: number) {
    if (/NaN|Infinity|undefined/.test(how)) throw new Error(how)
    if (this.xs.length === 0) throw new Error(`${how} with no path`)
    this.marks.push({ how: how.replace(/[\d.]+\)$/, 'alpha)'), xs: this.xs, ys: this.ys })
    const path = boxAround(this.xs, this.ys)
    const { clipBox, seen } = this
    // dust that has started to fade may drift off the side
    const alpha = Number(/([\d.]+)\)$/.exec(how)?.[1] ?? 1)
    if (how.startsWith('stroke') && alpha < 0.65) return
    seen.left = Math.min(seen.left, Math.max(clipBox.left, path.left - reach))
    seen.right = Math.max(seen.right, Math.min(clipBox.right, path.right + reach))
    seen.top = Math.min(seen.top, Math.max(clipBox.top, path.top - reach))
    seen.bottom = Math.max(seen.bottom, Math.min(clipBox.bottom, path.bottom + reach))
  }
}

function boxAround(xs: readonly number[], ys: readonly number[]): Box {
  return {
    left: Math.min(...xs),
    right: Math.max(...xs),
    top: Math.min(...ys),
    bottom: Math.max(...ys),
  }
}

function record(
  sport: SportSlug | null,
  moment: Partial<KitMoment>,
  board: KitBoard = PHONE
): RecordingPen {
  const pen = new RecordingPen()
  drawBrokenKit(pen, sport, board, { ms: 0, fixing: false, clock: 0, still: false, ...moment })
  return pen
}

/** The furthest any point moved between two pictures. Infinite if they aren't made of the same marks. */
function movedBetween(a: RecordingPen, b: RecordingPen): number {
  if (a.marks.length !== b.marks.length) return Infinity
  let furthest = 0
  for (let i = 0; i < a.marks.length; i++) {
    const [one, other] = [a.marks[i], b.marks[i]]
    if (one.how !== other.how || one.xs.length !== other.xs.length) return Infinity
    for (let j = 0; j < one.xs.length; j++) {
      const moved = Math.hypot(one.xs[j] - other.xs[j], one.ys[j] - other.ys[j])
      furthest = Math.max(furthest, moved)
    }
  }
  return furthest
}

const TIMES = Array.from({ length: 61 }, (_, i) => i * 73)

/** Every moment a kit goes through: breaking, lying broken, mending, mended, and both stills. */
const MOMENTS: readonly KitMoment[] = [
  ...[false, true].flatMap((fixing) =>
    TIMES.map((ms) => ({ ms, fixing, clock: 5000 + ms, still: false }))
  ),
  ...[false, true].map((fixing) => ({ ms: 0, fixing, clock: 0, still: true })),
]

/** A ball or disc that starts beyond the left edge and flies in. */
const FLIES_IN_UNTIL: Partial<Record<SportSlug, number>> = {
  tennis: 330,
  cricket: 330,
  'ultimate-frisbee': 460,
}

describe('drawBrokenKit', () => {
  it.each(SPORTS)('%s draws at every moment, on every size of board', (sport) => {
    for (const board of BOARDS) {
      for (const moment of MOMENTS) {
        const pen = record(sport, moment, board)
        expect(pen.marks.length).toBeGreaterThan(4)
        expect(pen.depth).toBe(0)
      }
    }
  })

  it.each(SPORTS)('%s stays on the board', (sport) => {
    const outside: string[] = []
    for (const board of BOARDS) {
      for (const moment of MOMENTS) {
        const { left, right, top, bottom } = record(sport, moment, board).seen
        const flyingIn = !moment.fixing && !moment.still && moment.ms < (FLIES_IN_UNTIL[sport] ?? 0)
        const inside =
          (flyingIn || left >= 0) && right <= board.width && top >= 0 && bottom <= board.floor + 12
        if (!inside) {
          const box = [left, right, top, bottom].map((edge) => edge.toFixed(1)).join(' ')
          outside.push(`${board.width}x${board.floor} ${JSON.stringify(moment)}: ${box}`)
        }
      }
    }
    expect(outside.slice(0, 5)).toEqual([])
  })

  it.each(SPORTS)('%s holds one picture with Reduce Motion', (sport) => {
    for (const fixing of [false, true]) {
      const first = record(sport, { still: true, fixing })
      for (const ms of [150, 700, 1600, 9000]) {
        const later = record(sport, { still: true, fixing, ms, clock: ms * 3 })
        expect(movedBetween(first, later)).toBe(0)
      }
    }
  })

  it.each(SPORTS)('%s looks broken, then whole', (sport) => {
    const broken = record(sport, { still: true })
    const whole = record(sport, { still: true, fixing: true })
    expect(movedBetween(broken, whole)).toBeGreaterThan(20)
    // breaking and mending end on those same pictures, give or take a sway in the wind
    expect(movedBetween(record(sport, { ms: 9000 }), broken)).toBeLessThan(6)
    expect(movedBetween(record(sport, { ms: KIT_FIX_MS, fixing: true }), whole)).toBeLessThan(6)
  })

  it.each(SPORTS)('%s starts mending from broken', (sport) => {
    const broken = record(sport, { ms: 9000, clock: 9000 })
    const fixing = record(sport, { ms: 0, fixing: true, clock: 9000 })
    expect(movedBetween(broken, fixing)).toBeLessThan(6)
  })

  it('has mended every kit by KIT_FIX_MS, and not much sooner', () => {
    const leftToMove = (sport: SportSlug, ms: number) =>
      movedBetween(
        record(sport, { fixing: true, ms, clock: 0 }),
        record(sport, { fixing: true, ms: 60_000, clock: 0 })
      )
    expect(SPORTS.filter((sport) => leftToMove(sport, KIT_FIX_MS) > 0.75)).toEqual([])
    expect(SPORTS.some((sport) => leftToMove(sport, KIT_FIX_MS - 200) > 0.75)).toBe(true)
  })

  // the cross-country sign's swing is still fading out, by a tenth of a point
  it('stands still after KIT_REST_MS, unless the kit reads the clock', () => {
    const asksForClock = (sport: SportSlug, fixing: boolean) => {
      let asked = false
      const moment = {
        ms: KIT_REST_MS,
        fixing,
        still: false,
        get clock() {
          asked = true
          return 0
        },
      }
      drawBrokenKit(new RecordingPen(), sport, PHONE, moment)
      return asked
    }
    for (const fixing of [false, true]) {
      const resting = SPORTS.filter((sport) => !asksForClock(sport, fixing))
      expect(resting).toContain('tennis')
      expect(resting).not.toContain('swimming')
      const changed = resting.filter((sport) =>
        [KIT_REST_MS + 50, 7_300, 60_000].some(
          (ms) =>
            movedBetween(
              record(sport, { fixing, ms: KIT_REST_MS }),
              record(sport, { fixing, ms, clock: ms })
            ) > 0.25
        )
      )
      expect(changed).toEqual([])
    }
  })

  it('draws the same picture for the same moment', () => {
    for (const sport of SPORTS) {
      const moment = { ms: 640, clock: 1234 }
      expect(movedBetween(record(sport, moment), record(sport, moment))).toBe(0)
    }
  })

  it('gives every sport its own picture', () => {
    const pictures = SPORTS.map((sport) => JSON.stringify(record(sport, { still: true }).marks))
    expect(new Set(pictures).size).toBe(SPORTS.length)
  })

  it('draws the basketball when there is no sport', () => {
    const moment = { ms: 400 }
    expect(movedBetween(record(null, moment), record('basketball', moment))).toBe(0)
  })

  it('draws nothing on a board that has no size yet', () => {
    expect(record('wrestling', {}, { ...PHONE, width: 0, floor: 0 }).marks).toEqual([])
  })
})
