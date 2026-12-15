import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Platform, Pressable, TextInput, View as RNView } from 'react-native'
import { Text, YStack, type ColorTokens } from 'tamagui'
import { RADIUS_ROLES, SPACE } from '../../../lib/spaceScale'
import {
  ALL_SPORTS,
  resolveSportSlug,
  type Scheme,
  type Sport,
  type SportSlug,
} from '../../../lib/sportTokens'
import { TYPE_SCALE } from '../../../lib/typeScale'
import { SportMark } from '../../sport-icon/SportMark'
import { MUTED_OPACITY, Overline, Supporting, hexWithAlpha, systemRoles } from '../../system'
import { FirstRunShell } from './FirstRunShell'
import type { FirstRunScorebugSummary } from './FirstRunScorebug'

/** The six sports the First Run pins above the rest, in that order. */
export const PINNED_SPORTS = [
  'basketball',
  'soccer',
  'football',
  'baseball',
  'volleyball',
  'track-sprints-jumps',
] as const satisfies readonly SportSlug[]

const PINNED = new Set<string>(PINNED_SPORTS)

/** Clean display names for all 27 seeded sports in `ALL_SPORTS`. */
export const SPORT_DISPLAY_NAMES: Readonly<Record<SportSlug, string>> = {
  basketball: 'Basketball',
  soccer: 'Soccer',
  'track-sprints-jumps': 'Track (Sprints/Jumps)',
  football: 'Football',
  baseball: 'Baseball',
  softball: 'Softball',
  volleyball: 'Volleyball',
  tennis: 'Tennis',
  badminton: 'Badminton',
  racquetball: 'Racquetball',
  lacrosse: 'Lacrosse',
  'field-hockey': 'Field Hockey',
  rugby: 'Rugby',
  'ultimate-frisbee': 'Ultimate Frisbee',
  cricket: 'Cricket',
  'ice-hockey': 'Ice Hockey',
  swimming: 'Swimming',
  diving: 'Diving',
  'track-distance': 'Track (Distance)',
  'cross-country': 'Cross Country',
  golf: 'Golf',
  wrestling: 'Wrestling',
  'martial-arts': 'Martial Arts',
  gymnastics: 'Gymnastics',
  cheerleading: 'Cheerleading',
  weightlifting: 'Weightlifting',
  'general-fitness': 'General Fitness',
}

export interface FirstRunSportScreenProps {
  sport: Sport | string
  scheme: Scheme
  scorebug?: FirstRunScorebugSummary
  onSelectSport: (sport: SportSlug) => void
  onContinue: () => void
  onBack?: () => void
  initialQuery?: string
  testID?: string
}

interface SportTileProps {
  slug: SportSlug
  displayName: string
  selected: boolean
  isTabStop: boolean
  size: 'large' | 'small'
  markerColor: ColorTokens
  wordsColor: ColorTokens
  mutedColor: ColorTokens
  /** The surface behind the tile. The picked mark cuts its seams out in it. */
  groundColor: ColorTokens
  onSelect: () => void
}

function SportTile({
  slug,
  displayName,
  selected,
  isTabStop,
  size,
  markerColor,
  wordsColor,
  mutedColor,
  groundColor,
  onSelect,
}: SportTileProps) {
  const rowRef = useRef<unknown>(null)
  const borderColor: ColorTokens = selected ? markerColor : mutedColor
  const labelColor: ColorTokens = selected ? markerColor : wordsColor

  useEffect(() => {
    if (Platform.OS !== 'web') return
    const node = rowRef.current
    if (!(node instanceof HTMLElement)) return
    node.tabIndex = isTabStop ? 0 : -1
  }, [isTabStop])

  const webProps =
    Platform.OS === 'web'
      ? ({
          tabIndex: isTabStop ? 0 : -1,
          onKeyDown: (event: {
            key: string
            preventDefault: () => void
            currentTarget: unknown
          }) => {
            if (event.key === ' ') {
              event.preventDefault()
              onSelect()
              return
            }
            const isNext = event.key === 'ArrowDown' || event.key === 'ArrowRight'
            const isPrev = event.key === 'ArrowUp' || event.key === 'ArrowLeft'
            if (!isNext && !isPrev) return

            const current =
              event.currentTarget instanceof HTMLElement
                ? event.currentTarget
                : rowRef.current instanceof HTMLElement
                  ? rowRef.current
                  : null
            const group = current?.closest('[role="radiogroup"]')
            if (!current || !group) return

            const enabled = Array.from(
              group.querySelectorAll<HTMLElement>('[role="radio"]:not([aria-disabled="true"])')
            )
            const index = enabled.indexOf(current)
            if (index === -1 || enabled.length === 0) return

            event.preventDefault()
            const target = enabled[(index + (isNext ? 1 : -1) + enabled.length) % enabled.length]
            target.focus()
            target.click()
          },
        } as Record<string, unknown>)
      : null

  return (
    <Pressable
      ref={rowRef as never}
      testID={`sport-row-${slug}`}
      role="radio"
      accessibilityRole="radio"
      accessibilityLabel={displayName}
      accessibilityState={{ selected }}
      aria-checked={selected}
      {...webProps}
      onPress={onSelect}
      style={({ pressed }) => ({
        width: '31.5%',
        minHeight: size === 'large' ? 128 : 96,
        paddingHorizontal: SPACE[1],
        paddingVertical: SPACE[2],
        borderRadius: size === 'large' ? 16 : 12,
        borderWidth: selected ? 2 : 1,
        borderColor: String(borderColor),
        backgroundColor: 'transparent',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 4,
        opacity: pressed ? 0.82 : 1,
        cursor: Platform.OS === 'web' ? 'pointer' : 'auto',
      })}
    >
      <YStack items="center" gap="$1" pointerEvents="none">
        {/* Line in the words colour; the picked sport is solid in the marker. */}
        <SportMark
          sport={slug}
          size={size === 'large' ? 72 : 48}
          finish={selected ? 'solid' : 'line'}
          color={String(selected ? markerColor : wordsColor)}
          ground={String(groundColor)}
          testID={`sport-icon-${slug}`}
        />
        <Text
          testID={`sport-row-${slug}-label`}
          fontFamily="$body"
          fontSize={12}
          lineHeight={15}
          fontWeight={selected ? '700' : '500'}
          color={labelColor}
          text="center"
          numberOfLines={2}
        >
          {displayName}
        </Text>
      </YStack>
    </Pressable>
  )
}

