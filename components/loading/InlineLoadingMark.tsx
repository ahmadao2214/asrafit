// components/system's Button draws this, and LoadingScreen imports components/system:
// import nothing from ../system or ./index here, or the two become a cycle.
import { useReducedMotion } from '../../hooks/useReducedMotion'
import { useRememberedSport } from '../../hooks/useRememberAthleteSport'
import { useScreenFocused } from '../../hooks/useScreenFocused'
import { loadingSport } from '../../lib/loadingMark'
import { SportLoadingMark } from './SportLoadingMark'

export interface InlineLoadingMarkProps {
  /** Leave it out for the athlete's remembered sport. */
  sport?: string | null
  /** The mark and its ground line. */
  color: string
  /** The surface behind it. */
  ground: string
  /** Points. The box is 1.6 times as tall, for the hop. */
  size?: number
  testID?: string
}

/**
 * The loading animation at the size of a line of text (#238): in a button that
 * is waiting, or beside a line of words. The same hop as the full-screen mark,
 * without its draw-in, so the wait shows from the first frame. The mark is
 * solid, because its tint and thin lines don't read this small. The AsraFit AF
 * hops when no sport is known. Decoration only: the caller carries the status.
 */
export function InlineLoadingMark({
  sport,
  color,
  ground,
  size = 22,
  testID,
}: InlineLoadingMarkProps) {
  const reduced = useReducedMotion()
  const remembered = useRememberedSport()
  const focused = useScreenFocused()
  return (
    <SportLoadingMark
      sport={sport === undefined ? remembered : loadingSport(sport)}
      variant="hop"
      finish="solid"
      size={size}
      color={color}
      words={color}
      ground={ground}
      // Unknown Reduce Motion (native's first tick) counts as reduced. A tab the
      // athlete has left stays mounted, so its button stops moving too.
      still={!focused || reduced !== false}
      testID={testID}
    />
  )
}
