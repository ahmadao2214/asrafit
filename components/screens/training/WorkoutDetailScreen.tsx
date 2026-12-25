import React, { useState } from 'react'
import { Platform, Pressable, View } from 'react-native'
import { ChevronRight, GripVertical } from '@tamagui/lucide-icons'
import { XStack, YStack } from 'tamagui'
import type { Athlete } from '../../../lib/exerciseFigure/athlete'
import type { SessionEnding } from '../../../lib/endingSessions'
import { STILL_DISCARDING, STILL_FINISHING_TODAY, STILL_STARTING } from '../../../lib/saveMessages'
import { DEFAULT_SPORT, type Scheme, type Sport } from '../../../lib/sportTokens'
import type { FeedbackOrigin } from '../../feedback'
import {
  ActionButton,
  Body,
  Display,
  MAX_FONT_SCALE,
  Overline,
  SectionTitle,
  StatusNote,
  Supporting,
  SystemThemeProvider,
  TextAction,
  useFontScale,
  useSystemRoles,
} from '../../system'
import {
  EquipmentNote,
  LockedSetup,
  WorkoutEquipment,
  type WorkoutEquipmentProps,
} from './WorkoutEquipment'
import { ExercisePicture } from './ExercisePicture'
import { ReorderableList } from './ReorderableList'
import { LiftSheet, WarmupSheet, type WarmupSheetData } from './WorkoutDetailSheets'
import { MaxSheet, type MaxSheetProps } from '../record/MaxSheet'
import { DetailTopBar, ListCard, MIN_TOUCH, TrainingScreen, ROW_PRESS } from './TrainingParts'
import type { ExerciseDetailData, LiftRow, WorkoutDetailData } from '../../../lib/workoutScreens'

/** A sheet over Workout detail. `data` stays set while it closes. */
export interface WorkoutDetailSheet<T> {
  open: boolean
  data: T | null
  onClose?: () => void
}

export { DetailTopBar } from './TrainingParts'

/** The reorder grip at the start of a lift row. */
const GRIP_WIDTH = 40
/**
 * The grip, the card's border, and the title's $2 inset. A drag can start only
 * here, so the rest of the row scrolls the page. It must stay wider than the
 * grip and border: a grip press outside it would pick a row up and never drop it.
 */
const DRAG_STRIP_WIDTH = GRIP_WIDTH + 8

/** The part of a row beside its grip. */
const ROW_WORDS = {
  flex: 1,
  minHeight: MIN_TOUCH + 16,
  justifyContent: 'center',
} as const

/**
 * The least width a row's title and note keep beside the value, at 1× text. It
 * holds the longest word of an exercise name ("Conventional");
 * with less, the value goes under them, since a narrower column splits words.
 */
const WORDS_MIN_WIDTH = 112

/**
 * One row of a session: a title, a line under it, and a tabular value on the
 * right, or under them when it is too long to leave the words their width.
 */
