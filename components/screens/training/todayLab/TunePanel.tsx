/**
 * The Poster's Tune panel (dev lab only): one dial per DESIGN.md rule the
 * Poster bends, presets, a live list of the rules the current settings
 * break, hold-to-compare with Strict rules, and Copy settings.
 *
 * Harness chrome, like the picker (emil-prototype PICKER.md / CONTROLS.md):
 * a neutral dark sheet that never takes the product's colours, so it never
 * reads as part of the design. Values show next to every control; sliders
 * update the Poster while dragging.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  Share,
  Text as RNText,
  View,
  useWindowDimensions,
  type AccessibilityActionEvent,
  type LayoutChangeEvent,
  type TextStyle,
  type ViewStyle,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import {
  BIG_WORD_RANGE,
  HEADLINE_RANGE,
  POSTER_PRESETS,
  POSTER_PRESET_NAMES,
  presetOf,
  rulesBroken,
  settingsSummary,
  type PosterPresetId,
  type PosterSettings,
} from '../../../../lib/todayLab'

// The picker's neutral palette (PICKER.md), so the panel stays chrome.
const SHEET_BG = '#0e0e0e'
const TEXT = '#fff'
const MUTED = 'rgba(255, 255, 255, 0.62)'
const FAINT = 'rgba(255, 255, 255, 0.12)'
const HIGHLIGHT = 'rgba(255, 255, 255, 0.16)'
const TRACK = 'rgba(255, 255, 255, 0.22)'
const FONT: TextStyle = {
  fontFamily: Platform.OS === 'web' ? '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif' : undefined,
  fontSize: 13,
  lineHeight: 18,
}
const SMALL: TextStyle = { ...FONT, fontSize: 12, lineHeight: 16, color: MUTED }
/** Every control's hit area (emil-touch-and-accessibility). */
const HIT = 44

function Chip({
  label,
  active,
  onPress,
  testID,
}: {
  label: string
  active: boolean
  onPress: () => void
  testID?: string
}) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected: active, checked: active }}
      aria-checked={active}
      style={({ pressed }) => ({
        minHeight: HIT,
        paddingHorizontal: 12,
        borderRadius: 999,
        justifyContent: 'center',
        backgroundColor: active ? HIGHLIGHT : 'transparent',
        borderWidth: 1,
        borderColor: active ? 'rgba(255,255,255,0.4)' : FAINT,
        transform: [{ scale: pressed ? 0.97 : 1 }],
      })}
    >
      <RNText style={[FONT, { color: active ? TEXT : MUTED }]}>{label}</RNText>
    </Pressable>
  )
}

/** A labelled row: what it is, the rule it relates to, then its control. */
function Row({ title, rule, value, children }: { title: string; rule?: string; value?: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
        <RNText style={[FONT, { color: TEXT, fontWeight: '600', flexShrink: 1 }]}>{title}</RNText>
        {value ? <RNText style={[FONT, { color: TEXT, fontVariant: ['tabular-nums'] }]}>{value}</RNText> : null}
      </View>
      {rule ? <RNText style={SMALL}>{rule}</RNText> : null}
      {children}
    </View>
  )
}

function Choice<T extends string>({
  options,
  value,
  onChange,
  name,
}: {
  options: readonly { id: T; label: string }[]
  value: T
  onChange: (v: T) => void
  name: string
}) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }} accessibilityRole="radiogroup" accessibilityLabel={name}>
      {options.map((o) => (
        <Chip key={o.id} label={o.label} active={o.id === value} onPress={() => onChange(o.id)} testID={`tune-${name}-${o.id}`} />
      ))}
    </View>
  )
}

/**
 * A slider that updates while dragging (once a frame), with −/+ steps and
 * the screen reader's adjustable actions. No package: PanResponder.
 */
