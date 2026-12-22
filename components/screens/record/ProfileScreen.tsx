import React, { useState, type ReactNode } from 'react'
import { Platform, Pressable, useWindowDimensions } from 'react-native'
import {
  Bug,
  CalendarDays,
  ClipboardCheck,
  FlaskConical,
  Mail,
  Plus,
  RotateCcw,
  Settings,
  Sparkles,
  Star,
  Target,
  TrendingUp,
  User,
} from '@tamagui/lucide-icons'
import { XStack, YStack } from 'tamagui'
import { APP_NAME } from '../../../lib/appName'
import { liftList, noMaxesSet } from '../../../lib/profileScreen'
import type { Scheme, Sport } from '../../../lib/sportTokens'
import type { TrainingDaysFacts } from '../../../lib/trainingDaysSheet'
import {
  Body,
  Caption,
  Divider,
  MUTED_OPACITY,
  Supporting,
  SurfaceCard,
  TextAction,
  Title,
  hexWithAlpha,
  systemRoles,
  useFontScale,
  type SystemTabId,
} from '../../system'
import { SAMPLE_MAXES, maxTilesFit, type CoreMax } from './maxes'
import { TourTarget } from '../../tour/targets'
import { RecordGroup, RecordRow } from './RecordRow'
import { RecordShell } from './RecordShell'
import { CATEGORY_WHY, EXPERIENCE_WHY, type ScienceLink } from './TrainingScienceScreen'

/**
 * What Profile states about the athlete. Everything past the name is optional:
 * before a program or an assessment exists, its rows are left off rather than
 * shown empty.
 */
export interface ProfileFacts {
  name: string
  sport?: string | null
  /** Program skill, the line under the name. */
  skillLevel?: string | null
  phase?: 'Build' | 'Train' | 'Sharpen' | null
  week?: number | null
  /** Sport category name. The stored code stays off the screen. */
  category?: string | null
  daysPerWeek?: number | null
  /** The days in words, with a change that hasn't started. Without them only the number shows. */
  trainingDays?: TrainingDaysFacts | null
  experience?: string | null
  lastAssessment?: string | null
  email?: string | null
  /** The optional gender, in words. Null until the athlete adds it. */
  gender?: string | null
}

/** A core-lift max on Profile. `value` is null until the athlete sets it. */
export interface ProfileMax extends Omit<CoreMax, 'value'> {
  value: number | null
}

export const SAMPLE_PROFILE: ProfileFacts = {
  name: 'Jordan Lee',
  sport: 'Basketball',
  skillLevel: 'Novice',
  phase: 'Build',
  week: 4,
  category: 'Power',
  daysPerWeek: 3,
  experience: '1–2 years',
  lastAssessment: 'Sep 28',
  email: 'jordan.lee@example.com',
}

/** Worst case for the stories: a long name, no program facts yet, no maxes set. */
export const SAMPLE_PROFILE_NEW_ATHLETE: ProfileFacts = {
  name: 'Alexandra Montgomery-Okonkwo',
  email: 'alexandra.montgomery-okonkwo@example.com',
}

export const SAMPLE_UNSET_MAXES: readonly ProfileMax[] = SAMPLE_MAXES.map((max) => ({
  ...max,
  value: null,
}))

export type ProfileFeedback = 'rate' | 'bug' | 'feature'

export interface ProfileScreenProps {
  sport: Sport | string
  scheme: Scheme
  profile?: ProfileFacts
  maxes?: readonly ProfileMax[]
  onEditMax?: (slug: CoreMax['slug']) => void
  /** With no max set, the one "Add your maxes" row opens all three lifts at once. */
  onAddMaxes?: () => void
  /** Opens the Training days sheet from the open row. */
  onChangeDays?: () => void
  /** The gender row shows only when this is wired. */
  onEditGender?: () => void
  /** The Experience row opens the Experience sheet; without this it explains the answer. */
  onEditExperience?: () => void
  /** The name (the title) opens the Name sheet. */
  onEditName?: () => void
  /** With a section, Training Science opens on it (a Training info row's link). */
  onOpenTrainingScience?: (section?: ScienceLink) => void
  /** The Feedback & support group shows only when this is wired. */
  onOpenFeedback?: (which: ProfileFeedback) => void
  /** The Settings group shows only when this is wired. */
  onOpenSettings?: () => void
  onReplayTour?: () => void
  replayDisabled?: boolean
  onSignOut?: () => void
  onSelectTab?: (tab: SystemTabId) => void
  /** The host navigator draws the tab bar under this screen, so the screen does not (until slice 3 swaps it). */
  hostTabBar?: boolean
  /** A sheet on Profile (the Max sheet). */
  overlay?: ReactNode
  testID?: string
}

