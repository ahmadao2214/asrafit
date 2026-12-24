import React, { memo, useEffect, useId, useMemo, useRef, useState } from 'react'
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
  type LayoutChangeEvent,
  type LayoutRectangle,
  type TextStyle,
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
  bigWords,
  positionChoice,
  positionQuestion,
  type PositionChoice,
  type PositionQuestion,
  type PositionSport,
} from '../../lib/positions'
import {
  FILL_DONE,
  FILL_MS,
  PAD_X,
  PAD_Y,
  SPREAD,
  fillReach,
  fillTimes,
  type FillTimes,
} from '../../lib/markerFill'
import { positionMoves } from '../../lib/positionMoves'
import { STRIKE, nowhere, ropeLift, type NamePose } from '../../lib/positionPoses'
import type { Pt } from '../../lib/sportBoards'
import { span } from '../../lib/motionCurves'
import {
  MAX_FONT_SCALE,
  MUTED_OPACITY,
  hexWithAlpha,
  markerInk,
  pressPoint,
  useByTouch,
  useFontScale,
  useSystemRoles,
} from '../system'
import { useRadioNavigation } from '../system/useRadioNavigation'
import {
  BallShadow,
  FieldTraveller,
  HitLines,
  LaneRope,
  PuckTrail,
  SwungTool,
  WordTraveller,
  type TravelColors,
} from './Travelling'
import { leftOver, settlingName, useTrip, type NameStop, type TripState } from './useTrip'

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
const FADE = 0.13

