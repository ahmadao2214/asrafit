import { useEffect, useMemo, useRef, useState } from 'react'
import { View } from 'react-native'
import { useReducedMotion as useStartupReducedMotion } from 'react-native-reanimated'
import { useReducedMotion } from '../../hooks/useReducedMotion'
import { useScreenFocused } from '../../hooks/useScreenFocused'
import type { Pen } from '../../lib/boardInk'
import type { Athlete } from '../../lib/exerciseFigure/athlete'
import { captureBoundaryError } from '../../lib/sentry'
import type { Scheme, SportSlug } from '../../lib/sportTokens'
import type { Streak } from '../../lib/streak'
import {
  StreakPlay,
  moveOf,
  streakColors,
  streakLook,
  streakPicture,
  type StreakPicture as Picture,
} from '../../lib/streakPicture'
import type { MoveFigure } from '../../lib/streakPicture/figure'
import { loadWebGPU } from '../exercise-figure/loadWebGPU'
import { PenCanvas } from './PenCanvas'

/** The longest step one frame takes: after a stall the move carries on, it doesn't jump. */
const LONGEST_FRAME = 0.05
/** The fire doesn't wait longer than this for the athlete. */
const ATHLETE_WAIT_MS = 1500

type Paint = ((paint: (pen: Pen) => void) => void) | null

/**
 * The streak as a picture: the sport's ball or the app's own athlete, with the
 * fire behind it. It holds still, or with `grow` plays its move once first.
 * It draws no words and says nothing to a screen reader; whoever shows it does
 * both, with `streakWords` and `streakLabel`.
 */
export function StreakPicture({
  streak,
  sport,
  scheme,
  athlete,
  ground,
  width,
  height,
  small = false,
  grow = false,
  onGrow,
}: {
  streak: Streak
  sport: SportSlug
  scheme: Scheme
  /** `athleteForGender` of the athlete's gender. It goes to the figure and nowhere else. */
  athlete: Athlete
  /** The hex of what the picture is on. */
  ground: string
  width: number
  height: number
  /** Beside a line of words: cropped to what matters. */
  small?: boolean
  grow?: boolean
  /** The move began, or with Reduce Motion the final picture is up. */
  onGrow?: () => void
}) {
  // The live setting once it answers; until then the one the app started with
  const startupReduced = useStartupReducedMotion()
  const reduced = useReducedMotion() ?? startupReduced
  const focused = useScreenFocused()
  const { fire, size, marks } = streakLook(streak)

  // The motions and the rig are loaded only for a sport that shows the athlete
  const figure = useMemo(() => {
    if (!moveOf(sport)) return null
    const { createMoveFigure } =
      require('../../lib/streakPicture/figure') as typeof import('../../lib/streakPicture/figure')
    return createMoveFigure(sport, athlete)
  }, [sport, athlete])
  const picture = useMemo(
    () =>
      streakPicture({
        sport,
        look: { fire, size, marks },
        width,
        height,
        small,
        colors: streakColors(scheme, ground),
        figure,
      }),
    [sport, fire, size, marks, width, height, small, scheme, ground, figure]
  )

  // The fire and the athlete appear together
  const [ready, setReady] = useState(figure === null || loadWebGPU() === null)
  useEffect(() => {
    if (ready) return
    const timer = setTimeout(() => setReady(true), ATHLETE_WAIT_MS)
    return () => clearTimeout(timer)
  }, [ready])

  const moves = grow && !reduced
  const play = useMemo(() => new StreakPlay(moveOf(sport), moves), [sport, moves])
  const [moving, setMoving] = useState(moves)
  const moment = useRef(play.moment)
  const back = useRef<Paint>(null)
  const front = useRef<Paint>(null)
  const began = useRef(onGrow)
  useEffect(() => {
    began.current = onGrow
  }, [onGrow])

  useEffect(() => {
    let frame = 0
    let last = 0
    const draw = () => {
      const now = (moment.current = play.moment)
      back.current?.((pen) => picture.back(pen, now))
      if (picture.front) front.current?.((pen) => picture.front?.(pen, now))
    }
    /** The number matters more than the picture, so a failed drawing only stops. */
    const safely = (work: () => void) => {
      try {
        work()
      } catch (error) {
        setMoving(false)
        captureBoundaryError(error instanceof Error ? error : new Error(String(error)), {
          boundary: 'streak-picture',
        })
      }
    }
    const tick = (now: number) =>
      safely(() => {
        play.advance(last ? Math.min(LONGEST_FRAME, Math.max(0, now - last) / 1000) : 0)
        last = now
        draw()
        setMoving(play.moving)
        if (!play.still) frame = requestAnimationFrame(tick)
      })
    moment.current = play.moment
    setMoving(play.moving)
    if (!ready) return
    safely(draw)
    if (!focused) return
    // With Reduce Motion there is no move, but this was its one showing
    if (grow) began.current?.()
    if (play.still) return
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [play, picture, ready, focused, grow])

  const canvas = { width, height }
  const athleteOf = (moveFigure: MoveFigure, stand: NonNullable<Picture['stand']>) => {
    const { StreakAthlete } = require('./StreakAthlete') as typeof import('./StreakAthlete')
    return (
      <StreakAthlete
        key={`${sport}-${athlete}`}
        figure={moveFigure}
        stand={stand}
        moment={moment}
        moving={moving}
        sport={sport}
        scheme={scheme}
        {...canvas}
        small={small}
        onSettled={() => setReady(true)}
      />
    )
  }
  return (
    // What is empty on the left takes no room, so the picture starts where its row does
    <View style={[canvas, { marginLeft: -picture.spare }]} pointerEvents="none">
      <PenCanvas {...canvas} drawRef={back} />
      {figure && picture.stand ? athleteOf(figure, picture.stand) : null}
      {picture.front ? <PenCanvas {...canvas} drawRef={front} /> : null}
    </View>
  )
}
