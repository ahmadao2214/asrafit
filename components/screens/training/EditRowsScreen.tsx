import React, { useMemo, useRef, useState } from 'react'
import {
  ScrollView,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Plus } from '@tamagui/lucide-icons'
import { XStack, YStack } from 'tamagui'
import type { RowsEditingView } from '../../../hooks/useRowsEditing'
import type { Athlete } from '../../../lib/exerciseFigure/athlete'
import { openAdd, pickEdit } from '../../../lib/exercisePicks'
import { changedSince, rowProgress } from '../../../lib/sessionEdit'
import { rowWeight, shelfFor } from '../../../lib/rowWeight'
import { STILL_SAVING_SHEET, STILL_SAVING_SHEET_OFFLINE } from '../../../lib/saveMessages'
import type { Scheme, Sport } from '../../../lib/sportTokens'
import { mainRows, placeKey, rowsOf, type Workout } from '../../../lib/workoutDraft'
import { detailOf, missingFor } from '../../../lib/workoutEditing'
import {
  noteText,
  NOT_SAVED_NOTE,
  rowDose,
  rowLine,
  skippedText,
  spokenRow,
} from '../../../lib/workoutScreenText'
import { SmallLoadingMark } from '../../loading'
import { ActionButton, SectionTitle, StatusNote, TextAction, useSystemRoles } from '../../system'
import { ExercisePicker } from './ExercisePicker'
import { OpenRow, useShowsControls } from './OpenRow'
import { MIN_TOUCH } from './TrainingParts'
import { useDialogFocus } from './useDialogFocus'
import { WorkoutRow } from './WorkoutRow'

export interface EditRowsOverlayProps {
  editing: RowsEditingView
  athlete?: Athlete
  sport: Sport | string
  scheme: Scheme
  testID: string
}

/**
 * The exercises of a workout that has started, to change: the rows of the
 * workout screen, without its clock. What is logged stays as it is.
 */
export function EditRowsOverlay({ editing, athlete, sport, scheme, testID }: EditRowsOverlayProps) {
  const { state, workout, isSlow, onButton, onDiscard, onBack } = editing
  const insets = useSafeAreaInsets()
  const roles = useSystemRoles()
  const ref = useRef<unknown>(null)
  const shown = state.is === 'closed' || state.is === 'loading' ? null : state
  const isSheetOpen = !!shown && shown.screen.sheet.is !== 'none'
  // Escape in the picker closes the picker
  useDialogFocus(ref, isSheetOpen ? undefined : onBack)

  const [openId, setOpenId] = useState<string | null>(null)
  const scroll = useRef<ScrollViewInstance | null>(null)
  const offset = useRef(0)

  const isSaving = state.is === 'saving'
  const waits = state.is === 'loading' || (isSaving && isSlow)
  const openRow =
    shown && workout ? rowsOf(workout, shown.screen.draft).find((row) => row.id === openId) : null
  const note =
    state.is === 'failed'
      ? NOT_SAVED_NOTE
      : isSaving && isSlow
        ? editing.isOffline
          ? STILL_SAVING_SHEET_OFFLINE
          : STILL_SAVING_SHEET
        : shown && workout
          ? noteText(workout, shown.screen, openRow ?? undefined) || shown.notice
          : ''
  return (
    <YStack
      ref={ref as never}
      testID={testID}
      role="dialog"
      aria-modal
      aria-label="Edit exercises"
      accessibilityViewIsModal
      position="absolute"
      t={0}
      r={0}
      b={0}
      l={0}
      bg={roles.instrumentBackground}
      pt={insets.top + 12}
      pb={insets.bottom + 12}
      px="$4"
    >
      <SectionTitle py="$2" testID={`${testID}-title`}>
        Edit exercises
      </SectionTitle>
      <ScrollView
        ref={scroll as never}
        style={{ flex: 1, marginHorizontal: -8 }}
        contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 8, paddingBottom: 8 }}
        scrollEventThrottle={16}
        onScroll={({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
          offset.current = nativeEvent.contentOffset.y
        }}
        showsVerticalScrollIndicator={false}
      >
        {shown && workout ? (
          <Rows
            editing={editing}
            shown={shown}
            workout={workout}
            isLocked={isSaving}
            openId={openId}
            onOpenRow={setOpenId}
            scroll={{ ref: scroll, offset }}
            sport={sport}
            scheme={scheme}
            athlete={athlete}
          />
        ) : (
          <YStack flex={1} items="center" justify="center">
            <SmallLoadingMark sport={sport} scheme={scheme} />
          </YStack>
        )}
      </ScrollView>
      <XStack minH={MIN_TOUCH} items="center" gap="$3">
        <YStack flex={1} minW={0}>
          {note ? <StatusNote testID={`${testID}-note`}>{note}</StatusNote> : null}
        </YStack>
        {state.is === 'failed' ? (
          <TextAction
            label="Discard"
            accessibilityLabel="Discard changes"
            onPress={onDiscard}
            testID={`${testID}-discard`}
          />
        ) : null}
      </XStack>
      <ActionButton
        label={waits ? 'Back to workout' : state.is === 'failed' ? 'Try again' : 'Done'}
        loading={isSaving && !isSlow}
        loadingLabel="Saving…"
        onPress={onButton}
        testID={`${testID}-done`}
      />
    </YStack>
  )
}

