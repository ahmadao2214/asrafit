import React from 'react'
import { KeyboardAvoidingView, Platform, View } from 'react-native'
import { ChevronLeft } from '@tamagui/lucide-icons'
import { XStack, YStack } from 'tamagui'
import { useWhileOpen } from '../../../hooks/useWhileOpen'
import type { SessionEnding } from '../../../lib/endingSessions'
import type { Athlete } from '../../../lib/exerciseFigure/athlete'
import { STILL_DISCARDING, STILL_FINISHING_TODAY, STILL_STARTING } from '../../../lib/saveMessages'
import { DEFAULT_SPORT, type Scheme, type Sport } from '../../../lib/sportTokens'
import type { ReadingRow } from '../../../lib/workoutReading'
import type { ExerciseDetailData } from '../../../lib/workoutScreens'
import { FeedbackFlag, type FeedbackOrigin } from '../../feedback'
import {
  ActionButton,
  Display,
  StatusNote,
  Supporting,
  SystemThemeProvider,
  useSystemRoles,
} from '../../system'
import { MaxSheet, type MaxSheetProps } from '../record/MaxSheet'
import { IconControl, TrainingScreen } from './TrainingParts'
import { LiftSheet, WarmupSheet, type WarmupSheetData } from './WorkoutDetailSheets'
import { WorkoutEditor, type WorkoutEditorProps } from './WorkoutEditor'
import { WarmupRow, WorkoutRow } from './WorkoutRow'

/** The workout as it is, with nothing to change: started, locked, or moved. */
export interface WorkoutReading {
  /** Where things stand: "29 min left". */
  line: string | null
  /** The warm-up's minutes, or that it was left out. Null without one. */
  warmup: string | null
  isWarmupDone: boolean
  rows: readonly ReadingRow[]
  onOpenRow: (id: string) => void
}

/** The exercise page, opened from a row. */
export interface HowToSheet {
  open: boolean
  data: ExerciseDetailData | null
  /** Its name, while the rest loads. */
  name?: string
  slug?: string | null
  onAddMax?: () => void
  onClose: () => void
}

export interface WorkoutScreenProps {
  sport?: Sport | string
  scheme?: Scheme
  /** Which athlete the pictures draw (`athleteForGender`). Default `standard`. */
  athlete?: Athlete
  name: string
  onBack?: () => void
  /** The flag at the end of the top bar, and the workout its feedback names. */
  feedback?: FeedbackOrigin
  /** The workout with everything that can be changed. Without it, `reading`. */
  editing?: Omit<WorkoutEditorProps, 'sport' | 'scheme' | 'athlete' | 'children'> | null
  reading?: WorkoutReading | null
  onOpenWarmup?: () => void
  /** The one filled button. */
  primary: { label: string; onPress: () => void } | null
  /** The start is on its way. */
  starting?: boolean
  startSlow?: boolean
  /** Why the last start failed. */
  startError?: string | null
  /** This workout is being finished or discarded: Resume waits, and a line says why. */
  ending?: SessionEnding
  howTo?: HowToSheet | null
  warmupSheet?: { open: boolean; data: WarmupSheetData | null; onClose: () => void } | null
  /** The max an exercise asked for, being added over this screen. */
  maxSheet?: Omit<MaxSheetProps, 'sport' | 'scheme' | 'testID'> | null
  testID?: string
}

/**
 * A workout: what to do and how long it takes. Before Start both can be
 * changed: spin the time and the rows follow, change a row and the time does.
 * Once there is nothing to change, the same rows are only read.
 */