export function SessionRow({
  title,
  supporting,
  value,
  valueLabel,
  picture,
  grip,
  children,
  selected = false,
  dragHandleProps,
  onPress,
  testID,
}: {
  title: string
  supporting: string
  value?: string
  /** Read aloud in place of `value`: "4 sets of 6 reps" for "4 × 6". */
  valueLabel?: string
  /** The exercise's picture, before the words. */
  picture?: React.ReactNode
  children?: React.ReactNode
  /** The row is being put in order: it shows its grip and opens nothing. */
  grip: boolean
  selected?: boolean
  dragHandleProps?: Record<string, unknown>
  onPress?: () => void
  testID: string
}) {
  const roles = useSystemRoles()
  // The words stop growing at their cap, so the width they need does too
  const wordsWidth = WORDS_MIN_WIDTH * Math.min(useFontScale(), MAX_FONT_SCALE.running)
  const label = [title, valueLabel ?? value, supporting].filter(Boolean).join(', ')
  const words = (
    <XStack pl={grip ? '$2' : '$4'} pr="$4" py="$2" gap="$3" items="center" pointerEvents="none">
      {picture}
      <XStack
        flex={1}
        minW={0}
        flexWrap="wrap"
        items="center"
        columnGap="$3"
        rowGap="$1"
        testID={`${testID}-words`}
      >
        <YStack grow={1} shrink={1} minW={0} gap="$0.5" style={{ flexBasis: wordsWidth }}>
          <Body fontWeight="600">{title}</Body>
          {supporting ? (
            <Supporting numeric testID={`${testID}-supporting`}>
              {/* A long weight pushes the needs to a second line: break before "Needs", not after */}
              {supporting.replace(' · Needs ', ' · Needs\u00a0')}
            </Supporting>
          ) : null}
        </YStack>
        {value ? (
          <SectionTitle
            numeric
            accessibilityRole="text"
            fontWeight="700"
            // Shrinks only on its own line, where a value wider than the row wraps
            shrink={1}
            testID={`${testID}-value`}
          >
            {value}
          </SectionTitle>
        ) : null}
      </XStack>
      {grip ? null : (
        <YStack aria-hidden>
          <ChevronRight size={18} color={roles.words} />
        </YStack>
      )}
    </XStack>
  )
  return (
    <ListCard selected={selected} testID={testID}>
      <XStack items="center" minH={MIN_TOUCH + 16}>
        {grip ? (
          <Pressable
            testID={`${testID}-grip`}
            accessibilityRole="button"
            accessibilityLabel={`Reorder ${title}`}
            accessibilityHint="Drag to reorder, or move up and down"
            {...dragHandleProps}
            style={{
              width: GRIP_WIDTH,
              minHeight: MIN_TOUCH + 16,
              alignItems: 'center',
              justifyContent: 'center',
              paddingLeft: 12,
              paddingRight: 4,
              cursor: (Platform.OS === 'web' ? 'grab' : 'auto') as unknown as 'auto',
            }}
          >
            <YStack aria-hidden pointerEvents="none">
              <GripVertical size={16} color={roles.words} />
            </YStack>
          </Pressable>
        ) : null}
        {grip ? (
          // Not a disabled button: while reordering, only the grips take focus
          <View
            accessible
            // web: a plain div can't carry a label, so "2 × 12" would be read instead
            {...(Platform.OS === 'web'
              ? { role: 'group' as const }
              : { accessibilityRole: 'text' as const })}
            accessibilityLabel={label}
            style={ROW_WORDS}
          >
            {words}
          </View>
        ) : (
          <Pressable
            onPress={onPress}
            accessibilityRole="button"
            accessibilityLabel={label}
            style={{ ...ROW_PRESS, ...ROW_WORDS }}
          >
            {words}
          </Pressable>
        )}
      </XStack>
      {children}
    </ListCard>
  )
}

export interface WorkoutDetailScreenProps {
  sport?: Sport | string
  scheme?: Scheme
  data: WorkoutDetailData
  equipment?: WorkoutEquipmentProps & { order: number[] }
  /** Offer Reorder beside the heading. The lifts can be dragged once it is on. */
  reorderable?: boolean
  /** Called when an athlete drags a lift from `fromIndex` to `toIndex`. */
  onReorder?: (fromIndex: number, toIndex: number) => void
  /** The start request is in flight. */
  starting?: boolean
  /** Starting is slow: a line over the button says it is still going. */
  startSlow?: boolean
  /** This workout is being finished or discarded: Resume waits, and a line says why. */
  ending?: SessionEnding
  onBack?: () => void
  /** A lift row: open that lift in a sheet. It never starts the workout. */
  onOpenLift?: (lift: LiftRow) => void
  /** The warm-up row: open the warm-up in a sheet. */
  onOpenWarmup?: () => void
  /** The lift opened from its row, and its slug for the form demo. */
  liftSheet?:
    | (WorkoutDetailSheet<ExerciseDetailData> & {
        demoSlug?: string | null
        onAddMax?: () => void
      })
    | null
  /** Which athlete the pictures and the lift sheet's form demo draw (`athleteForGender`). Default `standard`. */
  athlete?: Athlete
  /** The warm-up opened from its row. */
  warmupSheet?: WorkoutDetailSheet<WarmupSheetData> | null
  /** The max a lift asked for, being added over this screen. */
  maxSheet?: Omit<MaxSheetProps, 'sport' | 'scheme' | 'testID'> | null
  onStartWorkout?: () => void
  /** The text action under the notice. */
  onNoticeAction?: () => void
  /** The flag at the end of the top bar, and the workout its feedback names. */
  feedback?: FeedbackOrigin
  testID?: string
}