const SETTLE_MS = 240
const OUT = Easing.bezier(0.23, 1, 0.32, 1)
const FILL_EASING = Easing.bezier(...SPREAD)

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
  const shared = {
    sport: sport as PositionSport,
    question,
    value,
    onChange,
    width,
    room,
    board,
    testID,
  }

  return (
    <View role="radiogroup" accessibilityLabel={question.title} testID={testID}>
      {field ? (
        <FieldChoices key={sport} {...shared} field={field} />
      ) : (
        <WordChoices key={sport} {...shared} textScale={Math.max(1, fontScale)} />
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
  sport: PositionSport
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

/** The pick a press made, and whether it may move on its way: a key's or a screen reader's may not. */
interface Tap {
  id: string
  moves: boolean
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
  const byTouch = useByTouch()
  const [tap, setTap] = useState<(Tap & { at: Pt }) | null>(null)
  const moves = !!tap && tap.id === value && tap.moves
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
      setTap({ ...next, moves: byTouch(event) })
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
          from={moves ? tap.at : null}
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
          from={moves ? tap.at : null}
          size={size}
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
  // One start for the life of this fill: a render on the way must not move it.
  const [center] = useState(from ?? { x: zone.at[0], y: zone.at[1] })
  const reach = fillReach(zone.bounds, center)
  const moves = from !== null && reduced === false
  const [starts] = useState(moves)
  const spread = useSharedValue(starts ? 0 : 1)
  useEffect(() => {
    spread.value =
      starts && !reduced ? withTiming(1, { duration: FILL_MS, easing: FILL_EASING }) : 1
  }, [starts, reduced, spread])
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

interface FieldColors extends TravelColors {
  muted: string
}

const MARK_GAP = 3
const COVERS_SIZE = 13
const COVERS_LINE = 17

/** The choice farthest up or down from this one: a first pick's ball has to come from somewhere. */
function farthest<T extends { at: Pt }>(all: readonly T[], from: T): T | undefined {
  return all
    .filter((other) => other !== from)
    .reduce<T | undefined>(
      (far, other) =>
        !far || Math.abs(other.at.y - from.at.y) > Math.abs(far.at.y - from.at.y) ? other : far,
      undefined
    )
}

/** The names over the field, and the sport's ball that travels to the picked one. */
function FieldNames({
  sport,
  question,
  field,
  value,
  from,
  size,
  k,
  nameSize,
  colors,
}: {
  sport: PositionSport
  question: PositionQuestion
  field: PositionField
  value: string | null | undefined
  /** The tap that picked it, on the board. Without one the ball is just there. */
  from: Pt | null
  /** The field on the screen. */
  size: { width: number; height: number }
  k: number
  nameSize: number
  colors: FieldColors
}) {
  const [x, y] = field.crop
  const moves = from !== null
  const scale = Math.max(1, useFontScale())
  const [widths, setWidths] = useState<Record<string, number>>({})
  const mark = Math.round(nameSize * 0.86)

  const names = question.choices.map((choice) => {
    const zone = field.zones.find(({ id }) => id === choice.id)!
    const type = zone.stack ? nameSize * 0.88 : nameSize
    const row = Math.ceil(type * 1.08) + 4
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
    const fill =
      from && choice.id === value
        ? fillTimes(zone.bounds, from, {
            x: zone.at[0] + shift.x / k,
            y: zone.at[1] + shift.y / k,
            width: (width ?? 0) / k,
            height: row / k,
          })
        : null
    return { choice, size: type, row, line, shift, at, width, markAt, fill }
  })
  const picked = names.find(({ choice }) => choice.id === value)
  const far = picked && farthest(names, picked)

  // The name the ball leaves keeps its place open until the bat or the stick gets there.
  const [seen, setSeen] = useState({ value, from: null as string | null })
  if (seen.value !== value) {
    setSeen({ value, from: picked ? (seen.value ?? far?.choice.id ?? null) : null })
  }
  const move = value ? positionMoves(sport)[value] : undefined
  const hold = moves && move?.tool ? STRIKE * move.ms : 0

  const stop: NameStop | null = picked?.width
    ? {
        id: picked.choice.id,
        mark: picked.markAt,
        name: { ...nowhere.name, ...picked.at, type: picked.size },
      }
    : null
  const trip = useTrip({
    sport,
    stop,
    origin: far?.markAt ?? null,
    moves,
    size: mark,
    onField: true,
  })
  const tool = Object.values(trip.moves).find((one) => one.tool)?.tool
  const trails = Object.values(trip.moves).some((one) => one.trail)

  return (
    <View
      pointerEvents="none"
      aria-hidden
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={[StyleSheet.absoluteFill, { zIndex: 3 }]}
    >
      {trails ? <PuckTrail trip={trip} {...size} color={colors.words} /> : null}
      {names.map((name) => (
        <FieldName
          key={name.choice.id}
          {...name}
          mark={mark}
          textScale={scale}
          selected={name === picked}
          hold={name.choice.id === seen.from ? hold : 0}
          slides={moves || !picked}
          color={picked && name !== picked ? colors.muted : colors.words}
          colors={colors}
          onWidth={(width) =>
            setWidths((was) =>
              was[name.choice.id] === width ? was : { ...was, [name.choice.id]: width }
            )
          }
        />
      ))}
      {stop ? (
        <>
          <BallShadow trip={trip} size={mark} color={colors.words} />
          <FieldTraveller sport={sport} trip={trip} size={mark} colors={colors} />
          {tool ? <SwungTool tool={tool} trip={trip} size={mark} colors={colors} /> : null}
          <HitLines trip={trip} size={mark} color={colors.words} />
        </>
      ) : null}
    </View>
  )
}

/** For a pick with no marker on its way: everything is there from the start. */
const AT_ONCE: FillTimes = { clear: [0, 1], ink: [0, 1], patch: [0, 1], covers: [0, 1] }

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
  fill,
  hold,
  slides,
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
  /** When the marker comes past it, on a pick that moves. */
  fill: FillTimes | null
  /** The ball is still here for this long, waiting to be hit. */
  hold: number
  /** Whether it slides over for the ball. For a ball that is just there, it already has. */
  slides: boolean
  color: string
  colors: FieldColors
  onWidth: (width: number) => void
}) {
  const reduced = useReducedMotion()
  /** Ms since the marker set off for it. */
  const since = useSharedValue(selected ? FILL_DONE : 0)
  const gap = useSharedValue(selected ? 1 : 0)
  const was = useRef(selected)
  useEffect(() => {
    if (was.current === selected) return
    was.current = selected
    // The marker leaves a zone at once, so the name's patch and its dark ink do too.
    since.value = 0
    if (!selected) return
    since.value =
      reduced === false && slides
        ? withTiming(FILL_DONE, { duration: FILL_DONE, easing: Easing.linear })
        : FILL_DONE
  }, [selected, slides, reduced, since])
  useEffect(() => {
    if (reduced && selected) since.value = FILL_DONE
  }, [reduced, selected, since])
  // The mark's place beside the name: open while it is picked, and until the ball has gone.
  useEffect(() => {
    if (reduced !== false || !slides) {
      gap.value = selected ? 1 : 0
      return
    }
    if (hold && !selected) gap.value = 1
    const settle = withTiming(selected ? 1 : 0, { duration: SETTLE_MS, easing: OUT })
    gap.value = hold && !selected ? withDelay(hold, settle) : settle
  }, [selected, hold, slides, reduced, gap])

  const place = useAnimatedStyle(() => ({
    transform: [{ translateX: shift.x * gap.value }, { translateY: shift.y * gap.value }],
  }))
  // It clears the field's lines from behind the name. It steps aside as the marker comes
  // past, and is back in the marker's color once that is under it.
  const { clear, ink, patch, covers } = fill ?? AT_ONCE
  const chip = useAnimatedStyle(() => {
    const now = since.value
    const filled = now >= patch[0] && now > 0
    return {
      opacity: filled ? span(now, ...patch) : 1 - span(now, ...clear),
      backgroundColor: filled ? colors.marker : colors.board,
    }
  })
  const word = useAnimatedStyle(() => ({
    color: interpolateColor(span(since.value, ...ink), [0, 1], [color, colors.ink]),
  }))
  const words = useAnimatedStyle(() => ({ opacity: span(since.value, ...covers) }))
  const behindMark = useAnimatedStyle(() => ({ opacity: span(since.value, ...patch) }))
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
          <Animated.View
            style={[
              {
                position: 'absolute',
                top: 0,
                bottom: 0,
                left: -(mark + MARK_GAP),
                width: mark + MARK_GAP + 8,
                backgroundColor: colors.marker,
              },
              behindMark,
            ]}
          />
        ) : null}
        <Animated.View
          onLayout={(event: LayoutChangeEvent) =>
            onWidth(Math.round(event.nativeEvent.layout.width))
          }
          style={{ height: row, paddingHorizontal: beside ? 8 : 2, justifyContent: 'center' }}
        >
          <Animated.View style={[StyleSheet.absoluteFill, chip]} />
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

// ─── The words ──────────────────────────────────────────────────────────────

/** Barlow Condensed Bold capitals run about this wide for their size. */
const CAPITAL = 0.5
const WORD_LINE = 0.94
const WORD_GAP = 12
/** The icon beside a word, and the glove, which is drawn small on its grid. */
const WORD_MARK = 52
const GLOVE_MARK = 58
/** The room between a word and its icon, for the word's size. */
const MARK_ROOM = 0.14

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
  const rows = choices.map(({ name }) => bigWords(name))
  const longest = Math.max(...rows.flat().map((line) => line.length))
  const lines = rows.flat().length
  const coversLine = Math.round(19 * textScale)
  const covered = choices.filter(({ covers }) => covers).length * (coversLine + 4)
  const mark = sport === 'martial-arts' ? GLOVE_MARK : WORD_MARK
  const wide = (width - mark) / (longest * CAPITAL + MARK_ROOM)
  const tall = (room - covered - choices.length * WORD_GAP) / (lines * WORD_LINE)
  const size = Math.floor(Math.min(84, wide, Math.max(40, tall)))
  const roles = useSystemRoles()
  const byTouch = useByTouch()
  const [tap, setTap] = useState<Tap | null>(null)
  const markGap = Math.round(size * MARK_ROOM)

  // Each name's box, and its last line's, which the mark sits after.
  const [boxes, setBoxes] = useState<Record<string, WordBox>>({})
  const stops = choices.flatMap(({ id }): (NameStop & { at: Pt })[] => {
    const { row, box, last } = boxes[id] ?? {}
    if (!row || !box || !last) return []
    const [left, top] = [row.x + box.x, row.y + box.y]
    const name = {
      left,
      x: left + box.width / 2,
      y: top + box.height / 2,
      width: box.width,
      height: box.height,
      type: size,
    }
    return [
      {
        id,
        name,
        at: name,
        mark: { x: left + last.width + markGap + mark / 2, y: top + last.y + last.height / 2 },
        // A bar that carries the name reaches this far past it, and the page's edge is near.
        aside: sport === 'weightlifting' ? Math.max(0, mark * 0.4 + BAR_ROOM - left) : 0,
      },
    ]
  })
  const picked = stops.find(({ id }) => id === value)
  const trip = useTrip({
    sport,
    stop: picked ?? null,
    origin: (picked && farthest(stops, picked)?.mark) ?? null,
    moves: !!tap && tap.id === value && tap.moves,
    size: mark,
    onField: false,
  })
  const every = Object.values(trip.moves)
  const tool = every.find((one) => one.tool)?.tool
  const colors: TravelColors = {
    words: String(roles.words),
    marker: String(roles.marker),
    board,
    ink: board,
  }

  return (
    <View style={{ minHeight: room, justifyContent: 'space-evenly' }}>
      {choices.map((choice, i) => (
        <WordChoice
          key={choice.id}
          testID={`${testID}-${choice.id}`}
          choice={choice}
          lines={rows[i]}
          size={size}
          textScale={textScale}
          selected={choice.id === value}
          dimmed={typeof value === 'string' && choice.id !== value}
          trip={trip}
          byLetter={every.some((one) => one.letter || one.rope)}
          onPart={(part, layout) =>
            setBoxes((was) =>
              sameBox(was[choice.id]?.[part], layout)
                ? was
                : { ...was, [choice.id]: { ...was[choice.id], [part]: layout } }
            )
          }
          onPress={(event) => {
            if (choice.id === value) return
            setTap({ id: choice.id, moves: byTouch(event) })
            onChange(choice.id)
          }}
        />
      ))}
      {picked ? (
        <View
          pointerEvents="none"
          aria-hidden
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
          style={StyleSheet.absoluteFill}
        >
          <WordTraveller sport={sport} trip={trip} size={mark} colors={colors} />
          {every.some((one) => one.rope) ? (
            <LaneRope trip={trip} width={width} size={mark} type={size} colors={colors} />
          ) : null}
          {tool ? <SwungTool tool={tool} trip={trip} size={mark} colors={colors} /> : null}
          <HitLines trip={trip} size={mark} color={colors.words} />
        </View>
      ) : null}
    </View>
  )
}

