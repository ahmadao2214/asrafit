import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import {
  Platform,
  View,
  type GestureResponderEvent,
  type HostInstance,
  type NativeTouchEvent,
  type ViewProps,
  type ViewStyle,
} from 'react-native'
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated'
import type { Pen } from '../../lib/boardInk'
import { hitFeedback, selectionFeedback } from '../../lib/haptics'
import {
  NO_BODY,
  NO_NUDGE,
  type Body,
  type Nudge,
  type Playable,
  type Room,
  type Toy,
} from '../../lib/streakPicture'
import { PenCanvas } from './PenCanvas'
import type { ToySound } from './useToySound'

type Paint = ((paint: (pen: Pen) => void) => void) | null

/** What there is round the picture to play in. */
export interface ToyRoom {
  /** What it can be seen through: a thrown ball bounces off its edges. */
  frame: RefObject<HostInstance | null>
  /** Keeps the page from scrolling with the finger that holds it. */
  hold: (held: boolean) => void
  /** The number under the picture, and where a hit has moved it. */
  number: RefObject<HostInstance | null>
  nudge: SharedValue<Nudge>
}

/** A new canvas may show a frame or two late, so the picture's own draws the same meanwhile. */
const LATE_FRAMES = 3
/** While it flies the page may be scrolled, so the room is measured again every this many frames. */
const MEASURE_EVERY = 10
/** Taps on the skin closer together than this are one buzz. */
const FELT_APART_MS = 80

/** A drag that starts on the ball plays with it, so the browser must not scroll the page with it. */
const NO_SCROLL =
  Platform.OS === 'web' ? ({ touchAction: 'none', userSelect: 'none' } as ViewStyle) : null

/** Things hitting things, as the phone lets them be felt. Android has only the strong ones. */
export function createFelt() {
  let last = 0
  return (strong: boolean) => {
    const now = Date.now()
    if (now - last < FELT_APART_MS) return
    last = now
    if (strong) hitFeedback()
    else selectionFeedback()
  }
}

const windowOf = (view: RefObject<HostInstance | null> | undefined) =>
  new Promise<{ x: number; y: number; width: number; height: number } | null>((resolve) => {
    if (!view?.current) return resolve(null)
    view.current.measureInWindow((x, y, width, height) => resolve({ x, y, width, height }))
  })

interface Finger {
  id: number
  /** Where the picture's corner is on the page, as this finger sees it. */
  x: number
  y: number
}

/**
 * The touches of whatever is being played with. Only what lands on it counts, so everywhere else
 * the page scrolls and its rows open. The finger that took hold is the only one it follows.
 */
function touchesOf(
  toy: Toy,
  finger: RefObject<Finger | null>,
  take: () => Toy | null,
  hold: ToyRoom['hold'] | undefined,
  sound: ToySound,
  touched: () => void
): ViewProps {
  const mine = ({ nativeEvent }: GestureResponderEvent): NativeTouchEvent | undefined =>
    nativeEvent.changedTouches.find(({ identifier }) => identifier === finger.current?.id)
  const release = (event: GestureResponderEvent) => {
    const touch = mine(event)
    if (!touch) return
    finger.current = null
    sound.lift()
    toy.up(touch.timestamp / 1000)
    hold?.(toy.held)
    touched()
  }
  return {
    onStartShouldSetResponder: () => true,
    onResponderTerminationRequest: () => false,
    onResponderGrant: ({ nativeEvent: touch }) => {
      if (!take()) return true
      const { x, y, halfWidth, halfHeight } = toy.reach
      const at = [x - halfWidth + touch.locationX, y - halfHeight + touch.locationY] as const
      // What is touched moves, so the rest of the way is measured on the page
      finger.current = { id: touch.identifier, x: touch.pageX - at[0], y: touch.pageY - at[1] }
      sound.touch()
      toy.down(...at, touch.timestamp / 1000)
      hold?.(true)
      touched()
      // Android keeps the page still for this; iOS needs `hold`
      return true
    },
    onResponderMove: (event) => {
      const touch = mine(event)
      const { current: held } = finger
      if (!touch || !held) return
      toy.move(touch.pageX - held.x, touch.pageY - held.y, touch.timestamp / 1000)
      touched()
    },
    onResponderEnd: release,
    onResponderRelease: release,
    onResponderTerminate: () => {
      finger.current = null
      sound.hush()
      toy.cancel()
      hold?.(false)
      touched()
    },
  }
}

/**
 * The toy's side of the picture: where a finger takes hold, and a canvas over the whole room
 * while somebody plays. Nothing on screen says it is there.
 */
