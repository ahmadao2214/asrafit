import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Keyboard,
  Platform,
  type ScrollView,
  TextInput,
  useWindowDimensions,
  View as RNView,
  type LayoutChangeEvent,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Text, XStack, YStack, type ColorTokens } from 'tamagui'
import { useWebKeyboardHeight } from '../../../hooks/useWebKeyboardInset'
import { RADIUS_ROLES, SPACE } from '../../../lib/spaceScale'
import {
  ALL_SPORTS,
  resolveSportSlug,
  type Scheme,
  type Sport,
  type SportSlug,
} from '../../../lib/sportTokens'
import { STAGE_GUTTER, STAGE_MAX_WIDTH, questionRoom, shareRoom } from '../../../lib/firstRunStage'
import { MAX_FONT_SCALE, TYPE_SCALE } from '../../../lib/typeScale'
import { PickableSportMark } from '../../sport-icon/PickableSportMark'
import {
  MUTED_OPACITY,
  Overline,
  StatusNote,
  Supporting,
  TextAction,
  hexWithAlpha,
  systemRoles,
  useByTouch,
} from '../../system'
import { ChoicePressable } from './FirstRunChoice'
import { FirstRunShell } from './FirstRunShell'
import type { FirstRunScorebugSummary } from './FirstRunScorebug'
import { useStageWindow } from './FirstRunStage'

/** The eight sports the First Run pins above the rest, in two rows of four. */
export const PINNED_SPORTS = [
  'basketball',
  'soccer',
  'volleyball',
  'pickleball',
  'track-sprints-jumps',
  'football',
  'weightlifting',
  'general-fitness',
] as const satisfies readonly SportSlug[]

const PINNED = new Set<string>(PINNED_SPORTS)

/** What an athlete whose sport isn't on the list can train for. */
const ANY_SPORT = 'general-fitness' satisfies SportSlug

/** Below this width, in points at the default text size, four labels don't fit in a row. */
const FOUR_ACROSS_MIN_WIDTH = 350

/** Two rows of four, or two across on a narrow phone or at larger text sizes. */
export function popularColumns(width: number, fontScale: number): 2 | 4 {
  return width / Math.max(1, fontScale) >= FOUR_ACROSS_MIN_WIDTH ? 4 : 2
}

/** Room for "Weightlifting", the longest popular word, in a tile at standard text. */
const LONGEST_WORD = 78
/** A tile's padding and its border when picked, both sides. */
const TILE_INSET = 12
const LABEL_LINE = 15

/** How much larger than standard a tile's name is drawn. */
function labelScale(fontScale: number): number {
  return Math.min(Math.max(fontScale, 1), MAX_FONT_SCALE.running)
}

/** Four across on a phone: a tile there is narrower than its longest word. */
export function tightLabels(width: number, fontScale: number): boolean {
  if (popularColumns(width, fontScale) === 2) return false
  const tile = (Math.min(width, STAGE_MAX_WIDTH) - STAGE_GUTTER * 2) * 0.235 - TILE_INSET
  return tile < LONGEST_WORD * labelScale(fontScale)
}

/** Popular names that take two lines in a tight tile. One long word is broken by hand, not mid-syllable. */
const TWO_LINE_LABELS: Partial<Record<SportSlug, string>> = {
  weightlifting: 'Weight-\nlifting',
  'general-fitness': 'General\nFitness',
}

/** What athletes type for a sport that its name doesn't say. */
const SEARCH_ALIASES: Partial<Record<SportSlug, readonly string[]>> = {
  running: [
    'runner',
    'jogging',
    'jogger',
    'cross country running',
    'cross country runner',
    'cross-country',
    'crosscountry',
    'xc',
    'track (distance)',
    'track distance',
    'distance running',
    'distance runner',
    'long distance',
    'marathon',
    '5k',
    '10k',
  ],
  // The arts its styles name (lib/positions.ts), and how people type them
  'martial-arts': [
    'boxing',
    'boxer',
    'kickboxing',
    'kickboxer',
    'kick boxing',
    'kick-boxing',
    'muay thai',
    'muay-thai',
    'muaythai',
    'thai boxing',
    'karate',
    'taekwondo',
    'tae kwon do',
    'tae-kwon-do',
    'jiu-jitsu',
    'jiu jitsu',
    'jiujitsu',
    'jujitsu',
    'ju-jitsu',
    'ju jitsu',
    'brazilian jiu-jitsu',
    'brazilian jiu jitsu',
    'bjj',
    'judo',
    'mma',
    'mixed martial arts',
    'martial artist',
    'kung fu',
    'kung-fu',
    'kungfu',
    'krav maga',
    'fighter',
    'fighting',
  ],
}

