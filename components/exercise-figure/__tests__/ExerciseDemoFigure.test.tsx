import React from 'react'
import { Text } from 'react-native'
import { act, render, screen } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../tamagui.config'
import { ExerciseDemoFigure } from '../ExerciseDemoFigure'
import type { ExerciseFigureProps } from '../ExerciseFigure'
import { isFigureInWorkoutOn, setFigureInWorkout } from '../figureSwitch'
import { MOTION_BASE64 } from '../../../assets/exercise-figure'
import { base64ToBytes, decodeMotion } from '../../../lib/exerciseFigure/motion'
import { chalkPalette } from '../../../lib/exerciseFigure/chalk/palette'
import { BONE_FLOATS, SCENE_FLOATS } from '../../../lib/exerciseFigure/chalk/renderer'
import { SKIN_TONE_KEY_PREFIX } from '../../../lib/exerciseFigure/skinTone'
import { skinToneStore } from '../../../lib/exerciseFigure/skinToneStorage'

jest.mock('expo-router', () => ({ useIsFocused: () => true }))

// The device's keychain, where the app keeps each athlete's skin tone (#250)
const mockKeychain = new Map<string, string>()
jest.mock('expo-secure-store', () => ({
  getItemAsync: async (key: string) => mockKeychain.get(key) ?? null,
  setItemAsync: async (key: string, value: string) => void mockKeychain.set(key, value),
  deleteItemAsync: async (key: string) => void mockKeychain.delete(key),
}))

const mockReducedMotion = { value: false as boolean | null }
jest.mock('../../../hooks/useReducedMotion', () => ({
  useReducedMotion: () => mockReducedMotion.value,
}))

// The host is tested on its own. Here it records what the card asks of it, and can stand in
// for a device that cannot draw.
const mockHost = {
  props: null as ExerciseFigureProps<Float32Array> | null,
  canDraw: true,
  mounts: 0,
}
jest.mock('../ExerciseFigure', () => {
  const { View: MockView } = jest.requireActual<typeof import('react-native')>('react-native')
  const ReactActual = jest.requireActual<typeof import('react')>('react')
  return {
    ExerciseFigure: (props: ExerciseFigureProps<Float32Array>) => {
      mockHost.props = props
      // like the real host: once it has failed it stays on its fallback until it is remounted
      const [failed, setFailed] = ReactActual.useState(false)
      ReactActual.useEffect(() => {
        mockHost.mounts++
      }, [])
      mockHost.props = {
        ...props,
        onError: (error: Error) => {
          setFailed(true)
          props.onError?.(error)
        },
      }
      if (!mockHost.canDraw || failed) return props.fallback
      return ReactActual.createElement(MockView, {
        testID: 'mock-figure-host',
      })
    },
  }
})

// The real player, with every athlete it was asked for recorded
const mockPlayers = { athletes: [] as (string | undefined)[] }
jest.mock('../../../lib/exerciseFigure/chalk/player', () => {
  const actual = jest.requireActual<typeof import('../../../lib/exerciseFigure/chalk/player')>(
    '../../../lib/exerciseFigure/chalk/player'
  )
  return {
    ...actual,
    createChalkPlayer: (...args: Parameters<typeof actual.createChalkPlayer>) => {
      mockPlayers.athletes.push(args[2]?.athlete)
      return actual.createChalkPlayer(...args)
    },
  }
})

const AllTheProviders = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)
const card = (slug: string | undefined) => (
  <ExerciseDemoFigure
    slug={slug}
    sport="soccer"
    scheme="whiteboard"
    width={240}
    fallback={<Text>icon tile</Text>}
  />
)
const show = (slug: string | undefined) => render(card(slug), { wrapper: AllTheProviders })

beforeEach(() => {
  mockPlayers.athletes = []
  mockHost.props = null
  mockHost.canDraw = true
  mockHost.mounts = 0
  mockReducedMotion.value = false
  // each test turns the switch on itself (it is on by default; a developer can turn it off)
  setFigureInWorkout(false)
})
afterAll(() => setFigureInWorkout(true))

