import React, { useCallback, useEffect, useRef, useState } from 'react'
import { I18nManager, Platform, View } from 'react-native'
import type { RenderItemParams } from 'react-native-draggable-flatlist'
import { YStack } from 'tamagui'

function loadNativeDraggable(): {
  DraggableFlatList: typeof import('react-native-draggable-flatlist').default
  ScaleDecorator: typeof import('react-native-draggable-flatlist').ScaleDecorator
  GestureHandlerRootView: typeof import('react-native-gesture-handler').GestureHandlerRootView
} | null {
  if (Platform.OS === 'web' || process.env.JEST_WORKER_ID) return null
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const draggable = require('react-native-draggable-flatlist')
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const gesture = require('react-native-gesture-handler')
    return {
      DraggableFlatList: draggable.default,
      ScaleDecorator: draggable.ScaleDecorator,
      GestureHandlerRootView: gesture.GestureHandlerRootView,
    }
  } catch {
    return null
  }
}

export interface ReorderableItemRenderParams<T> {
  item: T
  index: number
  isDragging: boolean
  isDropTarget: boolean
  dragHandleProps: Record<string, unknown>
}

export interface ReorderableListProps<T> {
  items: readonly T[]
  keyExtractor: (item: T) => string
  enabled: boolean
  onReorder?: (fromIndex: number, toIndex: number) => void
  renderItem: (params: ReorderableItemRenderParams<T>) => React.ReactNode
  gap?: number
  /**
   * Native: how far in from the list's leading edge a touch can start a drag. It
   * has to cover the whole grip. Touches past it belong to the scroll view
   * around the list. Without it, the list claims touches anywhere on a row.
   */
  dragStripWidth?: number
  testID?: string
}

/**
 * Cross-platform drag-to-reorder list:
 * - Native (iOS / Android): `DraggableFlatList` + `ScaleDecorator` driven by the grip handle.
 * - Web: pointer-event drag on the grip handle (plus HTML5 drag fallback) tracking row rects
 *   live so dragging a grip handle onto another row genuinely reorders the list.
 */
