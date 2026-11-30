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
}

export interface FrameMeter {
  /** One presented frame at `nowMs` (a monotonic clock). */
  frame(nowMs: number): void
  /** One GPU timing, ms. */
  gpu(ms: number): void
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
  stats() {
    let sum = 0
    let max = 0
    for (let i = 0; i < this.count; i++) {
      const v = this.values[i]
      sum += v
      if (v > max) max = v
    }
    return { avg: this.count ? sum / this.count : 0, max }
  }
}

export function createFrameMeter(windowSize = 120): FrameMeter {
  const intervals = new Ring(windowSize)
  const gpuTimes = new Ring(windowSize)
  let last: number | null = null

  return {
    frame(nowMs) {
      if (last !== null) intervals.push(nowMs - last)
      last = nowMs
    },
    gpu(ms) {
      gpuTimes.push(ms)
    },
    restart() {
      last = null
    },
    read() {
      const { avg, max } = intervals.stats()
      return {
        fps: avg > 0 ? 1000 / avg : 0,
        avgMs: avg,
        worstMs: max,
        gpuMs: gpuTimes.count ? gpuTimes.stats().avg : null,
        samples: intervals.count,
      }
    },
  }
}
