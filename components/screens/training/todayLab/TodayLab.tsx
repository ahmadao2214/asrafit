/**
 * The Today lab harness: one direction at a time, full screen, with a
 * floating picker to switch direction, state (real or forced), sport and
 * scheme, and to replay the entrance.
 *
 * The picker is harness chrome (emil-prototype PICKER.md): a dark pill that
 * never takes the product's colours, so it never reads as part of a design.
 * Its raw colours are the spec's, not the app's roles. Dev only.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Platform, Pressable, Text as RNText, View, type TextStyle, type ViewStyle } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { Scheme, SportSlug } from '../../../../lib/sportTokens'
import {
  POSTER_PRESETS,
  SLOW_MOTION_FACTOR,
  parsePosterSettings,
  type PosterSettings,
  type TodayLabModel,
  type TodayLabState,
} from '../../../../lib/todayLab'
import { LAB_FIXTURES } from './fixtures'
import { PlayToday } from './PlayToday'
import { PosterToday } from './PosterToday'
import { ScoreboardToday } from './ScoreboardToday'
import { LabMotionContext, type TodayDirectionProps, type TodayLabActions } from './parts'
import { TunePanel } from './TunePanel'
import { loadTuneSettings, saveTuneSettings } from './tuneStorage'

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
export function TodayDirectionView({
  direction,
  settings,
  ...props
}: TodayDirectionProps & { direction: TodayDirection; settings?: PosterSettings }) {
  if (direction === 'poster') return <PosterToday {...props} settings={settings} />
  const Component = DIRECTION_COMPONENT[direction]
  return <Component {...props} />
}

const DIRECTION_CHOICES: readonly { id: TodayDirection; label: string }[] = [
  { id: 'poster', label: 'Poster' },
  { id: 'scoreboard', label: 'Scoreboard' },
  { id: 'play', label: 'Play' },
]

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
  /** The Tune panel opens with the lab (the Poster is what's being decided). */
  initialTune?: boolean
  /** Settings to start from instead of the saved ones (stories). */
  initialSettings?: PosterSettings
}

const STATE_NAME: Record<StateChoice, string> = {
  real: 'your data',
  ready: 'Ready',
  live: 'Live',
  done: 'Done',
  rest: 'Rest',
  locked: 'Locked',
  setup: 'No plan',
}

export function TodayLab({
  real,
  realSport,
  appScheme,
  starting,
  actions,
  initialDirection = 'poster',
  initialState = 'real',
  initialTune = true,
  initialSettings,
}: TodayLabProps) {
  const insets = useSafeAreaInsets()
  const [direction, setDirection] = useState<TodayDirection>(initialDirection)
  const [state, setState] = useState<StateChoice>(initialState)
  const [sport, setSport] = useState<SportChoice>('real')
  const [scheme, setScheme] = useState<SchemeChoice>('app')
  const [panel, setPanel] = useState(false)
  const [hidden, setHidden] = useState(false)
  const [replay, setReplay] = useState(0)
  const [tune, setTune] = useState(initialTune)
  const [settings, setSettings] = useState<PosterSettings>(initialSettings ?? POSTER_PRESETS.asBuilt)
  const [comparing, setComparing] = useState(false)
  // Settings survive reloads: SecureStore on iOS and Android, localStorage on web.
  const loaded = useRef(Boolean(initialSettings))
  const touched = useRef(false)
  useEffect(() => {
    if (loaded.current) return
    let active = true
    void loadTuneSettings().then((raw) => {
      loaded.current = true
      if (active && raw && !touched.current) setSettings(parsePosterSettings(raw))
    })
    return () => {
      active = false
    }
  }, [])
  useEffect(() => {
    if (!touched.current) return
    const t = setTimeout(() => void saveTuneSettings(JSON.stringify(settings)), 300)
    return () => clearTimeout(t)
  }, [settings])
  const change = (next: PosterSettings) => {
    touched.current = true
    setSettings(next)
  }

  const model = state === 'real' ? (real ?? LAB_FIXTURES.ready) : LAB_FIXTURES[state]
  const shownSport = sport === 'real' ? realSport : sport
  const shownScheme = scheme === 'app' ? appScheme : scheme
  // Forced states are fixtures: their buttons do nothing, except tabs.
  const shownActions = state === 'real' ? actions : { onSelectTab: actions?.onSelectTab }
  const shown = comparing ? POSTER_PRESETS.strict : settings
  const motion = useMemo(
    () => ({ entrance: settings.entrance, slow: settings.slowMotion ? SLOW_MOTION_FACTOR : 1 }),
    [settings.entrance, settings.slowMotion]
  )

  const viewRows = (
    <View style={{ gap: 10 }}>
      <Row title="Direction" options={DIRECTION_CHOICES} value={direction} onChange={setDirection} />
      <Row title="State" options={STATE_CHOICES} value={state} onChange={setState} />
      <Row title="Sport" options={SPORT_CHOICES} value={sport} onChange={setSport} />
      <Row title="Scheme" options={SCHEME_CHOICES} value={scheme} onChange={setScheme} />
    </View>
  )

  return (
    <View style={{ flex: 1 }} testID="today-lab">
      <LabMotionContext.Provider value={motion}>
        <TodayDirectionView
          key={`${direction}-${shownSport}-${shownScheme}-${replay}-${motion.entrance}-${motion.slow}`}
          direction={direction}
          model={model}
          sport={shownSport}
          scheme={shownScheme}
          starting={state === 'real' ? starting : false}
          actions={shownActions}
          settings={shown}
        />
      </LabMotionContext.Provider>

      {tune && direction === 'poster' ? (
        <TunePanel
          settings={settings}
          onChange={change}
          comparing={comparing}
          onCompare={setComparing}
          onReplay={() => setReplay((n) => n + 1)}
          onShowLive={() => setState('live')}
          stateLabel={`${STATE_NAME[state]} · ${SPORT_CHOICES.find((c) => c.id === sport)?.label ?? ''}`}
          onClose={() => setTune(false)}
          view={viewRows}
        />
      ) : (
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
                  {viewRows}
                </View>
              ) : null}
              <View style={PILL} accessibilityRole="toolbar" accessibilityLabel="Today lab">
                {direction === 'poster' ? (
                  <Item label="Tune" active onPress={() => { setTune(true); setPanel(false) }} accessibilityLabel="Open the Tune panel" testID="today-lab-tune" />
                ) : (
                  <Item label="Poster" onPress={() => setDirection('poster')} accessibilityLabel="Back to the Poster" testID="today-lab-poster" />
                )}
                <View style={{ width: 1, height: 16, marginHorizontal: 4, backgroundColor: DIVIDER }} />
                <Item label="↻" onPress={() => setReplay((n) => n + 1)} accessibilityLabel="Replay the entrance" testID="today-lab-replay" />
                <Item label={panel ? 'Less' : 'More'} active={panel} onPress={() => setPanel((p) => !p)} accessibilityLabel="Direction, state, sport and scheme" testID="today-lab-more" />
                <Item label="×" onPress={() => { setHidden(true); setPanel(false) }} accessibilityLabel="Hide the lab picker" testID="today-lab-hide" />
              </View>
            </>
          )}
        </View>
      )}
    </View>
  )
}
