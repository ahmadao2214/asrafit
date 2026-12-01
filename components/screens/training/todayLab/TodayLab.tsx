/**
 * The Today lab harness: one direction at a time, full screen, with a
 * floating picker to switch direction, state (real or forced), sport and
 * scheme, and to replay the entrance.
 *
 * The picker is harness chrome (emil-prototype PICKER.md): a dark pill that
 * never takes the product's colours, so it never reads as part of a design.
 * Its raw colours are the spec's, not the app's roles. Dev only.
 */
import React, { useState } from 'react'
import { Platform, Pressable, Text as RNText, View, type TextStyle, type ViewStyle } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { Scheme, SportSlug } from '../../../../lib/sportTokens'
import type { TodayLabModel, TodayLabState } from '../../../../lib/todayLab'
import { LAB_FIXTURES } from './fixtures'
import { PlayToday } from './PlayToday'
import { PosterToday } from './PosterToday'
import { ScoreboardToday } from './ScoreboardToday'
import type { TodayDirectionProps, TodayLabActions } from './parts'

export type TodayDirection = 'poster' | 'scoreboard' | 'play'

export const TODAY_DIRECTIONS: readonly { id: TodayDirection; name: string; axis: string }[] = [
  { id: 'poster', name: 'Poster', axis: 'Type is the hero, on the sport’s board' },
  { id: 'scoreboard', name: 'Scoreboard', axis: 'A broadcast graphic that follows the game' },
  { id: 'play', name: 'Play', axis: 'The session drawn as a coach’s play' },
]

const DIRECTION_COMPONENT: Record<TodayDirection, React.ComponentType<TodayDirectionProps>> = {
  poster: PosterToday,
  scoreboard: ScoreboardToday,
  play: PlayToday,
}

/** One direction, by id. Stories and the lab route both render through this. */
export function TodayDirectionView({ direction, ...props }: TodayDirectionProps & { direction: TodayDirection }) {
  const Component = DIRECTION_COMPONENT[direction]
  return <Component {...props} />
}

type StateChoice = 'real' | TodayLabState
type SportChoice = 'real' | SportSlug
type SchemeChoice = 'app' | Scheme

const STATE_CHOICES: readonly { id: StateChoice; label: string }[] = [
  { id: 'real', label: 'Real' },
  { id: 'ready', label: 'Ready' },
  { id: 'live', label: 'Live' },
  { id: 'done', label: 'Done' },
  { id: 'rest', label: 'Rest' },
  { id: 'locked', label: 'Locked' },
  { id: 'setup', label: 'No plan' },
]
const SPORT_CHOICES: readonly { id: SportChoice; label: string }[] = [
  { id: 'real', label: 'Mine' },
  { id: 'basketball', label: 'Basketball' },
  { id: 'soccer', label: 'Soccer' },
  { id: 'track-sprints-jumps', label: 'Track' },
]
const SCHEME_CHOICES: readonly { id: SchemeChoice; label: string }[] = [
  { id: 'app', label: 'App' },
  { id: 'chalkboard', label: 'Chalk' },
  { id: 'whiteboard', label: 'White' },
]

// PICKER.md, verbatim values.
const PILL_BG = 'rgba(10, 10, 10, 0.82)'
const ITEM = 'rgba(255, 255, 255, 0.55)'
const ITEM_ACTIVE = '#fff'
const HIGHLIGHT = 'rgba(255, 255, 255, 0.12)'
const DIVIDER = 'rgba(255, 255, 255, 0.12)'
const FONT: TextStyle = {
  fontFamily: Platform.OS === 'web' ? '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif' : undefined,
  fontSize: 13,
  lineHeight: 16,
}
const PILL: ViewStyle = {
  flexDirection: 'row',
  alignItems: 'center',
  gap: 2,
  padding: 4,
  borderRadius: 999,
  backgroundColor: PILL_BG,
  shadowColor: '#000',
  shadowOpacity: 0.24,
  shadowRadius: 12,
  shadowOffset: { width: 0, height: 8 },
}

function Item({
  label,
  active = false,
  onPress,
  accessibilityLabel,
  testID,
}: {
  label: string
  active?: boolean
  onPress: () => void
  accessibilityLabel?: string
  testID?: string
}) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected: active }}
      hitSlop={6}
      style={({ pressed }) => ({
        height: 32,
        paddingHorizontal: 12,
        borderRadius: 999,
        justifyContent: 'center',
        backgroundColor: active ? HIGHLIGHT : 'transparent',
        transform: [{ scale: pressed ? 0.97 : 1 }],
      })}
    >
      <RNText style={[FONT, { color: active ? ITEM_ACTIVE : ITEM }]}>{label}</RNText>
    </Pressable>
  )
}

