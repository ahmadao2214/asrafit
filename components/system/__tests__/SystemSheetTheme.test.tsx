import React, { useContext } from 'react'
import { StyleSheet, type StyleProp, type TextStyle, type ViewStyle } from 'react-native'
import { render, within } from '@testing-library/react-native'
import { Minus, Plus } from '@tamagui/lucide-icons'
import { Path } from 'react-native-svg'
import { Sheet, TamaguiProvider, Text } from 'tamagui'
import config from '../../../tamagui.config'
import { SportOwner } from '../../../hooks/useRememberAthleteSport'
import { rememberAthleteSport } from '../../../lib/loadingMark'
import { SPORT_MARKS } from '../../../lib/sportMarks'
import type { Scheme } from '../../../lib/sportTokens'
import type { SetEditData } from '../../../lib/workoutScreens'
import { SetEditScreen } from '../../screens/training/SetEditScreen'
import * as workout from '../../screens/training/__tests__/fixtures/workout'
import { ActionButton } from '../Button'
import { SystemSheet } from '../SystemSheet'
import {
  DIVIDER_OPACITY,
  MUTED_OPACITY,
  SystemThemeContext,
  SystemThemeProvider,
  hexWithAlpha,
  systemRoles,
  useSystemRoles,
} from '../tokens'

// Issue #255: a modal sheet's children render through Tamagui's portal. On
// native (Fabric) and under Jest that is the Gorhom portal host at the app
// root, outside the screen's SystemThemeProvider, so without a fix the drawer
// read the default chalkboard roles over a Whiteboard workout.

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))

jest.mock('../../../hooks/useReducedMotion', () => ({
  useReducedMotion: () => false,
}))

const Providers = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)

function flat(node: { props: { style?: unknown } }): ViewStyle & TextStyle {
  return (StyleSheet.flatten(node.props.style as StyleProp<ViewStyle>) ?? {}) as ViewStyle &
    TextStyle
}

const SCHEMES: readonly Scheme[] = ['chalkboard', 'whiteboard']
const OTHER: Record<Scheme, Scheme> = { chalkboard: 'whiteboard', whiteboard: 'chalkboard' }

const LOGGED: SetEditData = { ...workout.SET_EDIT, isLogged: true, primaryLabel: 'Save' }

function SetEdit({
  scheme,
  open = true,
  data = workout.SET_EDIT,
}: {
  scheme: Scheme
  open?: boolean
  data?: SetEditData
}) {
  return (
    <SetEditScreen
      sport="basketball"
      scheme={scheme}
      open={open}
      execute={workout.EXECUTE}
      data={data}
      onSave={jest.fn()}
      onSaveWithoutLogging={jest.fn()}
      onUnlog={jest.fn()}
      onSkip={jest.fn()}
    />
  )
}

/** Every part of the drawer the issue lists, read back as the paint it rendered with. */
function drawerPaint(rendered: ReturnType<typeof render>) {
  const minus = rendered.UNSAFE_getAllByType(Minus)
  const plus = rendered.UNSAFE_getAllByType(Plus)
  return {
    // Tamagui passes the frame testID to its outer and inner views; the ground is on one of them
    frame: rendered
      .getAllByTestId('set-edit-sheet-frame')
      .map((node) => flat(node).backgroundColor)
      .find(Boolean),
    // The reps, load and RPE cards share ListCard, so one stands for all three
    card: rendered
      .getAllByTestId('set-edit-rpe')
      .map((node) => flat(node).backgroundColor)
      .find(Boolean),
    title: flat(rendered.getByTestId('set-edit-sheet-title')).color,
    close: flat(rendered.getByText('Close')).color,
    reps: flat(rendered.getByTestId('set-edit-reps-value')).color,
    load: flat(rendered.getByTestId('set-edit-load-value')).color,
    unit: flat(rendered.getByText('lb')).color,
    repsLabel: flat(rendered.getByText('reps')).color,
    divider: flat(rendered.getByTestId('set-edit-reps-steps')).borderTopColor,
    stepIcons: [...minus, ...plus].map((icon) => icon.props.color),
    rpeOption: flat(within(rendered.getByTestId('set-edit-rpe-9')).getByText('9')).color,
    rpeSelected: flat(within(rendered.getByTestId('set-edit-rpe-7')).getByText('7')).color,
    primary: flat(rendered.getByTestId('set-edit-primary')).backgroundColor,
    primaryLabel: flat(rendered.getByText(/^(Log Set|Save)$/)).color,
    skip: flat(rendered.getByText('Skip set')).color,
  }
}

function expectedPaint(scheme: Scheme) {
  const roles = systemRoles('basketball', scheme)
  return {
    frame: roles.instrumentBackground,
    card: roles.instrumentBackground,
    title: roles.words,
    close: roles.words,
    reps: roles.words,
    load: roles.words,
    unit: roles.words,
    repsLabel: roles.words,
    divider: hexWithAlpha(roles.words, DIVIDER_OPACITY),
    stepIcons: [roles.words, roles.words, roles.words, roles.words],
    rpeOption: roles.words,
    rpeSelected: roles.marker,
    primary: roles.buttonFace,
    primaryLabel: roles.buttonLabel,
    skip: roles.words,
  }
}

