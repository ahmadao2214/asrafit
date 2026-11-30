import { createFrameMeter } from '../frameMeter'

describe('createFrameMeter', () => {
  it('reads zero before two frames', () => {
    const meter = createFrameMeter(120)
    expect(meter.read()).toEqual({ fps: 0, avgMs: 0, worstMs: 0, gpuMs: null, samples: 0 })
    meter.frame(100)
    expect(meter.read().samples).toBe(0)
  })

  it('averages intervals and keeps the worst', () => {
    const meter = createFrameMeter(120)
    for (const t of [0, 10, 20, 50, 60]) meter.frame(t)
    const stats = meter.read()
    expect(stats.samples).toBe(4)
    expect(stats.avgMs).toBe(15)
    expect(stats.worstMs).toBe(30)
    expect(stats.fps).toBeCloseTo(1000 / 15)
  })

  it('only keeps the last window of intervals', () => {
    const meter = createFrameMeter(3)
    for (const t of [0, 100, 110, 120, 130]) meter.frame(t)
    const stats = meter.read()
    expect(stats.samples).toBe(3)
    expect(stats.worstMs).toBe(10)
    expect(stats.avgMs).toBe(10)
  })

  it('does not count the gap across a restart', () => {
    const meter = createFrameMeter(120)
    meter.frame(0)
    meter.frame(16)
    meter.restart()
    meter.frame(5000)
    meter.frame(5016)
    expect(meter.read().worstMs).toBe(16)
  })

  it('averages GPU timings', () => {
    const meter = createFrameMeter(120)
    meter.gpu(2)
    meter.gpu(4)
    expect(meter.read().gpuMs).toBe(3)
  })
})
