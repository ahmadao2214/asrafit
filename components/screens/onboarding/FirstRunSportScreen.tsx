import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Platform, TextInput, useWindowDimensions, View as RNView } from 'react-native'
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
import { ChoicePressable } from './FirstRunChoice'
import { FirstRunShell } from './FirstRunShell'
import type { FirstRunScorebugSummary } from './FirstRunScorebug'

/** The eight sports the First Run pins above the rest, in two rows of four. */
export const PINNED_SPORTS = [
  'basketball',
  'soccer',
  'volleyball',
  'track-sprints-jumps',
  'football',
  'baseball',
  'tennis',
  'pickleball',
] as const satisfies readonly SportSlug[]

const PINNED = new Set<string>(PINNED_SPORTS)

/** Below this width, in points at the default text size, four labels don't fit in a row. */
const FOUR_ACROSS_MIN_WIDTH = 350

/** Two rows of four, or two across on a narrow phone or at larger text sizes. */
export function popularColumns(width: number, fontScale: number): 2 | 4 {
  return width / Math.max(1, fontScale) >= FOUR_ACROSS_MIN_WIDTH ? 4 : 2
}

/** Clean display names for every seeded sport in `ALL_SPORTS`. */
export const SPORT_DISPLAY_NAMES: Readonly<Record<SportSlug, string>> = {
  basketball: 'Basketball',
  soccer: 'Soccer',
  'track-sprints-jumps': 'Track',
  football: 'Football',
  baseball: 'Baseball',
  softball: 'Softball',
  volleyball: 'Volleyball',
  tennis: 'Tennis',
  badminton: 'Badminton',
  racquetball: 'Racquetball',
  pickleball: 'Pickleball',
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
  /** The sports this backend can save. A sport outside it gets no tile. Defaults to all of them. */
  availableSports?: readonly SportSlug[]
  onSelectSport: (sport: SportSlug) => void
  onContinue: () => void
  onBack?: () => void
  primaryLabel?: string
  initialQuery?: string
  testID?: string
}

type TileWidth = '23.5%' | '31.5%' | '48.5%'

interface SportTileProps {
  slug: SportSlug
  displayName: string
  selected: boolean
  isTabStop: boolean
  size: 'large' | 'small'
  width: TileWidth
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
  width,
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
    <ChoicePressable
      ref={rowRef as never}
      testID={`sport-row-${slug}`}
      role="radio"
      accessibilityRole="radio"
      accessibilityLabel={displayName}
      accessibilityState={{ selected }}
      aria-checked={selected}
      {...webProps}
      onPress={onSelect}
      style={{
        width,
        minHeight: size === 'large' ? 104 : 96,
        paddingHorizontal: SPACE[1],
        paddingVertical: SPACE[2],
        borderRadius: size === 'large' ? 16 : 12,
        borderWidth: selected ? 2 : 1,
        borderColor: String(borderColor),
        backgroundColor: 'transparent',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 4,
      }}
    >
      <YStack items="center" gap="$1" pointerEvents="none">
        {/* Line in the words colour; the picked sport is solid in the marker. */}
        <SportMark
          sport={slug}
          size={size === 'large' ? 52 : 48}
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
    </ChoicePressable>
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

/** Empty cells that keep a short last row on the grid's columns. */
function GridPad({ count, columns, width }: { count: number; columns: number; width: TileWidth }) {
  return Array.from({ length: (columns - (count % columns)) % columns }, (_, i) => (
    <RNView key={`pad-${i}`} style={{ width }} />
  ))
}

/** A click that ends the search lands before the page moves back under it. */
const UNFOLD_MS = 300

/** True while the search field is being edited, and a moment after it is left. */
function useSearchEditing() {
  const [editing, setEditing] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const clear = () => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
  }
  useEffect(() => clear, [])
  return {
    editing,
    startEditing: () => {
      clear()
      setEditing(true)
    },
    stopEditing: (afterMs = UNFOLD_MS) => {
      clear()
      if (afterMs === 0) setEditing(false)
      else timer.current = setTimeout(() => setEditing(false), afterMs)
    },
  }
}

/**
 * First Run step 1: sport selection with search, across every sport the backend has.
 */