describe('ExerciseDemoFigure', () => {
  it('shows the card as before while a developer has the switch off', () => {
    const view = show('goblet_squat')
    expect(view.getByText('icon tile')).toBeTruthy()
    expect(view.queryByTestId('exercise-demo-figure')).toBeNull()
    expect(mockHost.props).toBeNull()
  })

  it('draws the figure for an exercise with a motion once the switch is on', () => {
    setFigureInWorkout(true)
    const view = show('goblet_squat')
    expect(view.getByTestId('mock-figure-host')).toBeTruthy()
    expect(view.queryByText('icon tile')).toBeNull()
    const props = mockHost.props
    if (!props) throw new Error('the host was not rendered')
    expect([props.width, props.height]).toEqual([240, 240])
    expect(props.paused).toBe(false)
    expect(props.propSdf).toBeDefined() // the kettlebell's grid
    expect(props.getPacked(0.5).length).toBe(BONE_FLOATS + SCENE_FLOATS)
  })

  it("colours the figure from the athlete's sport and scheme and starts on the teaching pose", () => {
    setFigureInWorkout(true)
    show('romanian_deadlift')
    const props = mockHost.props
    if (!props) throw new Error('the host was not rendered')
    expect(props.palette).toEqual(chalkPalette('romanian_deadlift', 'soccer', 'whiteboard'))
    // the RDL's teaching pose is half way through its loop
    const motion = decodeMotion(base64ToBytes(MOTION_BASE64.rdl))
    expect(props.initialTime).toBeCloseTo((0.5 * motion.loopFrames) / motion.consts.fps)
  })

  it('follows the switch while the card is on screen', () => {
    const view = show('reverse_lunge')
    expect(view.getByText('icon tile')).toBeTruthy()
    act(() => setFigureInWorkout(true))
    expect(view.getByTestId('mock-figure-host')).toBeTruthy()
    act(() => setFigureInWorkout(false))
    expect(view.getByText('icon tile')).toBeTruthy()
  })

  it("takes the motion's frame shape: the plank is half as tall", () => {
    setFigureInWorkout(true)
    show('plank')
    expect([mockHost.props?.width, mockHost.props?.height]).toEqual([240, 120])
    expect(mockHost.props?.propSdf).toBeUndefined()
  })

  it('fits a height limit: a square motion narrows, the plank keeps its width', () => {
    setFigureInWorkout(true)
    const limited = (slug: string, width: number, maxHeight = 200) => (
      <ExerciseDemoFigure
        slug={slug}
        sport="soccer"
        scheme="whiteboard"
        width={width}
        maxHeight={maxHeight}
        fallback={null}
      />
    )
    const view = render(limited('goblet_squat', 330), {
      wrapper: AllTheProviders,
    })
    expect([mockHost.props?.width, mockHost.props?.height]).toEqual([200, 200])
    view.rerender(limited('plank', 330))
    expect([mockHost.props?.width, mockHost.props?.height]).toEqual([330, 165])
    // room to spare: the limit decides
    view.rerender(limited('plank', 500))
    expect([mockHost.props?.width, mockHost.props?.height]).toEqual([400, 200])
    // a limit that is a fraction is never passed, by width or by rounding
    view.rerender(limited('goblet_squat', 330, 199.75))
    expect([mockHost.props?.width, mockHost.props?.height]).toEqual([199, 199])
    view.rerender(limited('plank', 199, 99.6))
    expect([mockHost.props?.width, mockHost.props?.height]).toEqual([199, 99])
  })

  it('shows the card as before for an exercise without a usable teaching motion', () => {
    setFigureInWorkout(true)
    for (const slug of ['unmapped_placeholder_lift', 'toString', '', undefined]) {
      const view = show(slug)
      expect(view.getByText('icon tile')).toBeTruthy()
      expect(view.queryByTestId('exercise-demo-figure')).toBeNull()
      view.unmount()
    }
  })

  it('shows the card as before where the figure cannot be drawn', () => {
    setFigureInWorkout(true)
    mockHost.canDraw = false
    const view = show('romanian_deadlift')
    expect(view.getByText('icon tile')).toBeTruthy()
    expect(view.queryByTestId('mock-figure-host')).toBeNull()
  })

  it.each([true, null])('holds a still frame when Reduce Motion is %s', (value) => {
    setFigureInWorkout(true)
    mockReducedMotion.value = value
    show('worlds_greatest_stretch')
    expect(mockHost.props?.paused).toBe(true)
  })

  it('keeps performance diagnostics out of the workout demo', () => {
    setFigureInWorkout(true)
    const view = show('goblet_squat')
    expect(view.getByTestId('mock-figure-host')).toBeTruthy()
    expect(mockHost.props?.meter).toBeUndefined()
    expect(mockHost.props?.timing).toBeUndefined()
    expect(view.queryByTestId('frame-time-meter')).toBeNull()
  })

  it('asks the host to hide the decorative canvas when hideCanvasFromAccessibility is set', () => {
    setFigureInWorkout(true)
    const view = render(
      <ExerciseDemoFigure
        slug="goblet_squat"
        sport="soccer"
        scheme="whiteboard"
        width={240}
        hideCanvasFromAccessibility
        fallback={null}
      />,
      { wrapper: AllTheProviders }
    )
    expect(view.getByTestId('mock-figure-host')).toBeTruthy()
    // the host hides its canvas alone (ExerciseFigure.gpu.test.tsx), not a wrapper around both
    expect(mockHost.props?.decorative).toBe(true)
  })

  it('keeps the fallback readable when the decorative canvas cannot draw', () => {
    setFigureInWorkout(true)
    mockHost.canDraw = false
    const view = render(
      <ExerciseDemoFigure
        slug="bodyweight_squat"
        sport="soccer"
        scheme="whiteboard"
        width={240}
        hideCanvasFromAccessibility
        fallback={<Text>Live preview isn't available on this device.</Text>}
      />,
      { wrapper: AllTheProviders }
    )
    // found without includeHiddenElements: nothing above it is hidden from assistive tech
    expect(view.getByText("Live preview isn't available on this device.")).toBeTruthy()
  })

  it("draws the signed-in athlete's stored tone when no preview tone is passed", async () => {
    setFigureInWorkout(true)
    mockKeychain.clear()
    mockKeychain.set(SKIN_TONE_KEY_PREFIX + 'athlete-dark', 'e')
    try {
      await act(async () => {
        await skinToneStore.bind('athlete-dark')
      })
      expect(skinToneStore.get()).toBe('e')
      show('romanian_deadlift')
      const palette = mockHost.props?.palette
      // what the renderer is handed is the Dark palette, not the default
      expect(palette).toEqual(chalkPalette('romanian_deadlift', 'soccer', 'whiteboard', 'e'))
      expect(palette).not.toEqual(chalkPalette('romanian_deadlift', 'soccer', 'whiteboard'))
      // another account never inherits it
      await act(async () => {
        await skinToneStore.bind('athlete-other')
      })
      expect(mockHost.props?.palette).toEqual(
        chalkPalette('romanian_deadlift', 'soccer', 'whiteboard')
      )
    } finally {
      await act(async () => {
        await skinToneStore.bind(null)
      })
    }
  })

  it('compares tones on the upright first frame without restarting the workout player', () => {
    setFigureInWorkout(true)
    const preview = (tone: 'a' | 'e') => (
      <ExerciseDemoFigure
        slug="bodyweight_squat"
        sport="soccer"
        scheme="chalkboard"
        skinTone={tone}
        holdOpeningPose
        width={220}
        fallback={null}
      />
    )
    const view = render(preview('a'), { wrapper: AllTheProviders })
    const first = mockHost.props
    expect(first?.initialTime).toBe(0)
    expect(first?.paused).toBe(true)
    view.rerender(preview('e'))
    expect(mockHost.props?.initialTime).toBe(0)
    expect(mockHost.props?.paused).toBe(true)
    expect(mockHost.props?.palette).not.toEqual(first?.palette)
    expect(mockHost.props?.getPacked).toBe(first?.getPacked)
    expect(mockHost.mounts).toBe(1)
  })

  it('a preview tone wins over the stored one', async () => {
    setFigureInWorkout(true)
    mockKeychain.clear()
    mockKeychain.set(SKIN_TONE_KEY_PREFIX + 'athlete-dark', 'e')
    try {
      await act(async () => {
        await skinToneStore.bind('athlete-dark')
      })
      render(
        <ExerciseDemoFigure
          slug="romanian_deadlift"
          sport="soccer"
          scheme="whiteboard"
          skinTone="a"
          width={240}
          fallback={null}
        />,
        { wrapper: AllTheProviders }
      )
      expect(mockHost.props?.palette).toEqual(
        chalkPalette('romanian_deadlift', 'soccer', 'whiteboard', 'a')
      )
    } finally {
      await act(async () => {
        await skinToneStore.bind(null)
      })
    }
  })

  it('tells the card when the figure stops on a GPU error', () => {
    setFigureInWorkout(true)
    const onUnavailable = jest.fn()
    render(
      <ExerciseDemoFigure
        slug="plank"
        sport="soccer"
        scheme="whiteboard"
        width={240}
        fallback={<Text>icon tile</Text>}
        onUnavailable={onUnavailable}
      />,
      { wrapper: AllTheProviders }
    )
    expect(onUnavailable).not.toHaveBeenCalled()
    act(() => mockHost.props?.onError?.(new Error('device broke')))
    expect(onUnavailable).toHaveBeenCalledTimes(1)
  })

  it('shows no readout next to the icon where the figure cannot be drawn', () => {
    setFigureInWorkout(true)
    mockHost.canDraw = false
    const view = show('plank')
    expect(view.getByText('icon tile')).toBeTruthy()
    expect(view.queryByTestId('frame-time-meter')).toBeNull()
  })

  it('keeps one host across exercises, and starts a new one for the next exercise after a GPU error', () => {
    setFigureInWorkout(true)
    const view = show('goblet_squat')
    view.rerender(card('reverse_lunge'))
    expect(mockHost.mounts).toBe(1)

    act(() => mockHost.props?.onError?.(new Error('device broke')))
    expect(view.getByText('icon tile')).toBeTruthy()
    // the same exercise stays on the icon
    view.rerender(card('reverse_lunge'))
    expect(mockHost.mounts).toBe(1)
    expect(view.getByText('icon tile')).toBeTruthy()

    // the next exercise tries again
    view.rerender(card('plank'))
    expect(mockHost.mounts).toBe(2)
    expect(view.getByTestId('mock-figure-host')).toBeTruthy()
    expect(view.queryByText('icon tile')).toBeNull()
  })
})

describe('ExerciseDemoFigure draws the athlete it is given', () => {
  const athleteCard = (athlete?: 'standard' | 'female', slug = 'goblet_squat') => (
    <ExerciseDemoFigure
      slug={slug}
      sport="soccer"
      scheme="whiteboard"
      athlete={athlete}
      width={240}
      fallback={<Text>icon tile</Text>}
    />
  )

  it('draws the standard athlete when it is given none', () => {
    setFigureInWorkout(true)
    render(athleteCard(undefined), { wrapper: AllTheProviders })
    expect(mockPlayers.athletes).toEqual(['standard'])
  })

  it.each(['standard', 'female'] as const)('passes %s through to the player', (athlete) => {
    setFigureInWorkout(true)
    render(athleteCard(athlete), { wrapper: AllTheProviders })
    expect(mockPlayers.athletes).toEqual([athlete])
  })

  it('builds a new player and renderer when the athlete changes, in the same host', () => {
    setFigureInWorkout(true)
    const view = render(athleteCard('standard'), { wrapper: AllTheProviders })
    const before = mockHost.props
    if (!before) throw new Error('the host was not rendered')

    // an unrelated redraw keeps the player and its renderer
    view.rerender(athleteCard('standard'))
    expect(mockHost.props?.createRenderer).toBe(before.createRenderer)
    expect(mockPlayers.athletes).toEqual(['standard'])

    view.rerender(athleteCard('female'))
    expect(mockPlayers.athletes).toEqual(['standard', 'female'])
    // a new renderer factory: the host rebuilds its renderer, as on a change of clip
    expect(mockHost.props?.createRenderer).not.toBe(before.createRenderer)
    expect(mockHost.props?.getPacked).not.toBe(before.getPacked)
    expect(mockHost.mounts).toBe(1)

    view.rerender(athleteCard('standard'))
    expect(mockPlayers.athletes).toEqual(['standard', 'female', 'standard'])
  })

  it('shows the card as before, whichever athlete, where the figure has no motion', () => {
    setFigureInWorkout(true)
    const view = render(athleteCard('female', 'unmapped_placeholder_lift'), {
      wrapper: AllTheProviders,
    })
    expect(view.getByText('icon tile')).toBeTruthy()
    expect(mockPlayers.athletes).toEqual([])
  })

  it('shows the fallback for the female athlete too where the figure cannot be drawn', () => {
    setFigureInWorkout(true)
    mockHost.canDraw = false
    const view = render(athleteCard('female'), { wrapper: AllTheProviders })
    expect(view.getByText('icon tile')).toBeTruthy()
  })
})

describe('the figure-in-workout switch', () => {
  const dev = globalThis as unknown as { __DEV__: boolean }
  afterEach(() => {
    dev.__DEV__ = true
  })

  it('is on by default, in a development build and a release build', () => {
    jest.isolateModules(() => {
      const fresh = require('../figureSwitch') as typeof import('../figureSwitch')
      expect(fresh.isFigureInWorkoutOn()).toBe(true)
      dev.__DEV__ = false
      expect(fresh.isFigureInWorkoutOn()).toBe(true)
    })
  })

  it('lets a developer turn it off and on again in a development build', () => {
    expect(isFigureInWorkoutOn()).toBe(false)
    setFigureInWorkout(true)
    expect(isFigureInWorkoutOn()).toBe(true)
  })

  it('stays on in a release build, whatever a developer set', () => {
    setFigureInWorkout(false)
    dev.__DEV__ = false
    expect(isFigureInWorkoutOn()).toBe(true)
    show('goblet_squat')
    expect(mockHost.props).not.toBeNull()
  })
})

describe('turning the figure', () => {
  const turnable = (slug = 'goblet_squat') => (
    <ExerciseDemoFigure
      slug={slug}
      sport="soccer"
      scheme="whiteboard"
      width={240}
      fallback={<Text>icon tile</Text>}
      turnLabel="Goblet Squat"
    />
  )
  const touch = (x: number, y: number, at: number) => ({
    nativeEvent: { touches: [{}] },
    touchHistory: {
      indexOfSingleActiveTouch: 0,
      mostRecentTimeStamp: at,
      numberActiveTouches: 1,
      touchBank: [
        {
          touchActive: true,
          startTimeStamp: 1,
          startPageX: 100,
          startPageY: 100,
          currentPageX: x,
          currentPageY: y,
          currentTimeStamp: at,
          previousPageX: 100,
          previousPageY: 100,
          previousTimeStamp: 1,
        },
      ],
    },
  })
  /** The camera's right vector: the first floats of the block after the bones. */
  const camera = () => Array.from(mockHost.props!.getPacked(0).slice(BONE_FLOATS, BONE_FLOATS + 2))

  // Not fireEvent: it takes a view that refuses a tap, as this one does, for disabled
  const step = (actionName: string) =>
    act(() =>
      screen
        .getByTestId('exercise-demo-turn')
        .props.onAccessibilityAction({ nativeEvent: { actionName } })
    )

  beforeEach(() => setFigureInWorkout(true))

  it('takes no touches where turning is not offered', () => {
    const { queryByTestId } = show('goblet_squat')
    expect(queryByTestId('exercise-demo-turn')).toBeNull()
    expect(queryByTestId('exercise-demo-turn-hint')).toBeNull()
  })

  it('claims a sideways drag and leaves an up or down one to the sheet', () => {
    const { getByTestId } = render(turnable(), { wrapper: AllTheProviders })
    const area = getByTestId('exercise-demo-turn').props
    const claims = (x: number, y: number) => {
      area.onStartShouldSetResponderCapture?.(touch(100, 100, 1))
      area.onMoveShouldSetResponderCapture?.(touch(x, y, 20))
      return area.onMoveShouldSetResponder(touch(x, y, 20))
    }
    expect(claims(140, 110)).toBe(true)
    expect(claims(110, 140)).toBe(false)
    expect(claims(103, 100)).toBe(false)
  })

  /** A whole drag that starts at x = 100, through each x in turn. */
  const drag = (xs: number[], between?: () => void) => {
    const area = () => screen.getByTestId('exercise-demo-turn').props
    const { onResponderGrant, onResponderMove, onResponderRelease } = area()
    let granted = false
    act(() => area().onStartShouldSetResponderCapture(touch(100, 100, 1)))
    xs.forEach((x, i) => {
      const event = touch(x, 100, 20 + i * 16)
      if (i > 0) {
        const bank = event.touchHistory.touchBank[0]
        bank.previousPageX = xs[i - 1]
        bank.previousTimeStamp = 20 + (i - 1) * 16
      }
      act(() => {
        if (!granted) {
          area().onMoveShouldSetResponderCapture(event)
          granted = area().onMoveShouldSetResponder(event)
          if (granted) onResponderGrant(event)
        }
        // React Native sends the move that claimed the drag to the new responder too
        if (granted) onResponderMove(event)
      })
    })
    between?.()
    act(() => onResponderRelease(touch(xs[xs.length - 1], 100, 20 + xs.length * 16)))
  }
  const spoken = () => screen.getByTestId('exercise-demo-turn').props.accessibilityValue.text

  // 100 points, less the 6 that claim the drag, at 0.7 degrees a point
  it.each([[[200]], [[195, 200]], [[110, 150, 200]]])(
    'turns by the whole drag, however few moves it arrives in: %j',
    (xs) => {
      const { queryByTestId } = render(turnable(), {
        wrapper: AllTheProviders,
      })
      const start = camera()
      drag(xs)
      expect(camera()).not.toEqual(start)
      expect(spoken()).toBe('Turned 66 degrees')
      expect(queryByTestId('exercise-demo-turn-hint')).toBeNull()
      // The next drag carries on from there, the other way
      drag(xs.map((x) => 200 - x))
      expect(spoken()).toBe('Starting view')
    }
  )

  it('moves the near side of the figure with the finger', () => {
    render(turnable(), { wrapper: AllTheProviders })
    const [x, y] = camera()
    // The figure's point nearest the camera, and where it is across the screen now
    const nearSide = () => camera()[0] * y - camera()[1] * x
    expect(nearSide()).toBeCloseTo(0)
    drag([150, 180])
    expect(nearSide()).toBeGreaterThan(0.5)
    drag([50, 20])
    drag([50, 20])
    expect(nearSide()).toBeLessThan(-0.5)
  })

  it('keeps the angle on screen when Reduce Motion turns on mid-drag', () => {
    const { rerender } = render(turnable(), { wrapper: AllTheProviders })
    drag([150, 200], () => {
      const turned = camera()
      mockReducedMotion.value = true
      rerender(turnable())
      expect(camera()).toEqual(turned)
    })
    expect(spoken()).toBe('Turned 66 degrees')
  })

  it.each([false, true])('steps the view and drops the hint (Reduce Motion %s)', (reduced) => {
    mockReducedMotion.value = reduced
    const { getByTestId, queryByTestId } = render(turnable(), {
      wrapper: AllTheProviders,
    })
    const start = camera()
    const held = mockHost.props!.getPacked
    expect(getByTestId('exercise-demo-turn-hint')).toBeTruthy()
    expect(getByTestId('exercise-demo-turn').props.accessibilityValue.text).toBe('Starting view')

    step('increment')
    expect(queryByTestId('exercise-demo-turn-hint')).toBeNull()
    expect(getByTestId('exercise-demo-turn').props.accessibilityValue.text).toBe(
      'Turned 45 degrees'
    )
    // The spellings react-native-web reads
    expect(getByTestId('exercise-demo-turn').props).toMatchObject({
      'aria-valuenow': 45,
      'aria-valuetext': 'Turned 45 degrees',
    })
    expect(camera()).not.toEqual(start)
    // A held frame is redrawn only for a new source; the loop must not restart for one
    expect(mockHost.props!.getPacked === held).toBe(!reduced)

    step('decrement')
    step('decrement')
    expect(getByTestId('exercise-demo-turn').props.accessibilityValue.text).toBe(
      'Turned 315 degrees'
    )
    step('increment')
    expect(camera()).toEqual(start)
  })

  it('starts another exercise at its own view, with the hint back', () => {
    const { getByTestId, rerender } = render(turnable(), {
      wrapper: AllTheProviders,
    })
    step('increment')
    rerender(turnable('back_squat'))
    expect(getByTestId('exercise-demo-turn').props.accessibilityValue.text).toBe('Starting view')
    expect(getByTestId('exercise-demo-turn-hint')).toBeTruthy()
  })
})