/** Past this many characters an address no longer fits beside its label on a phone. */
const EMAIL_FITS = 24

/**
 * The athlete's email, on one line like the other facts. A long address is
 * clipped in the middle, so its start and its domain both stay readable, and
 * a tap shows it in full underneath (clipping with no way to read the rest
 * would hide the athlete's own data). The screen reader always hears all of it.
 */
function EmailRow({ email, testID }: { email: string; testID: string }) {
  const [full, setFull] = useState(false)
  const long = email.length > EMAIL_FITS
  if (!long) {
    return (
      <RecordRow
        icon={Mail}
        label="Email"
        value={email}
        accessibilityLabel={`Email, ${email}`}
        testID={testID}
      />
    )
  }
  return (
    <RecordRow
      icon={Mail}
      label="Email"
      value={full ? undefined : email}
      clipValue
      supporting={full ? email : undefined}
      onPress={() => setFull((shown) => !shown)}
      expanded={full}
      hideTrail
      accessibilityLabel={`Email, ${email}`}
      testID={testID}
    />
  )
}

export type TrainingInfoRow = 'category' | 'days' | 'experience' | 'assessment'

/**
 * What a Training info row explains when tapped: the athlete's value in a
 * line, then why it matters, worded as Training Science words it, and the
 * Training Science section that says more (none for training days, which no
 * section covers, so the link opens the screen's top).
 */
export function trainingInfoExplanation(
  row: TrainingInfoRow,
  profile: ProfileFacts
): { lines: string[]; section?: ScienceLink } {
  switch (row) {
    case 'category':
      return {
        lines: [`${profile.category} is your sport's training category.`, CATEGORY_WHY],
        section: 'category',
      }
    case 'days': {
      if (profile.trainingDays) return { lines: profile.trainingDays.lines }
      const days = profile.daysPerWeek ?? 0
      return {
        lines: [
          `Your plan schedules ${days} ${days === 1 ? 'workout' : 'workouts'} a week, the number of days you said you can train.`,
        ],
      }
    }
    case 'experience':
      return {
        lines: [`Your assessment answer: ${profile.experience}.`, EXPERIENCE_WHY],
        section: 'experience',
      }
    case 'assessment':
      return {
        lines: [
          `You last answered the assessment on ${profile.lastAssessment}. Your answers there, such as your sport, age and experience, set your program.`,
        ],
        section: 'factors',
      }
  }
}

/** The explanation under an open Training info row, with its link to Training Science. */
function TrainingInfoExplanation({
  row,
  profile,
  onOpenTrainingScience,
  onChangeDays,
  testID,
}: {
  row: TrainingInfoRow
  profile: ProfileFacts
  onOpenTrainingScience?: (section?: ScienceLink) => void
  onChangeDays?: () => void
  testID: string
}) {
  const { lines, section } = trainingInfoExplanation(row, profile)
  const changesDays = row === 'days' && onChangeDays
  return (
    <YStack px="$4" pb="$3" gap="$2" testID={`${testID}-explanation`}>
      <YStack gap="$2" aria-live={changesDays ? 'polite' : undefined}>
        {lines.map((line) => (
          <Supporting key={line} text="left" numeric={row === 'days'}>
            {line}
          </Supporting>
        ))}
      </YStack>
      {changesDays ? (
        // Training Science has no section on training days, so the row's one action is this
        <TextAction label="Change days" onPress={onChangeDays} testID={`${testID}-change`} />
      ) : onOpenTrainingScience ? (
        <TextAction
          label="More in Training Science"
          onPress={() => onOpenTrainingScience(section)}
          testID={`${testID}-learn-more`}
        />
      ) : null}
    </YStack>
  )
}

/** The page's side padding on each side ($4). */
const PAGE_GUTTER = 16

