'worklet'
// The curves the sport icons and the position moves are timed with. Everything
// here runs on the UI thread, hence the directive for the whole file.

/** How a keyframe is reached: speeding up, slowing down, steadily, or both ends soft. */
export type Reach = 'in' | 'out' | 'steady' | 'both'
/** A time from 0 to 1, the value then, and how it gets there from the one before. */
export type Keyframe = readonly [at: number, value: number, reach?: Reach]

/** Soft at both ends. */
export function easeBoth(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) ** 2
}

/** Fast, then slowing to a stop. */
export function easeOut(t: number, power = 3): number {
  return 1 - (1 - t) ** power
}

/** Up and back down once, 0 to 1 to 0, the way a thrown ball rises and falls. */
export function arc(t: number): number {
  return 4 * t * (1 - t)
}

/** How far `t` is from `a` to `b`, held at 0 before and 1 after. */
export function span(t: number, a: number, b: number): number {
  return Math.min(1, Math.max(0, (t - a) / (b - a)))
}

/** A short bump, 1 at `at` and gone `width` to either side. For a squash as something lands. */
export function bump(t: number, at: number, width: number): number {
  return Math.max(0, 1 - Math.abs(t - at) / width)
}

export function keyframes(t: number, ...frames: Keyframe[]): number {
  if (t <= frames[0][0]) return frames[0][1]
  for (let i = 1; i < frames.length; i++) {
    const [to, value, reach] = frames[i]
    if (t > to) continue
    const [from, was] = frames[i - 1]
    const u = (t - from) / (to - from)
    const eased =
      reach === 'in' ? u * u : reach === 'out' ? easeOut(u) : reach === 'steady' ? u : easeBoth(u)
    return was + (value - was) * eased
  }
  return frames[frames.length - 1][1]
}

/** One decimal, for a path that is written again on every frame. */
export function short(n: number): number {
  return Math.round(n * 10) / 10
}