function WorkoutDetailInner({
  sport,
  scheme,
  data,
  equipment,
  reorderable = false,
  onReorder,
  starting = false,
  startSlow = false,
  ending,
  onBack,
  onOpenLift,
  onOpenWarmup,
  onStartWorkout,
  onNoticeAction,
  feedback,
  athlete,
  hiddenFromAccessibility = false,
  testID,
}: Required<Pick<WorkoutDetailScreenProps, 'sport' | 'scheme' | 'testID'>> &
  Omit<
    WorkoutDetailScreenProps,
    'sport' | 'scheme' | 'testID' | 'liftSheet' | 'warmupSheet' | 'maxSheet'
  > & { hiddenFromAccessibility?: boolean }) {
  // A drag that starts on a grip can't scroll the page, and a quick flick there
  // swapped two lifts. So the grips show only while the athlete is reordering.
  const [reorderOn, setReorderOn] = useState(false)
  const canReorder = reorderable && data.lifts.length > 1
  const reordering = canReorder && reorderOn && !starting
  return (
    <TrainingScreen
      sport={sport}
      scheme={scheme}
      ground="instrument"
      hiddenFromAccessibility={hiddenFromAccessibility}
      testID={testID}
      footer={
        data.primaryLabel ? (
          <YStack gap="$2">
            {ending ? (
              <StatusNote center testID={`${testID}-ending`}>
                {ending === 'finishing' ? STILL_FINISHING_TODAY : STILL_DISCARDING}
              </StatusNote>
            ) : startSlow ? (
              <StatusNote center testID={`${testID}-start-slow`}>
                {STILL_STARTING}
              </StatusNote>
            ) : null}
            <ActionButton
              label={data.primaryLabel}
              onPress={onStartWorkout}
              loading={starting}
              disabled={ending !== undefined}
              sport={sport}
              scheme={scheme}
              testID={`${testID}-primary`}
            />
          </YStack>
        ) : undefined
      }
    >
      <YStack gap="$2">
        <DetailTopBar context={data.context} onBack={onBack} feedback={feedback} testID={testID} />
        <Display testID={`${testID}-title`}>{data.name}</Display>
        {data.meta ? (
          <XStack items="center" columnGap="$1" flexWrap="wrap">
            <Body numeric testID={`${testID}-meta`}>
              {data.meta}
            </Body>
            {equipment?.locked ? <LockedSetup setup={equipment.setup} /> : null}
          </XStack>
        ) : null}
        {equipment ? <WorkoutEquipment equipment={equipment} disabled={starting} /> : null}
        {/* With a setup to pick, each lift row names its own gear */}
        {data.equipment && !equipment ? (
          <XStack gap="$2" items="baseline" flexWrap="wrap">
            <Supporting>Equipment</Supporting>
            <Supporting opacity={1} fontWeight="600" flex={1}>
              {data.equipment}
            </Supporting>
          </XStack>
        ) : null}
      </YStack>

      {data.notice ? (
        <ListCard testID={`${testID}-notice`}>
          <YStack px="$4" py="$3" gap="$1">
            <Body>{data.notice.text}</Body>
            {data.notice.actionLabel ? (
              <XStack>
                <TextAction
                  label={data.notice.actionLabel}
                  onPress={onNoticeAction}
                  testID={`${testID}-notice-action`}
                />
              </XStack>
            ) : null}
          </YStack>
        </ListCard>
      ) : null}

      <YStack gap="$2" testID={`${testID}-session`}>
        <XStack items="center" justify="space-between">
          <Overline>Session</Overline>
          {canReorder ? (
            <TextAction
              label={reordering ? 'Done' : 'Reorder'}
              accessibilityLabel={reordering ? 'Done reordering' : 'Reorder exercises'}
              onPress={() => setReorderOn(!reordering)}
              disabled={starting}
              testID={`${testID}-reorder`}
            />
          ) : null}
        </XStack>
        {data.warmup ? (
          <SessionRow
            title="Warm-up"
            supporting={data.warmup.summary}
            grip={false}
            onPress={onOpenWarmup}
            testID={`${testID}-warmup`}
          >
            {equipment?.changes
              .filter((change) => change.warmup)
              .map((change) => (
                <EquipmentNote key={change.index} change={change} disabled={starting} />
              ))}
          </SessionRow>
        ) : null}
        <ReorderableList
          items={data.lifts}
          keyExtractor={(lift) => lift.id}
          enabled={reordering}
          onReorder={onReorder}
          dragStripWidth={DRAG_STRIP_WIDTH}
          testID={`${testID}-lifts`}
          renderItem={({ item: lift, index, isDragging, isDropTarget, dragHandleProps }) => {
            const change = equipment?.changes.find((item) => item.index === equipment.order[index])
            return (
              <SessionRow
                title={lift.name}
                // A skip stays in the draft until Start; say so on the row now
                supporting={change?.skipped ? 'Skipped' : lift.note}
                value={lift.prescription}
                valueLabel={lift.prescriptionLabel}
                picture={
                  <ExercisePicture
                    slug={lift.slug}
                    athlete={athlete}
                    scheme={scheme}
                    testID={`${testID}-lift-${lift.id}-picture`}
                  />
                }
                grip={reordering}
                selected={isDragging || isDropTarget}
                dragHandleProps={dragHandleProps}
                onPress={() => onOpenLift?.(lift)}
                testID={`${testID}-lift-${lift.id}`}
              >
                {change ? (
                  <EquipmentNote
                    change={change}
                    disabled={starting}
                    // Lines up with the title
                    indent={reordering ? DRAG_STRIP_WIDTH : 16}
                  />
                ) : null}
              </SessionRow>
            )
          }}
        />
      </YStack>
    </TrainingScreen>
  )
}

