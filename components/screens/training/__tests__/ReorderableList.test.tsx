import React, { useState } from 'react'
import { I18nManager, StyleSheet, Text, View } from 'react-native'
import { act, fireEvent, render } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../../tamagui.config'

// A stand-in for draggable-flatlist 4.0.3 with the behaviour that hid the
// swapped lifts: a list instance keeps the order it was mounted with for its
// rows' positions (the library holds each moved row at its drag offset until
// the row reports a new layout, which RN 0.88 doesn't reliably do). Only a
// fresh instance draws the new order.
const mockMounts: string[][] = []
let mockLastProps: any = null
let mockLastOnDragEnd: ((params: { from: number; to: number }) => void) | null = null

jest.mock('react-native-draggable-flatlist', () => {
  const ReactActual = jest.requireActual('react')
  const { View: RNView } = jest.requireActual('react-native')
  function DraggableFlatList(props: any) {
    const [mountedOrder] = ReactActual.useState(() => props.data.map(props.keyExtractor))
    ReactActual.useEffect(() => {
      mockMounts.push(mountedOrder)
    }, [mountedOrder])
    ReactActual.useEffect(() => {
      mockLastOnDragEnd = props.onDragEnd
    }, [props.onDragEnd])
    ReactActual.useEffect(() => {
      mockLastProps = props
    }, [props])
    const byKey = new Map(props.data.map((item: any) => [props.keyExtractor(item), item]))
    return (
      <RNView testID="native-list">
        {mountedOrder.map((key: string, index: number) => (
          <RNView key={key}>
            {props.renderItem({
              item: byKey.get(key),
              getIndex: () => index,
              drag: () => {},
              isActive: false,
            })}
          </RNView>
        ))}
      </RNView>
    )
  }
  return {
    __esModule: true,
    default: DraggableFlatList,
    ScaleDecorator: ({ children }: any) => children,
  }
})

jest.mock('react-native-gesture-handler', () => ({
  GestureHandlerRootView: ({ children }: any) => children,
}))
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))
jest.mock('react-native-reanimated', () => jest.requireActual('../../../../jest/reanimatedMock'))

import { ReorderableList } from '../ReorderableList'
import { WorkoutDetailScreen } from '../WorkoutDetailScreen'
import type { WorkoutDetailData } from '../../../../lib/workoutScreens'

function Harness() {
  const [items, setItems] = useState(['Split Squat', 'Glute Bridge', 'Dead Bug'])
  return (
    <ReorderableList
      items={items}
      keyExtractor={(item) => item}
      enabled
      onReorder={(from, to) =>
        setItems((prev) => {
          const next = [...prev]
          const [moved] = next.splice(from, 1)
          next.splice(to, 0, moved)
          return next
        })
      }
      renderItem={({ item, dragHandleProps }) => (
        <View>
          <Text testID="row">{item}</Text>
          <View testID={`grip-${item}`} {...dragHandleProps} />
        </View>
      )}
    />
  )
}

describe('ReorderableList on native', () => {
  const workerId = process.env.JEST_WORKER_ID
  beforeEach(() => {
    mockMounts.length = 0
    mockLastOnDragEnd = null
    mockLastProps = null
    // The list falls back to the web path under Jest; let it load the native list
    delete process.env.JEST_WORKER_ID
  })
  afterEach(() => {
    process.env.JEST_WORKER_ID = workerId
  })

  it('draws both swapped rows in their new places after a drop', () => {
    const { getAllByTestId } = render(<Harness />, {
      wrapper: ({ children }) => <TamaguiProvider config={config}>{children}</TamaguiProvider>,
    })
    expect(getAllByTestId('row').map((row) => row.props.children)).toEqual([
      'Split Squat',
      'Glute Bridge',
      'Dead Bug',
    ])

    act(() => mockLastOnDragEnd?.({ from: 0, to: 1 }))

    expect(getAllByTestId('row').map((row) => row.props.children)).toEqual([
      'Glute Bridge',
      'Split Squat',
      'Dead Bug',
    ])
    // A fresh list for the new order; none for a render that didn't move anything
    expect(mockMounts).toHaveLength(2)
  })

  it("keeps the mounted list for a screen reader's Move down, so focus isn't lost", () => {
    const onReorder = jest.fn()
    const { getByTestId } = render(
      <ReorderableList
        items={['Split Squat', 'Glute Bridge', 'Dead Bug']}
        keyExtractor={(item) => item}
        enabled
        onReorder={onReorder}
        renderItem={({ item, dragHandleProps }) => (
          <View>
            <Text testID="row">{item}</Text>
            <View testID={`grip-${item}`} {...dragHandleProps} />
          </View>
        )}
      />,
      {
        wrapper: ({ children }) => <TamaguiProvider config={config}>{children}</TamaguiProvider>,
      }
    )

    act(() =>
      getByTestId('grip-Split Squat').props.onAccessibilityAction({
        nativeEvent: { actionName: 'increment' },
      })
    )

    expect(onReorder).toHaveBeenCalledWith(0, 1)
    expect(mockMounts).toHaveLength(1)
  })

  it("doesn't mount a fresh list for a drag dropped where it started", () => {
    render(<Harness />, {
      wrapper: ({ children }) => <TamaguiProvider config={config}>{children}</TamaguiProvider>,
    })
    act(() => mockLastOnDragEnd?.({ from: 1, to: 1 }))
    expect(mockMounts).toHaveLength(1)
  })

  // #407: on Android a pan over the whole row took every scroll from the page
  it.each([false, true])('keeps the whole grip draggable while rows scroll (RTL %s)', (rtl) => {
    const prev = I18nManager.isRTL
    try {
      Object.assign(I18nManager, { isRTL: rtl })
      const { getByTestId } = render(
        <WorkoutDetailScreen
          reorderable
          data={
            {
              context: 'Train · Week 1',
              name: 'Lower Body Foundation',
              primaryLabel: 'Start Workout',
              lifts: ['squat', 'bridge', 'plank'].map((id) => ({
                id,
                name: id,
                prescription: '3 × 8',
                note: '',
              })),
            } as unknown as WorkoutDetailData
          }
        />,
        {
          wrapper: ({ children }) => <TamaguiProvider config={config}>{children}</TamaguiProvider>,
        }
      )

      // No drag list, so nothing to claim a scroll, until the athlete asks to reorder
      expect(mockLastProps).toBeNull()
      fireEvent.press(getByTestId('workout-detail-reorder'))
      const strip = mockLastProps.dragHitSlop
      expect(strip).toEqual({
        [rtl ? 'right' : 'left']: 0,
        width: expect.any(Number),
      })
      const grip = StyleSheet.flatten(getByTestId('workout-detail-lift-squat-grip').props.style)
      const selectedBorder = 2
      // A grip press outside the strip would pick a row up and never drop it
      expect(strip.width).toBeGreaterThanOrEqual(grip.width + selectedBorder)
      // Past the title's inset, the row belongs to the scroll view
      expect(strip.width).toBeLessThanOrEqual(grip.width + 8)
    } finally {
      Object.assign(I18nManager, { isRTL: prev })
    }
  })

  it('leaves the drag area alone when no strip is given', () => {
    render(<Harness />, {
      wrapper: ({ children }) => <TamaguiProvider config={config}>{children}</TamaguiProvider>,
    })
    expect(mockLastProps.dragHitSlop).toBeUndefined()
  })
})