export function ReorderableList<T>({
  items,
  keyExtractor,
  enabled,
  onReorder,
  renderItem,
  gap = 8,
  dragStripWidth,
  testID,
}: ReorderableListProps<T>) {
  const [draggingIndex, setDraggingIndex] = useState<number | null>(null)
  const [hoverIndex, setHoverIndex] = useState<number | null>(null)
  const rowRefs = useRef<Array<unknown>>([])
  const draggingRef = useRef<number | null>(null)
  const hoverRef = useRef<number | null>(null)
  // Counts drops on the native list; see the key on DraggableFlatList
  const [drops, setDrops] = useState(0)

  const commitReorder = useCallback(
    (from: number, to: number) => {
      if (from !== to && from >= 0 && to >= 0 && from < items.length && to < items.length) {
        onReorder?.(from, to)
      }
    },
    [items.length, onReorder]
  )

  const moveHandleProps = useCallback(
    (index: number): Record<string, unknown> => ({
      accessibilityActions: [
        { name: 'decrement', label: 'Move up' },
        { name: 'increment', label: 'Move down' },
      ],
      onAccessibilityAction: (event: { nativeEvent: { actionName: string } }) => {
        const name = event.nativeEvent.actionName
        if (name === 'decrement') commitReorder(index, index - 1)
        if (name === 'increment') commitReorder(index, index + 1)
      },
      onKeyDown: (event: { key?: string; preventDefault?: () => void }) => {
        if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
        event.preventDefault?.()
        commitReorder(index, event.key === 'ArrowUp' ? index - 1 : index + 1)
      },
    }),
    [commitReorder]
  )

  useEffect(() => {
    if (Platform.OS !== 'web' || draggingIndex === null) return

    const resolveTargetIndex = (clientY: number): number => {
      let target = draggingRef.current ?? 0
      for (let i = 0; i < items.length; i++) {
        const node = rowRefs.current[i]
        if (node && typeof (node as HTMLElement).getBoundingClientRect === 'function') {
          const rect = (node as HTMLElement).getBoundingClientRect()
          const mid = rect.top + rect.height / 2
          if (clientY >= rect.top && clientY <= rect.bottom) {
            return i
          }
          if (clientY > mid) {
            target = i
          }
        }
      }
      return target
    }

    const handlePointerMove = (event: PointerEvent) => {
      const nextTarget = resolveTargetIndex(event.clientY)
      hoverRef.current = nextTarget
      setHoverIndex(nextTarget)
    }

    const finishDrag = (event?: PointerEvent) => {
      const from = draggingRef.current
      const to = event ? resolveTargetIndex(event.clientY) : hoverRef.current
      draggingRef.current = null
      hoverRef.current = null
      setDraggingIndex(null)
      setHoverIndex(null)
      if (from !== null && to !== null && from !== to) {
        commitReorder(from, to)
      }
    }

    window.addEventListener('pointermove', handlePointerMove)
    window.addEventListener('pointerup', finishDrag)
    window.addEventListener('pointercancel', finishDrag)
    return () => {
      window.removeEventListener('pointermove', handlePointerMove)
      window.removeEventListener('pointerup', finishDrag)
      window.removeEventListener('pointercancel', finishDrag)
    }
  }, [draggingIndex, items.length, commitReorder])

  if (!enabled || items.length < 2) {
    return (
      <YStack gap={gap} testID={testID}>
        {items.map((item, index) => (
          <React.Fragment key={keyExtractor(item)}>
            {renderItem({
              item,
              index,
              isDragging: false,
              isDropTarget: false,
              dragHandleProps: {},
            })}
          </React.Fragment>
        ))}
      </YStack>
    )
  }

  const nativeDraggable = loadNativeDraggable()
  if (nativeDraggable) {
    const { DraggableFlatList, ScaleDecorator, GestureHandlerRootView } = nativeDraggable
    return (
      <GestureHandlerRootView>
        <View testID={testID}>
          {/*
            Keyed by the number of drops, so a drag that moved a row mounts a
            fresh list. After a drop, draggable-flatlist 4.0.3 holds each moved
            row at its drag offset until that row reports a new layout. On RN
            0.88 that doesn't reliably happen, so the two swapped rows stayed
            shifted by a row: one clipped above the list, one hidden under its
            neighbour. The athlete saw the swap and then both lifts vanish.
            A move from a screen reader's "Move up/down" action has no drag
            offset, so it keeps the mounted list and VoiceOver keeps its place.
          */}
          <DraggableFlatList<T>
            key={drops}
            data={[...items]}
            // Every row at once: a fresh list after a drop never grows in and jumps the scroll
            initialNumToRender={items.length}
            keyExtractor={keyExtractor}
            scrollEnabled={false}
            activationDistance={8}
            // The library's pan covers the whole list and activates at 8dp,
            // drag or no drag. Android's scroll views start at the same 8dp
            // but see the touch second, so the page never scrolled from a row
            // (#407). Limiting where the pan can begin leaves them the rest.
            dragHitSlop={
              dragStripWidth === undefined
                ? undefined
                : I18nManager.isRTL
                  ? { right: 0, width: dragStripWidth }
                  : { left: 0, width: dragStripWidth }
            }
            onDragEnd={({ from, to }) => {
              if (from === to) return
              commitReorder(from, to)
              setDrops((count) => count + 1)
            }}
            ItemSeparatorComponent={() => <View style={{ height: gap }} />}
            renderItem={({ item, getIndex, drag, isActive }: RenderItemParams<T>) => {
              const index = getIndex() ?? 0
              return (
                <ScaleDecorator activeScale={1.02}>
                  {renderItem({
                    item,
                    index,
                    isDragging: isActive,
                    isDropTarget: false,
                    dragHandleProps: {
                      ...moveHandleProps(index),
                      onLongPress: drag,
                      onPressIn: drag,
                      delayLongPress: 120,
                    },
                  })}
                </ScaleDecorator>
              )
            }}
          />
        </View>
      </GestureHandlerRootView>
    )
  }

  return (
    <YStack gap={gap} testID={testID}>
      {items.map((item, index) => {
        const isDragging = draggingIndex === index
        const isDropTarget =
          draggingIndex !== null && hoverIndex === index && draggingIndex !== index
        const webRowProps = {
          onDragOver: (event: { preventDefault: () => void }) => {
            event.preventDefault()
            hoverRef.current = index
            setHoverIndex(index)
          },
          onDrop: (event: { preventDefault: () => void }) => {
            event.preventDefault()
            const from = draggingRef.current
            draggingRef.current = null
            hoverRef.current = null
            setDraggingIndex(null)
            setHoverIndex(null)
            if (from !== null && from !== index) {
              commitReorder(from, index)
            }
          },
        } as Record<string, unknown>

        const dragHandleProps: Record<string, unknown> = {
          ...moveHandleProps(index),
          draggable: true,
          onPointerDown: (event: { preventDefault?: () => void; stopPropagation?: () => void }) => {
            event.preventDefault?.()
            event.stopPropagation?.()
            draggingRef.current = index
            hoverRef.current = index
            setDraggingIndex(index)
            setHoverIndex(index)
          },
          onDragStart: () => {
            draggingRef.current = index
            hoverRef.current = index
            setDraggingIndex(index)
            setHoverIndex(index)
          },
          onDragEnd: () => {
            draggingRef.current = null
            hoverRef.current = null
            setDraggingIndex(null)
            setHoverIndex(null)
          },
        }

        return (
          <View
            key={keyExtractor(item)}
            ref={(node) => {
              rowRefs.current[index] = node
            }}
            {...webRowProps}
            style={{
              opacity: isDragging ? 0.6 : 1,
              transform: isDragging ? [{ scale: 1.01 }] : undefined,
            }}
          >
            {renderItem({
              item,
              index,
              isDragging,
              isDropTarget,
              dragHandleProps,
            })}
          </View>
        )
      })}
    </YStack>
  )
}
