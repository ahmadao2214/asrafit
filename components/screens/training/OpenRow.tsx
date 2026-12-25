import React, { useCallback, type RefObject } from 'react'
import type { HostInstance, ScrollViewInstance } from 'react-native'
import { YStack } from 'tamagui'
import { useReducedMotion } from '../../../hooks/useReducedMotion'
import { edit, type Draft, type DraftRow, type Workout } from '../../../lib/workoutDraft'
import { formatClock } from '../../../lib/workoutExecution'
import type { WeightKind } from '../../../lib/homeRack'
import { isTraining } from '../../../lib/workoutFit'
import type { shelfFor } from '../../../lib/rowWeight'
import type { WorkoutEvent } from '../../../lib/workoutScreenState'
import { spokenTime } from '../../../lib/workoutScreenText'
import { WeightShelf } from '../../equipment/FlatWeight'
import { RowControls, type RowControlsProps } from './WorkoutRow'

/** Space kept under a row that was opened near the end of the screen. */
const ROOM = 12

/** Scrolls until the controls of a row that just opened are in view. Goes on the controls as their `ref`. */
export function useShowsControls({
  ref,
  offset,
}: {
  ref: RefObject<ScrollViewInstance | null>
  offset: RefObject<number>
}) {
  const still = useReducedMotion() !== false
  return useCallback(
    (controls: HostInstance | null) => {
      const view = ref.current as unknown as HostInstance | null
      if (!controls || !view) return
      view.measureInWindow((_x, top, _w, height) =>
        controls.measureInWindow((_left, y, _width, tall) => {
          const under = y + tall + ROOM - (top + height)
          if (under > 0) ref.current?.scrollTo({ y: offset.current + under, animated: !still })
        })
      )
    },
    [ref, offset, still]
  )
}

export interface OpenRowProps extends Pick<
  RowControlsProps,
  'onHowTo' | 'onRemove' | 'onSkipRest' | 'testID'
> {
  row: DraftRow
  workout: Workout
  draft: Draft
  /** Their weights, with the one to take. */
  shelf?: ReturnType<typeof shelfFor>
  /** Adds the next weight up to theirs. */
  onNextWeight?: (kind: WeightKind, lb: number, isPair: boolean) => void
  act: (event: WorkoutEvent) => void
  onControls: (controls: HostInstance | null) => void
  /** It has a set logged, so it stays the exercise it is. */
  isBegun?: boolean
  /** Every set is behind them: there is no rest left to change. */
  isDone?: boolean
}

/** What an open row offers, by the rules of the workout it is in. */
export function OpenRow({
  row,
  workout,
  draft,
  shelf,
  onNextWeight,
  act,
  onControls,
  isBegun = false,
  isDone = false,
  testID,
  ...others
}: OpenRowProps) {
  const { id, name, sets, restSeconds } = row
  const can = (type: 'SETS' | 'REST', by: 1 | -1) =>
    'draft' in edit(workout, draft, { type, id, by })
  return (
    <YStack ref={onControls as never}>
      {shelf ? (
        <WeightShelf
          {...shelf}
          onNext={onNextWeight && ((lb) => onNextWeight(shelf.kind, lb, shelf.isPair))}
          testID={`${testID}-shelf`}
        />
      ) : null}
      <RowControls
        name={name}
        isExtra={row.from === 'dial'}
        sets={{
          value: String(sets),
          spoken: `${sets} ${sets === 1 ? 'set' : 'sets'}`,
          canLess: can('SETS', -1),
          canMore: can('SETS', 1),
        }}
        rest={
          sets > 1 && !isDone
            ? {
                value: formatClock(restSeconds),
                spoken: spokenTime(restSeconds),
                canLess: can('REST', -1),
                canMore: can('REST', 1),
              }
            : null
        }
        onSets={(by) => act({ type: 'SETS', id, by })}
        onRest={(by) => act({ type: 'REST', id, by })}
        onSwap={
          isTraining(row) && !isBegun
            ? () => act({ type: 'OPEN', sheet: { is: 'swap', id } })
            : undefined
        }
        {...others}
        testID={testID}
      />
    </YStack>
  )
}