export function LabSlider({
  name,
  value,
  min,
  max,
  step,
  format,
  onChange,
  onDragging,
}: {
  name: string
  value: number
  min: number
  max: number
  step: number
  format: (v: number) => string
  onChange: (v: number) => void
  onDragging?: (dragging: boolean) => void
}) {
  const [width, setWidth] = useState(0)
  const grantX = useRef(0)
  const frame = useRef<number | null>(null)
  const pending = useRef<number | null>(null)
  const latest = useRef({ width, min, max, step, onChange, onDragging })
  latest.current = { width, min, max, step, onChange, onDragging }

  const clamp = (v: number) => {
    const { min: lo, max: hi, step: st } = latest.current
    return Math.min(hi, Math.max(lo, Math.round(v / st) * st))
  }
  const fromX = (x: number) => {
    const { width: w, min: lo, max: hi } = latest.current
    return clamp(lo + (Math.max(0, Math.min(w, x)) / Math.max(1, w)) * (hi - lo))
  }
  // Once a frame: the Poster re-renders at the screen's pace, not the pointer's.
  const push = (v: number) => {
    pending.current = v
    if (frame.current !== null) return
    frame.current = requestAnimationFrame(() => {
      frame.current = null
      if (pending.current !== null) latest.current.onChange(pending.current)
    })
  }
  useEffect(() => () => {
    if (frame.current !== null) cancelAnimationFrame(frame.current)
  }, [])

  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (e) => {
          grantX.current = e.nativeEvent.locationX
          latest.current.onDragging?.(true)
          push(fromX(grantX.current))
        },
        onPanResponderMove: (_e, g) => push(fromX(grantX.current + g.dx)),
        onPanResponderRelease: () => latest.current.onDragging?.(false),
        onPanResponderTerminate: () => latest.current.onDragging?.(false),
      }),
    // The handlers read `latest`, so the responder is made once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  )

  const share = (value - min) / Math.max(1, max - min)
  const nudge = (dir: 1 | -1) => onChange(clamp(value + dir * step))
  const onAction = (e: AccessibilityActionEvent) => {
    if (e.nativeEvent.actionName === 'increment') nudge(1)
    if (e.nativeEvent.actionName === 'decrement') nudge(-1)
  }
  const stepButton = (dir: 1 | -1) => (
    <Pressable
      onPress={() => nudge(dir)}
      accessibilityRole="button"
      accessibilityLabel={`${dir > 0 ? 'More' : 'Less'} ${name}`}
      testID={`tune-${name}-${dir > 0 ? 'more' : 'less'}`}
      style={({ pressed }) => ({ width: HIT, height: HIT, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}
    >
      <RNText style={[FONT, { color: TEXT, fontSize: 18 }]}>{dir > 0 ? '+' : '−'}</RNText>
    </Pressable>
  )

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      {stepButton(-1)}
      <View
        testID={`tune-${name}-slider`}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={name}
        accessibilityValue={{ min, max, now: value, text: format(value) }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={onAction}
        onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
        style={[{ flex: 1, height: HIT, justifyContent: 'center' }, Platform.OS === 'web' ? ({ touchAction: 'none', cursor: 'pointer' } as ViewStyle) : null]}
        {...responder.panHandlers}
      >
        <View pointerEvents="none" style={{ height: 4, borderRadius: 2, backgroundColor: TRACK }}>
          <View style={{ width: `${share * 100}%`, height: 4, borderRadius: 2, backgroundColor: TEXT }} />
        </View>
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: Math.max(0, share * width - 11),
            width: 22,
            height: 22,
            borderRadius: 11,
            backgroundColor: TEXT,
            shadowColor: '#000',
            shadowOpacity: 0.3,
            shadowRadius: 4,
            shadowOffset: { width: 0, height: 1 },
          }}
        />
      </View>
      {stepButton(1)}
    </View>
  )
}

const pct = (v: number) => `${Math.round(v * 100)}%`
const pt = (v: number) => `${v}pt`

export interface TunePanelProps {
  settings: PosterSettings
  onChange: (next: PosterSettings) => void
  /** Hold to see Strict rules; release for the current settings. */
  onCompare: (holding: boolean) => void
  comparing: boolean
  onReplay: () => void
  /** Shows the Live state, where the mid-workout dial is visible. */
  onShowLive: () => void
  stateLabel: string
  onClose: () => void
  /** Direction, State, Sport and Scheme switches, at the top of the dials. */
  view?: React.ReactNode
}

