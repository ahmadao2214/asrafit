import { YStack } from 'tamagui'
import { useReducedMotion } from '../../hooks/useReducedMotion'
import { useRememberedSport } from '../../hooks/useRememberAthleteSport'
import { useScreenFocused } from '../../hooks/useScreenFocused'
import { loadingSport } from '../../lib/loadingMark'
import type { Scheme } from '../../lib/sportTokens'
import { LanesMark } from './LanesMark'

export interface SmallLoadingMarkProps {
  /** Leave it out for the athlete's remembered sport. */
  sport?: string | null
  scheme: Scheme
  /** Points across. Much smaller than 100 and the three lines run together. */
  size?: number
  testID?: string
}

/**
 * The loading mark in part of a screen, such as a sheet that is saving. It
 * shows from the first frame. Decoration only: the words beside it carry the
 * status.
 */
export function SmallLoadingMark({
  sport,
  scheme,
  size = 128,
  testID = 'loading-mark',
}: SmallLoadingMarkProps) {
  const reduced = useReducedMotion()
  const remembered = useRememberedSport()
  const focused = useScreenFocused()
  return (
    <YStack testID={testID} width={size} height={size} pointerEvents="none" aria-hidden>
      <LanesMark
        sport={sport === undefined ? remembered : loadingSport(sport)}
        scheme={scheme}
        width={size}
        height={size}
        size={size}
        centerY={size / 2}
        detail={0.5}
        // Unknown Reduce Motion (native's first tick) counts as reduced.
        still={!focused || reduced !== false}
      />
    </YStack>
  )
}
