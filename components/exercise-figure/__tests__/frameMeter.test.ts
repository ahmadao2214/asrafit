import { createFrameMeter } from '../frameMeter'

describe('createFrameMeter', () => {
  it('reads zero before two frames', () => {
    const meter = createFrameMeter(120)
    expect(meter.read()).toEqual({
      fps: 0,
      avgMs: 0,
      worstMs: 0,
      gpuMs: null,
      samples: 0,
      medianMs: 0,
      dropped: 0,
      passMs: null,
    })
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

  it('reports the median interval and the share of dropped frames (over 1.5 x target)', () => {
    const meter = createFrameMeter(120, 16)
    // intervals 16, 16, 40, 16, 25: two over 24 ms
    for (const t of [0, 16, 32, 72, 88, 113]) meter.frame(t)
    const stats = meter.read()
    expect(stats.medianMs).toBe(16)
    expect(stats.dropped).toBeCloseTo(2 / 5)
  })

  it('keeps the latest per-pass GPU times and clears them when timing turns off', () => {
    const meter = createFrameMeter(120)
    meter.passes([1, 0.2, 0.3, 0.1, 0.1, 0.5])
    meter.passes([1.2, 0.2, 0.3, 0.1, 0.1, 0.6])
    expect(meter.read().passMs).toEqual([1.2, 0.2, 0.3, 0.1, 0.1, 0.6])
    meter.clearPasses()
    expect(meter.read().passMs).toBeNull()
  })

  it('auto-detects 120 Hz ProMotion drops when targetMs is omitted', () => {
    const meter = createFrameMeter(120)
    let t = 0
    meter.frame(t)
    // 90 on-time 120 Hz frames (8.333 ms) + 10 dropped 16.667 ms frames
    for (let i = 0; i < 100; i++) {
      t += i % 10 === 9 ? 1000 / 60 : 1000 / 120
      meter.frame(t)
    }
    const stats = meter.read()
    expect(stats.medianMs).toBeCloseTo(1000 / 120, 2)
    expect(stats.dropped).toBeCloseTo(0.1, 5)
  })

  it('still reports 51% drops under sustained 120 Hz load when the median shifts to 16.67 ms', () => {
    const meter = createFrameMeter(120)
    let t = 0
    meter.frame(t)
    // 49 on-time 120 Hz intervals + 51 dropped 16.67 ms intervals
    for (let i = 0; i < 49; i++) {
      t += 1000 / 120
      meter.frame(t)
    }
    for (let i = 0; i < 51; i++) {
      t += 1000 / 60
      meter.frame(t)
    }
    const stats = meter.read()
    expect(stats.medianMs).toBeCloseTo(1000 / 60, 2)
    expect(stats.dropped).toBeCloseTo(0.51, 5)
  })

  it('uses display callback cadence (tick) even when GPU backpressure skips every second 120 Hz frame', () => {
    const meter = createFrameMeter(120)
    const step = 1000 / 120
    meter.tick(0)
    meter.frame(0)
    // 120 Hz display callbacks, but GPU backpressure only presents every other vsync (16.67 ms)
    for (let i = 1; i <= 100; i++) {
      const now = i * step
      meter.tick(now)
      if (i % 2 === 0) meter.frame(now)
    }
    const stats = meter.read()
    expect(stats.medianMs).toBeCloseTo(1000 / 60, 2)
    expect(stats.dropped).toBeCloseTo(1, 5)
  })

  it('allows explicitly switching the target cadence between 60 Hz, 120 Hz and auto', () => {
    const meter = createFrameMeter(120)
    let t = 0
    meter.frame(t)
    for (let i = 0; i < 20; i++) {
      t += 1000 / 60
      meter.frame(t)
    }
    expect(meter.read().dropped).toBe(0)
    meter.setTargetMs(1000 / 120)
    expect(meter.read().dropped).toBe(1)
    meter.setTargetMs(1000 / 60)
    expect(meter.read().dropped).toBe(0)
    meter.setTargetMs(null)
    expect(meter.read().dropped).toBe(0)
  })
})