export function TunePanel({ settings, onChange, onCompare, comparing, onReplay, onShowLive, stateLabel, onClose, view }: TunePanelProps) {
  const insets = useSafeAreaInsets()
  const window = useWindowDimensions()
  const [compact, setCompact] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [copied, setCopied] = useState(false)
  const preset = presetOf(settings)
  const broken = rulesBroken(settings)
  const set = useCallback(
    <K extends keyof PosterSettings>(key: K, value: PosterSettings[K]) => onChange({ ...settings, [key]: value }),
    [onChange, settings]
  )

  useEffect(() => {
    if (!copied) return
    const t = setTimeout(() => setCopied(false), 1500)
    return () => clearTimeout(t)
  }, [copied])

  const copy = async () => {
    const text = settingsSummary(settings)
    try {
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(text)
        setCopied(true)
      } else {
        await Share.share({ message: text })
      }
    } catch (error) {
      console.warn('Copy settings failed:', error)
    }
  }

  const pill = (pressedOrOn: boolean): ViewStyle => ({
    minHeight: HIT,
    paddingHorizontal: 14,
    borderRadius: 999,
    justifyContent: 'center',
    backgroundColor: pressedOrOn ? TEXT : HIGHLIGHT,
  })
  const header = (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        <View style={{ flex: 1 }}>
          <RNText style={[FONT, { color: TEXT, fontWeight: '700' }]} accessibilityRole="header">
            Tune the Poster
          </RNText>
          <RNText style={SMALL} testID="tune-preset-name" numberOfLines={1}>
            {comparing ? 'Showing Strict rules (release to go back)' : `${preset === 'custom' ? 'Custom' : POSTER_PRESET_NAMES[preset]} · ${stateLabel}`}
          </RNText>
        </View>
        <Pressable
          testID="tune-compact"
          onPress={() => setCompact((c) => !c)}
          accessibilityRole="button"
          accessibilityLabel={compact ? 'Show the dials' : 'Fold the panel down'}
          style={{ minWidth: HIT, height: HIT, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center' }}
        >
          <RNText style={[FONT, { color: TEXT, fontWeight: '600' }]}>{compact ? 'Dials' : 'Fold'}</RNText>
        </Pressable>
        <Pressable
          testID="tune-close"
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close the Tune panel"
          style={{ width: HIT, height: HIT, alignItems: 'center', justifyContent: 'center' }}
        >
          <RNText style={[FONT, { color: TEXT, fontSize: 20 }]}>×</RNText>
        </Pressable>
      </View>
      <RNText
        testID="tune-rules"
        accessibilityLiveRegion="polite"
        style={[FONT, { color: broken.length === 0 ? TEXT : 'rgba(255, 214, 160, 0.95)' }]}
      >
        {broken.length === 0
          ? 'Breaks no rules: this is Today by the book.'
          : `Breaks ${broken.length} ${broken.length === 1 ? 'rule' : 'rules'}: ${broken.join(', ')}`}
      </RNText>
      <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
        {(Object.keys(POSTER_PRESETS) as PosterPresetId[]).map((id) => (
          <Chip key={id} label={POSTER_PRESET_NAMES[id]} active={preset === id} onPress={() => onChange(POSTER_PRESETS[id])} testID={`tune-preset-${id}`} />
        ))}
        {preset === 'custom' ? <Chip label="Custom" active onPress={() => {}} testID="tune-preset-custom" /> : null}
      </View>
      <View style={{ flexDirection: 'row', gap: 6 }}>
        <Pressable
          testID="tune-compare"
          onPressIn={() => onCompare(true)}
          onPressOut={() => onCompare(false)}
          accessibilityRole="button"
          accessibilityLabel="Hold to compare with Strict rules"
          style={({ pressed }) => [pill(pressed || comparing), { flex: 1, alignItems: 'center' }]}
        >
          {({ pressed }) => (
            <RNText style={[FONT, { color: pressed || comparing ? '#111' : TEXT, fontWeight: '600' }]}>Hold to compare with Strict</RNText>
          )}
        </Pressable>
        <Pressable
          testID="tune-copy"
          onPress={copy}
          accessibilityRole="button"
          accessibilityLabel="Copy settings"
          style={({ pressed }) => [pill(false), { opacity: pressed ? 0.7 : 1 }]}
        >
          <RNText style={[FONT, { color: TEXT, fontWeight: '600' }]}>{copied ? 'Copied' : 'Copy settings'}</RNText>
        </Pressable>
      </View>
    </View>
  )

  return (
    <View
      testID="tune-panel"
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 0,
        maxHeight: compact ? undefined : Math.round(window.height * 0.48),
        backgroundColor: SHEET_BG,
        borderTopLeftRadius: 20,
        borderTopRightRadius: 20,
        paddingTop: 12,
        paddingHorizontal: 14,
        paddingBottom: insets.bottom + 8,
        gap: 10,
      }}
    >
      {header}
      {compact ? null : (
        <ScrollView
          style={{ flexGrow: 0 }}
          contentContainerStyle={{ gap: 18, paddingBottom: 12 }}
          scrollEnabled={!dragging}
          showsVerticalScrollIndicator
          keyboardShouldPersistTaps="handled"
        >
          {view ? <View style={{ gap: 6, paddingBottom: 6, borderBottomWidth: 1, borderBottomColor: FAINT }}>{view}</View> : null}
          <Row title="Court on the ground" rule="Rule: Today has no court (Off).">
            <Choice
              name="court"
              value={settings.court}
              onChange={(v) => set('court', v)}
              options={[
                { id: 'off', label: 'Off' },
                { id: 'faint', label: 'Faint' },
                { id: 'full', label: 'Full' },
              ]}
            />
          </Row>
          <Row title="Type on court lines" rule="Rule: an opaque backing where type crosses a line (Solid). Only matters with the court on.">
            <Choice
              name="backing"
              value={settings.backing}
              onChange={(v) => set('backing', v)}
              options={[
                { id: 'none', label: 'No backing' },
                { id: 'dimmed', label: 'Dimmed lines' },
                { id: 'solid', label: 'Solid backing' },
              ]}
            />
          </Row>
          {settings.backing === 'dimmed' && settings.court !== 'off' ? (
            <Row title="Line strength under the type" value={pct(settings.lineStrength)}>
              <LabSlider name="line strength" value={settings.lineStrength} min={0} max={1} step={0.05} format={pct} onChange={(v) => set('lineStrength', v)} onDragging={setDragging} />
            </Row>
          ) : null}
          <Row title="Headline size (the workout name)" rule="Rule: the one Display is 28pt. The name always fits without breaking a word." value={pt(settings.headline)}>
            <LabSlider name="headline" value={settings.headline} min={HEADLINE_RANGE.min} max={HEADLINE_RANGE.max} step={2} format={pt} onChange={(v) => set('headline', v)} onDragging={setDragging} />
          </Row>
          <Row title="Big word size (REST DAY, DONE, the numeral)" rule="Same rule: 28pt." value={pt(settings.bigWord)}>
            <LabSlider name="big word" value={settings.bigWord} min={BIG_WORD_RANGE.min} max={BIG_WORD_RANGE.max} step={2} format={pt} onChange={(v) => set('bigWord', v)} onDragging={setDragging} />
          </Row>
          <Row title="Accent light (the sport colour)" rule="Rule: the marker marks chosen items and labels only, never a fill (Outline).">
            <Choice
              name="accent"
              value={settings.accent}
              onChange={(v) => set('accent', v)}
              options={[
                { id: 'none', label: 'None' },
                { id: 'outline', label: 'Outline & labels' },
                { id: 'wash', label: 'Wash' },
              ]}
            />
          </Row>
          {settings.accent === 'wash' ? (
            <Row title="Wash strength" value={pct(settings.washStrength)}>
              <LabSlider name="wash" value={settings.washStrength} min={0} max={1} step={0.05} format={pct} onChange={(v) => set('washStrength', v)} onDragging={setDragging} />
            </Row>
          ) : null}
          <Row title="Light changes with the state" rule="Warmest mid-workout, out when done, quiet on a rest day.">
            <Choice
              name="light"
              value={settings.lightByState ? 'on' : 'off'}
              onChange={(v) => set('lightByState', v === 'on')}
              options={[
                { id: 'on', label: 'By state' },
                { id: 'off', label: 'Always the same' },
              ]}
            />
          </Row>
          <Row title="Hero">
            <Choice
              name="hero"
              value={settings.hero}
              onChange={(v) => set('hero', v)}
              options={[
                { id: 'name', label: 'Name huge' },
                { id: 'numeral', label: 'Giant numeral' },
                { id: 'both', label: 'Both' },
              ]}
            />
          </Row>
          {settings.hero === 'numeral' ? (
            <Row title="The numeral counts">
              <Choice
                name="numeral"
                value={settings.numeral}
                onChange={(v) => set('numeral', v)}
                options={[
                  { id: 'exercises', label: 'Exercises' },
                  { id: 'minutes', label: 'Minutes' },
                ]}
              />
            </Row>
          ) : null}
          <Row title="Date" rule="Rule: one row, the date left and the week right (Date row).">
            <Choice
              name="date"
              value={settings.date}
              onChange={(v) => set('date', v)}
              options={[
                { id: 'ruler', label: 'Week ruler' },
                { id: 'row', label: 'Date row' },
              ]}
            />
          </Row>
          <Row title="Mid-workout" rule="Rule: no play on Today. See it on the Live state.">
            <Choice
              name="mid"
              value={settings.midWorkout}
              onChange={(v) => set('midWorkout', v)}
              options={[
                { id: 'poster', label: 'Poster only' },
                { id: 'route', label: "Play's route" },
                { id: 'clock', label: "Scoreboard's clock" },
                { id: 'routeClock', label: 'Route + clock' },
              ]}
            />
            <Chip label="Show Live" active={false} onPress={onShowLive} testID="tune-show-live" />
          </Row>
          <Row title="Below the button">
            <Choice
              name="below"
              value={settings.below}
              onChange={(v) => set('below', v)}
              options={[
                { id: 'nothing', label: 'Nothing' },
                { id: 'upNext', label: 'Up next' },
                { id: 'schedule', label: 'Next two days' },
              ]}
            />
          </Row>
          <Row title="Motion" rule="The entrance stays under 600ms. Slow motion is 0.25×.">
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              <Chip label={settings.entrance ? 'Entrance on' : 'Entrance off'} active={settings.entrance} onPress={() => set('entrance', !settings.entrance)} testID="tune-entrance" />
              <Chip label="Slow 0.25×" active={settings.slowMotion} onPress={() => set('slowMotion', !settings.slowMotion)} testID="tune-slow" />
              <Chip label="↻ Replay" active={false} onPress={onReplay} testID="tune-replay" />
            </View>
          </Row>
        </ScrollView>
      )}
    </View>
  )
}