function Rows({
  editing,
  shown,
  workout,
  isLocked,
  openId,
  onOpenRow,
  scroll,
  sport,
  scheme,
  athlete,
}: Pick<EditRowsOverlayProps, 'editing' | 'sport' | 'scheme' | 'athlete'> & {
  shown: Extract<RowsEditingView['state'], { is: 'editing' | 'saving' | 'failed' }>
  workout: Workout
  /** On its way to the server: nothing changes until the answer. */
  isLocked: boolean
  openId: string | null
  onOpenRow: (id: string | null) => void
  scroll: Parameters<typeof useShowsControls>[0]
}) {
  const { act, marks, onSkipRest } = editing
  const { page, screen } = shown
  const { draft, sheet } = screen
  const rows = useMemo(() => mainRows(rowsOf(workout, draft)), [workout, draft])
  const opened = useMemo(() => mainRows(rowsOf(workout, page.draft)), [workout, page.draft])
  const plan = useMemo(
    () => ({ workout, details: { [placeKey(draft.place)]: page.details } }),
    [workout, draft.place, page.details]
  )
  const onControls = useShowsControls(scroll)
  const swapping = sheet.is === 'swap' ? rows.find((row) => row.id === sheet.id) : undefined
  const onAdd = () => act(openAdd(workout, draft))
  return (
    <>
      <YStack>
        {rows.map((row) => {
          const { isBegun, isDone, ...skips } = rowProgress(marks[row.id], row.sets)
          const detail = detailOf(plan, draft, row)
          const weight = rowWeight(detail)
          const shelf = shelfFor(weight, page.homeWeights)
          const needs = missingFor(workout, draft, row)
          const mine = changedSince(opened, row)
          const isOpen = openId === row.id && !isLocked
          const testID = `workout-lift-${row.slug}`
          return (
            <WorkoutRow
              key={row.id}
              slug={row.slug}
              name={row.name}
              {...(isDone
                ? { line: skippedText(skips) }
                : rowLine(row, { weight, needs, range: detail, isOpen, hasShelf: !!shelf }))}
              isRestMine={mine.rest && row.sets > 1 && needs.length === 0 && !isOpen && !isDone}
              dose={rowDose(row, detail)}
              look={mine.sets ? 'mine' : 'planned'}
              isDone={isDone}
              spoken={
                isDone
                  ? [row.name, 'Done', skippedText(skips)].filter(Boolean).join('. ')
                  : spokenRow(draft, row, { weight, needs, range: detail }, mine)
              }
              athlete={athlete}
              scheme={scheme}
              isOpen={isOpen}
              onPress={isLocked ? undefined : () => onOpenRow(isOpen ? null : row.id)}
              testID={testID}
            >
              <OpenRow
                row={row}
                workout={workout}
                draft={draft}
                shelf={isDone ? null : shelf}
                act={act}
                onControls={onControls}
                isBegun={isBegun}
                isDone={isDone}
                onRemove={
                  isBegun
                    ? undefined
                    : () => {
                        onOpenRow(null)
                        act({ type: 'REMOVE', id: row.id })
                      }
                }
                onSkipRest={
                  isBegun && !isDone
                    ? () => {
                        onOpenRow(null)
                        onSkipRest(row.id)
                      }
                    : undefined
                }
                testID={testID}
              />
            </WorkoutRow>
          )
        })}
      </YStack>
      {isLocked ? null : (
        <XStack>
          <TextAction label="Add exercise" icon={Plus} onPress={onAdd} testID="workout-add" />
        </XStack>
      )}
      <ExercisePicker
        sport={sport}
        scheme={scheme}
        athlete={athlete}
        open={sheet.is === 'add' || swapping !== undefined}
        workout={workout}
        draft={draft}
        details={plan.details}
        row={swapping}
        onPick={(slug) => {
          act(pickEdit(slug, swapping))
          act({ type: 'CLOSE' })
        }}
        onClose={() => act({ type: 'CLOSE' })}
      />
    </>
  )
}
