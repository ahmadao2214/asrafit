import { BugAction } from '../../feedback/BugAction'
import React, { useEffect, useRef } from 'react'
import { Platform, Pressable, ScrollView } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { ArrowRight, Check, GripVertical } from '@tamagui/lucide-icons'
import { XStack, YStack } from 'tamagui'
import { DEFAULT_SPORT, type Scheme, type Sport } from '../../../lib/sportTokens'
import type { ExecuteData, ExecuteQueueData, QueueEntry } from '../../../lib/workoutScreens'
import {
  Body,
  Caption,
  DIVIDER_OPACITY,
  SectionTitle,
  Supporting,
  SystemThemeProvider,
  TextAction,
  hexWithAlpha,
  useSystemRoles,
} from '../../system'
import { ExecuteView } from './ExecuteView'
import { ReorderableList } from './ReorderableList'
import { ListCard, MIN_TOUCH, Scrim, ROW_PRESS } from './TrainingParts'

export interface ExecuteQueueOverlayProps {
  data: ExecuteQueueData
  /** Upcoming lifts can be dragged into a new order: show the grips and the hint. */
  reorderable?: boolean
  /** Dragged an upcoming entry from `fromUpcomingIndex` to `toUpcomingIndex`. */
  onReorderUpcoming?: (fromUpcomingIndex: number, toUpcomingIndex: number) => void
  onClose?: () => void
  onJump?: (id: string) => void
  testID: string
}

function QueueRow({
  entry,
  reorderable,
  selected = false,
  dragHandleProps,
  onJump,
  testID,
}: {
  entry: QueueEntry
  reorderable: boolean
  selected?: boolean
  dragHandleProps?: Record<string, unknown>
  onJump?: (id: string) => void
  testID: string
}) {
  const roles = useSystemRoles()
  const isCurrent = entry.state === 'current'
  const isDraggable = entry.state === 'upcoming' && reorderable
  const Glyph = entry.state === 'done' ? Check : isCurrent ? ArrowRight : null

  return (
    <ListCard selected={isCurrent || selected} testID={`${testID}-card-${entry.id}`}>
      <XStack items="center" minH={MIN_TOUCH + 12}>
        {isDraggable ? (
          <Pressable
            testID={`${testID}-grip-${entry.id}`}
            accessibilityRole="button"
            accessibilityLabel={`Reorder ${entry.name}`}
            accessibilityHint="Drag to reorder, or move up and down"
            {...dragHandleProps}
            style={{
              minWidth: 40,
              minHeight: MIN_TOUCH + 12,
              alignItems: 'center',
              justifyContent: 'center',
              paddingLeft: 10,
              paddingRight: 4,
              cursor: (Platform.OS === 'web' ? 'grab' : 'auto') as unknown as 'auto',
            }}
          >
            <YStack aria-hidden pointerEvents="none">
              <GripVertical size={16} color={roles.words} />
            </YStack>
          </Pressable>
        ) : null}
        <Pressable
          testID={`${testID}-item-${entry.id}`}
          onPress={() => onJump?.(entry.id)}
          accessibilityRole="button"
          accessibilityLabel={`${entry.name}, ${entry.meta}`}
          style={{ ...ROW_PRESS, flex: 1, minHeight: MIN_TOUCH + 12, justifyContent: 'center' }}
        >
          <XStack
            pl={isDraggable ? '$2' : '$3'}
            pr="$3"
            py="$2"
            gap="$3"
            items="center"
            pointerEvents="none"
          >
            {!isDraggable ? (
              <YStack aria-hidden width={18} items="center">
                {Glyph ? (
                  <Glyph
                    size={isCurrent ? 18 : 16}
                    color={isCurrent ? roles.marker : roles.words}
                  />
                ) : null}
              </YStack>
            ) : null}
            <YStack flex={1} gap="$0.5">
              <Body fontWeight={isCurrent ? '700' : '600'}>{entry.name}</Body>
              <Supporting numeric>{entry.meta}</Supporting>
            </YStack>
          </XStack>
        </Pressable>
      </XStack>
    </ListCard>
  )
}

