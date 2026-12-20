import { useCallback, useId, useLayoutEffect, useState } from 'react'
import { Platform } from 'react-native'
import Svg, { Defs, Mask, Image as SvgImage, Path } from 'react-native-svg'
import Animated, {
  Easing,
  ReduceMotion,
  cancelAnimation,
  useAnimatedProps,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated'
import outlines from '../../assets/images/brand/outline.json'
import type { Scheme } from '../../lib/sportTokens'

export function splashSource(scheme: Scheme) {
  return scheme === 'chalkboard'
    ? require('../../assets/images/splash-icon.png')
    : require('../../assets/images/splash-whiteboard.png')
}

const AnimatedPath = Animated.createAnimatedComponent(Path)

export const LAUNCH_DRAW_MS = 660

// Use the very same paper as the still. Each mask follows one stroke of
// the chalk drawing, including its turn back to the starting point.
const timings = [
  [0, 449],
  [259, 367],
  [367, 537],
  [537, LAUNCH_DRAW_MS],
]
const strokes = outlines.map(({ points }, index) => {
  const [start, end] = timings[index]
  const length = points
    .slice(1)
    .reduce((total, [x, y], i) => total + Math.hypot(x - points[i][0], y - points[i][1]), 0)
  return { d: 'M' + points.map((p) => p.join(' ')).join('L'), length, start, end }
})

/** Arc-length fraction drawn at normalised time p; inverts the reference's t = u + .067·sin(2πu). */
export function drawnFraction(p: number): number {
  'worklet'
  if (p <= 0) return 0
  if (p >= 1) return 1
  let u = p
  for (let i = 0; i < 4; i++) {
    const f = u + 0.067 * Math.sin(2 * Math.PI * u) - p
    u -= f / (1 + 0.067 * 2 * Math.PI * Math.cos(2 * Math.PI * u))
  }
  return Math.min(1, Math.max(0, u))
}

/**
 * Draws the mark once. Callers mount it only when `useReducedMotion` says motion
 * is allowed, so Reanimated's own answer, read once at startup, is not used.
 */
export function useSplashDraw(presented: boolean, onDrawn?: (finished?: boolean) => void) {
  const ms = useSharedValue(0)
  // Fresco draws memory-cached Android bitmaps without emitting SVG onLoad.
  const [loaded, setLoaded] = useState(Platform.OS === 'android')
  const inkReady = useCallback(() => setLoaded(true), [])
  // Once layout and the first mask are ready, start on the UI thread.
  // Waiting for another JS frame can put the draw behind screen setup.
  useLayoutEffect(() => {
    if (!presented || !loaded) return
    ms.value = withTiming(
      LAUNCH_DRAW_MS,
      { duration: LAUNCH_DRAW_MS, easing: Easing.linear, reduceMotion: ReduceMotion.Never },
      onDrawn
    )
    return () => cancelAnimation(ms)
  }, [presented, loaded, ms, onDrawn])

  return { ms, inkReady }
}

function ChalkStroke({ index, ms }: { index: number; ms: SharedValue<number> }) {
  const { start, end, d, length } = strokes[index]
  const props = useAnimatedProps(() => {
    const drawn = drawnFraction((ms.value - start) / (end - start))
    return { strokeDashoffset: length * (1 - drawn), strokeOpacity: drawn > 0 ? 1 : 0 }
  })
  return (
    <AnimatedPath
      d={d}
      fill="none"
      stroke="white"
      strokeWidth={4.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeDasharray={[length, length]}
      animatedProps={props}
    />
  )
}

// Launch separates the three moving parts for its exit. A loader uses one mask for all four strokes.
export function SplashMark({
  size = 150,
  scheme = 'chalkboard',
  parts = [0, 1, 2, 3],
  onLoad,
  ms,
}: {
  size?: number
  scheme?: Scheme
  onLoad?: () => void
  parts?: readonly number[]
  ms: SharedValue<number>
}) {
  const mask = 'af' + useId().replace(/[^a-zA-Z0-9]/g, '')
  const imageId = mask + 'ink'
  useLayoutEffect(() => {
    // A cached SVG image can finish loading before the browser dispatches
    // load to React. Decode the same bitmap without a second request.
    if (Platform.OS !== 'web' || !onLoad || typeof document === 'undefined') return
    const image = document.querySelector<SVGImageElement & { decode?: () => Promise<void> }>(
      '#' + imageId
    )
    // Older browsers use onLoad. A decode failure still has the boundary timeout.
    void image?.decode?.().then(onLoad, () => {})
  }, [imageId, onLoad])
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <Defs>
        <Mask id={mask} x="0" y="0" width="100" height="100" maskUnits="userSpaceOnUse">
          {parts.map((i) => (
            <ChalkStroke key={i} index={i} ms={ms} />
          ))}
        </Mask>
      </Defs>
      <SvgImage
        id={imageId}
        onLoad={onLoad}
        href={splashSource(scheme)}
        width={100}
        height={100}
        mask={`url(#${mask})`}
      />
    </Svg>
  )
}
