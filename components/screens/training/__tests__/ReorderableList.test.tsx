import React, { useState } from 'react'
import { Text, View } from 'react-native'
import { act, render } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../../tamagui.config'

// A stand-in for draggable-flatlist 4.0.3 with the behaviour that hid the
// swapped lifts: a list instance keeps the order it was mounted with for its
// rows' positions (the library holds each moved row at its drag offset until
// the row reports a new layout, which RN 0.88 doesn't reliably do). Only a
// fresh instance draws the new order.
const mockMounts: string[][] = []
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
})