function QueueDrawer({
  data,
  reorderable = false,
  onReorderUpcoming,
  onClose,
  onJump,
  testID,
}: ExecuteQueueOverlayProps) {
  const insets = useSafeAreaInsets()
  const roles = useSystemRoles()
  const drawerRef = useRef<unknown>(null)

  // Keyboard focus entry, Escape dismissal, and focus restoration on web.
  useEffect(() => {
    if (Platform.OS !== 'web') return
    const previous = document.activeElement as HTMLElement | null
    const container = drawerRef.current as HTMLElement | null
    const firstFocusable = container?.querySelector<HTMLElement>(
      'button, [role="button"], [tabindex]:not([tabindex="-1"])'
    )
    firstFocusable?.focus()

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) {
        event.preventDefault()
        onClose?.()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      previous?.focus?.()
    }
  }, [onClose])

  const currentIdx = data.entries.findIndex((entry) => entry.state === 'current')
  const lockedEntries = currentIdx >= 0 ? data.entries.slice(0, currentIdx + 1) : data.entries
  const upcomingEntries = currentIdx >= 0 ? data.entries.slice(currentIdx + 1) : []
  const canDragUpcoming = reorderable && upcomingEntries.length > 1

  return (
    <YStack
      ref={drawerRef as never}
      testID={`${testID}-drawer`}
      role="dialog"
      aria-modal
      aria-label="Exercises"
      accessibilityViewIsModal
      position="absolute"
      t={0}
      r={0}
      b={0}
      width="85%"
      bg={roles.instrumentBackground}
      borderLeftWidth={1}
      borderColor={hexWithAlpha(roles.words, DIVIDER_OPACITY)}
      pt={insets.top + 12}
      px="$4"
      gap="$3"
    >
      <XStack items="flex-start" justify="space-between" gap="$3">
        <YStack flex={1} gap="$0.5" pt="$2">
          <SectionTitle testID={`${testID}-drawer-title`}>Exercises</SectionTitle>
          <Supporting numeric>{data.summary}</Supporting>
        </YStack>
        <BugAction screen="queue" control="dialog" />
        <TextAction
          label="Close"
          accessibilityLabel="Close exercises"
          onPress={onClose}
          testID={`${testID}-close`}
        />
      </XStack>
      <Caption>
        {reorderable ? 'Tap to jump · Drag a handle to reorder what is next' : 'Tap to jump'}
      </Caption>

      {/* A long workout scrolls inside the drawer */}
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: insets.bottom + 16 }}
        showsVerticalScrollIndicator={false}
      >
        <YStack gap="$2" testID={`${testID}-list`}>
          {lockedEntries.map((entry) => (
            <QueueRow
              key={entry.id}
              entry={entry}
              reorderable={false}
              onJump={onJump}
              testID={testID}
            />
          ))}
          {upcomingEntries.length > 0 ? (
            <ReorderableList
              items={upcomingEntries}
              keyExtractor={(entry) => entry.id}
              enabled={canDragUpcoming}
              onReorder={onReorderUpcoming}
              testID={`${testID}-upcoming`}
              renderItem={({ item: entry, isDragging, isDropTarget, dragHandleProps }) => (
                <QueueRow
                  entry={entry}
                  reorderable={reorderable}
                  selected={isDragging || isDropTarget}
                  dragHandleProps={dragHandleProps}
                  onJump={onJump}
                  testID={testID}
                />
              )}
            />
          ) : null}
        </YStack>
      </ScrollView>
    </YStack>
  )
}

/** The queue drawer over its scrim, to draw over Execute. */
export function ExecuteQueueOverlay(props: ExecuteQueueOverlayProps) {
  return (
    <>
      <Scrim testID={`${props.testID}-scrim`} />
      <QueueDrawer {...props} />
    </>
  )
}

export interface ExecuteQueueScreenProps extends Omit<ExecuteQueueOverlayProps, 'testID'> {
  sport?: Sport | string
  scheme?: Scheme
  /** Execute, beneath the drawer. */
  execute: ExecuteData
  testID?: string
}

/**
 * Execute with the exercise queue drawer open (Instrument). No court. The
 * drawer sits on `instrumentBackground` over the scrim.
 */
export function ExecuteQueueScreen({
  sport = DEFAULT_SPORT,
  scheme = 'chalkboard',
  testID = 'execute-queue',
  execute,
  ...queue
}: ExecuteQueueScreenProps) {
  return (
    <SystemThemeProvider sport={sport} scheme={scheme}>
      <ExecuteView
        sport={sport}
        scheme={scheme}
        data={execute}
        testID={testID}
        hiddenFromAccessibility
        overlay={<ExecuteQueueOverlay {...queue} testID={testID} />}
      />
    </SystemThemeProvider>
  )
}