function maxLabel(max: ProfileMax) {
  return max.value === null ? `Add ${max.name} max` : `Edit ${max.name} max, ${max.value} pounds`
}

/**
 * The three core-lift maxes, each a button that opens the Max sheet. Three
 * tiles across while each fits; at a large text size (or with a long lift
 * name or a long value) they become one row each, the name on the left and
 * the max on the right, so nothing breaks mid-word.
 */
function MaxesCard({
  sport,
  scheme,
  maxes,
  onEditMax,
  onAddMaxes,
  testID,
}: {
  sport: Sport | string
  scheme: Scheme
  maxes: readonly ProfileMax[]
  onEditMax?: (slug: CoreMax['slug']) => void
  onAddMaxes?: () => void
  testID: string
}) {
  const roles = systemRoles(sport, scheme)
  const hairline = hexWithAlpha(roles.words, MUTED_OPACITY)
  const fontScale = useFontScale()
  const { width: windowWidth } = useWindowDimensions()
  const [cardWidth, setCardWidth] = useState<number | null>(null)
  // Measured inside the card's borders; before the first layout, the same
  // width worked out from the window, so the first frame and the next agree
  const tiles = maxTilesFit(maxes, {
    innerWidth: cardWidth ?? windowWidth - PAGE_GUTTER * 2 - 2,
    fontScale,
  })

  const amount = (max: ProfileMax, layout: 'tile' | 'row') =>
    max.value === null ? (
      // An empty max is an action, not a status: "+ Add max" in the marker.
      // minH matches the Title line so empty and set tiles line up.
      <XStack minH={layout === 'tile' ? 30 : undefined} items="center" gap="$0.5" shrink={0}>
        <Plus
          size={16}
          strokeWidth={2.5}
          color={roles.marker}
          testID={`${testID}-max-${max.slug}-add`}
        />
        <Body fontWeight="600" color={roles.marker} testID={`${testID}-max-${max.slug}-value`}>
          Add max
        </Body>
      </XStack>
    ) : (
      // The value and its unit stay together on one line
      <XStack items="baseline" gap="$1" shrink={0}>
        <Title numeric testID={`${testID}-max-${max.slug}-value`}>
          {String(max.value)}
        </Title>
        <Caption>lb</Caption>
      </XStack>
    )

  const press = (max: ProfileMax, layout: 'tile' | 'row', index: number, children: ReactNode) => (
    <Pressable
      key={max.slug}
      accessibilityRole="button"
      accessibilityLabel={maxLabel(max)}
      onPress={onEditMax ? () => onEditMax(max.slug) : undefined}
      testID={`${testID}-max-${max.slug}`}
      style={({ pressed }) => ({
        flex: layout === 'tile' ? 1 : undefined,
        minHeight: layout === 'tile' ? 72 : 52,
        backgroundColor: 'transparent',
        opacity: pressed ? MUTED_OPACITY : 1,
        cursor: Platform.OS === 'web' ? 'pointer' : 'auto',
        // A hairline between tiles (left) or rows (top)
        ...(index > 0
          ? layout === 'tile'
            ? { borderLeftWidth: 1, borderColor: hairline }
            : { borderTopWidth: 1, borderColor: hairline }
          : null),
      })}
    >
      {children}
    </Pressable>
  )

  if (noMaxesSet(maxes)) {
    // Nothing set yet: one action for all three, not three "+ Add max" tiles
    const lifts = liftList(maxes)
    return (
      <SurfaceCard sport={sport} scheme={scheme} padded={false} testID={`${testID}-maxes`}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Add your maxes: ${lifts}`}
          onPress={onAddMaxes}
          testID={`${testID}-add-maxes`}
          style={({ pressed }) => ({
            minHeight: 64,
            paddingHorizontal: 16,
            paddingVertical: 12,
            justifyContent: 'center',
            backgroundColor: 'transparent',
            opacity: pressed ? MUTED_OPACITY : 1,
            cursor: Platform.OS === 'web' ? 'pointer' : 'auto',
          })}
        >
          <YStack gap="$1" items="flex-start" pointerEvents="none">
            <Body fontWeight="600" color={roles.marker}>
              Add your maxes
            </Body>
            <Supporting text="left" testID={`${testID}-add-maxes-lifts`}>
              {lifts}
            </Supporting>
          </YStack>
        </Pressable>
      </SurfaceCard>
    )
  }

  return (
    <SurfaceCard sport={sport} scheme={scheme} padded={false} testID={`${testID}-maxes`}>
      <YStack
        onLayout={(event) => setCardWidth(event.nativeEvent.layout.width)}
        testID={`${testID}-maxes-${tiles ? 'tiles' : 'rows'}`}
      >
        {tiles ? (
          <XStack>
            {maxes.map((max, index) =>
              press(
                max,
                'tile',
                index,
                <YStack flex={1} minH={72} px="$3" py="$3" gap="$0.5" justify="center">
                  {amount(max, 'tile')}
                  <Caption numberOfLines={2} testID={`${testID}-max-${max.slug}-label`}>
                    {max.name}
                  </Caption>
                </YStack>
              )
            )}
          </XStack>
        ) : (
          maxes.map((max, index) =>
            press(
              max,
              'row',
              index,
              // Name and max share the row while both fit; past that the max drops under the name
              <XStack
                minH={52}
                px="$4"
                py="$2.5"
                items="center"
                flexWrap="wrap"
                columnGap="$3"
                rowGap="$1"
              >
                <Body
                  fontWeight="500"
                  grow={1}
                  shrink={1}
                  minW={0}
                  text="left"
                  testID={`${testID}-max-${max.slug}-label`}
                >
                  {max.name}
                </Body>
                {amount(max, 'row')}
              </XStack>
            )
          )
        )}
      </YStack>
    </SurfaceCard>
  )
}

/**
 * Profile, in the arrangement the app already ships, painted with the system.
 * The name is the title. Sport and phase sit with it. Maxes are one card of
 * tiles. Facts, learn, feedback, and settings are groups. Sign out is text.
 * No play, and no phase fill.
 */
export function ProfileScreen({
  sport,
  scheme,
  profile = SAMPLE_PROFILE,
  maxes = SAMPLE_MAXES,
  onEditMax,
  onAddMaxes,
  onChangeDays,
  onEditGender,
  onEditExperience,
  onEditName,
  onOpenTrainingScience,
  onOpenFeedback,
  onOpenSettings,
  onReplayTour,
  replayDisabled,
  onSignOut,
  onSelectTab,
  hostTabBar = false,
  overlay,
  testID = 'profile',
}: ProfileScreenProps) {
  const supporting = [profile.skillLevel, profile.sport].filter(Boolean).join(' · ')
  // One Training info row open at a time, like the Training Science sections
  const [openInfo, setOpenInfo] = useState<TrainingInfoRow | null>(null)
  const infoRow = (row: TrainingInfoRow, rowTestID: string) => ({
    onPress: () => setOpenInfo((current) => (current === row ? null : row)),
    expanded: openInfo === row,
    testID: rowTestID,
  })
  const explanation = (row: TrainingInfoRow, rowTestID: string) =>
    openInfo === row ? (
      <TrainingInfoExplanation
        row={row}
        profile={profile}
        onOpenTrainingScience={onOpenTrainingScience}
        onChangeDays={onChangeDays}
        testID={rowTestID}
      />
    ) : null
  const hasTrainingInfo = Boolean(
    profile.category ||
    profile.daysPerWeek ||
    profile.experience ||
    profile.lastAssessment ||
    profile.email ||
    onEditGender
  )

  return (
    <RecordShell
      sport={sport}
      scheme={scheme}
      title={profile.name}
      titleAction={
        onEditName
          ? { onPress: onEditName, accessibilityLabel: `Name, ${profile.name}. Edit` }
          : undefined
      }
      supporting={supporting || undefined}
      activeTab="profile"
      hostTabBar={hostTabBar}
      onSelectTab={onSelectTab}
      overlay={overlay}
      testID={testID}
    >
      {profile.phase ? (
        <XStack
          justify="space-between"
          columnGap="$3"
          flexWrap="wrap"
          testID={`${testID}-phase-line`}
        >
          <Supporting testID={`${testID}-phase`}>{profile.phase}</Supporting>
          {profile.week ? (
            <Supporting numeric testID={`${testID}-week`}>{`Week ${profile.week}`}</Supporting>
          ) : null}
        </XStack>
      ) : null}

      <MaxesCard
        sport={sport}
        scheme={scheme}
        maxes={maxes}
        onEditMax={onEditMax}
        onAddMaxes={onAddMaxes}
        testID={testID}
      />

      {hasTrainingInfo ? (
        <RecordGroup
          sport={sport}
          scheme={scheme}
          label="Training info"
          testID={`${testID}-training-info`}
        >
          {profile.category ? (
            <>
              <RecordRow
                icon={Target}
                label="Category"
                value={profile.category}
                {...infoRow('category', `${testID}-category`)}
              />
              {explanation('category', `${testID}-category`)}
            </>
          ) : null}
          {profile.daysPerWeek ? (
            <>
              <RecordRow
                icon={CalendarDays}
                label="Training days"
                value={profile.trainingDays?.value ?? `${profile.daysPerWeek} a week`}
                numericValue
                {...infoRow('days', `${testID}-training-days`)}
              />
              {explanation('days', `${testID}-training-days`)}
            </>
          ) : null}
          {profile.experience ? (
            <>
              <RecordRow
                icon={TrendingUp}
                label="Experience"
                value={profile.experience}
                numericValue
                {...(onEditExperience
                  ? { onPress: onEditExperience, testID: `${testID}-experience` }
                  : infoRow('experience', `${testID}-experience`))}
              />
              {onEditExperience ? null : explanation('experience', `${testID}-experience`)}
            </>
          ) : null}
          {profile.lastAssessment ? (
            <>
              <RecordRow
                icon={ClipboardCheck}
                label="Last assessment"
                value={profile.lastAssessment}
                numericValue
                {...infoRow('assessment', `${testID}-assessment`)}
              />
              {explanation('assessment', `${testID}-assessment`)}
            </>
          ) : null}
          {profile.email ? <EmailRow email={profile.email} testID={`${testID}-email`} /> : null}
          {onEditGender ? (
            <RecordRow
              icon={User}
              label="Gender"
              value={profile.gender ?? 'Not set'}
              onPress={onEditGender}
              testID={`${testID}-gender`}
            />
          ) : null}
        </RecordGroup>
      ) : null}

      <RecordGroup sport={sport} scheme={scheme} label="Learn" testID={`${testID}-learn`}>
        <RecordRow
          icon={FlaskConical}
          label="Training Science"
          supporting="Understand your program"
          onPress={() => onOpenTrainingScience?.()}
          testID={`${testID}-training-science`}
        />
      </RecordGroup>

      {onOpenFeedback ? (
        <RecordGroup
          sport={sport}
          scheme={scheme}
          label="Feedback & support"
          testID={`${testID}-feedback`}
        >
          <RecordRow
            icon={Star}
            label={`Rate ${APP_NAME}`}
            supporting="Share a quick private rating"
            onPress={() => onOpenFeedback('rate')}
            testID={`${testID}-feedback-rate`}
          />
          <TourTarget id="report">
            <RecordRow
              icon={Bug}
              label="Report a bug"
              supporting="Describe what went wrong"
              onPress={() => onOpenFeedback('bug')}
              testID={`${testID}-feedback-bug`}
            />
          </TourTarget>
          <RecordRow
            icon={Sparkles}
            label="Request a feature"
            supporting="Suggest an improvement"
            onPress={() => onOpenFeedback('feature')}
            testID={`${testID}-feedback-feature`}
          />
        </RecordGroup>
      ) : null}

      {onOpenSettings ? (
        <RecordGroup sport={sport} scheme={scheme} label="Settings" testID={`${testID}-settings`}>
          <RecordRow
            icon={Settings}
            label="App settings"
            onPress={onOpenSettings}
            testID={`${testID}-app-settings`}
          />
          {onReplayTour ? (
            <RecordRow
              icon={RotateCcw}
              label="Replay app tour"
              onPress={onReplayTour}
              disabled={replayDisabled}
              testID={`${testID}-replay-tour`}
            />
          ) : null}
        </RecordGroup>
      ) : null}

      <Divider sport={sport} scheme={scheme} />
      <TextAction label="Sign out" onPress={onSignOut} testID={`${testID}-sign-out`} />
    </RecordShell>
  )
}