interface WordBox {
  /** The control, in the list. */
  row?: LayoutRectangle
  /** The name's lines, in the control. */
  box?: LayoutRectangle
  /** Its last line, in the name. */
  last?: LayoutRectangle
}
const sameBox = (a: LayoutRectangle | undefined, b: LayoutRectangle) =>
  !!a && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height
/** Beside a plate, so it clears the edge of the screen. */
const BAR_ROOM = 8
/** Where a squatting name keeps its feet, down from its middle. */
const FOOT = 0.36

function WordChoice({
  choice,
  lines,
  size,
  textScale,
  selected,
  dimmed,
  trip,
  byLetter,
  onPart,
  onPress,
  testID,
}: {
  choice: PositionChoice
  lines: string[]
  size: number
  textScale: number
  selected: boolean
  dimmed: boolean
  trip: TripState
  /** Its letters move one by one, so each is drawn alone. */
  byLetter: boolean
  onPart: (part: keyof WordBox, layout: LayoutRectangle) => void
  onPress: (event?: GestureResponderEvent) => void
  testID: string
}) {
  const roles = useSystemRoles()
  const { rowRef, webProps } = useRadioNavigation(selected, onPress)
  const { id } = choice
  const { flight, clock, moves } = trip
  const word = useAnimatedStyle(() => {
    const now = flight.value
    const t = clock.value
    let pose: NamePose = {}
    if (now.id === id && t < 1) pose = moves[id]?.word?.(t, now.trip) ?? {}
    else if (now.left?.id === id) {
      pose = settlingName(moves[id]?.word?.(now.left.t, now.left.trip) ?? {}, leftOver(t, now.ms))
    }
    const foot = pose.low ? now.trip.name.height * FOOT : 0
    return {
      transform: [
        { translateX: pose.x ?? 0 },
        { translateY: (pose.y ?? 0) + foot },
        { rotate: `${pose.turn ?? 0}deg` },
        { scaleX: pose.scaleX ?? 1 },
        { scaleY: pose.scaleY ?? 1 },
        { translateY: -foot },
      ],
    }
  })
  // The rope runs where these words sit, so they come in as it goes. They ask the flight
  // whether this name is picked: `selected` is a frame behind it when a move is cut short.
  const covers = useAnimatedStyle(() => {
    if (flight.value.id !== id) return { opacity: 0 }
    return { opacity: moves[id]?.rope ? span(clock.value, 0.86, 1) : 1 }
  })
  const muted = hexWithAlpha(roles.words, MUTED_OPACITY)
  const color = String(selected ? roles.marker : dimmed ? muted : roles.words)
  const type = {
    fontFamily: DISPLAY,
    fontSize: size,
    lineHeight: Math.round(size * WORD_LINE),
    color,
  }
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
      onLayout={(event: LayoutChangeEvent) => onPart('row', event.nativeEvent.layout)}
      style={({ pressed }) => ({
        minHeight: 48,
        paddingVertical: WORD_GAP / 2,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <Animated.View
        onLayout={(event: LayoutChangeEvent) => onPart('box', event.nativeEvent.layout)}
        style={[{ alignSelf: 'flex-start', alignItems: 'flex-start' }, word]}
      >
        {lines.map((line, i) => (
          <View
            key={line}
            style={{ flexDirection: 'row' }}
            onLayout={
              i === lines.length - 1
                ? (event: LayoutChangeEvent) => onPart('last', event.nativeEvent.layout)
                : undefined
            }
          >
            {byLetter ? (
              [...line].map((letter, at) => (
                <Letter key={at} id={id} place={(at + 0.5) / line.length} trip={trip} style={type}>
                  {letter}
                </Letter>
              ))
            ) : (
              <Text allowFontScaling={false} numberOfLines={1} style={type}>
                {line}
              </Text>
            )}
          </View>
        ))}
      </Animated.View>
      {choice.covers ? (
        // Its room is kept, so an answer never moves the words around it.
        <Animated.View style={covers}>
          <Text
            allowFontScaling={false}
            style={{
              fontFamily: BODY,
              fontSize: 14 * textScale,
              lineHeight: Math.round(19 * textScale),
              marginTop: 4,
              color: String(muted),
            }}
          >
            {choice.covers.replace(/\n/g, ' ')}
          </Text>
        </Animated.View>
      ) : null}
    </Pressable>
  )
}

/** One letter of a name, riding the rope or giving under the pom-poms. */
function Letter({
  id,
  place,
  trip: { flight, clock, moves },
  style,
  children,
}: {
  id: string
  /** Its middle, as a share of the way along the name. */
  place: number
  trip: TripState
  style: TextStyle
  children: string
}) {
  const middle = useSharedValue(0)
  const ride = useAnimatedStyle(() => {
    const now = flight.value
    const cut = now.id !== id && now.left?.id === id ? now.left : null
    const t = cut ? cut.t : clock.value
    const move = moves[id]
    if (!move || t >= 1 || (now.id !== id && !cut)) return { transform: [{ translateY: 0 }] }
    const trip = cut ? cut.trip : now.trip
    const y = move.rope
      ? ropeLift(move.rope(t), trip, trip.name.left + middle.value)
      : (move.letter?.(t, place) ?? 0)
    return { transform: [{ translateY: cut ? y * leftOver(clock.value, now.ms) : y }] }
  })
  return (
    <Animated.Text
      allowFontScaling={false}
      onLayout={(event: LayoutChangeEvent) => {
        const { x, width } = event.nativeEvent.layout
        middle.value = x + width / 2
      }}
      style={[style, ride]}
    >
      {children}
    </Animated.Text>
  )
}
