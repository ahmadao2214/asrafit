import React, { memo, useEffect, useId, useMemo, useRef, useState } from 'react'
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
  type LayoutChangeEvent,
} from 'react-native'
import Animated, {
  Easing,
  interpolateColor,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated'
import Svg, { Circle, ClipPath, Defs, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg'
import { useReducedMotion } from '../../hooks/useReducedMotion'
import {
  positionField,
  zoneAt,
  type PositionField,
  type PositionZone,
} from '../../lib/positionFields'
import {
  positionChoice,
  positionQuestion,
  type PositionChoice,
  type PositionQuestion,
} from '../../lib/positions'
import type { Pt } from '../../lib/sportBoards'
import { SportMark } from '../sport-icon/SportMark'
import {
  MAX_FONT_SCALE,
  MUTED_OPACITY,
  hexWithAlpha,
  markerInk,
  useFontScale,
  useSystemRoles,
} from '../system'
import { useRadioNavigation } from '../system/useRadioNavigation'

const AnimatedCircle = Animated.createAnimatedComponent(Circle)

const DISPLAY = 'BarlowCondensedBold'
const BODY = 'PlusJakartaSansMedium'
const BODY_STRONG = 'PlusJakartaSansSemiBold'

/** Above this text size the names outgrow their zones, so the field gives way to words. */
const FIELD_MAX_FONT_SCALE = 1.3
/** The same on a field narrower than a 360-wide phone gives it. */
const NARROW_FIELD = 320
const NARROW_MAX_FONT_SCALE = 1.15
const UNSURE_HEIGHT = 48
const FIELD_MIN_HEIGHT = 280
/** Under this height a field shows its short crop, so the names keep their room. */
const SHORT_FIELD = 400
/** Board units around the drawing for lines that run a little past it. */
const PAD_X = 9
const PAD_Y = 5
const FADE = 0.13

const FILL_MS = 420
const SETTLE_MS = 240
const HOP_MS = 520
const OUT = Easing.bezier(0.23, 1, 0.32, 1)
const SPREAD = Easing.bezier(0.45, 0, 0.25, 1)

export interface PositionPickerProps {
  sport: string
  /** An id in `lib/positions`, `null` for "Not sure yet", `undefined` before an answer. */
  value: string | null | undefined
  onChange: (value: string | null) => void
  width: number
  /** The room before the page scrolls, "Not sure yet" included. */
  height: number
  /** The surface behind it, which the names clear the field's lines with. The board's by default. */
  ground?: string
  testID?: string
}

/**
 * What the athlete plays, for the First Run and Profile. A sport with a field
 * shows it drawn, and a tap fills that part with the marker. The others, and
 * every sport at a large text size, show the names as words.
 */
export function PositionPicker({
  sport,
  value,
  onChange,
  width,
  height,
  ground,
  testID = 'position-picker',
}: PositionPickerProps) {
  const board = ground ?? String(useSystemRoles().boardSurface)
  const fontScale = Math.min(useFontScale(), MAX_FONT_SCALE.running)
  const room = height - UNSURE_HEIGHT
  const drawn = fontScale <= (width < NARROW_FIELD ? NARROW_MAX_FONT_SCALE : FIELD_MAX_FONT_SCALE)
  const field = useMemo(
    () => (drawn ? positionField(sport, room < SHORT_FIELD) : null),
    [drawn, sport, room]
  )
  const question = positionQuestion(sport)
  if (!question) return null
  const shared = { sport, question, value, onChange, width, room, board, testID }

  return (
    <View role="radiogroup" accessibilityLabel={question.title} testID={testID}>
      {field ? (
        <FieldChoices key={sport} {...shared} field={field} />
      ) : (
        <WordChoices {...shared} textScale={Math.max(1, fontScale)} />
      )}
      <Unsure
        label={question.unsure}
        selected={value === null}
        onPress={() => onChange(null)}
        testID={`${testID}-unsure`}
      />
    </View>
  )
}

interface ChoicesProps {
  sport: string
  question: PositionQuestion
  value: string | null | undefined
  onChange: (value: string) => void
  width: number
  room: number
  board: string
  testID: string
}

const said = ({ name, covers }: PositionChoice) =>
  covers ? `${name}. ${covers.replace(/\n/g, ' ')}` : name

function Unsure({
  label,
  selected,
  onPress,
  testID,
}: {
  label: string
  selected: boolean
  onPress: () => void
  testID: string
}) {
  const roles = useSystemRoles()
  const { rowRef, webProps } = useRadioNavigation(selected, onPress)
  return (
    <Pressable
      ref={rowRef as never}
      testID={testID}
      role="radio"
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ checked: selected }}
      aria-checked={selected}
      {...webProps}
      onPress={onPress}
      style={({ pressed }) => ({
        alignSelf: 'center',
        minHeight: UNSURE_HEIGHT,
        paddingHorizontal: 16,
        justifyContent: 'center',
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <Text
        maxFontSizeMultiplier={MAX_FONT_SCALE.running}
        style={{
          fontFamily: BODY_STRONG,
          fontSize: 16,
          color: String(selected ? roles.marker : hexWithAlpha(roles.words, MUTED_OPACITY)),
        }}
      >
        {label}
      </Text>
    </Pressable>
  )
}

// ─── The field ──────────────────────────────────────────────────────────────

/** Where the finger landed inside the pressed view. None for a key press or a screen reader. */
function pressPoint(event: GestureResponderEvent | undefined): Pt | null {
  const native = event?.nativeEvent as
    | {
        locationX?: number
        locationY?: number
        offsetX?: number
        offsetY?: number
        detail?: number
      }
    | undefined
  if (!native) return null
  // A web click is a mouse event, with no `detail` from a key press. Everything else is a touch.
  const clicked = Platform.OS === 'web' && !!native.detail
  const [x, y] = clicked ? [native.offsetX, native.offsetY] : [native.locationX, native.locationY]
  return Number.isFinite(x) && Number.isFinite(y) ? { x: x!, y: y! } : null
}

function FieldChoices({
  sport,
  question,
  value,
  onChange,
  width,
  room,
  board,
  field,
  testID,
}: ChoicesProps & { field: PositionField }) {
  const roles = useSystemRoles()
  const ink = String(markerInk(sport, roles.scheme))
  const [x, y, w, h] = field.crop
  const tall = Math.max(room, FIELD_MIN_HEIGHT)
  const k = Math.min(width / w, tall / h)
  const size = { width: w * k, height: h * k }
  const nameSize = Math.min(29, Math.max(20, (27 * tall) / 450)) * (field.smallNames ? 0.8 : 1)

  // The tap this answer came from. The marker spreads from there.
  const [tap, setTap] = useState<{ id: string; at: Pt } | null>(null)
  const [pressing, setPressing] = useState<string | null>(null)
  const picked = field.zones.find((zone) => zone.id === value)

  /** The zone under the finger. A key press or a screen reader has none, and means the control's own. */
  const hit = (origin: Pt, event?: GestureResponderEvent, own?: PositionZone) => {
    const point = pressPoint(event)
    if (!point) return own ? { id: own.id, at: { x: own.at[0], y: own.at[1] } } : null
    const at = { x: origin.x + point.x / k, y: origin.y + point.y / k }
    const id = zoneAt(field, at) ?? own?.id
    return id ? { id, at } : null
  }
  const touch = (origin: Pt, own?: PositionZone) => ({
    onPress: (event?: GestureResponderEvent) => {
      const next = hit(origin, event, own)
      if (!next || next.id === value) return
      setTap(next)
      onChange(next.id)
    },
    onPressIn: (event: GestureResponderEvent) => setPressing(hit(origin, event, own)?.id ?? null),
    onPressOut: () => setPressing(null),
  })

  return (
    <View style={{ height: tall, justifyContent: 'center', alignItems: 'center' }}>
      <View style={size} testID={`${testID}-field`}>
        <FieldDrawing
          field={field}
          k={k}
          words={String(roles.words)}
          marker={String(roles.marker)}
          board={board}
          picked={picked}
          pressing={field.zones.find((zone) => zone.id === pressing && zone !== picked)}
          from={tap && tap.id === value ? tap.at : null}
        />
        {/* Any spot on the field works, not only the controls over the names. */}
        <Pressable
          accessible={false}
          focusable={false}
          aria-hidden
          tabIndex={-1}
          {...touch({ x, y })}
          style={StyleSheet.absoluteFill}
        />
        {field.zones.map((zone) => {
          const { x0, y0, x1, y1 } = zone.control
          return (
            <ZonePress
              key={zone.id}
              testID={`${testID}-${zone.id}`}
              label={said(positionChoice(sport, zone.id)!)}
              selected={zone.id === value}
              {...touch({ x: x0, y: y0 }, zone)}
              style={{
                position: 'absolute',
                left: (x0 - x) * k,
                top: (y0 - y) * k,
                width: (x1 - x0) * k,
                height: (y1 - y0) * k,
              }}
            />
          )
        })}
        <FieldNames
          sport={sport}
          question={question}
          field={field}
          value={value}
          k={k}
          nameSize={nameSize}
          colors={{
            words: String(roles.words),
            muted: String(hexWithAlpha(roles.words, MUTED_OPACITY)),
            marker: String(roles.marker),
            board,
            ink,
          }}
        />
      </View>
    </View>
  )
}

function ZonePress({
  testID,
  label,
  selected,
  onPress,
  onPressIn,
  onPressOut,
  style,
}: {
  testID: string
  label: string
  selected: boolean
  onPress: (event?: GestureResponderEvent) => void
  onPressIn: (event: GestureResponderEvent) => void
  onPressOut: () => void
  style: React.ComponentProps<typeof View>['style']
}) {
  const { rowRef, webProps } = useRadioNavigation(selected, onPress)
  return (
    <Pressable
      ref={rowRef as never}
      testID={testID}
      role="radio"
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ checked: selected }}
      aria-checked={selected}
      {...webProps}
      onPress={onPress}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      style={style}
    />
  )
}

const FieldLines = memo(function FieldLines({
  field,
  color,
}: {
  field: PositionField
  color: string
}) {
  return (
    <G fill="none" stroke={color} strokeLinecap="round" strokeLinejoin="round">
      <G transform={field.turned ? 'rotate(180 170 250)' : undefined}>
        {field.lines.map((line) => (
          <Path
            key={line.id}
            d={line.d}
            opacity={line.opacity}
            strokeWidth={line.width}
            strokeDasharray={line.dash ? [...line.dash] : undefined}
          />
        ))}
      </G>
      {field.borders ? <Path d={field.borders} opacity={0.6} strokeDasharray={[5, 7]} /> : null}
    </G>
  )
})

function FieldDrawing({
  field,
  k,
  words,
  marker,
  board,
  picked,
  pressing,
  from,
}: {
  field: PositionField
  k: number
  words: string
  marker: string
  board: string
  picked?: PositionZone
  pressing?: PositionZone
  /** Where the marker spreads from. Null: the answer was already there. */
  from: Pt | null
}) {
  const [x, y, w, h] = field.crop
  // The drawing stops at an edge that fades, and runs a little over the others.
  const top = field.fade === 'top' ? 0 : PAD_Y
  const bottom = field.fade === 'bottom' ? 0 : PAD_Y
  const id = `field${useId().replace(/[^a-zA-Z0-9]/g, '')}`
  return (
    <Svg
      aria-hidden
      pointerEvents="none"
      style={{ position: 'absolute', left: -PAD_X * k, top: -top * k }}
      width={(w + PAD_X * 2) * k}
      height={(h + top + bottom) * k}
      viewBox={`${x - PAD_X} ${y - top} ${w + PAD_X * 2} ${h + top + bottom}`}
    >
      <Defs>
        {field.zones.map((zone) => (
          <ClipPath key={zone.id} id={`${id}-${zone.id}`}>
            <Path d={zone.d} />
          </ClipPath>
        ))}
        {field.zones.map((zone) =>
          zone.within ? (
            <ClipPath key={zone.id} id={`${id}-${zone.id}-within`}>
              <Path d={zone.within} />
            </ClipPath>
          ) : null
        )}
        <LinearGradient
          id={`${id}-fade`}
          x1="0"
          x2="0"
          y1={field.fade === 'bottom' ? '1' : '0'}
          y2={field.fade === 'bottom' ? '0' : '1'}
        >
          <Stop offset="0" stopColor={board} stopOpacity="1" />
          <Stop offset="1" stopColor={board} stopOpacity="0" />
        </LinearGradient>
      </Defs>
      {pressing ? (
        <ZoneFill clip={id} zone={pressing} board={board}>
          <Path d={pressing.d} fill={marker} opacity={0.18} />
        </ZoneFill>
      ) : null}
      {picked ? (
        <ZoneFill key={picked.id} clip={id} zone={picked} board={board}>
          <Spread zone={picked} color={marker} from={from} />
        </ZoneFill>
      ) : null}
      <FieldLines field={field} color={words} />
      {field.fade ? (
        <Rect
          x={x - PAD_X}
          y={field.fade === 'top' ? y : y + h * (1 - FADE)}
          width={w + PAD_X * 2}
          height={h * FADE}
          fill={`url(#${id}-fade)`}
        />
      ) : null}
    </Svg>
  )
}

/** Paint kept inside a zone. The zones cut out of it get the board back on top. */
function ZoneFill({
  clip,
  zone,
  board,
  children,
}: {
  clip: string
  zone: PositionZone
  board: string
  children: React.ReactNode
}) {
  const paint = <G clipPath={`url(#${clip}-${zone.id})`}>{children}</G>
  return (
    <>
      {zone.within ? <G clipPath={`url(#${clip}-${zone.id}-within)`}>{paint}</G> : paint}
      {zone.hole ? <Path d={zone.hole} fill={board} /> : null}
    </>
  )
}

function Spread({ zone, color, from }: { zone: PositionZone; color: string; from: Pt | null }) {
  const reduced = useReducedMotion()
  const { x0, y0, x1, y1 } = zone.bounds
  // One start for the life of this fill: a render on the way must not move it.
  const [center] = useState(from ?? { x: zone.at[0], y: zone.at[1] })
  const reach = Math.hypot(
    Math.max(center.x - x0, x1 - center.x) + PAD_X,
    Math.max(center.y - y0, y1 - center.y) + PAD_Y
  )
  const moves = from !== null && reduced === false
  const [starts] = useState(moves)
  const spread = useSharedValue(starts ? 0 : 1)
  useEffect(() => {
    spread.value = starts ? withTiming(1, { duration: FILL_MS, easing: SPREAD }) : 1
  }, [starts, spread])
  const animatedProps = useAnimatedProps(() => ({ r: reach * spread.value }))
  return (
    <AnimatedCircle
      cx={center.x}
      cy={center.y}
      r={starts ? 0 : reach}
      fill={color}
      animatedProps={animatedProps}
    />
  )
}

interface FieldColors {
  words: string
  muted: string
  marker: string
  board: string
  ink: string
}

const MARK_GAP = 3
const COVERS_SIZE = 13
const COVERS_LINE = 17

/** The names over the field, and the sport's mark that hops to the picked one. */
function FieldNames({
  sport,
  question,
  field,
  value,
  k,
  nameSize,
  colors,
}: {
  sport: string
  question: PositionQuestion
  field: PositionField
  value: string | null | undefined
  k: number
  nameSize: number
  colors: FieldColors
}) {
  const [x, y] = field.crop
  const scale = Math.max(1, useFontScale())
  const [widths, setWidths] = useState<Record<string, number>>({})
  const mark = Math.round(nameSize * 0.86)

  const names = question.choices.map((choice) => {
    const zone = field.zones.find(({ id }) => id === choice.id)!
    const size = zone.stack ? nameSize * 0.88 : nameSize
    const row = Math.ceil(size * 1.08) + 4
    const lines = choice.covers?.split('\n').length ?? 0
    const line = COVERS_LINE * scale
    const covers = lines * line
    // Picked, the name makes room for the mark beside or over it, and for the words under it.
    const shift = zone.stack
      ? { x: 0, y: (mark + 2) / 2 }
      : { x: (mark + MARK_GAP) / 2, y: -covers / 2 }
    const at = { x: (zone.at[0] - x) * k, y: (zone.at[1] - y) * k }
    const width = widths[choice.id]
    const markAt = zone.stack
      ? { x: at.x, y: at.y - row / 2 - 1 }
      : { x: at.x - ((width ?? 0) + MARK_GAP) / 2, y: at.y + shift.y }
    return { choice, size, row, line, shift, at, width, markAt }
  })
  const picked = names.find(({ choice }) => choice.id === value)

  return (
    <View
      pointerEvents="none"
      aria-hidden
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={[StyleSheet.absoluteFill, { zIndex: 3 }]}
    >
      {names.map((name) => (
        <FieldName
          key={name.choice.id}
          {...name}
          mark={mark}
          textScale={scale}
          selected={name === picked}
          color={picked && name !== picked ? colors.muted : colors.words}
          colors={colors}
          onWidth={(width) =>
            setWidths((was) =>
              was[name.choice.id] === width ? was : { ...was, [name.choice.id]: width }
            )
          }
        />
      ))}
      <HoppingMark
        sport={sport}
        size={mark}
        answered={!!picked}
        at={picked?.width ? picked.markAt : null}
        colors={colors}
      />
    </View>
  )
}

/** Wider than any name with its words, so each stays centred on its zone. */
const NAME_ROOM = 320

function FieldName({
  choice,
  size,
  row,
  line,
  shift,
  at,
  width,
  mark,
  textScale,
  selected,
  color,
  colors,
  onWidth,
}: {
  choice: PositionChoice
  size: number
  row: number
  line: number
  shift: Pt
  at: Pt
  width: number | undefined
  mark: number
  textScale: number
  selected: boolean
  color: string
  colors: FieldColors
  onWidth: (width: number) => void
}) {
  const reduced = useReducedMotion()
  const on = useSharedValue(selected ? 1 : 0)
  const under = useSharedValue(selected ? 1 : 0)
  const was = useRef(selected)
  useEffect(() => {
    if (was.current === selected) return
    was.current = selected
    const to = selected ? 1 : 0
    const moves = reduced === false
    on.value = moves ? withTiming(to, { duration: SETTLE_MS, easing: OUT }) : to
    under.value =
      moves && selected ? withDelay(160, withTiming(1, { duration: 200, easing: OUT })) : to
  }, [selected, reduced, on, under])

  const place = useAnimatedStyle(() => ({
    transform: [{ translateX: shift.x * on.value }, { translateY: shift.y * on.value }],
  }))
  const chip = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(on.value, [0, 1], [colors.board, colors.marker]),
  }))
  const word = useAnimatedStyle(() => ({
    color: interpolateColor(on.value, [0, 1], [color, colors.ink]),
  }))
  const words = useAnimatedStyle(() => ({ opacity: under.value }))
  const beside = shift.x > 0

  return (
    <View
      style={{
        position: 'absolute',
        left: at.x - NAME_ROOM / 2,
        top: at.y - row / 2,
        width: NAME_ROOM,
        alignItems: 'center',
      }}
    >
      <Animated.View style={place}>
        {/* Clears the field's lines from under the mark. */}
        {selected && beside && width ? (
          <View
            style={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              left: -(mark + MARK_GAP),
              width: mark + MARK_GAP + 8,
              backgroundColor: colors.marker,
            }}
          />
        ) : null}
        <Animated.View
          onLayout={(event: LayoutChangeEvent) =>
            onWidth(Math.round(event.nativeEvent.layout.width))
          }
          style={[
            { height: row, paddingHorizontal: beside ? 8 : 2, justifyContent: 'center' },
            chip,
          ]}
        >
          <Animated.Text
            allowFontScaling={false}
            numberOfLines={1}
            style={[
              {
                fontFamily: DISPLAY,
                fontSize: size,
                lineHeight: Math.ceil(size * 1.08),
              },
              word,
            ]}
          >
            {choice.name}
          </Animated.Text>
        </Animated.View>
      </Animated.View>
      {selected && choice.covers ? (
        <Animated.View
          style={[
            {
              position: 'absolute',
              top: row + shift.y,
              paddingHorizontal: 6,
              backgroundColor: colors.marker,
            },
            words,
          ]}
        >
          <Text
            allowFontScaling={false}
            style={{
              fontFamily: BODY,
              fontSize: COVERS_SIZE * textScale,
              lineHeight: line,
              textAlign: 'center',
              color: colors.ink,
            }}
          >
            {choice.covers}
          </Text>
        </Animated.View>
      ) : null}
    </View>
  )
}

