/** One finger on a playable move: what it did, and how fast it went as it let go. */
import { Finger } from '../finish/play'
import { TAP_SECONDS, type Act } from './act'

/** A finger that stopped this long before it lifted let go of nothing. */
const STOPPED = 0.06
/** The newest part of its path that says how fast it was. */
const LAST_PART = 0.07
const MOST_PLACES = 80

interface Place {
  /** Seconds. */
  at: number
  x: number
  y: number
}

/** Points a second along its own path. The newest movement counts most. */
export function letGoSpeed(path: readonly Place[], idle: number): [number, number] {
  const end = path[path.length - 1]
  if (!end || idle > STOPPED) return [0, 0]
  let last = path.filter(({ at }) => end.at - at <= LAST_PART)
  if (last.length < 3) last = path.slice(-3)
  let run = 0
  let time = 0
  let x = 0
  let y = 0
  for (let i = 1; i < last.length; i++) {
    const dx = last[i].x - last[i - 1].x
    const dy = last[i].y - last[i - 1].y
    const share = (i / last.length) ** 2
    run += Math.hypot(dx, dy) * share
    time += Math.max(1e-3, last[i].at - last[i - 1].at) * share
    x += dx * share
    y += dy * share
  }
  const length = Math.hypot(x, y)
  if (length < 0.5) return [0, 0]
  return [(x / length) * (run / time), (y / length) * (run / time)]
}

export class ActTouch {
  private readonly finger = new Finger()
  private path: Place[] = []
  /** Seconds since the finger last moved. */
  private idle = 0

  constructor(private readonly act: Act) {}

  advance(dt: number) {
    this.idle += dt
  }

  /** `at` is the time of the touch, in milliseconds. */
  down(id: number, x: number, y: number, at: number) {
    if (this.act.touched) return
    this.finger.down(id, x, y, at)
    this.path = [{ at: at / 1000, x, y }]
    this.idle = 0
    this.act.down()
  }

  move(id: number, x: number, y: number, at: number) {
    if (!this.finger.move(id, x, y, at)) return
    this.path.push({ at: at / 1000, x, y })
    if (this.path.length > MOST_PLACES) this.path = this.path.slice(-MOST_PLACES / 2)
    this.idle = 0
    this.act.drag([x - this.finger.startX, y - this.finger.startY])
  }

  up(id: number) {
    const did = this.finger.up(id)
    if (!did) return
    const [vx, vy] = letGoSpeed(this.path, this.idle)
    this.act.up({ tap: did === 'tap' && this.act.press < TAP_SECONDS, vx, vy })
  }

  /** The system took the finger away. */
  cancel() {
    this.finger.cancel()
    if (this.act.touched) this.act.up({ tap: false, vx: 0, vy: 0 })
  }
}
