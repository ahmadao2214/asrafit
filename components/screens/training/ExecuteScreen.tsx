import React from 'react'
import { YStack } from 'tamagui'
import type { Athlete } from '../../../lib/exerciseFigure/athlete'
import { DEFAULT_SPORT, type Scheme, type Sport } from '../../../lib/sportTokens'
import { SystemThemeProvider } from '../../system'
import { ExecutePauseOverlay, type ExecutePauseOverlayProps } from './ExecutePauseScreen'
import { ExecuteQueueOverlay, type ExecuteQueueOverlayProps } from './ExecuteQueueScreen'
import { ExecuteView, type ExecuteViewProps } from './ExecuteView'
import { EditRowsOverlay, type EditRowsOverlayProps } from './EditRowsScreen'
import { SetEditSheet, type SetEditSheetProps } from './SetEditScreen'

export { ExecuteView, type ExecuteViewProps } from './ExecuteView'

export interface ExecuteScreenProps extends Omit<
  ExecuteViewProps,
  'sport' | 'scheme' | 'testID' | 'overlay' | 'hiddenFromAccessibility'
> {
  sport?: Sport | string
  scheme?: Scheme
  /** Open the exercise queue drawer over Execute. */
  queue?: Omit<ExecuteQueueOverlayProps, 'testID'> | null
  /** Change the workout's exercises, over Execute. */
  edit?: Pick<EditRowsOverlayProps, 'editing'> | null
  /** For the pictures beside the exercises: `athleteForGender` of the athlete's gender. */
  athlete?: Athlete
  /** Open the pause and exit dialog over Execute. */
  pause?: Omit<ExecutePauseOverlayProps, 'testID'> | null
  /** The Set edit sheet. Pass it closed to keep it mounted between edits. */
  setEdit?: Omit<SetEditSheetProps, 'sport' | 'scheme' | 'testID'> | null
  testID?: string
}

/**
 * Execute (Instrument). The lift, the set, the reps, the load. No court.
 * One filled button: Log Set.
 *
 * The queue drawer, the exercise edit, the pause dialog and the Set edit sheet open over it;
 * `ExecuteQueueScreen`, `ExecutePauseScreen` and `SetEditScreen` are this
 * screen with one of them open.
 */
export function ExecuteScreen({
  sport = DEFAULT_SPORT,
  scheme = 'chalkboard',
  testID = 'execute',
  queue,
  edit,
  athlete,
  pause,
  setEdit,
  ...view
}: ExecuteScreenProps) {
  const overlay = pause ? (
    <ExecutePauseOverlay {...pause} testID={`${testID}-pause`} />
  ) : edit ? (
    <EditRowsOverlay
      {...edit}
      athlete={athlete}
      sport={sport}
      scheme={scheme}
      testID={`${testID}-edit`}
    />
  ) : queue ? (
    <ExecuteQueueOverlay {...queue} testID={`${testID}-queue`} />
  ) : null

  return (
    <SystemThemeProvider sport={sport} scheme={scheme}>
      <YStack flex={1}>
        <ExecuteView
          {...view}
          sport={sport}
          scheme={scheme}
          testID={testID}
          overlay={overlay}
          hiddenFromAccessibility={overlay !== null || Boolean(setEdit?.open)}
        />
        {setEdit ? (
          <SetEditSheet {...setEdit} sport={sport} scheme={scheme} testID={`${testID}-set-edit`} />
        ) : null}
      </YStack>
    </SystemThemeProvider>
  )
}