function SportGrid({ children }: { children: React.ReactNode }) {
  return (
    <RNView
      style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 8 }}
    >
      {children}
    </RNView>
  )
}

/**
 * First Run Step 1 of 5: sport selection across all 27 seeded sports with search.
 */
export function FirstRunSportScreen({
  sport,
  scheme,
  scorebug,
  onSelectSport,
  onContinue,
  onBack,
  initialQuery = '',
  testID = 'first-run-sport-screen',
}: FirstRunSportScreenProps) {
  const selectedSlug = resolveSportSlug(sport)
  const roles = systemRoles(selectedSlug, scheme)
  const mutedColor = hexWithAlpha(roles.words, MUTED_OPACITY)
  const [query, setQuery] = useState(initialQuery)

  const matches = (slug: SportSlug, trimmed: string) => {
    const name = SPORT_DISPLAY_NAMES[slug].toLowerCase()
    return name.includes(trimmed) || slug.includes(trimmed)
  }

  const restSports = useMemo(() => {
    const trimmed = query.trim().toLowerCase()
    const rest = ALL_SPORTS.filter((slug) => !PINNED.has(slug)).sort((a, b) =>
      SPORT_DISPLAY_NAMES[a].localeCompare(SPORT_DISPLAY_NAMES[b])
    )
    if (!trimmed) return rest
    return rest.filter((slug) => matches(slug, trimmed))
  }, [query])

  const visibleSports = useMemo(() => [...PINNED_SPORTS, ...restSports], [restSports])

  const tabStopSlug = useMemo(() => {
    return visibleSports.find((s) => s === selectedSlug) ?? visibleSports[0]
  }, [visibleSports, selectedSlug])

  return (
    <FirstRunShell
      sport={selectedSlug}
      scheme={scheme}
      step={1}
      scorebug={scorebug}
      boardVariant="stage1"
      title="What sport are you training for?"
      supporting="Your play and workouts adapt to your sport."
      primaryLabel="Continue"
      onPrimaryPress={onContinue}
      onBack={onBack}
      testID={testID}
    >
      <YStack gap="$3" role="radiogroup" accessibilityLabel="Sports" testID="sport-radio-group">
        <Overline testID="sport-popular-label">Popular</Overline>
        <SportGrid>
          {PINNED_SPORTS.map((slug) => (
            <SportTile
              key={slug}
              slug={slug}
              displayName={SPORT_DISPLAY_NAMES[slug]}
              selected={slug === selectedSlug}
              isTabStop={slug === tabStopSlug}
              size="large"
              markerColor={roles.marker}
              wordsColor={roles.words}
              mutedColor={mutedColor}
              groundColor={roles.boardSurface}
              onSelect={() => onSelectSport(slug)}
            />
          ))}
        </SportGrid>

        <Overline testID="sport-all-label">All sports</Overline>
        <TextInput
          testID="sport-search-input"
          value={query}
          onChangeText={setQuery}
          placeholder="Search sports"
          placeholderTextColor={String(mutedColor)}
          accessibilityLabel="Search sports"
          aria-label="Search sports"
          autoCorrect={false}
          autoCapitalize="none"
          returnKeyType="search"
          style={{
            minHeight: 48,
            paddingHorizontal: SPACE[3],
            paddingVertical: SPACE[2.5],
            borderRadius: RADIUS_ROLES.control,
            borderWidth: 1,
            borderColor: String(mutedColor),
            backgroundColor: 'transparent',
            color: String(roles.words),
            fontFamily: 'PlusJakartaSans',
            fontSize: TYPE_SCALE.body.size,
            lineHeight: TYPE_SCALE.body.lineHeight,
          }}
        />
        {restSports.length === 0 ? (
          <Supporting testID="sport-search-empty">No sports match that search.</Supporting>
        ) : (
          <SportGrid>
            {restSports.map((slug) => (
              <SportTile
                key={slug}
                slug={slug}
                displayName={SPORT_DISPLAY_NAMES[slug]}
                selected={slug === selectedSlug}
                isTabStop={slug === tabStopSlug}
                size="small"
                markerColor={roles.marker}
                wordsColor={roles.words}
                mutedColor={mutedColor}
                groundColor={roles.boardSurface}
                onSelect={() => onSelectSport(slug)}
              />
            ))}
            {Array.from({ length: (3 - (restSports.length % 3)) % 3 }, (_, i) => (
              <RNView key={`pad-${i}`} style={{ width: '31.5%' }} />
            ))}
          </SportGrid>
        )}
      </YStack>
    </FirstRunShell>
  )
}