function Row<T extends string>({
  title,
  options,
  value,
  onChange,
}: {
  title: string
  options: readonly { id: T; label: string }[]
  value: T
  onChange: (v: T) => void
}) {
  return (
    <View style={{ gap: 4 }}>
      <RNText style={[FONT, { color: ITEM, fontSize: 12, paddingLeft: 8 }]}>{title}</RNText>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 2 }}>
        {options.map((o) => (
          <Item key={o.id} label={o.label} active={o.id === value} onPress={() => onChange(o.id)} testID={`today-lab-${title.toLowerCase()}-${o.id}`} />
        ))}
      </View>
    </View>
  )
}

export interface TodayLabProps {
  /** The athlete's own model; null while it loads or with no account (stories). */
  real: TodayLabModel | null
  realSport: SportSlug
  appScheme: Scheme
  starting?: boolean
  actions?: TodayLabActions
  initialDirection?: TodayDirection
  initialState?: StateChoice
}

export function TodayLab({
  real,
  realSport,
  appScheme,
  starting,
  actions,
  initialDirection = 'poster',
  initialState = 'real',
}: TodayLabProps) {
  const insets = useSafeAreaInsets()
  const [direction, setDirection] = useState<TodayDirection>(initialDirection)
  const [state, setState] = useState<StateChoice>(initialState)
  const [sport, setSport] = useState<SportChoice>('real')
  const [scheme, setScheme] = useState<SchemeChoice>('app')
  const [panel, setPanel] = useState(false)
  const [hidden, setHidden] = useState(false)
  const [replay, setReplay] = useState(0)

  const model = state === 'real' ? (real ?? LAB_FIXTURES.ready) : LAB_FIXTURES[state]
  const shownSport = sport === 'real' ? realSport : sport
  const shownScheme = scheme === 'app' ? appScheme : scheme
  // Forced states are fixtures: their buttons do nothing, except tabs.
  const shownActions = state === 'real' ? actions : { onSelectTab: actions?.onSelectTab }

  return (
    <View style={{ flex: 1 }} testID="today-lab">
      <TodayDirectionView
        key={`${direction}-${shownSport}-${shownScheme}-${replay}`}
        direction={direction}
        model={model}
        sport={shownSport}
        scheme={shownScheme}
        starting={state === 'real' ? starting : false}
        actions={shownActions}
      />

      <View
        pointerEvents="box-none"
        style={{ position: 'absolute', left: 0, right: 0, bottom: insets.bottom + 76, alignItems: 'center', gap: 8 }}
      >
        {hidden ? (
          <View style={PILL}>
            <Item label="Lab" onPress={() => setHidden(false)} accessibilityLabel="Show the lab picker" testID="today-lab-show" />
          </View>
        ) : (
          <>
            {panel ? (
              <View style={[PILL, { flexDirection: 'column', alignItems: 'stretch', borderRadius: 20, padding: 10, gap: 10, maxWidth: 380 }]}>
                <Row title="State" options={STATE_CHOICES} value={state} onChange={setState} />
                <Row title="Sport" options={SPORT_CHOICES} value={sport} onChange={setSport} />
                <Row title="Scheme" options={SCHEME_CHOICES} value={scheme} onChange={setScheme} />
              </View>
            ) : null}
            <View style={PILL} accessibilityRole="toolbar" accessibilityLabel="Today directions">
              {TODAY_DIRECTIONS.map((d) => (
                <Item key={d.id} label={d.name} active={d.id === direction} onPress={() => setDirection(d.id)} testID={`today-lab-direction-${d.id}`} />
              ))}
              <View style={{ width: 1, height: 16, marginHorizontal: 4, backgroundColor: DIVIDER }} />
              <Item label="↻" onPress={() => setReplay((n) => n + 1)} accessibilityLabel="Replay the entrance" testID="today-lab-replay" />
              <Item label={panel ? 'Less' : 'More'} active={panel} onPress={() => setPanel((p) => !p)} accessibilityLabel="State, sport and scheme" testID="today-lab-more" />
              <Item label="×" onPress={() => { setHidden(true); setPanel(false) }} accessibilityLabel="Hide the lab picker" testID="today-lab-hide" />
            </View>
          </>
        )}
      </View>
    </View>
  )
}