/**
 * The sport's mark in the picked name. It hops over from the last one, and
 * drops in for a first answer. An answer that was already there just has it.
 */
function HoppingMark({
  sport,
  size,
  answered,
  at,
  colors,
}: {
  sport: string
  size: number
  /** Whether a name is picked. */
  answered: boolean
  at: Pt | null
  colors: FieldColors
}) {
  const reduced = useReducedMotion()
  const hop = useSharedValue(1)
  const start = useSharedValue<Pt>(at ?? { x: 0, y: 0 })
  const end = useSharedValue<Pt>(at ?? { x: 0, y: 0 })
  const drop = useSharedValue(0)
  const placed = useSharedValue(0)
  const last = useRef<Pt | null>(null)
  // Its place comes a layout after the answer it opened with, and is no news.
  const still = useRef(answered)
  const [x, y] = [at?.x, at?.y]
  useEffect(() => {
    const was = last.current
    last.current = x === undefined || y === undefined ? null : { x, y }
    if (!last.current) return
    const first = still.current
    still.current = false
    placed.value = 1
    const to = last.current
    end.value = to
    start.value = was ?? { x: to.x, y: to.y - size }
    drop.value = was ? 0 : 1
    if (reduced !== false || first) {
      hop.value = 1
      return
    }
    hop.value = 0
    hop.value = withTiming(1, {
      duration: was ? HOP_MS : SETTLE_MS,
      easing: Easing.inOut(Easing.quad),
    })
  }, [x, y, size, reduced, hop, start, end, drop, placed])

  const flight = useAnimatedStyle(() => {
    const t = hop.value
    const lift = drop.value ? 0 : 26 * 4 * t * (1 - t)
    const turn = drop.value ? 0 : (end.value.x >= start.value.x ? 360 : -360) * t
    return {
      opacity: placed.value * (drop.value ? t : 1),
      transform: [
        { translateX: start.value.x + (end.value.x - start.value.x) * t - size / 2 },
        { translateY: start.value.y + (end.value.y - start.value.y) * t - size / 2 - lift },
        { rotate: `${turn}deg` },
      ],
    }
  })
  const landed = useAnimatedStyle(() => ({ opacity: hop.value > 0.8 || drop.value ? 1 : 0 }))
  const flying = useAnimatedStyle(() => ({ opacity: hop.value > 0.8 || drop.value ? 0 : 1 }))
  if (!at) return null
  return (
    <Animated.View
      testID="position-mark"
      style={[{ position: 'absolute', left: 0, top: 0, width: size, height: size }, flight]}
    >
      <Animated.View style={[StyleSheet.absoluteFill, flying]}>
        <SportMark sport={sport} size={size} color={colors.words} ground={colors.board} />
      </Animated.View>
      {/* The marker behind it clears the field's lines from under the mark. */}
      <Animated.View
        style={[
          {
            margin: -3,
            padding: 3,
            width: size + 6,
            height: size + 6,
            borderRadius: size / 2 + 3,
            backgroundColor: colors.marker,
          },
          landed,
        ]}
      >
        <SportMark sport={sport} size={size} color={colors.ink} ground={colors.marker} />
      </Animated.View>
    </Animated.View>
  )
}

