import { useEffect } from 'react'
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedProps,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated'
import Svg, { Path, Rect, type PathProps } from 'react-native-svg'
import { useReducedMotion } from '../../hooks/useReducedMotion'
import { MOTION } from '../../lib/motion'
import { MUTED_OPACITY, hexWithAlpha, useSystemRoles } from './tokens'

const AnimatedPath = Animated.createAnimatedComponent(Path)
/** A little longer than the check itself, so none of it shows before it is drawn. */
const CHECK_LENGTH = 20

export interface TickMarkProps {
  on: boolean
  /** Not ticked, and the athlete has just been asked to: the box alone turns `marker`. */
  asked?: boolean
  /** Draws the check on when it is ticked, in place of just showing it. */
  drawn?: boolean
}

/** A tick box, 22pt in a 28pt square. The row it sits in carries the role and the label. */
export function TickMark({ on, asked = false, drawn = false }: TickMarkProps) {
  const roles = useSystemRoles()
  const lit = on || asked
  const color = String(lit ? roles.marker : hexWithAlpha(roles.words, MUTED_OPACITY))
  return (
    <Svg width={28} height={28} fill="none">
      <Rect x={3} y={3} width={22} height={22} rx={6} stroke={color} strokeWidth={lit ? 2 : 1.5} />
      {on ? <Check color={color} drawn={drawn} /> : null}
    </Svg>
  )
}

function Check({ color, drawn }: { color: string; drawn: boolean }) {
  const still = useReducedMotion() !== false || !drawn
  const left = useSharedValue(still ? 0 : CHECK_LENGTH)
  useEffect(() => {
    left.value = still
      ? 0
      : withTiming(0, {
          duration: MOTION.instrumentMs,
          easing: Easing.bezier(0.45, 0, 0.25, 1),
          // Reanimated keeps the setting it read at startup; `still` is the current one.
          reduceMotion: ReduceMotion.Never,
        })
  }, [left, still])
  const pen = useAnimatedProps((): Partial<PathProps> => ({ strokeDashoffset: left.value }))
  return (
    <AnimatedPath
      d="M8.5 14.5l4 4 7.5-9"
      stroke={color}
      strokeWidth={2.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeDasharray={[CHECK_LENGTH, CHECK_LENGTH]}
      animatedProps={pen}
    />
  )
}
