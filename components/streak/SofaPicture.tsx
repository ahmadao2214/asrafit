import { useCallback, useEffect, useMemo, useReducer, useRef } from 'react'
import { View } from 'react-native'
import { useReducedMotion as useStartupReducedMotion } from 'react-native-reanimated'
import { useReducedMotion } from '../../hooks/useReducedMotion'
import type { Pen } from '../../lib/boardInk'
import { hitFeedback, selectionFeedback } from '../../lib/haptics'
import { SofaPlay } from '../../lib/liveMoves/sofaPlay'
import { streakColors } from '../../lib/streakPicture'
import { LiveAthlete } from '../exercise-figure/LiveAthlete'
import { NO_SCROLL, pictureTouches, type Fingers } from '../pictureTouches'
import { PenCanvas } from './PenCanvas'
import type { StreakPictureProps } from './StreakPicture'
import { useAthleteReady, usePlaying } from './usePlaying'
import { useToySound } from './useToySound'

const SMALL_OVERSIZE = 2
/** How fast its cushions seem to land, in metres a second, and how big it is, for the sound. */
const THUD = { light: 1.6, strong: 4, size: 1.6 }

/**
 * The General Fitness streak: two athletes carry a sofa with a seat for every week, up to ten.
 * After a workout they heave it up, and a kept week drops in another seat. While no fire burns
 * they sit on it.
 *
 * The big one can be played with. Nothing on screen says so, it never changes the streak, and
 * Reduce Motion turns it off.
 */
export function SofaPicture({
  streak,
  scheme,
  athlete,
  ground,
  width,
  height,
  small = false,
  grow = false,
  onGrow,
  room,
  onFailed,
}: StreakPictureProps & {
  /** The athletes can't be drawn at all. */
  onFailed: () => void
}) {
  // The live setting once it answers; until then the one the app started with
  const startupReduced = useStartupReducedMotion()
  const reduced = useReducedMotion() ?? startupReduced
  const [ready, setReady] = useAthleteReady(false)
  // Goes up when the play broke: then there is a new one, at rest
  const [broken, onBroken] = useReducer((times: number) => times + 1, 0)
  const moves = grow && !reduced && !broken
  // Before `usePlaying`: a finger taken off on leaving must find it silent
  const sound = useToySound()
  const {
    weeks,
    fire,
    thisWeek: { trained, toKeep },
  } = streak
  // Reduce Motion turned on in the middle of something starts over, at rest and with no finger on it
  const play = useMemo(
    () =>
      new SofaPlay(
        { weeks, fire, thisWeek: { trained, toKeep } },
        athlete,
        { width, height, small },
        moves,
        (strong) => {
          if (strong) hitFeedback()
          else selectionFeedback()
          sound.hit('soft', strong ? THUD.strong : THUD.light, THUD.size)
        }
      ),
    [weeks, fire, trained, toKeep, athlete, width, height, small, moves, sound, reduced, broken]
  )
  // An iPhone scrolls the page under a finger unless it is told not to
  const hold = room?.hold
  useEffect(() => () => hold?.(false), [hold])
  const drawRef = useRef<((paint: (pen: Pen) => void) => void) | null>(null)
  const draw = useCallback(() => {
    const colors = streakColors(scheme, ground)
    drawRef.current?.((pen) => play.draw(pen, colors))
    hold?.(play.held)
  }, [play, scheme, ground, hold])
  const { live, wake, again } = usePlaying({ play, draw, ready, grow, onGrow, moves, onBroken })

  const touched = () => {
    hold?.(play.held)
    wake()
  }

  const fingers: Fingers = {
    // A touch is reported twice, and only the finger that holds the sofa counts for the sound
    down: (...touch) => {
      const { held } = play
      play.down(...touch)
      if (!held && play.held) sound.touch()
    },
    move: (...touch) => play.move(...touch),
    up: (id) => {
      const { held } = play
      play.up(id)
      if (held && !play.held) sound.lift()
    },
    cancel: () => {
      sound.hush()
      play.cancel()
    },
  }

  const canvas = { width, height }
  const playable = !small && !reduced
  return (
    // What is empty on the left takes no room, so the picture starts where its row does
    <View
      style={[canvas, { marginLeft: -play.spare }, playable && NO_SCROLL]}
      pointerEvents={playable ? 'box-only' : 'none'}
      {...(playable ? pictureTouches(() => (again.current ? fingers : null), touched) : null)}
      testID="streak-sofa"
    >
      <PenCanvas {...canvas} drawRef={drawRef} />
      <LiveAthlete
        figure={play.figure}
        {...canvas}
        scheme={scheme}
        live={live}
        over={small ? SMALL_OVERSIZE : 1}
        onShown={() => setReady(true)}
        onFailed={onFailed}
        testID="streak-athlete"
      />
    </View>
  )
}
