import { useEffect, useState } from 'react'
import { YStack } from 'tamagui'
import { Caption, numeric } from '../Typography'
import type { FrameMeter, FrameStats } from './frameMeter'

const fmt = (n: number) => n.toFixed(1)
/** The renderer's passes, in `readTimings()` order. */
const PASS_NAMES = ['march', 'marks', 'cover', 'distH', 'distV', 'compose']

/** Frame-time readout for a `FrameMeter`, refreshed twice a second. */
export function FrameTimeMeter({
  meter,
  intervalMs = 500,
}: {
  meter: FrameMeter
  intervalMs?: number
}) {
  const [stats, setStats] = useState<FrameStats>(() => meter.read())
  useEffect(() => {
    const id = setInterval(() => setStats(meter.read()), intervalMs)
    return () => clearInterval(id)
  }, [meter, intervalMs])

  return (
    <YStack gap="$1" testID="frame-time-meter">
      <Caption style={numeric}>
        {fmt(stats.fps)} fps · avg {fmt(stats.avgMs)} ms · worst {fmt(stats.worstMs)} ms
      </Caption>
      <Caption style={numeric}>
        median {fmt(stats.medianMs)} ms · dropped {fmt(stats.dropped * 100)}%
      </Caption>
      <Caption style={numeric}>
        GPU {stats.gpuMs === null ? '–' : `${fmt(stats.gpuMs)} ms`} per frame · {stats.samples}{' '}
        frames
      </Caption>
      {stats.passMs ? (
        <Caption style={numeric} testID="frame-time-meter-passes">
          GPU passes {fmt(stats.passMs.reduce((a, b) => a + b, 0))} ms ·{' '}
          {stats.passMs.map((ms, i) => `${PASS_NAMES[i] ?? i} ${fmt(ms)}`).join(' · ')}
        </Caption>
      ) : null}
    </YStack>
  )
}