/** `query` is trimmed and in lower case. */
function matchesName(slug: SportSlug, query: string): boolean {
  return SPORT_DISPLAY_NAMES[slug].toLowerCase().includes(query) || slug.includes(query)
}

/** The sports a search finds: those with it in their name first, then those also known by it. */
function searchSports(sports: readonly SportSlug[], query: string): SportSlug[] {
  const known = (slug: SportSlug) => SEARCH_ALIASES[slug]?.some((alias) => alias.startsWith(query))
  return [
    ...sports.filter((slug) => matchesName(slug, query)),
    ...sports.filter((slug) => !matchesName(slug, query) && known(slug)),
  ]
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
  pickleball: 'Pickleball',
  lacrosse: 'Lacrosse',
  'field-hockey': 'Field Hockey',
  rugby: 'Rugby',
  'ultimate-frisbee': 'Ultimate Frisbee',
  cricket: 'Cricket',
  'ice-hockey': 'Ice Hockey',
  swimming: 'Swimming',
  running: 'Running',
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

type TileWidth = '23.5%' | '31.5%' | '48.5%' | '100%'

interface SportTileProps {
  slug: SportSlug
  displayName: string
  /** The name as the tile shows it, when that isn't `displayName`. */
  label?: string
  /** Room kept for the name, so the marks in a row stay level. */
  labelMinHeight?: number
  selected: boolean
  isTabStop: boolean
  /** The tile's least height. Its mark takes half. */
  height: number
  width: TileWidth
  markerColor: ColorTokens
  wordsColor: ColorTokens
  mutedColor: ColorTokens
  /** The surface behind the tile. The picked mark cuts its seams out in it. */
  groundColor: ColorTokens
  /** Whether a press came from a finger. The screen asks once for all its tiles. */
  byTouch: ReturnType<typeof useByTouch>
  onSelect: () => void
  testID?: string
}

function SportTile({
  slug,
  displayName,
  label = displayName,
  labelMinHeight,
  selected,
  isTabStop,
  height,
  width,
  markerColor,
  wordsColor,
  mutedColor,
  groundColor,
  byTouch,
  onSelect,
  testID = `sport-row-${slug}`,
}: SportTileProps) {
  const rowRef = useRef<unknown>(null)
  // Only a finger's pick draws the mark on and moves it, and only on the tile it landed on.
  const [touched, setTouched] = useState(false)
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
              setTouched(false)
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
      testID={testID}
      role="radio"
      accessibilityRole="radio"
      accessibilityLabel={displayName}
      accessibilityState={{ selected }}
      aria-checked={selected}
      {...webProps}
      onPress={(event) => {
        setTouched(byTouch(event))
        onSelect()
      }}
      style={{
        // A puck or a shuttle that flies off leaves by the tile's edge.
        overflow: 'hidden',
        width,
        minHeight: height,
        // The thicker border takes its extra point from the padding, so nothing shifts.
        paddingHorizontal: SPACE[1] - (selected ? 1 : 0),
        paddingVertical: SPACE[2] - (selected ? 1 : 0),
        borderRadius: RADIUS_ROLES.container,
        borderWidth: selected ? 2 : 1,
        borderColor: String(borderColor),
        backgroundColor: 'transparent',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 4,
      }}
    >
      <YStack items="center" gap="$1" pointerEvents="none">
        {/* Line in the words colour; the picked sport is drawn on in the marker, then moves once. */}
        <PickableSportMark
          sport={slug}
          size={Math.round(height / 2)}
          picked={selected}
          quiet={!touched}
          restColor={String(wordsColor)}
          color={String(markerColor)}
          ground={String(groundColor)}
          testID={`sport-icon-${slug}`}
        />
        <Text
          testID={`${testID}-label`}
          fontFamily="$body"
          fontSize={12}
          lineHeight={LABEL_LINE}
          maxFontSizeMultiplier={MAX_FONT_SCALE.running}
          minH={labelMinHeight}
          // One weight, so a pick never moves the name.
          fontWeight="600"
          color={labelColor}
          text="center"
          numberOfLines={2}
        >
          {label}
        </Text>
      </YStack>
    </ChoicePressable>
  )
}

