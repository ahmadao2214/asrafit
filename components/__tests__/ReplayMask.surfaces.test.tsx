import React from 'react'
import { Platform, Text } from 'react-native'
import { fireEvent, render, within } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../tamagui.config'
import { buildFinishClapDeck } from '../../lib/workoutScreens'
import { CoachSealBoard } from '../board/CoachSealBoard'
import { FirstRunAboutScreen } from '../screens/onboarding/FirstRunAboutScreen'
import { SystemSheet } from '../system/SystemSheet'
import {
  __resetSessionReplayForTests,
  activeSessionReplay,
  syncSessionReplay,
} from '../../lib/sessionReplay'

// Screens that may be recorded still draw things Sentry can't mask by itself:
// a Skia board with the workout's numbers, and sheets with the athlete's inputs.
// The WebGPU figure is in ExerciseFigure.gpu.test.tsx, beside its GPU stand-in.

jest.mock('@sentry/react-native', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native')
  return { Mask: (props: object) => <View testID="replay-mask" {...props} /> }
})
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))
jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  ...jest.requireActual('../../jest/reanimatedMock'),
  useReducedMotion: () => true,
}))
jest.mock('expo-router', () => ({ useFocusEffect: () => {} }))
jest.mock('../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }))

const FLAG = 'EXPO_PUBLIC_SENTRY_MOBILE_REPLAY'
const HIDDEN = { includeHiddenElements: true }

const Providers = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)

function Sheet({ open = true }: { open?: boolean }) {
  return (
    <SystemSheet
      open={open}
      onOpenChange={() => {}}
      sport="basketball"
      scheme="chalkboard"
      testID="sheet"
    >
      <Text>185 lb</Text>
    </SystemSheet>
  )
}

function sheet() {
  return render(<Sheet />, { wrapper: Providers })
}

function seal() {
  return render(
    <CoachSealBoard
      sport="basketball"
      scheme="chalkboard"
      deck={buildFinishClapDeck({
        workoutName: 'Lower Body Foundation',
        setsLogged: 16,
        totalWeightMoved: 7485,
        topSet: { load: 185, liftName: 'Trap Bar Deadlift' },
      })}
      testID="seal"
    />,
    { wrapper: Providers }
  )
}

function about() {
  const ignore = () => {}
  return render(
    <FirstRunAboutScreen
      sport="basketball"
      scheme="chalkboard"
      birthMonth=""
      birthYear=""
      ageAnswered={false}
      onChangeBirthMonth={ignore}
      onChangeBirthYear={ignore}
      onContactSupport={ignore}
      onSelectYears={ignore}
      onSelectStrengthTrainingExperience={ignore}
      gender="female"
      onSelectGender={ignore}
      onContinue={ignore}
    />,
    { wrapper: Providers }
  )
}

afterEach(() => {
  __resetSessionReplayForTests()
  delete process.env[FLAG]
})

describe('Replay masks on screens that may be recorded', () => {
  it.each([
    ['a sheet', sheet, 'sheet-dialog'],
    ['the workout seal', seal, 'seal-static'],
    ['the First Run gender question', about, 'about-gender'],
  ])('cover %s in a build with the switch', (_name, draw, content) => {
    process.env[FLAG] = '1'
    const mask = draw().getByTestId('replay-mask', HIDDEN)
    expect(within(mask).getByTestId(content, HIDDEN)).toBeTruthy()
  })

  it.each([
    ['a sheet', sheet, 'sheet-dialog'],
    ['the workout seal', seal, 'seal-static'],
    ['the First Run gender question', about, 'about-gender'],
  ])('add nothing to %s in every other build', (_name, draw, content) => {
    const { getByTestId, queryByTestId } = draw()
    expect(getByTestId(content, HIDDEN)).toBeTruthy()
    expect(queryByTestId('replay-mask', HIDDEN)).toBeNull()
  })
})

describe('The birth month and year sheets', () => {
  const PICKS = [
    ['birth-month-3', 'birth-month-field'],
    ['birth-year-2001', 'birth-year-field'],
  ]

  it.each(PICKS)('keep %s behind the native mask', (pick, field) => {
    process.env[FLAG] = '1'
    const view = about()
    fireEvent.press(view.getByTestId(field, HIDDEN))
    const masks = view.getAllByTestId('replay-mask', HIDDEN)
    expect(masks.some((mask) => within(mask).queryByTestId(pick, HIDDEN))).toBe(true)
  })

  it.each(PICKS)('leave %s out of the web recorder’s page', (pick, field) => {
    const os = jest.replaceProperty(Platform, 'OS', 'web')
    const dom = globalThis as { HTMLElement?: unknown }
    dom.HTMLElement = class {}
    try {
      const view = about()
      fireEvent.press(view.getByTestId(field, HIDDEN))
      let node = view.getByTestId(pick, HIDDEN).parent
      while (node && node.props.dataSet?.phNoCapture !== 'true') node = node.parent
      expect(node).not.toBeNull()
    } finally {
      os.restore()
      delete dom.HTMLElement
    }
  })
})

describe('An open sheet', () => {
  it('stops the recording for as long as it is open, and when it unmounts open', () => {
    syncSessionReplay('sentry', 'user_a')
    const { rerender, unmount } = render(<Sheet open={false} />, { wrapper: Providers })
    expect(activeSessionReplay()).toBe('sentry')
    rerender(<Sheet />)
    expect(activeSessionReplay()).toBe(null)
    rerender(<Sheet open={false} />)
    expect(activeSessionReplay()).toBe('sentry')
    rerender(<Sheet />)
    unmount()
    expect(activeSessionReplay()).toBe('sentry')
  })
})