// ─── The words ──────────────────────────────────────────────────────────────

/** Barlow Condensed Bold capitals run about this wide for their size. */
const CAPITAL = 0.5
const WORD_LINE = 0.94
const WORD_GAP = 12

function WordChoices({
  sport,
  question,
  value,
  onChange,
  width,
  room,
  board,
  textScale,
  testID,
}: ChoicesProps & { textScale: number }) {
  const { choices } = question
  const rows = choices.map(({ name }) => name.toUpperCase().replace(' ', '\n').split('\n'))
  const longest = Math.max(...rows.flat().map((line) => line.length))
  const lines = rows.flat().length
  const coversLine = Math.round(19 * textScale)
  const covered = choices.filter(({ covers }) => covers).length * (coversLine + 4)
  const wide = width / (longest * CAPITAL + 0.8)
  const tall = (room - covered - choices.length * WORD_GAP) / (lines * WORD_LINE)
  const size = Math.floor(Math.min(84, wide, Math.max(40, tall)))
  return (
    <View style={{ minHeight: room, justifyContent: 'space-evenly' }}>
      {choices.map((choice, i) => (
        <WordChoice
          key={choice.id}
          testID={`${testID}-${choice.id}`}
          sport={sport}
          choice={choice}
          lines={rows[i]}
          size={size}
          board={board}
          textScale={textScale}
          selected={choice.id === value}
          dimmed={typeof value === 'string' && choice.id !== value}
          onPress={() => {
            if (choice.id !== value) onChange(choice.id)
          }}
        />
      ))}
    </View>
  )
}