/** The popular tiles grow with the phone; the rest of the list keeps one size. */
const POPULAR_TILE = { min: 104, max: 132 } as const
const SMALL_TILE = 96
const SEARCH_FIELD = 48
/** Everything on the step besides the two rows of popular tiles: two labels, the search field and the gaps. */
const AROUND_TILES = 16 + 12 + 8 + 12 + 16 + 12 + SEARCH_FIELD

function SportGrid({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <RNView
      role="radiogroup"
      accessibilityLabel={label}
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

/** On the web, a finger means a keyboard on the screen. */
function hasSoftKeyboard(): boolean {
  return Platform.OS !== 'web' || !!window.matchMedia?.('(pointer: coarse)').matches
}

/**
 * Holds the search field at the top while a phone's keyboard is up. Its
 * matches are listed under it, and would otherwise sit behind the footer.
 */
function useSearchOnTop(
  editing: boolean,
  query: string,
  searchRef: React.RefObject<React.ComponentRef<typeof TextInput> | null>,
  webKeyboard: number
) {
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null)
  const group = useRef(0)
  const field = useRef(0)
  // Once the athlete scrolls the matches, leave them there until the next search.
  const dragged = useRef(false)
  const toTop = useCallback(() => {
    if (!editing || dragged.current || !hasSoftKeyboard()) return
    // A browser may have slid the page to show the field where it was before, so
    // bring it back. That would cut a smooth scroll short, so the web jumps.
    scrollRef.current?.scrollTo({
      y: group.current + field.current - SPACE[2],
      animated: Platform.OS !== 'web',
    })
    const input: unknown = searchRef.current
    if (Platform.OS === 'web' && input instanceof HTMLElement) {
      input.scrollIntoView({ block: 'nearest' })
    }
  }, [editing, searchRef])
  useEffect(() => {
    dragged.current = false
    if (!editing) return
    toTop()
    const shown = Keyboard.addListener('keyboardDidShow', toTop)
    return () => shown.remove()
  }, [editing, toTop, query])
  // A browser may slide the page as far as its keyboard is tall. That covers none
  // of the page's bottom, so no layout says the keyboard came up.
  useEffect(() => {
    if (webKeyboard) toTop()
  }, [toTop, webKeyboard])
  return {
    scrollRef,
    // There is only room to scroll that far once the page has made way for the keyboard.
    onScrollLayout: toTop,
    onScrollDrag: () => {
      dragged.current = true
    },
    onGroupLayout: (event: LayoutChangeEvent) => {
      group.current = event.nativeEvent.layout.y
    },
    onFieldLayout: (event: LayoutChangeEvent) => {
      field.current = event.nativeEvent.layout.y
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
  const byTouch = useByTouch()
  const [query, setQuery] = useState(initialQuery)
  const searchRef = useRef<React.ComponentRef<typeof TextInput>>(null)
  const [editing, setEditing] = useState(false)
  const webKeyboard = useWebKeyboardHeight()
  const { scrollRef, onScrollLayout, onScrollDrag, onGroupLayout, onFieldLayout } = useSearchOnTop(
    editing,
    query,
    searchRef,
    webKeyboard
  )
  const pick = (next: SportSlug) => {
    searchRef.current?.blur()
    onSelectSport(next)
  }
  const { width, fontScale } = useWindowDimensions()
  const columns = popularColumns(width, fontScale)
  const popularWidth: TileWidth = columns === 4 ? '23.5%' : '48.5%'
  const tight = tightLabels(width, fontScale)
  // A phone browser's window shrinks under its keyboard. The tiles keep their
  // size there, so the field stays where the page scrolls to.
  const room = questionRoom(useStageWindow(), useSafeAreaInsets()) + webKeyboard
  const tileHeight = shareRoom(room - AROUND_TILES, 2, POPULAR_TILE.min, POPULAR_TILE.max)

  const pinnedSports = useMemo(
    () => PINNED_SPORTS.filter((slug) => availableSports.includes(slug)),
    [availableSports]
  )

  // A row with a two-line name keeps that room under every mark in it.
  const twoLines = LABEL_LINE * 2 * labelScale(fontScale)
  const twoLineRows = new Set(
    pinnedSports.flatMap((slug, i) =>
      tight && slug in TWO_LINE_LABELS ? [Math.floor(i / columns)] : []
    )
  )

  const searched = query.trim()
  // A search lists the popular sports it finds too: their tiles are off the
  // screen while the keyboard is up.
  const listedSports = useMemo(() => {
    const words = searched.toLowerCase()
    const rest = availableSports
      .filter((slug) => !PINNED.has(slug))
      .sort((a, b) => SPORT_DISPLAY_NAMES[a].localeCompare(SPORT_DISPLAY_NAMES[b]))
    if (!words) return rest
    return searchSports([...pinnedSports, ...rest], words)
  }, [availableSports, pinnedSports, searched])

  const results: readonly SportSlug[] = listedSports.length > 0 ? listedSports : [ANY_SPORT]
  /** Popular and the list are a group each, and the Tab key stops once in both. */
  const tabStop = (group: readonly SportSlug[]) =>
    group.find((slug) => slug === selectedSlug) ?? group[0]

  const listedTile = (slug: SportSlug, tileWidth: TileWidth = '31.5%') => {
    return (
      <SportTile
        key={slug}
        // A popular sport has its own tile above.
        testID={PINNED.has(slug) ? `sport-match-${slug}` : undefined}
        slug={slug}
        displayName={SPORT_DISPLAY_NAMES[slug]}
        selected={slug === selectedSlug}
        isTabStop={slug === tabStop(results)}
        height={SMALL_TILE}
        width={tileWidth}
        markerColor={roles.marker}
        wordsColor={roles.words}
        mutedColor={mutedColor}
        groundColor={roles.boardSurface}
        byTouch={byTouch}
        onSelect={() => pick(slug)}
      />
    )
  }

  return (
    <FirstRunShell
      sport={selectedSlug}
      scheme={scheme}
      step="sport"
      scorebug={scorebug}
      title="What sport are you training for?"
      primaryLabel={primaryLabel}
      onPrimaryPress={() => {
        // The next question must not open behind this one's keyboard.
        searchRef.current?.blur()
        onContinue()
      }}
      onBack={onBack}
      scrollRef={scrollRef}
      onScrollLayout={onScrollLayout}
      onScrollDrag={onScrollDrag}
      testID={testID}
    >
      <YStack gap="$3" testID="sport-choices" onLayout={onGroupLayout}>
        <Overline testID="sport-popular-label">Popular</Overline>
        <SportGrid label="Popular sports">
          {pinnedSports.map((slug, i) => (
            <SportTile
              key={slug}
              slug={slug}
              displayName={SPORT_DISPLAY_NAMES[slug]}
              label={tight ? TWO_LINE_LABELS[slug] : undefined}
              labelMinHeight={twoLineRows.has(Math.floor(i / columns)) ? twoLines : undefined}
              selected={slug === selectedSlug}
              isTabStop={slug === tabStop(pinnedSports)}
              height={tileHeight}
              width={popularWidth}
              markerColor={roles.marker}
              wordsColor={roles.words}
              mutedColor={mutedColor}
              groundColor={roles.boardSurface}
              byTouch={byTouch}
              onSelect={() => pick(slug)}
            />
          ))}
          <GridPad count={pinnedSports.length} columns={columns} width={popularWidth} />
        </SportGrid>

        <Overline testID="sport-all-label">All sports</Overline>
        <TextInput
          ref={searchRef}
          onLayout={onFieldLayout}
          testID="sport-search-input"
          onFocus={() => setEditing(true)}
          onBlur={() => setEditing(false)}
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
            minHeight: SEARCH_FIELD,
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
        {/* A short result still leaves the page room to hold the field at the top. */}
        <YStack
          testID="sport-search-results"
          minH={searched ? room - SEARCH_FIELD - SPACE[3] : undefined}
        >
          {listedSports.length > 0 ? (
            <SportGrid label="All sports">
              {listedSports.map((slug) => listedTile(slug))}
              <GridPad count={listedSports.length} columns={3} width="31.5%" />
            </SportGrid>
          ) : (
            <XStack gap="$3" items="center" testID="sport-search-empty">
              {availableSports.includes(ANY_SPORT) ? (
                <RNView
                  role="radiogroup"
                  accessibilityLabel="All sports"
                  style={{ width: '31.5%' }}
                >
                  {listedTile(ANY_SPORT, '100%')}
                </RNView>
              ) : null}
              <YStack flex={1}>
                {/* Without the search in it, so it is read out once and not on every letter. */}
                <StatusNote testID="sport-search-empty-title">No sport by that name.</StatusNote>
                {availableSports.includes(ANY_SPORT) ? (
                  <Supporting>Not on our list? Start with General Fitness.</Supporting>
                ) : null}
                <TextAction
                  label="Show all sports"
                  onPress={() => {
                    searchRef.current?.blur()
                    setQuery('')
                  }}
                  testID="sport-search-clear"
                />
              </YStack>
            </XStack>
          )}
        </YStack>
      </YStack>
    </FirstRunShell>
  )
}