export function WorkoutScreen({
  sport = DEFAULT_SPORT,
  scheme = 'chalkboard',
  athlete,
  name,
  onBack,
  feedback,
  editing,
  reading,
  onOpenWarmup,
  primary,
  starting = false,
  startSlow = false,
  startError,
  ending,
  howTo,
  warmupSheet,
  maxSheet,
  testID = 'workout-detail',
}: WorkoutScreenProps) {
  const isCovered = !!(
    howTo?.open ||
    warmupSheet?.open ||
    maxSheet?.open ||
    (editing && editing.editing.screen.sheet.is !== 'none')
  )
  const page = useWhileOpen(howTo, !!howTo?.open)
  // How the button's request is going comes before anything about the rows
  const status =
    ending === 'finishing'
      ? STILL_FINISHING_TODAY
      : ending
        ? STILL_DISCARDING
        : startSlow
          ? STILL_STARTING
          : startError || null
  const button = primary ? (
    <ActionButton
      label={primary.label}
      onPress={primary.onPress}
      loading={starting}
      disabled={ending !== undefined}
      sport={sport}
      scheme={scheme}
      testID={`${testID}-primary`}
    />
  ) : null
  const header = <TopBar name={name} onBack={onBack} feedback={feedback} testID={testID} />
  const frame = { sport, scheme, hiddenFromAccessibility: isCovered, testID }

  return (
    <SystemThemeProvider sport={sport} scheme={scheme}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding" enabled={Platform.OS === 'ios'}>
        {editing ? (
          <WorkoutEditor {...editing} sport={sport} scheme={scheme} athlete={athlete}>
            {({ list, foot, scroll, closesClock }) => (
              <TrainingScreen
                {...frame}
                ground="instrument"
                header={<View {...closesClock}>{header}</View>}
                scroll={scroll}
                footer={
                  <YStack>
                    {foot(status)}
                    <YStack pt="$3">{button}</YStack>
                  </YStack>
                }
              >
                <View {...closesClock} style={{ flex: 1 }}>
                  {list(onOpenWarmup)}
                </View>
              </TrainingScreen>
            )}
          </WorkoutEditor>
        ) : (
          <TrainingScreen
            {...frame}
            ground="instrument"
            header={header}
            footer={
              button ? (
                <YStack gap="$2">
                  {status ? (
                    <StatusNote center testID={`${testID}-status`}>
                      {status}
                    </StatusNote>
                  ) : null}
                  {button}
                </YStack>
              ) : undefined
            }
          >
            {reading ? (
              <Reading
                {...reading}
                onOpenWarmup={onOpenWarmup}
                athlete={athlete}
                scheme={scheme}
                testID={testID}
              />
            ) : null}
          </TrainingScreen>
        )}

        {howTo ? (
          <LiftSheet
            sport={sport}
            scheme={scheme}
            open={howTo.open}
            data={page?.data ?? null}
            loadingName={page?.name}
            demoSlug={page?.slug}
            athlete={athlete}
            onAddMax={howTo.onAddMax}
            onClose={howTo.onClose}
            testID={`${testID}-lift-sheet`}
          />
        ) : null}
        {warmupSheet ? (
          <WarmupSheet
            sport={sport}
            scheme={scheme}
            open={warmupSheet.open}
            data={warmupSheet.data}
            athlete={athlete}
            onClose={warmupSheet.onClose}
            testID={`${testID}-warmup-sheet`}
          />
        ) : null}
        {maxSheet ? <MaxSheet sport={sport} scheme={scheme} {...maxSheet} /> : null}
      </KeyboardAvoidingView>
    </SystemThemeProvider>
  )
}

function TopBar({
  name,
  onBack,
  feedback,
  testID,
}: Pick<WorkoutScreenProps, 'name' | 'onBack' | 'feedback'> & { testID: string }) {
  const roles = useSystemRoles()
  return (
    <XStack items="center" gap="$1" pl="$1" pr="$3" minH={48}>
      <IconControl label="Back" onPress={onBack} testID={`${testID}-back`}>
        <ChevronLeft size={24} color={roles.words} />
      </IconControl>
      <Display flex={1} minW={0} testID={`${testID}-title`}>
        {name}
      </Display>
      {feedback ? <FeedbackFlag {...feedback} /> : null}
    </XStack>
  )
}

function Reading({
  line,
  warmup,
  isWarmupDone,
  rows,
  onOpenRow,
  onOpenWarmup,
  athlete,
  scheme,
  testID,
}: WorkoutReading &
  Pick<WorkoutScreenProps, 'athlete' | 'onOpenWarmup'> & { scheme: Scheme; testID: string }) {
  return (
    <YStack gap="$3">
      {line ? (
        <Supporting numeric opacity={1} testID={`${testID}-line`}>
          {line}
        </Supporting>
      ) : null}
      <YStack gap="$1">
        {warmup ? (
          <WarmupRow
            minutes={warmup}
            isDone={isWarmupDone}
            indent={false}
            onPress={onOpenWarmup}
            testID={`${testID}-warmup`}
          />
        ) : null}
        {rows.map((row) => (
          <WorkoutRow
            key={row.id}
            slug={row.slug}
            name={row.name}
            line={row.line}
            dose={row.dose}
            look="read"
            isOff={row.dose === 'Skipped'}
            isDone={row.isDone}
            spoken={row.spoken}
            athlete={athlete}
            scheme={scheme}
            onPress={() => onOpenRow(row.id)}
            testID={`${testID}-lift-${row.id}`}
          />
        ))}
      </YStack>
    </YStack>
  )
}
