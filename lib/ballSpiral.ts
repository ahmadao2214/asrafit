import type { SportMarkLayer } from './sportMarks'

/**
 * A thrown football or rugby ball turns about its long axis. Its outline holds
 * still while the seams and laces roll across it, go round the back and come up
 * the other side. The drawing is flat, so each point of a seam is put back on
 * the ball once, and a turn then moves it round.
 */
export interface SpiralSeam {
  /** The long axis's direction on the mark, as a cosine and a sine. */
  cos: number
  sin: number
  points: readonly SpiralPoint[]
}
/** `starts` a new stroke, `along` the axis, `radius` of the ball there, `angle` round it. */
type SpiralPoint = readonly [starts: boolean, along: number, radius: number, angle: number]

const CENTER = 50

function pointsOf(d: string): { starts: boolean; x: number; y: number }[] {
  return [...d.matchAll(/([ML])(-?[\d.]+) (-?[\d.]+)/g)].map(([, command, x, y]) => ({
    starts: command === 'M',
    x: Number(x),
    y: Number(y),
  }))
}

/**
 * Puts a seam on the ball. `tilt` is the axis in degrees, and `copies` are the
 * angles the same seam is found at, so there is always one coming round.
 */
export function spiralSeam(
  body: SportMarkLayer,
  seam: SportMarkLayer,
  tilt: number,
  copies: readonly number[]
): SpiralSeam {
  const cos = Math.cos((tilt * Math.PI) / 180)
  const sin = Math.sin((tilt * Math.PI) / 180)
  const onAxis = (x: number, y: number) => ({
    along: (x - CENTER) * cos + (y - CENTER) * sin,
    across: -(x - CENTER) * sin + (y - CENTER) * cos,
  })
  const profile = pointsOf(body.d)
    .map(({ x, y }) => onAxis(x, y))
    .filter(({ across }) => across > 0)
    .sort((a, b) => a.along - b.along)
  const radiusAt = (along: number) => {
    if (along <= profile[0].along) return profile[0].across
    for (let i = 1; i < profile.length; i++) {
      const [a, b] = [profile[i - 1], profile[i]]
      if (along > b.along) continue
      return a.across + ((b.across - a.across) * (along - a.along)) / (b.along - a.along || 1)
    }
    return profile[profile.length - 1].across
  }
  const points = copies.flatMap((copy) =>
    pointsOf(seam.d).map(({ starts, x, y }): SpiralPoint => {
      const { along, across } = onAxis(x, y)
      const radius = Math.max(radiusAt(along), 0.1)
      const angle = Math.asin(Math.max(-1, Math.min(1, across / radius)))
      return [starts, along, radius, angle + (copy * Math.PI) / 180]
    })
  )
  return { cos, sin, points }
}

/** Past this the seam is too near the edge to read, and goes round the back. */
const FACING = 0.28

/** The seam after `turns` of the ball. A whole number of turns puts it back where it was drawn. */
export function turnedSeam({ cos, sin, points }: SpiralSeam, turns: number): string {
  'worklet'
  let d = ''
  let drawing = false
  for (const [starts, along, radius, angle] of points) {
    const at = angle + turns * 2 * Math.PI
    if (Math.cos(at) < FACING) {
      drawing = false
      continue
    }
    const across = radius * Math.sin(at)
    const x = Math.round((CENTER + along * cos - across * sin) * 10) / 10
    const y = Math.round((CENTER + along * sin + across * cos) * 10) / 10
    d += `${starts || !drawing ? 'M' : 'L'}${x} ${y}`
    drawing = true
  }
  // Nothing faces us: a path still needs a place to start.
  return d || `M${CENTER} ${CENTER}`
}
