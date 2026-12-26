import React from 'react'
import { Platform } from 'react-native'
import { render } from '@testing-library/react-native'
import { TamaguiProvider, Text } from 'tamagui'
import { FRAME, REST, dragSheet, styleOf, webConfig, type Node } from '../../../jest/webSheet'
import { SavePlanSheet } from '../../screens/onboarding/SavePlanSheet'
import { SystemSheet } from '../SystemSheet'

// #464: on web, a swipe inside a sheet lifted it about 25 px and left it there, over a pale
// strip at the left of a wide window. Tamagui's web driver runs here with the real sheet.

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}))
jest.mock('../../../hooks/useReducedMotion', () => ({
  useReducedMotion: () => true,
}))

jest.setTimeout(20000)

/** The view inside a node, past the component wrappers around it. */
const innerView = (node: Node): Node => {
  const child = node.children.find((child): child is Node => typeof child !== 'string')
  if (!child) throw new Error('Nothing inside')
  return typeof child.type === 'string' ? child : innerView(child)
}

type OnOpenChange = (open: boolean) => void
const tips = (onOpenChange: OnOpenChange) => (
  <SystemSheet
    open
    onOpenChange={onOpenChange}
    sport="basketball"
    scheme="whiteboard"
    testID="sheet"
  >
    <Text>Tips</Text>
  </SystemSheet>
)

function openSheet(sheet: (onOpenChange: OnOpenChange) => React.ReactElement = tips) {
  const onOpenChange = jest.fn()
  const view = render(<TamaguiProvider config={webConfig}>{sheet(onOpenChange)}</TamaguiProvider>)
  return { ...view, onOpenChange, ...dragSheet(view, 'sheet') }
}

describe('SystemSheet dragged on web', () => {
  beforeEach(() => {
    jest.useFakeTimers()
    jest.replaceProperty(Platform, 'OS', 'web')
  })
  afterEach(() => {
    jest.restoreAllMocks()
    jest.useRealTimers()
  })

  it.each([
    ['up', -160],
    ['a little way down', 60],
  ])('goes back to its place after a drag %s', (_way, by) => {
    const { top, drag, release, onOpenChange } = openSheet()
    expect(top()).toBe(REST)
    for (const _again of [1, 2]) {
      drag(by)
      expect(top()).not.toBe(REST)
      release()
      expect(top()).toBe(REST)
    }
    expect(onOpenChange).not.toHaveBeenCalled()
  })

  it('still closes when it is dragged down', () => {
    const { drag, release, onOpenChange } = openSheet()
    drag(400)
    release()
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it.each([
    ['stays put while it saves a plan', 'saving', false],
    ['closes from the first step', 'choose', true],
  ] as const)('Save your plan %s', (_what, step, closes) => {
    const { top, drag, release, onOpenChange } = openSheet((onChange) => (
      <SavePlanSheet open onOpenChange={onChange} step={step} testID="sheet" />
    ))
    const rest = top()
    expect(rest).toBeGreaterThan(0)
    expect(rest).toBeLessThan(FRAME + REST)
    drag(400)
    expect(top()).not.toBe(rest)
    release()
    if (closes) expect(onOpenChange).toHaveBeenCalledWith(false)
    else {
      expect(onOpenChange).not.toHaveBeenCalled()
      expect(top()).toBe(rest)
    }
  })

  it('has one ground below it, centred and as wide as the sheet', () => {
    const { getByTestId, getAllByTestId, UNSAFE_root } = openSheet()
    // Tamagui marks its own ground with the web attribute, which queryByTestId can't see.
    const tamaguiGround = UNSAFE_root.findAll(
      (node) => node.props['data-testid'] === 'ensure-sheet-cover-not-overlapping'
    )
    expect(tamaguiGround).toHaveLength(0)
    expect(getAllByTestId('sheet-ground')).toHaveLength(1)
    const ground = getByTestId('sheet-ground')
    expect(styleOf(ground)).toMatchObject({
      top: '100%',
      left: 0,
      right: 0,
      justifyContent: 'center',
    })
    const fill = innerView(ground)
    const frame = getAllByTestId('sheet-frame')
      .map(styleOf)
      .find((style) => style.maxWidth)!
    // Every phone held upright is narrower than this, so the sheet reaches both edges.
    expect(frame.maxWidth).toBe(480)
    expect(styleOf(fill)).toMatchObject({
      width: '100%',
      maxWidth: frame.maxWidth,
      backgroundColor: frame.backgroundColor,
    })
  })
})
