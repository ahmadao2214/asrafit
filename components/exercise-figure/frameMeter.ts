/**
 * Frame-time statistics for the exercise figure, kept outside React state.
 *
 * The host calls `frame()` once per presented frame and `gpu()` when a GPU
 * timing comes back; a readout polls `read()` a few times a second.
 */
export interface FrameStats {
  /** Frames per second, from the average interval. 0 until two frames. */
  fps: number
  /** Average interval between presented frames, ms, over the window. */
  avgMs: number
  /** Longest interval between presented frames, ms, over the window. */
  worstMs: number
  /** Average submit-to-done time per frame, ms (`onSubmittedWorkDone`). Null until measured. */
  gpuMs: number | null
  /** Intervals in the window (at most the window size). */
  samples: number
  /** Median interval between presented frames, ms, over the window. */
  medianMs: number
  /** Share of intervals longer than 1.5 x the target interval (dropped frames), 0..1. */
  dropped: number
  /**
   * GPU ms per pass of the latest timed frame (march, marks, cover, distH, distV, compose),
   * with timing on (development). Null until measured.
   */
  passMs: number[] | null
}

export interface FrameMeter {
  /** One display callback at `nowMs` (before GPU backpressure skips a frame). */
  tick(nowMs: number): void
  /** One presented frame at `nowMs` (a monotonic clock). */
  frame(nowMs: number): void
  /** One GPU timing, ms. */
  gpu(ms: number): void
  /** One frame's GPU timing per pass, ms (timestamp queries). */
  passes(ms: number[]): void
  /** Clear stored per-pass GPU timings (e.g. when GPU timing is switched off). */
  clearPasses(): void
  /** Pin the target frame interval (e.g. 1000/60 or 1000/120), or `null` for auto-detect. */
  setTargetMs(ms: number | null): void
  /** Forget the last frame time, e.g. after a pause, so the gap isn't counted. */
  restart(): void
  read(): FrameStats
}

class Ring {
  private values: Float64Array
  private next = 0
  count = 0
  constructor(size: number) {
    this.values = new Float64Array(size)
  }
  push(v: number) {
    this.values[this.next] = v
    this.next = (this.next + 1) % this.values.length
    if (this.count < this.values.length) this.count++
  }
  stats(over = Infinity) {
    let sum = 0
    let max = 0
    let above = 0
    for (let i = 0; i < this.count; i++) {
      const v = this.values[i]
      sum += v
      if (v > max) max = v
      if (v > over) above++
    }
    return { avg: this.count ? sum / this.count : 0, max, above }
  }
  median() {
    if (!this.count) return 0
    const sorted = Array.from(this.values.subarray(0, this.count)).sort((a, b) => a - b)
    const mid = sorted.length >> 1
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
  }
  percentile(p: number) {
    if (!this.count) return 0
    const sorted = Array.from(this.values.subarray(0, this.count)).sort((a, b) => a - b)
    const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor(sorted.length * p)))
    return sorted[idx]
  }
}

/**
 * `targetMs`: the display's frame interval (16.7 ms at 60 Hz, 8.33 ms at 120 Hz); an interval
 * longer than 1.5 times it counts as a dropped frame. When omitted, detects 120 Hz vs 60 Hz
 * from the display callback cadence (`tick`, unaffected by GPU backpressure), falling back to
 * the 10th-percentile presented interval when `tick` is not fed, so sustained >50% drops at
 * 120 Hz do not shift the target down to 60 Hz.
 */
export function createFrameMeter(windowSize = 120, targetMs?: number): FrameMeter {
  const tickIntervals = new Ring(windowSize)
  const intervals = new Ring(windowSize)
  const gpuTimes = new Ring(windowSize)
  let explicitTarget: number | null = targetMs ?? null
  let passMs: number[] | null = null
  let lastTick: number | null = null
  let last: number | null = null

  return {
    tick(nowMs) {
      if (lastTick !== null) tickIntervals.push(nowMs - lastTick)
      lastTick = nowMs
    },
    frame(nowMs) {
      if (last !== null) intervals.push(nowMs - last)
      last = nowMs
    },
    gpu(ms) {
      gpuTimes.push(ms)
    },
    passes(ms) {
      passMs = ms.slice()
    },
    clearPasses() {
      passMs = null
    },
    setTargetMs(ms) {
      explicitTarget = ms
    },
    restart() {
      lastTick = null
      last = null
    },
    read() {
      const medianMs = intervals.median()
      let effectiveTarget = explicitTarget
      if (effectiveTarget === null) {
        const cadenceMs = tickIntervals.count
          ? tickIntervals.percentile(0.1)
          : intervals.percentile(0.1)
        effectiveTarget = cadenceMs > 0 && cadenceMs <= 10.5 ? 1000 / 120 : 1000 / 60
      }
      const { avg, max, above } = intervals.stats(1.5 * effectiveTarget)
      return {
        fps: avg > 0 ? 1000 / avg : 0,
        avgMs: avg,
        worstMs: max,
        gpuMs: gpuTimes.count ? gpuTimes.stats().avg : null,
        samples: intervals.count,
        medianMs,
        dropped: intervals.count ? above / intervals.count : 0,
        passMs,
      }
    },
  }
}