export function useToy(play: Playable, width: number, room: ToyRoom | undefined, sound: ToySound) {
  const { toy } = play
  const root = useRef<HostInstance>(null)
  const stage = useRef<Paint>(null)
  const late = useRef(0)
  const finger = useRef<Finger | null>(null)
  const bounds = useRef<Room | null>(null)
  const [size, setSize] = useState<{ top: number; height: number } | null>(null)
  const [on, setOn] = useState(false)
  /** Until its move is over a finger there scrolls the page, like anywhere else. */
  const [ready, setReady] = useState(play.ready)
  const frames = useRef(0)
  const at = useSharedValue({ x: 0, y: 0 })
  const shake = useSharedValue({ x: 0, y: 0 })
  const body = useSharedValue<Body>(NO_BODY)
  const nudge = room?.nudge
  const hold = room?.hold

  /** Puts everything that isn't drawn where the toy has it. */
  const place = useCallback(() => {
    hold?.(toy?.held ?? false)
    if (!toy) {
      // Reduce Motion can take it away in the middle of anything
      shake.set({ x: 0, y: 0 })
      body.set(NO_BODY)
      nudge?.set(NO_NUDGE)
      return
    }
    const { x, y, halfWidth, halfHeight } = toy.reach
    at.set({ x: x - halfWidth, y: y - halfHeight })
    const [dx, dy] = toy.shake
    shake.set({ x: dx, y: dy })
    body.set(toy.on ? toy.body : toy.flipped ? { ...NO_BODY, scaleX: -1 } : NO_BODY)
    nudge?.set(toy.nudge)
  }, [toy, at, shake, body, nudge, hold])
  useEffect(() => {
    place()
    setReady(play.ready)
  }, [place, play])
  // The number and the page outlive the picture
  useEffect(
    () => () => {
      nudge?.set(NO_NUDGE)
      hold?.(false)
    },
    [nudge, hold]
  )

  /** Finds the room round the picture. `again`, only a page that has scrolled makes it new. */
  const measure = useCallback(
    async (again = false) => {
      if (!toy) return
      const [picture, frame, number] = await Promise.all(
        [root, room?.frame, room?.number].map(windowOf)
      )
      if (!picture || !frame) return
      const top = Math.round(frame.y - picture.y)
      const height = Math.round(frame.height)
      if (again && bounds.current?.top === top && bounds.current.bottom === top + height) return
      const next: Room = {
        top,
        bottom: top + height,
        number: number && {
          right: number.x + number.width - picture.x,
          top: number.y - picture.y + 4,
          bottom: number.y + number.height - picture.y - 4,
        },
      }
      bounds.current = next
      toy.enter(next)
      setSize((was) => (was?.top === top && was.height === height ? was : { top, height }))
    },
    [toy, room]
  )

  /** Draws the toy. False while nobody plays, and the picture is drawn as it rests. */
  const drawToy = useCallback(
    (back: Paint) => {
      const playing = toy?.on ?? false
      if (toy) {
        place()
        stage.current?.((pen) => {
          pen.translate(0, -(bounds.current?.top ?? 0))
          toy.over(pen)
        })
        if (!playing) late.current = 0
        else if (stage.current) late.current++
        if (playing && !toy.held && ++frames.current % MEASURE_EVERY === 0) void measure(true)
      }
      setOn(playing)
      setReady(play.ready)
      if (!toy || !playing) return false
      back?.((pen) => {
        toy.back(pen)
        if (late.current <= LATE_FRAMES) toy.over(pen)
      })
      return true
    },
    [toy, play, place, measure]
  )

  const catcher = useAnimatedStyle(() => ({
    transform: [{ translateX: at.get().x }, { translateY: at.get().y }],
  }))
  const shaken = useAnimatedStyle(() => ({
    transform: [{ translateX: shake.get().x }, { translateY: shake.get().y }],
  }))

  const moved = useAnimatedStyle(() => {
    const { x, y, scaleX, scaleY, turn } = body.get()
    return {
      transform: [
        { translateX: x },
        { translateY: y },
        { scaleX },
        { scaleY },
        { rotate: `${turn}rad` },
      ],
    }
  })

  /** `wake` asks for frames again after a touch. */
  const touches = useCallback(
    (wake: () => void) => {
      if (!toy || !ready) return null
      const { halfWidth, halfHeight } = toy.reach
      const take = () => {
        void measure()
        return play.take()
      }
      return (
        <Animated.View
          testID="streak-toy"
          accessible={false}
          aria-hidden
          importantForAccessibility="no"
          style={[
            { position: 'absolute', left: 0, top: 0, width: 2 * halfWidth, height: 2 * halfHeight },
            NO_SCROLL,
            catcher,
          ]}
          {...touchesOf(toy, finger, take, hold, sound, wake)}
        />
      )
    },
    [toy, play, ready, measure, hold, sound, catcher]
  )

  // As large as the room, and that is also why the ball can be caught outside the picture: a
  // phone looks for touches as far as the layout of what is in a view reaches, not its transforms
  const canvas =
    toy && on && size ? (
      <View
        testID="streak-toy-stage"
        pointerEvents="none"
        style={{ position: 'absolute', left: 0, top: size.top }}
      >
        <PenCanvas width={width} height={size.height} drawRef={stage} />
      </View>
    ) : null

  return { root, shaken, moved, canvas, touches, drawToy }
}
