import { useCallback, useLayoutEffect, useId, useState } from 'react'
import { scheduleOnRN } from 'react-native-worklets'
import { MOTION } from '../../lib/motion'
import { sportTheme } from '../../lib/sportTokens'
import { Platform, StyleSheet, View, useWindowDimensions } from 'react-native'
import outlines from '../../assets/images/brand/outline.json'
import Svg, { Defs, Mask, Image as SvgImage, Path } from 'react-native-svg'
import Animated, {
  Easing,
  cancelAnimation,
  useDerivedValue,
  type DerivedValue,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated'

/**
 * The drawing settles onto the welcome mark or hands off to Today.
 *
 * Geometry, timing and exit math follow R01-Tempo "Overlap" and motion/outline/motion.js.
 * The parent owns eligibility, Reduce Motion, the ready signal and unmounting; this component
 * only draws. `exitTo` undefined = draw/hold, object = Daybreak + Handoff onto that button,
 * null = Daybreak only. Both exits run 180 ms; the parent unmounts afterwards.
 */

const brand = sportTheme('basketball', 'chalkboard')
const BASE = brand.instrumentBackground.hex
const COPPER = brand.marker.hex

export const LAUNCH_DRAW_MS = 660
export const LAUNCH_EXIT_MS = MOTION.instrumentMs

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

function bezier(x: number, x1: number, y1: number, x2: number, y2: number): number {
  'worklet'
  if (x <= 0) return 0
  if (x >= 1) return 1
  const v = (t: number, a: number, b: number) =>
    3 * (1 - t) * (1 - t) * t * a + 3 * (1 - t) * t * t * b + t * t * t
  let lo = 0
  let hi = 1
  for (let i = 0; i < 15; i++) {
    const u = (lo + hi) / 2
    if (v(u, x1, x2) < x) lo = u
    else hi = u
  }
  return v((lo + hi) / 2, y1, y2)
}
const pen = (x: number) => {
  'worklet'
  return bezier(x, 0.45, 0, 0.25, 1)
}
const move = (x: number) => {
  'worklet'
  return bezier(x, 0.65, 0, 0.35, 1)
}
const r = (t: number, a: number, b: number) => {
  'worklet'
  return Math.min(1, Math.max(0, (t - a) / (b - a)))
}
const mix = (a: number, b: number, t: number) => {
  'worklet'
  return a + (b - a) * t
}
const ease = (t: number, a: number, b: number) => {
  'worklet'
  const x = r(t, a, b)
  return x * x * (3 - 2 * x)
}
const out = (x: number) => {
  'worklet'
  return 1 - (1 - x) ** 3
}

export type ExitTarget = { x: number; y: number; width: number; height: number }

// Today's scoreboard can put Start at y=386 on a tall phone. Keep the
// drawing above the label when Today mounts early enough to settle.
export function markCenter(height: number) {
  'worklet'
  return Math.min(height / 2, 300)
}

/** The two copper edges start on the same 150-point grid as the drawing. */
export function exitFrame(t: number, w: number, cy: number, target: ExitTarget | null) {
  'worklet'
  const cx = w / 2
  // On a late mount the 81-point mark can still cover Start. Fade the
  // drawing on opaque paper before revealing the button in that case.
  const overlaps = target !== null && cy + 43 >= target.y
  const pass = target !== null && !overlaps
  const up = move(r(t, 0, 0.98))
  const stretch = pen(r(t, 0, 0.63))
  const drop = move(r(t, pass ? 0.14 : 0, 1))
  const top0 = cy - 40.5
  const y = top0 - 43 * stretch - (top0 - 43 + 11.5) * up
  const down0 = cy - 9
  const downY = pass ? mix(down0, target.y, drop) : down0
  return {
    t,
    overlaps,
    lift: pen(r(t, 0, 0.41)),
    stretch,
    drop,
    y,
    downY,
    topDy: y - top0,
    downDy: downY - down0,
    topAlpha: overlaps ? 0 : 1 - pen(r(t, 0.58, 0.96)),
    downAlpha: pass ? 1 - ease(t, 0.83, 1) : 0,
    trail: pass ? 1 - pen(r(t, 0.79, 1)) : 0,
    veil: 1 - out(r(t, overlaps ? 0.41 : 0.23, 0.91)),
    cx,
  }
}

/** One copper horizon: the outline's long top edge plus the tapering short edges and base. */
function horizon(
  isTop: boolean,
  y: number,
  p: number,
  cx: number,
  w: number,
  target: ExitTarget | null,
  offset: number
) {
  'worklet'
  const left = cx + (isTop ? 18 : 21)
  const right = cx + (isTop ? 60 : 43.5)
  const x0 = mix(left, isTop ? -15 : (target?.x ?? 0), p) + offset * 0.3
  const x1 = mix(right, isTop ? w + 15 : target ? target.x + target.width : w, p) + offset * 0.3
  const height = mix(18, 2.6, p)
  const yy = y + offset
  const edge = `M${x0} ${yy}L${x1} ${yy}`
  const rest = `M${x1} ${yy}L${x1 - mix(10.5, 2, p)} ${yy + height}L${x0 + 1.5} ${yy + height}L${x0} ${yy}`
  return { edge, rest, restWeight: 1 - ease(p, 0.59, 0.98) }
}

const HORIZON_STRANDS = [-0.45, 0, 0.42] as const

const AnimatedPath = Animated.createAnimatedComponent(Path)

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

/** One part of the mark in its own centred 150×150 box, so it can lift or slide on its own. */
function MarkPart({
  parts,
  onLoad,
  ms,
  style,
}: {
  onLoad?: () => void
  parts: readonly number[]
  ms: SharedValue<number>
  style: ReturnType<typeof useAnimatedStyle>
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
    <Animated.View pointerEvents="none" style={[styles.mark, style]}>
      <Svg width={150} height={150} viewBox="0 0 100 100">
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
          href={require('../../assets/images/splash-icon.png')}
          width={100}
          height={100}
          mask={`url(#${mask})`}
        />
      </Svg>
    </Animated.View>
  )
}

function HorizonStrand({
  isTop,
  offset,
  part,
  frame,
  w,
  target,
}: {
  isTop: boolean
  offset: number
  part: 'edge' | 'rest'
  frame: DerivedValue<ReturnType<typeof exitFrame>>
  w: number
  target: ExitTarget | null
}) {
  const props = useAnimatedProps(() => {
    const f = frame.value
    const t = f.t
    const p = isTop ? f.stretch : f.drop
    const line = horizon(isTop, isTop ? f.y : f.downY, p, f.cx, w, target, offset)
    const blend = ease(p, 0, 0.14)
    const alpha =
      (isTop ? f.topAlpha : f.downAlpha) * blend * (part === 'edge' ? 1 : line.restWeight)
    return {
      d: part === 'edge' ? line.edge : line.rest,
      strokeOpacity: t > 0 && t < 1 ? alpha * (0.62 + 0.15 * Math.sin(offset * 7)) : 0,
    }
  }, [isTop, offset, part, w, frame, target])
  return (
    <AnimatedPath
      d="M0 0"
      fill="none"
      stroke={COPPER}
      strokeWidth={0.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      animatedProps={props}
    />
  )
}

/** Rect path with the button kept clear (even-odd), so Start Workout shows from the first exit frame. */
function withHole(x: number, y: number, rw: number, rh: number, target: ExitTarget | null) {
  'worklet'
  const outer = `M${x} ${y}H${x + rw}V${y + rh}H${x}Z`
  if (!target) return outer
  const hx = target.x
  const hy = Math.max(target.y, y)
  const bottom = Math.min(target.y + target.height, y + rh)
  if (bottom <= hy) return outer
  return `${outer}M${hx} ${hy}V${bottom}H${hx + target.width}V${hy}Z`
}

export function LaunchArt({
  presented,
  onDrawn,
  onExited,
  exitTo,
  today,
  welcomeMark,
}: {
  presented: boolean
  onDrawn: () => void
  onExited: () => void
  exitTo?: ExitTarget | null
  today: boolean
  welcomeMark: ExitTarget | null
}) {
  const { width: w, height: h } = useWindowDimensions()
  const ms = useSharedValue(0)
  const exit = useSharedValue(0)
  const exiting = exitTo !== undefined
  const target = exitTo ?? null

  // Fresco draws memory-cached Android bitmaps without emitting SVG onLoad.
  const [loaded, setLoaded] = useState(Platform.OS === 'android')
  const inkReady = useCallback(() => setLoaded(true), [])
  // Once layout and the first mask are ready, start on the UI thread.
  // Waiting for another JS frame can put the draw behind screen setup.
  useLayoutEffect(() => {
    if (!presented || !loaded) return
    ms.value = withTiming(
      LAUNCH_DRAW_MS,
      { duration: LAUNCH_DRAW_MS, easing: Easing.linear },
      (finished) => {
        if (finished) scheduleOnRN(onDrawn)
      }
    )
  }, [presented, loaded, ms, onDrawn])

  const settle = useSharedValue(0)
  const todayOffset = useSharedValue(0)
  useLayoutEffect(() => {
    // Freeze the in-flight offset so the mark and both horizons leave together.
    if (exiting) cancelAnimation(todayOffset)
    else if (today)
      todayOffset.value = withTiming(markCenter(h) - h / 2, {
        duration: LAUNCH_EXIT_MS,
        easing: Easing.out(Easing.quad),
      })
  }, [today, exiting, h, todayOffset])

  // A wall-clock timeout can expire before the first frame on a busy launch.
  const settling = welcomeMark !== null
  useLayoutEffect(() => {
    if (!settling && !exiting) return
    const progress = settling ? settle : exit
    progress.value = withTiming(
      1,
      { duration: LAUNCH_EXIT_MS, easing: Easing.linear },
      (finished) => {
        if (finished) scheduleOnRN(onExited)
      }
    )
  }, [settling, exiting, settle, exit, onExited])

  const reveal = useAnimatedStyle(() => ({ opacity: 1 - ease(settle.value, 0.36, 1) }))
  const placement = useAnimatedStyle(() => {
    const t = out(settle.value)
    const scale = welcomeMark ? mix(1, welcomeMark.width / 150, t) : 1
    const offsetY = welcomeMark
      ? (welcomeMark.y + welcomeMark.height / 2 - h / 2) * t
      : todayOffset.value
    return {
      opacity: 1 - ease(settle.value, 0.68, 1),
      transform: [
        { translateX: welcomeMark ? (welcomeMark.x + welcomeMark.width / 2 - w / 2) * t : 0 },
        { translateY: offsetY },
        { scale },
      ],
    }
  }, [welcomeMark, todayOffset, h, w])

  const frame = useDerivedValue(
    () => exitFrame(exit.value, w, h / 2 + todayOffset.value, target),
    [exit, w, h, todayOffset, target]
  )

  // The A and its inner triangle lift 9 pt and fade; each copper outline rides its horizon.
  const aStyle = useAnimatedStyle(() => {
    const lift = frame.value.lift
    return { opacity: 1 - lift, transform: [{ translateY: -9 * lift }] }
  }, [frame])
  const upperStyle = useAnimatedStyle(() => {
    const f = frame.value
    if (f.overlaps) return { opacity: 1 - f.lift, transform: [{ translateY: -9 * f.lift }] }
    return {
      opacity: f.topAlpha * (1 - ease(f.stretch, 0, 0.14)),
      transform: [{ translateY: f.topDy }],
    }
  }, [frame])
  const lowerStyle = useAnimatedStyle(() => {
    const f = frame.value
    if (!target || f.overlaps)
      return { opacity: 1 - f.lift, transform: [{ translateY: -9 * f.lift }] }
    return {
      opacity: f.downAlpha * (1 - ease(f.drop, 0, 0.14)),
      transform: [{ translateY: f.downDy }],
    }
  }, [frame, target])

  // Curtain above the rising horizon, veil over Today, trail below the falling one.
  const curtain = useAnimatedProps(() => {
    const f = frame.value
    const t = f.t
    return { d: withHole(0, -h, w, h + f.y + 1, target), fillOpacity: t < 1 && !f.overlaps ? 1 : 0 }
  }, [frame, w, h, target])
  const veil = useAnimatedProps(() => {
    const f = frame.value
    return { d: withHole(0, 0, w, h, f.overlaps ? null : target), fillOpacity: f.veil }
  }, [frame, w, h, target])
  const trail = useAnimatedProps(() => {
    const f = frame.value
    const t = f.t
    return { d: withHole(0, f.downY - 8, w, h, target), fillOpacity: t < 1 ? f.trail : 0 }
  }, [frame, w, h, target])

  return (
    <View
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden
      testID="launch-art"
    >
      {!exiting && <Animated.View style={[StyleSheet.absoluteFill, styles.base, reveal]} />}
      {exiting ? (
        <Svg pointerEvents="none" style={StyleSheet.absoluteFill} width={w} height={h}>
          <AnimatedPath
            d={withHole(0, 0, w, h, null)}
            fill={BASE}
            fillRule="evenodd"
            animatedProps={veil}
          />
          {target ? (
            <AnimatedPath d="M0 0" fill={BASE} fillRule="evenodd" animatedProps={trail} />
          ) : null}
          <AnimatedPath d="M0 0" fill={BASE} fillRule="evenodd" animatedProps={curtain} />
          {HORIZON_STRANDS.flatMap((o) =>
            (target ? [true, false] : [true]).flatMap((isTop) =>
              (['edge', 'rest'] as const).map((part) => (
                <HorizonStrand
                  key={`${isTop ? 't' : 'b'}${part}${o}`}
                  isTop={isTop}
                  offset={o}
                  part={part}
                  frame={frame}
                  w={w}
                  target={target}
                />
              ))
            )
          )}
        </Svg>
      ) : null}
      <Animated.View pointerEvents="none" style={[styles.center, placement]}>
        <MarkPart parts={[0, 1]} ms={ms} style={aStyle} onLoad={inkReady} />
        <MarkPart parts={[2]} ms={ms} style={upperStyle} />
        <MarkPart parts={[3]} ms={ms} style={lowerStyle} />
      </Animated.View>
    </View>
  )
}

const styles = StyleSheet.create({
  base: { backgroundColor: BASE },
  center: {
    position: 'absolute',
    top: 0,
    right: 0,
    left: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mark: { position: 'absolute', width: 150, height: 150 },
})