describe('SystemSheet theme inside the portal (#255)', () => {
  it('reproduces the portal: a bare modal Sheet loses the screen SystemThemeProvider', () => {
    // The precondition the tests below rely on. If Tamagui ever renders modal
    // sheets in place here, these tests stop guarding the native portal.
    function ReadContext() {
      const ctx = useContext(SystemThemeContext)
      return <Text testID="inside">{ctx ? ctx.scheme : 'no provider'}</Text>
    }
    const rendered = render(
      <SystemThemeProvider sport="basketball" scheme="whiteboard">
        <Sheet modal open snapPoints={[50]}>
          <Sheet.Frame>
            <ReadContext />
          </Sheet.Frame>
        </Sheet>
      </SystemThemeProvider>,
      { wrapper: Providers }
    )
    expect(rendered.getByTestId('inside')).toHaveTextContent('no provider')
  })

  it.each(SCHEMES)('gives any child the sheet scheme on %s', (scheme) => {
    function ReadRoles() {
      return <Text testID="roles">{JSON.stringify(useSystemRoles())}</Text>
    }
    const rendered = render(
      <SystemThemeProvider sport="soccer" scheme={scheme}>
        <SystemSheet open onOpenChange={jest.fn()} sport="soccer" scheme={scheme}>
          <ReadRoles />
        </SystemSheet>
      </SystemThemeProvider>,
      { wrapper: Providers }
    )
    const roles: unknown = JSON.parse(String(rendered.getByTestId('roles').props.children))
    expect(roles).toEqual(systemRoles('soccer', scheme))
  })

  // Basketball is also the theme before a sport is picked, so a waiting button
  // reads the athlete's own sport, which the portal would lose too (#238).
  it("keeps the athlete's sport for a waiting button in the sheet", () => {
    rememberAthleteSport('Basketball', 'athlete')
    try {
      const rendered = render(
        <SportOwner.Provider value="athlete">
          <SystemSheet open onOpenChange={jest.fn()} sport="basketball" scheme="whiteboard">
            <ActionButton testID="save" label="Save" loading />
          </SystemSheet>
        </SportOwner.Provider>,
        { wrapper: Providers }
      )
      const mark = within(
        rendered.getByTestId('save-loading-mark', { includeHiddenElements: true })
      )
      expect(mark.UNSAFE_getAllByType(Path).map((path) => path.props.d)).toEqual(
        SPORT_MARKS.basketball.map((layer) => layer.d)
      )
    } finally {
      rememberAthleteSport(null)
    }
  })

  it.each(SCHEMES)('paints every part of the set drawer on %s (unlogged set)', (scheme) => {
    const rendered = render(<SetEdit scheme={scheme} />, { wrapper: Providers })
    expect(drawerPaint(rendered)).toEqual(expectedPaint(scheme))
    expect(flat(rendered.getByText('Save without logging')).color).toBe(
      systemRoles('basketball', scheme).words
    )
  })

  it.each(SCHEMES)('paints a logged set and its Un-log action on %s', (scheme) => {
    const rendered = render(<SetEdit scheme={scheme} data={LOGGED} />, { wrapper: Providers })
    expect(drawerPaint(rendered)).toEqual(expectedPaint(scheme))
    expect(flat(rendered.getByText('Un-log set')).color).toBe(
      systemRoles('basketball', scheme).words
    )
  })

  it.each(SCHEMES)('keeps a disabled stepper in the scheme words on %s', (scheme) => {
    const rendered = render(<SetEdit scheme={scheme} data={{ ...workout.SET_EDIT, reps: 1 }} />, {
      wrapper: Providers,
    })
    const decrement = rendered.getByTestId('set-edit-reps-decrement')
    expect(decrement.props.accessibilityState).toEqual({ disabled: true })
    expect(flat(decrement).opacity).toBe(0.5)
    expect(rendered.UNSAFE_getAllByType(Minus)[0].props.color).toBe(
      systemRoles('basketball', scheme).words
    )
    expect(flat(rendered.getByText('reps')).color).toBe(systemRoles('basketball', scheme).words)
    expect(MUTED_OPACITY).toBeLessThan(1)
  })

  it.each(SCHEMES)('follows a scheme change while open, starting on %s', (scheme) => {
    const rendered = render(<SetEdit scheme={scheme} />, { wrapper: Providers })
    expect(drawerPaint(rendered)).toEqual(expectedPaint(scheme))
    rendered.rerender(<SetEdit scheme={OTHER[scheme]} />)
    expect(drawerPaint(rendered)).toEqual(expectedPaint(OTHER[scheme]))
  })

  it.each(SCHEMES)('reopens on the new scheme after switching to %s while closed', (scheme) => {
    const rendered = render(<SetEdit scheme={OTHER[scheme]} />, { wrapper: Providers })
    rendered.rerender(<SetEdit scheme={OTHER[scheme]} open={false} />)
    rendered.rerender(<SetEdit scheme={scheme} open={false} />)
    rendered.rerender(<SetEdit scheme={scheme} />)
    expect(drawerPaint(rendered)).toEqual(expectedPaint(scheme))
  })
})
