import {
  Component,
  useCallback,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { View } from 'react-native'
import Animated, { useReducedMotion as useStartupReducedMotion } from 'react-native-reanimated'
import { useReducedMotion } from '../../hooks/useReducedMotion'
import type { Pen } from '../../lib/boardInk'
import type { Athlete } from '../../lib/exerciseFigure/athlete'
import type { Scheme, SportSlug } from '../../lib/sportTokens'
import type { Streak } from '../../lib/streak'
import {
  Playable,
  SITTING,
  StreakPlay,
  moveOf,
  streakColors,
  streakLook,
  streakPicture,
  streakToy,
  type StreakPicture as Picture,
} from '../../lib/streakPicture'
import type { MoveFigure } from '../../lib/streakPicture/figure'
import { loadWebGPU } from '../exercise-figure/loadWebGPU'
import { PenCanvas } from './PenCanvas'
import { report, useAthleteReady, usePlaying } from './usePlaying'
import { createFelt, useToy, type ToyRoom } from './useToy'
import { useToySound } from './useToySound'

type Paint = ((paint: (pen: Pen) => void) => void) | null

export interface StreakPictureProps {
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
  /** What is round the big picture, for whoever plays with it. */
  room?: ToyRoom
}

/** The number and the workout matter more than the picture: if it fails, its place stays empty. */
class OrEmpty extends Component<
  Pick<StreakPictureProps, 'width' | 'height' | 'grow' | 'onGrow'> & { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch(error: unknown) {
    report(error)
    // Whoever waits for the move must not wait for good
    if (this.props.grow) this.props.onGrow?.()
  }
  render() {
    const { width, height, children } = this.props
    return this.state.failed ? <View style={{ width, height }} /> : children
  }
}

/**
 * The streak as a picture: the sport's ball or the app's own athlete, with the
 * fire behind it. It holds still, or with `grow` plays its move once first.
 * It draws no words and says nothing to a screen reader; whoever shows it does
 * both, with `streakWords` and `streakLabel`.
 *
 * The big one can be played with once it is still. Nothing on screen says so, it never changes
 * the streak, and Reduce Motion turns it off.
 */
export function StreakPicture(props: StreakPictureProps) {
  const { width, height, grow, onGrow } = props
  return (
    <OrEmpty {...{ width, height, grow, onGrow }}>
      <OfSport {...props} />
    </OrEmpty>
  )
}

/** General Fitness carries a sofa, wherever the athletes can be drawn. */
function OfSport(props: StreakPictureProps) {
  const [failed, setFailed] = useState(false)
  const held = props.streak.fire === 'held'
  // Both the sofa and what draws it are loaded only for who gets it
  if (props.sport === 'general-fitness' && !held && !failed && loadWebGPU()) {
    const { SofaPicture } = require('./SofaPicture') as typeof import('./SofaPicture')
    return <SofaPicture {...props} onFailed={() => setFailed(true)} />
  }
  // The campfire is another picture: it waits for its own athlete
  return <Drawing key={held ? 'held' : 'fire'} {...props} />
}

function Drawing({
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
  room,
}: StreakPictureProps) {
  // The live setting once it answers; until then the one the app started with
  const startupReduced = useStartupReducedMotion()
  const reduced = useReducedMotion() ?? startupReduced
  const { fire, size, marks } = streakLook(streak)

  // The motions and the rig are loaded only for a sport that shows the athlete
  const held = fire === 'held'
  const figure = useMemo(() => {
    const move = held ? SITTING : moveOf(sport)
    if (!move) return null
    const { createMoveFigure } =
      require('../../lib/streakPicture/figure') as typeof import('../../lib/streakPicture/figure')
    return createMoveFigure(sport, athlete, move)
  }, [sport, athlete, held])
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

  const [ready, setReady] = useAthleteReady(figure === null || loadWebGPU() === null)

  // Goes up when the play broke: then there is a new one, at rest
  const [broken, onBroken] = useReducer((times: number) => times + 1, 0)
  const moves = grow && !reduced && !held && !broken
  const move = useMemo(
    () => new StreakPlay(held ? null : moveOf(sport), moves),
    [sport, held, moves, broken]
  )
  // Before `usePlaying`: a finger taken off on leaving must find it silent
  const sound = useToySound()
  const toy = useMemo(
    () =>
      reduced
        ? null
        : streakToy({
            sport,
            look: { fire, size, marks },
            box: { width, height, small },
            colors: streakColors(scheme, ground),
            figure,
            felt: createFelt(),
            heard: sound.hit,
          }),
    [reduced, sport, fire, size, marks, width, height, small, scheme, ground, figure, sound, broken]
  )
  const play = useMemo(() => new Playable(move, toy), [move, toy])
  const { root, shaken, moved, canvas: stage, touches, drawToy } = useToy(play, width, room, sound)
  const moment = useRef(play.moment)
  // The athlete may draw themselves once before anything else is drawn
  useLayoutEffect(() => {
    moment.current = play.moment
  }, [play])
  const back = useRef<Paint>(null)
  const front = useRef<Paint>(null)
  const draw = useCallback(() => {
    const now = (moment.current = play.moment)
    if (!drawToy(back.current)) {
      back.current?.((pen) => {
        pen.save()
        if (toy?.flipped) {
          pen.translate(width, 0)
          pen.scale(-1, 1)
        }
        picture.back(pen, now)
        pen.restore()
      })
    }
    if (picture.front) front.current?.((pen) => picture.front?.(pen, now))
  }, [play, toy, picture, drawToy, width])
  const { live, wake } = usePlaying({ play, draw, ready, grow, onGrow, moves, onBroken })

  const canvas = { width, height }
  const athleteOf = (moveFigure: MoveFigure, stand: NonNullable<Picture['stand']>) => {
    const { StreakAthlete } = require('./StreakAthlete') as typeof import('./StreakAthlete')
    return (
      <StreakAthlete
        key={`${sport}-${athlete}`}
        figure={moveFigure}
        stand={stand}
        moment={moment}
        live={live}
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
    <View
      ref={root}
      style={[canvas, { marginLeft: -picture.spare }]}
      pointerEvents={toy ? 'box-none' : 'none'}
    >
      <Animated.View style={[canvas, shaken]} pointerEvents="none">
        {toy?.behind ? stage : null}
        <PenCanvas {...canvas} drawRef={back} />
        {figure && picture.stand ? (
          <Animated.View style={[canvas, { position: 'absolute' }, moved]}>
            {athleteOf(figure, picture.stand)}
          </Animated.View>
        ) : null}
        {picture.front ? <PenCanvas {...canvas} drawRef={front} /> : null}
        {toy?.behind ? null : stage}
      </Animated.View>
      {touches(wake)}
    </View>
  )
}
