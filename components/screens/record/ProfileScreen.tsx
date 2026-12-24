import React, { useMemo, useState, type ReactNode } from 'react'
import { Platform, Pressable, useWindowDimensions } from 'react-native'
import {
  CalendarDays,
  Dumbbell,
  Plus,
  Settings,
  Target,
  Tent,
  TrendingUp,
  User,
} from '@tamagui/lucide-icons'
import { XStack, YStack, type ColorTokens } from 'tamagui'
import { liftList, noMaxesSet } from '../../../lib/profileScreen'
import { STILL_SAVING_HOLD } from '../../../lib/saveMessages'
import type { Scheme, Sport } from '../../../lib/sportTokens'
import {
  Body,
  Caption,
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
import { SAMPLE_MAXES, maxTilesFit, maxesCardWidth, type CoreMax } from './maxes'
import { SportMark } from '../../sport-icon/SportMark'
import { TourTarget } from '../../tour/targets'
import { RecordGroup, RecordRow } from './RecordRow'
import { RecordShell } from './RecordShell'
import { CATEGORY_WHY, EXPERIENCE_WHY, type ScienceLink } from './TrainingScienceScreen'

/**
 * What Profile states about the athlete. Everything past the name is optional:
 * before a program exists, its rows are left off rather than shown empty.
 */
export interface ProfileFacts {
  name: string
  sport?: string | null
  /** Program skill, the line under the name. */
  skillLevel?: string | null
  /** Training category name. The stored code stays off the screen. */
  category?: string | null
  /** What they play, for a sport that asks. The name is null until they say. */
  position?: { label: 'Position' | 'Event' | 'Style'; name: string | null } | null
  daysPerWeek?: number | null
  /** How many a week, with a change that hasn't started ("4 a week from Dec 28"). */
  trainingDays?: string | null
  /** Where the athlete trains and with what, in words. */
  equipment?: string | null
  experience?: string | null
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
  category: 'Power',
  daysPerWeek: 3,
  equipment: 'Gym',
  experience: '1–2 years',
}

/** Worst case, for tests: a long name, no program facts yet, no maxes set. */
export const SAMPLE_PROFILE_NEW_ATHLETE: ProfileFacts = {
  name: 'Alexandra Montgomery-Okonkwo',
}

export const SAMPLE_UNSET_MAXES: readonly ProfileMax[] = SAMPLE_MAXES.map((max) => ({
  ...max,
  value: null,
}))

export interface ProfileScreenProps {
  sport: Sport | string
  scheme: Scheme
  profile?: ProfileFacts
  maxes?: readonly ProfileMax[]
  onEditMax?: (slug: CoreMax['slug']) => void
  /** With no max set, the one "Add your maxes" row opens all three lifts at once. */
  onAddMaxes?: () => void
  /** The Training days row opens the Training days sheet; without this it only states the number. */
  onChangeDays?: () => void
  /** The "Hurt or away" switch, under Training days: the streak is on hold. Without it there is no row. */
  hold?: { on: boolean; onToggle: () => void; slow: boolean }
  /** The Position row opens the Position sheet; without this it only states it. */
  onEditPosition?: () => void
  /** The Training equipment row opens its sheet; the row shows only with an answer. */
  onEditEquipment?: () => void
  /** The gender row shows only when this is wired. */
  onEditGender?: () => void
  /** The Experience row opens the Experience sheet; without this it explains the answer. */
  onEditExperience?: () => void
  /** The name (the title) opens the Name sheet. */
  onEditName?: () => void
  /** Opens Training Science on the section a Training info row links to. */
  onOpenTrainingScience?: (section: ScienceLink) => void
  onOpenSettings?: () => void
  onSelectTab?: (tab: SystemTabId) => void
  /** The host navigator draws the tab bar under this screen, so the screen does not. */
  hostTabBar?: boolean
  /** A sheet on Profile (the Max sheet). */
  overlay?: ReactNode
  testID?: string
}

export type TrainingInfoRow = 'category' | 'experience'

/**
 * What a Training info row explains when tapped: the athlete's value in a
 * line, then why it matters, worded as Training Science words it, and the
 * Training Science section that says more.
 */
export function trainingInfoExplanation(
  row: TrainingInfoRow,
  profile: ProfileFacts
): { lines: string[]; section: ScienceLink } {
  switch (row) {
    case 'category':
      return {
        lines: [
          profile.position?.name
            ? `${profile.category} is the training category for your ${profile.position.label.toLowerCase()}, ${profile.position.name}.`
            : `${profile.category} is your sport's training category.`,
          CATEGORY_WHY,
        ],
        section: 'category',
      }
    case 'experience':
      return {
        lines: [`Your assessment answer: ${profile.experience}.`, EXPERIENCE_WHY],
        section: 'experience',
      }
  }
}

/** The explanation under an open Training info row, with its link to Training Science. */
function TrainingInfoExplanation({
  row,
  profile,
  onOpenTrainingScience,
  testID,
}: {
  row: TrainingInfoRow
  profile: ProfileFacts
  onOpenTrainingScience?: (section: ScienceLink) => void
  testID: string
}) {
  const { lines, section } = trainingInfoExplanation(row, profile)
  return (
    <YStack px="$4" pb="$3" gap="$2" testID={`${testID}-explanation`}>
      {lines.map((line) => (
        <Supporting key={line} text="left">
          {line}
        </Supporting>
      ))}
      {onOpenTrainingScience ? (
        <TextAction
          label="More in Training Science"
          onPress={() => onOpenTrainingScience(section)}
          testID={`${testID}-learn-more`}
        />
      ) : null}
    </YStack>
  )
}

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
    innerWidth: cardWidth ?? maxesCardWidth(windowWidth),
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
                  {/* text="left": a button's text is centred on the web otherwise */}
                  <Caption text="left" numberOfLines={2} testID={`${testID}-max-${max.slug}-label`}>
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
 * Profile: only the athlete. The name is the title, with skill and sport under
 * it, then the maxes and the choices that shape their training. Everything
 * about the app or the account is behind the last row, App settings.
 */
export function ProfileScreen({
  sport,
  scheme,
  profile = SAMPLE_PROFILE,
  maxes = SAMPLE_MAXES,
  onEditMax,
  onAddMaxes,
  onChangeDays,
  hold,
  onEditPosition,
  onEditEquipment,
  onEditGender,
  onEditExperience,
  onEditName,
  onOpenTrainingScience,
  onOpenSettings,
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
        testID={rowTestID}
      />
    ) : null
  // The sport's own mark names the row
  const PositionIcon = useMemo(
    () =>
      function PositionIcon({ size, color }: { size?: number; color?: ColorTokens }) {
        return <SportMark sport={sport} size={size} color={String(color)} ground="transparent" />
      },
    [sport]
  )
  const hasTrainingInfo = Boolean(
    profile.category ||
    profile.position ||
    profile.daysPerWeek ||
    profile.equipment ||
    profile.experience ||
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
          {profile.position ? (
            <RecordRow
              icon={PositionIcon}
              label={profile.position.label}
              value={profile.position.name ?? 'Not set'}
              onPress={onEditPosition}
              testID={`${testID}-position`}
            />
          ) : null}
          {profile.daysPerWeek ? (
            <RecordRow
              icon={CalendarDays}
              label="Training days"
              value={profile.trainingDays ?? `${profile.daysPerWeek} a week`}
              numericValue
              onPress={onChangeDays}
              testID={`${testID}-training-days`}
            />
          ) : null}
          {hold ? (
            <RecordRow
              icon={Tent}
              label="Hurt or away"
              supporting={hold.slow ? STILL_SAVING_HOLD : 'Holds your streak'}
              checked={hold.on}
              onPress={hold.onToggle}
              testID={`${testID}-hold`}
            />
          ) : null}
          {profile.equipment ? (
            <RecordRow
              icon={Dumbbell}
              label="Training equipment"
              value={profile.equipment}
              onPress={onEditEquipment}
              testID={`${testID}-equipment`}
            />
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

      <RecordGroup sport={sport} scheme={scheme} testID={`${testID}-settings`}>
        <TourTarget id="settings">
          <RecordRow
            icon={Settings}
            label="App settings"
            onPress={onOpenSettings}
            testID={`${testID}-app-settings`}
          />
        </TourTarget>
      </RecordGroup>
    </RecordShell>
  )
}