function WordChoice({
  sport,
  choice,
  lines,
  size,
  board,
  textScale,
  selected,
  dimmed,
  onPress,
  testID,
}: {
  sport: string
  choice: PositionChoice
  lines: string[]
  size: number
  board: string
  textScale: number
  selected: boolean
  dimmed: boolean
  onPress: () => void
  testID: string
}) {
  const roles = useSystemRoles()
  const reduced = useReducedMotion()
  const { rowRef, webProps } = useRadioNavigation(selected, onPress)
  const pop = useSharedValue(selected ? 1 : 0)
  const was = useRef(selected)
  useEffect(() => {
    if (was.current === selected) return
    was.current = selected
    const to = selected ? 1 : 0
    pop.value =
      reduced === false && selected ? withTiming(1, { duration: SETTLE_MS, easing: OUT }) : to
  }, [selected, reduced, pop])
  const arriving = useAnimatedStyle(() => ({
    opacity: pop.value,
    transform: [{ translateX: -12 * (1 - pop.value) }, { rotate: `${-90 * (1 - pop.value)}deg` }],
  }))
  const muted = hexWithAlpha(roles.words, MUTED_OPACITY)
  const color = String(selected ? roles.marker : dimmed ? muted : roles.words)
  const mark = Math.round(size * 0.6)
  return (
    <Pressable
      ref={rowRef as never}
      testID={testID}
      role="radio"
      accessibilityRole="radio"
      accessibilityLabel={said(choice)}
      accessibilityState={{ checked: selected }}
      aria-checked={selected}
      {...webProps}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 48,
        paddingVertical: WORD_GAP / 2,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      {lines.map((line, i) => (
        <View key={line} style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text
            allowFontScaling={false}
            numberOfLines={1}
            style={{
              fontFamily: DISPLAY,
              fontSize: size,
              lineHeight: Math.round(size * WORD_LINE),
              color,
            }}
          >
            {line}
          </Text>
          {i === lines.length - 1 ? (
            <Animated.View style={[{ marginLeft: Math.round(size * 0.14) }, arriving]}>
              <SportMark sport={sport} size={mark} color={String(roles.marker)} ground={board} />
            </Animated.View>
          ) : null}
        </View>
      ))}
      {choice.covers ? (
        // Its room is kept, so an answer never moves the words around it.
        <Text
          allowFontScaling={false}
          style={{
            fontFamily: BODY,
            fontSize: 14 * textScale,
            lineHeight: Math.round(19 * textScale),
            marginTop: 4,
            color: String(muted),
            opacity: selected ? 1 : 0,
          }}
        >
          {choice.covers.replace(/\n/g, ' ')}
        </Text>
      ) : null}
    </Pressable>
  )
}