export function FirstRunSportScreen({
  sport,
  scheme,
  scorebug,
  availableSports = ALL_SPORTS,
  onSelectSport,
  onContinue,
  onBack,
  primaryLabel = 'Continue',
  initialQuery = '',
  testID = 'first-run-sport-screen',
}: FirstRunSportScreenProps) {
  const selectedSlug = resolveSportSlug(sport)
  const roles = systemRoles(selectedSlug, scheme)
  const mutedColor = hexWithAlpha(roles.words, MUTED_OPACITY)
  const [query, setQuery] = useState(initialQuery)
  const searchRef = useRef<React.ComponentRef<typeof TextInput>>(null)
  const { editing, startEditing, stopEditing } = useSearchEditing()
  const pick = (next: SportSlug) => {
    // The court unfolds to draw the new sport.
    if (editing) {
      searchRef.current?.blur()
      stopEditing(0)
    }
    onSelectSport(next)
  }
  const { width, fontScale } = useWindowDimensions()
  const columns = popularColumns(width, fontScale)
  const popularWidth: TileWidth = columns === 4 ? '23.5%' : '48.5%'

  const matches = (slug: SportSlug, trimmed: string) => {
    const name = SPORT_DISPLAY_NAMES[slug].toLowerCase()
    return name.includes(trimmed) || slug.includes(trimmed)
  }

  const pinnedSports = useMemo(
    () => PINNED_SPORTS.filter((slug) => availableSports.includes(slug)),
    [availableSports]
  )

  const restSports = useMemo(() => {
    const trimmed = query.trim().toLowerCase()
    const rest = availableSports
      .filter((slug) => !PINNED.has(slug))
      .sort((a, b) => SPORT_DISPLAY_NAMES[a].localeCompare(SPORT_DISPLAY_NAMES[b]))
    if (!trimmed) return rest
    return rest.filter((slug) => matches(slug, trimmed))
  }, [availableSports, query])

  // A search for a pinned sport points up to its tile instead of listing it twice.
  const searchEmpty = useMemo(() => {
    const trimmed = query.trim().toLowerCase()
    const pinned = pinnedSports.filter((slug) => matches(slug, trimmed))
    if (pinned.length === 0) return 'No sports match that search.'
    return `In Popular, above: ${pinned.map((slug) => SPORT_DISPLAY_NAMES[slug]).join(', ')}.`
  }, [pinnedSports, query])

  const visibleSports = useMemo(() => [...pinnedSports, ...restSports], [pinnedSports, restSports])

  const tabStopSlug = useMemo(() => {
    return visibleSports.find((s) => s === selectedSlug) ?? visibleSports[0]
  }, [visibleSports, selectedSlug])

  return (
    <FirstRunShell
      sport={selectedSlug}
      scheme={scheme}
      step={1}
      scorebug={scorebug}
      collapsed={editing}
      title="What sport are you training for?"
      primaryLabel={primaryLabel}
      onPrimaryPress={onContinue}
      onBack={onBack}
      testID={testID}
    >
      <YStack gap="$3" role="radiogroup" accessibilityLabel="Sports" testID="sport-radio-group">
        <Overline testID="sport-popular-label">Popular</Overline>
        <SportGrid>
          {pinnedSports.map((slug) => (
            <SportTile
              key={slug}
              slug={slug}
              displayName={SPORT_DISPLAY_NAMES[slug]}
              selected={slug === selectedSlug}
              isTabStop={slug === tabStopSlug}
              size="large"
              width={popularWidth}
              markerColor={roles.marker}
              wordsColor={roles.words}
              mutedColor={mutedColor}
              groundColor={roles.boardSurface}
              onSelect={() => pick(slug)}
            />
          ))}
          <GridPad count={pinnedSports.length} columns={columns} width={popularWidth} />
        </SportGrid>

        <Overline testID="sport-all-label">All sports</Overline>
        <TextInput
          ref={searchRef}
          testID="sport-search-input"
          onFocus={startEditing}
          onBlur={() => stopEditing()}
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
          <Supporting testID="sport-search-empty">{searchEmpty}</Supporting>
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
                width="31.5%"
                markerColor={roles.marker}
                wordsColor={roles.words}
                mutedColor={mutedColor}
                groundColor={roles.boardSurface}
                onSelect={() => pick(slug)}
              />
            ))}
            <GridPad count={restSports.length} columns={3} width="31.5%" />
          </SportGrid>
        )}
      </YStack>
    </FirstRunShell>
  )
}
