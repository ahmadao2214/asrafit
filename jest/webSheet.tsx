import { StyleSheet, type ViewStyle } from 'react-native'
import { act, fireEvent, type render } from '@testing-library/react-native'
import { createAnimations } from '@tamagui/animations-css'
import config from '../tamagui.config'

/** Tamagui's web driver, so a sheet is dragged here as it is in a browser. */
export const webConfig = {
  ...config,
  animations: createAnimations({ quick: 'ease-in 100ms' }),
} as unknown as typeof config
/** A 55% sheet in a 1000 px window rests 450 px from the top. */
export const FRAME = 550
export const REST = 450

type View = ReturnType<typeof render>
export type Node = ReturnType<View['getByTestId']>
export const styleOf = (node: Node) => (StyleSheet.flatten(node.props.style) ?? {}) as ViewStyle

/** A finger on an open sheet, once it has been measured. Needs fake timers and Platform.OS web. */
export function dragSheet(view: View, testID: string) {
  const pane = () => {
    let node: Node | null = view.getByTestId(`${testID}-dialog`)
    // Tamagui moves this view. It takes drags once it has been measured.
    while (node && !(typeof node.type === 'string' && Array.isArray(styleOf(node).transform)))
      node = node.parent
    if (!node) throw new Error('No draggable pane around the sheet')
    return node
  }
  const top = () => (styleOf(pane()).transform as unknown as { translateY: number }[])[0].translateY
  const touch = (y: number, previous: number, time: number) => ({
    nativeEvent: { touches: [{}], changedTouches: [{}] },
    touchHistory: {
      numberActiveTouches: 1,
      indexOfSingleActiveTouch: 0,
      mostRecentTimeStamp: time,
      touchBank: [
        {
          touchActive: true,
          startPageX: 0,
          startPageY: 0,
          startTimeStamp: 1,
          currentPageX: 0,
          currentPageY: y,
          currentTimeStamp: time,
          previousPageX: 0,
          previousPageY: previous,
          previousTimeStamp: time - 1,
        },
      ],
    },
  })
  const call = (name: string, event: unknown) => act(() => pane().props[name](event))
  const drag = (by: number) => {
    call('onResponderGrant', touch(0, 0, 1))
    call('onResponderMove', touch(by, 0, 1000))
  }
  const release = () => call('onResponderRelease', touch(0, 0, 2000))
  // A sheet as tall as its content takes the screen's height from an unseen view of Tamagui's.
  const isRuler = (node: Node) =>
    typeof node.type === 'string' && !!node.props.onLayout && styleOf(node).opacity === 0
  for (const ruler of view.UNSAFE_root.findAll(isRuler))
    fireEvent(ruler, 'layout', { nativeEvent: { layout: { height: FRAME + REST } } })
  fireEvent(pane(), 'layout', { nativeEvent: { layout: { height: FRAME } } })
  act(() => jest.advanceTimersByTime(100))
  return { top, drag, release }
}