/**
 * Workout detail (Instrument). The session's lifts. No play. One filled
 * button: Start Workout, the only control here that starts the workout. A
 * lift or the warm-up opens in a sheet over the detail.
 */
export function WorkoutDetailScreen({
  sport = DEFAULT_SPORT,
  scheme = 'chalkboard',
  testID = 'workout-detail',
  liftSheet,
  warmupSheet,
  maxSheet,
  athlete,
  ...rest
}: WorkoutDetailScreenProps) {
  const sheetOpen = Boolean(liftSheet?.open || warmupSheet?.open || maxSheet?.open)
  return (
    <SystemThemeProvider sport={sport} scheme={scheme}>
      <YStack flex={1}>
        <WorkoutDetailInner
          sport={sport}
          scheme={scheme}
          testID={testID}
          athlete={athlete}
          hiddenFromAccessibility={sheetOpen}
          {...rest}
        />
        {liftSheet ? (
          <LiftSheet
            sport={sport}
            scheme={scheme}
            open={liftSheet.open}
            data={liftSheet.data}
            demoSlug={liftSheet.demoSlug}
            athlete={athlete}
            onAddMax={liftSheet.onAddMax}
            onClose={liftSheet.onClose}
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
      </YStack>
    </SystemThemeProvider>
  )
}
