import React, { memo, useEffect, useMemo, useState } from 'react'
import {
  Platform,
  Pressable,
  ScrollView,
  View as RNView,
  type StyleProp,
  type ViewStyle,
} from 'react-native'
import Svg, { Circle, G, Path, Rect, Text as SvgText } from 'react-native-svg'
import Animated, {
  Easing,
  useAnimatedProps,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated'
import type { Meta, StoryObj } from '@storybook/react-native-web-vite'
import { Text, View, XStack, YStack } from 'tamagui'
import { expect, userEvent, within } from 'storybook/test'
import { SportBoard } from '../../components/board/SportBoard'
import { useReducedMotion } from '../../hooks/useReducedMotion'
import { SPORT_BOARDS } from '../../lib/drawingSlots'
import { MOTION } from '../../lib/motion'
import {
  BOARD_VIEWBOX,
  LABEL_SIZE,
  athletePointAt,
  boardSpecFor,
  buildBoard,
  progressAt,
  type BoardGeometry,
  type BoardVariant,
  type LabelNode,
  type Paint,
  type SportBoardSpec,
  type StrokeNode,
} from '../../lib/sportBoards'
import { sportTheme, type Scheme, type SportSlug } from '../../lib/sportTokens'
import { SPORT_NAMES } from './frame/sports'
import { useFrame, type FrameColor } from './frame/StoryFrame'

const AnimatedPath = Animated.createAnimatedComponent(Path)
const AnimatedCircle = Animated.createAnimatedComponent(Circle)
const AnimatedG = Animated.createAnimatedComponent(G)

const STILL_VARIANTS: ReadonlySet<BoardVariant> = new Set(['program', 'paywallStill'])

const SHOOTOUT_VARIANTS = [
  'program',
  'reveal',
  'paywallStill',
  'finishStrip',
  'nextLeg',
] as const satisfies readonly BoardVariant[]

type ShootoutVariant = (typeof SHOOTOUT_VARIANTS)[number]

const VARIANT_LABELS: Record<ShootoutVariant, { title: string; animated: boolean }> = {
  program: { title: 'Program', animated: false },
  reveal: { title: 'Reveal', animated: true },
  paywallStill: { title: 'Paywall Still', animated: false },
  finishStrip: { title: 'Finish Strip', animated: true },
  nextLeg: { title: 'Next Leg', animated: true },
}

const REDESIGNED_SEVEN: readonly SportSlug[] = [
  'weightlifting',
  'diving',
  'wrestling',
  'martial-arts',
  'gymnastics',
  'cheerleading',
  'general-fitness',
]

// ---------- General Fitness Option B prototype (local to this story file)
// Side-view orthographic elevation of a 3-zone strength & conditioning climb:
// Floor slab (Build) → Plyo Box / Mid Rig Bar (Train) → Overhead Peak Bar (Sharpen).
// Obeys the exact same WanderFit chalk schematic grid (0 0 340 700, 1.6 chalk /
// 2.8 marker, wobble hand, 6 OKLCH roles, zero raw hexes, single-subpath lines).
const F_L = 24
const F_R = 316
const FLOOR_Y = 358
const BOX_L = 62
const BOX_R = 124
const BOX_Y = 300
const RIG_L = 138
const RIG_R = 264
const RIG_TOP = 114
const MID_BAR_Y = 232
const PEAK_Y = 132

const rect = (x0: number, y0: number, x1: number, y1: number) => `M${x0} ${y0}H${x1}V${y1}H${x0}Z`

const GENERAL_FITNESS_OPTION_B: SportBoardSpec = {
  sport: 'general-fitness',
  name: 'General Fitness (Option B)',
  ...SPORT_BOARDS['general-fitness'],
  firstEvent: 'First meet',
  seed: 79,
  tints: [
    // Subtle conditioning elevation backdrop inside the rig bay.
    { d: rect(F_L, RIG_TOP, F_R, FLOOR_Y), opacity: 0.05 },
    // Plyo box silhouette tint.
    { d: rect(BOX_L, BOX_Y, BOX_R, FLOOR_Y), opacity: 0.14 },
    // Overhead peak band at the top of the rig.
    { d: rect(RIG_L, RIG_TOP, RIG_R, PEAK_Y + 14), opacity: 0.1 },
  ],
  lines: [
    // Solid gym floor slab at base.
    { d: `M${F_L} ${FLOOR_Y}H${F_R}`, amp: 0.35, width: 2.2 },
    // Subtle horizontal elevation zone guides (Box height and Mid-Bar height).
    { d: `M${F_L} ${BOX_Y}H${F_R}`, tone: 'dim', ghost: false, over: 0, amp: 0, dash: [5, 5] },
    { d: `M${F_L} ${MID_BAR_Y}H${F_R}`, tone: 'dim', ghost: false, over: 0, amp: 0, dash: [5, 5] },
    // Left elevation height ticks along the left rail.
    {
      d: `M${F_L} ${RIG_TOP}V${FLOOR_Y}`,
      tone: 'dim',
      ghost: false,
      over: 0,
      amp: 0.2,
      width: 1.2,
    },
    {
      d: `M${F_L} ${PEAK_Y}H${F_L + 10}`,
      tone: 'dim',
      ghost: false,
      over: 0,
      amp: 0.1,
      width: 1.4,
    },
    {
      d: `M${F_L} ${MID_BAR_Y}H${F_L + 10}`,
      tone: 'dim',
      ghost: false,
      over: 0,
      amp: 0.1,
      width: 1.4,
    },
    { d: `M${F_L} ${BOX_Y}H${F_L + 10}`, tone: 'dim', ghost: false, over: 0, amp: 0.1, width: 1.4 },
    // Stepped plyo box profile on the floor.
    { d: rect(BOX_L, BOX_Y, BOX_R, FLOOR_Y), amp: 0.3, width: 1.6 },
    // Twin vertical conditioning rig uprights rising to overhead peak.
    { d: `M${RIG_L} ${FLOOR_Y}V${RIG_TOP}`, amp: 0.3, width: 1.8 },
    { d: `M${RIG_R} ${FLOOR_Y}V${RIG_TOP}`, amp: 0.3, width: 1.8 },
    // Mid-height pull/press bar spanning the rig.
    { d: `M${RIG_L} ${MID_BAR_Y}H${RIG_R}`, amp: 0.25, width: 1.8 },
    // Top crossbeam above the overhead peak bar.
    {
      d: `M${RIG_L - 8} ${RIG_TOP}H${RIG_R + 8}`,
      tone: 'dim',
      ghost: false,
      over: 0,
      amp: 0.2,
      width: 1.4,
    },
  ],
  dots: [
    // Floor kettlebell/plate anchor dots at base.
    { x: 44, y: FLOOR_Y - 6, r: 3.2, tone: 'dim' },
    { x: RIG_L, y: MID_BAR_Y, r: 2.8 },
    { x: RIG_R, y: MID_BAR_Y, r: 2.8 },
  ],
  finishMarks: [
    // Bold overhead peak lockout / climb finish bar inside the rig.
    { d: `M${RIG_L} ${PEAK_Y}H${RIG_R}`, ghost: false, over: 0, amp: 0.25, width: 3.4 },
    // Crisp peak target chevron centered above the overhead bar.
    {
      d: `M${192} ${PEAK_Y - 12}L${201} ${PEAK_Y - 20}L${210} ${PEAK_Y - 12}`,
      ghost: false,
      over: 0,
      amp: 0.15,
      width: 2.0,
    },
  ],
  route: {
    // Leg 1 (Build): floor launch onto plyo box.
    // Leg 2 (Train): box drive up to mid-rig bar.
    // Leg 3 (Sharpen): explosive climb to the overhead peak finish bar.
    legs: [
      `M56 ${FLOOR_Y - 10} Q74 ${BOX_Y + 6} 102 ${BOX_Y - 8}`,
      `M102 ${BOX_Y - 8} Q150 ${MID_BAR_Y + 34} 182 ${MID_BAR_Y - 8}`,
      `M182 ${MID_BAR_Y - 8} Q198 ${PEAK_Y + 52} 201 ${PEAK_Y + 18}`,
    ],
    styles: ['cut', 'cut', 'cut'],
    ends: ['split', 'split', 'arrow'],
  },
  runOut: { x: 201, y: PEAK_Y },
  frameBounds: { x0: F_L - 6, y0: RIG_TOP - 14, x1: F_R + 6, y1: FLOOR_Y + 10 },
}

// ---------- Local SVG preview renderer matching SportBoard.tsx primitives
type Colors = Record<Paint, string>

function SpecBoardPreview({
  spec,
  scheme,
  variant,
  accessibilityLabel,
  testID,
  style,
}: {
  spec: SportBoardSpec
  scheme: Scheme
  variant: BoardVariant
  accessibilityLabel: string
  testID?: string
  style?: StyleProp<ViewStyle>
}) {
  const geometry = useMemo(() => buildBoard(spec, variant), [spec, variant])
  const theme = sportTheme(spec.sport, scheme)
  const colors: Colors = {
    words: scheme === 'chalkboard' ? theme.chalk.hex : theme.ink.hex,
    marker: theme.marker.hex,
    boardSurface: theme.boardSurface.hex,
  }
  const reduced = useReducedMotion()
  const still = STILL_VARIANTS.has(variant) || geometry.totalMs === 0
  const clock = useSharedValue(still || reduced === true ? geometry.totalMs : 0)

  useEffect(() => {
    if (still || reduced === true) {
      clock.value = withTiming(geometry.totalMs, { duration: MOTION.reducedMotionMs })
      return
    }
    if (reduced === null) return
    clock.value = 0
    clock.value = withTiming(geometry.totalMs, {
      duration: geometry.totalMs,
      easing: Easing.linear,
    })
  }, [still, reduced, geometry, clock])

  const frame = geometry.frame ?? BOARD_VIEWBOX

  return (
    <RNView
      testID={testID}
      accessible
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel}
      style={[
        {
          width: '100%',
          aspectRatio: frame.w / frame.h,
          backgroundColor: colors.boardSurface,
          overflow: 'hidden',
          ...(Platform.OS === 'web' ? ({ userSelect: 'none' } as ViewStyle) : null),
        },
        style,
      ]}
    >
      <RNView
        style={{ flex: 1 }}
        pointerEvents="none"
        accessible={false}
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
        aria-hidden
      >
        <PreviewDrawing geometry={geometry} colors={colors} clock={clock} />
      </RNView>
    </RNView>
  )
}

const PreviewDrawing = memo(function PreviewDrawing({
  geometry: g,
  colors,
  clock,
}: {
  geometry: BoardGeometry
  colors: Colors
  clock: SharedValue<number>
}) {
  return (
    <Svg
      width="100%"
      height="100%"
      viewBox={g.viewBox}
      preserveAspectRatio="xMidYMid meet"
      accessible={Platform.OS === 'web' ? undefined : false}
    >
      <Rect
        x={g.crop.x}
        y={g.crop.y}
        width={g.crop.w}
        height={g.crop.h}
        fill={colors.boardSurface}
      />
      <G transform={g.transform}>
        {g.tints.map((t) => (
          <PreviewFadePath
            key={t.id}
            d={t.d}
            fill={colors.marker}
            fillOpacity={t.opacity}
            evenOdd={t.evenOdd}
            fade={t.fade}
            clock={clock}
          />
        ))}
        {g.field.map((s) => (
          <PreviewStroke key={s.id} node={s} colors={colors} clock={clock} />
        ))}
        {g.dots.map((d) => (
          <PreviewFadeCircle
            key={d.id}
            x={d.x}
            y={d.y}
            r={d.r}
            fill={colors[d.paint]}
            opacity={d.opacity}
            fade={d.fade}
            clock={clock}
          />
        ))}
        {g.route.map((s) => (
          <PreviewStroke key={s.id} node={s} colors={colors} clock={clock} />
        ))}
        {g.marks.map((s) => (
          <PreviewStroke key={s.id} node={s} colors={colors} clock={clock} />
        ))}
        {g.labels.map((l) => (
          <PreviewLabel key={l.id} node={l} colors={colors} clock={clock} />
        ))}
        {g.athlete.visible ? (
          <PreviewAthlete geometry={g} fill={colors.marker} clock={clock} />
        ) : null}
      </G>
      {g.overlay.strokes.map((s) => (
        <PreviewStroke key={s.id} node={s} colors={colors} clock={clock} />
      ))}
      {g.overlay.labels.map((l) => (
        <PreviewLabel key={l.id} node={l} colors={colors} clock={clock} />
      ))}
    </Svg>
  )
})

function PreviewStroke({
  node,
  colors,
  clock,
}: {
  node: StrokeNode
  colors: Colors
  clock: SharedValue<number>
}) {
  if (!node.draw && !node.fade) {
    const dash = node.dash ? [...node.dash] : undefined
    return (
      <Path
        d={node.d}
        fill="none"
        stroke={colors[node.paint]}
        strokeWidth={node.width}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeOpacity={node.opacity}
        strokeDasharray={dash}
      />
    )
  }
  return <AnimatedPreviewStroke node={node} colors={colors} clock={clock} />
}

function AnimatedPreviewStroke({
  node,
  colors,
  clock,
}: {
  node: StrokeNode
  colors: Colors
  clock: SharedValue<number>
}) {
  const { draw, fade, length, opacity } = node
  const animatedProps = useAnimatedProps(() => {
    const drawn = progressAt(clock.value, draw)
    const shown = progressAt(clock.value, fade)
    return {
      strokeDashoffset: draw ? length * (1 - drawn) : 0,
      strokeOpacity: opacity * shown * (draw && drawn <= 0 ? 0 : 1),
    }
  })
  const dash = node.dash ? [...node.dash] : draw ? [length, length] : undefined
  return (
    <AnimatedPath
      d={node.d}
      fill="none"
      stroke={colors[node.paint]}
      strokeWidth={node.width}
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeDasharray={dash}
      animatedProps={animatedProps}
    />
  )
}

function PreviewFadePath({
  d,
  fill,
  fillOpacity,
  evenOdd,
  fade,
  clock,
}: {
  d: string
  fill: string
  fillOpacity: number
  evenOdd: boolean
  fade: StrokeNode['fade']
  clock: SharedValue<number>
}) {
  if (!fade) {
    return (
      <Path
        d={d}
        fill={fill}
        fillOpacity={fillOpacity}
        fillRule={evenOdd ? 'evenodd' : 'nonzero'}
      />
    )
  }
  return (
    <AnimatedPreviewFadePath
      d={d}
      fill={fill}
      fillOpacity={fillOpacity}
      evenOdd={evenOdd}
      fade={fade}
      clock={clock}
    />
  )
}

function AnimatedPreviewFadePath({
  d,
  fill,
  fillOpacity,
  evenOdd,
  fade,
  clock,
}: {
  d: string
  fill: string
  fillOpacity: number
  evenOdd: boolean
  fade: StrokeNode['fade']
  clock: SharedValue<number>
}) {
  const animatedProps = useAnimatedProps(() => ({
    fillOpacity: fillOpacity * progressAt(clock.value, fade),
  }))
  return (
    <AnimatedPath
      d={d}
      fill={fill}
      fillRule={evenOdd ? 'evenodd' : 'nonzero'}
      animatedProps={animatedProps}
    />
  )
}

function PreviewFadeCircle({
  x,
  y,
  r,
  fill,
  opacity,
  fade,
  clock,
}: {
  x: number
  y: number
  r: number
  fill: string
  opacity: number
  fade: StrokeNode['fade']
  clock: SharedValue<number>
}) {
  if (!fade) {
    return <Circle cx={x} cy={y} r={r} fill={fill} opacity={opacity} />
  }
  return (
    <AnimatedPreviewFadeCircle
      x={x}
      y={y}
      r={r}
      fill={fill}
      opacity={opacity}
      fade={fade}
      clock={clock}
    />
  )
}

function AnimatedPreviewFadeCircle({
  x,
  y,
  r,
  fill,
  opacity,
  fade,
  clock,
}: {
  x: number
  y: number
  r: number
  fill: string
  opacity: number
  fade: StrokeNode['fade']
  clock: SharedValue<number>
}) {
  const animatedProps = useAnimatedProps(() => ({
    fillOpacity: opacity * progressAt(clock.value, fade),
  }))
  return <AnimatedCircle cx={x} cy={y} r={r} fill={fill} animatedProps={animatedProps} />
}

function PreviewLabelContent({ node, colors }: { node: LabelNode; colors: Colors }) {
  const { halo } = node
  return (
    <>
      <Rect
        x={halo.x0}
        y={halo.y0}
        width={halo.x1 - halo.x0}
        height={halo.y1 - halo.y0}
        rx={3}
        fill={colors.boardSurface}
      />
      <SvgText
        x={node.x}
        y={node.y}
        textAnchor={node.anchor}
        fontFamily="BarlowCondensedBold"
        fontSize={LABEL_SIZE}
        fontWeight="700"
        letterSpacing={1}
        fill={colors[node.paint]}
      >
        {node.text}
      </SvgText>
    </>
  )
}

function PreviewLabel({
  node,
  colors,
  clock,
}: {
  node: LabelNode
  colors: Colors
  clock: SharedValue<number>
}) {
  if (!node.fade) {
    return (
      <G>
        <PreviewLabelContent node={node} colors={colors} />
      </G>
    )
  }
  return <AnimatedPreviewLabel node={node} colors={colors} clock={clock} />
}

function AnimatedPreviewLabel({
  node,
  colors,
  clock,
}: {
  node: LabelNode
  colors: Colors
  clock: SharedValue<number>
}) {
  const { fade } = node
  const animatedProps = useAnimatedProps(() => ({ opacity: progressAt(clock.value, fade) }))
  return (
    <AnimatedG animatedProps={animatedProps}>
      <PreviewLabelContent node={node} colors={colors} />
    </AnimatedG>
  )
}

function PreviewAthlete({
  geometry,
  fill,
  clock,
}: {
  geometry: BoardGeometry
  fill: string
  clock: SharedValue<number>
}) {
  const { athlete } = geometry
  if (!athlete.fade && !athlete.move && (!athlete.segments || athlete.segments.length === 0)) {
    return <Circle cx={athlete.x} cy={athlete.y} r={athlete.r} fill={fill} />
  }
  return <AnimatedPreviewAthlete geometry={geometry} fill={fill} clock={clock} />
}

function AnimatedPreviewAthlete({
  geometry,
  fill,
  clock,
}: {
  geometry: BoardGeometry
  fill: string
  clock: SharedValue<number>
}) {
  const { athlete } = geometry
  const animatedProps = useAnimatedProps(() => {
    const at = athletePointAt(athlete, clock.value)
    return { cx: at.x, cy: at.y, fillOpacity: progressAt(clock.value, athlete.fade) }
  })
  return <AnimatedCircle r={athlete.r} fill={fill} animatedProps={animatedProps} />
}

// ---------- Shared toolbar pill (matches SportBoard.stories.tsx AA contrast)
function ToolbarPill({
  label,
  active = false,
  pressed,
  onPress,
  palette,
  scheme,
  sport,
  testID,
}: {
  label: string
  active?: boolean
  pressed?: boolean
  onPress: () => void
  palette: ReturnType<typeof useFrame>['palette']
  scheme: ReturnType<typeof useFrame>['scheme']
  sport: ReturnType<typeof useFrame>['sport']
  testID?: string
}) {
  const t = sportTheme(sport, scheme)
  const buttonInk = (scheme === 'chalkboard' ? t.ink.hex : t.chalk.hex) as FrameColor
  return (
    <Pressable
      onPress={onPress}
      testID={testID}
      accessibilityRole="button"
      accessibilityState={pressed !== undefined ? { selected: pressed } : undefined}
      aria-pressed={pressed}
      style={({ pressed: isDown }) => ({
        transform: [{ scale: isDown ? 0.96 : 1 }],
      })}
    >
      <View
        minH={44}
        px="$3.5"
        py="$2"
        justify="center"
        items="center"
        rounded="$2"
        bg={active ? palette.board : palette.button}
        borderWidth={1.5}
        borderColor={active ? palette.marker : palette.button}
      >
        <Text
          fontSize={13}
          fontWeight="700"
          color={active ? palette.text : buttonInk}
          selectable={false}
        >
          {label}
        </Text>
      </View>
    </Pressable>
  )
}

// ---------- Story 1: General Fitness A/B Shootout
function GeneralFitnessShootout() {
  const { scheme, palette } = useFrame()
  const [replayTick, setReplayTick] = useState(0)
  const [selectedVariant, setSelectedVariant] = useState<'all' | ShootoutVariant>('all')
  const gfTheme = sportTheme('general-fitness', scheme)
  const gfText = (scheme === 'chalkboard' ? gfTheme.chalk.hex : gfTheme.ink.hex) as FrameColor
  const gfSurface = gfTheme.boardSurface.hex as FrameColor
  const gfMarker = gfTheme.marker.hex as FrameColor
  const gfInstrument = gfTheme.instrumentBackground.hex as FrameColor

  const visibleVariants: readonly ShootoutVariant[] =
    selectedVariant === 'all' ? SHOOTOUT_VARIANTS : [selectedVariant]

  return (
    <ScrollView
      testID="shootout-ab-container"
      contentContainerStyle={{ padding: 20, paddingBottom: 36, gap: 16 }}
    >
      <XStack flexWrap="wrap" items="center" justify="space-between" gap="$3">
        <YStack gap="$1" shrink={1} maxW="100%">
          <Text
            fontFamily="$display"
            fontSize={28}
            lineHeight={34}
            fontWeight="700"
            color={palette.text}
          >
            GENERAL FITNESS · A/B SHOOTOUT
          </Text>
          <Text fontSize={13} color={palette.text} opacity={0.82}>
            {scheme === 'chalkboard' ? 'Chalkboard' : 'Whiteboard'} · Option A (25m Sled Turf plan
            view) vs Option B (3-Zone Strength/Conditioning Climb side-view elevation)
          </Text>
        </YStack>

        <ToolbarPill
          label="Replay"
          onPress={() => setReplayTick((n) => n + 1)}
          palette={palette}
          scheme={scheme}
          sport="general-fitness"
          testID="shootout-replay"
        />
      </XStack>

      <XStack flexWrap="wrap" items="center" gap="$2">
        <ToolbarPill
          label="All 5 Variants"
          active={selectedVariant === 'all'}
          pressed={selectedVariant === 'all'}
          onPress={() => setSelectedVariant('all')}
          palette={palette}
          scheme={scheme}
          sport="general-fitness"
          testID="shootout-filter-all"
        />
        {SHOOTOUT_VARIANTS.map((v) => (
          <ToolbarPill
            key={v}
            label={VARIANT_LABELS[v].title}
            active={selectedVariant === v}
            pressed={selectedVariant === v}
            onPress={() => setSelectedVariant(v)}
            palette={palette}
            scheme={scheme}
            sport="general-fitness"
            testID={`shootout-filter-${v}`}
          />
        ))}
      </XStack>

      <YStack gap="$4">
        {visibleVariants.map((variant) => {
          const info = VARIANT_LABELS[variant]
          const previewStyle =
            variant === 'program'
              ? { width: 185, height: 381 }
              : variant === 'paywallStill'
                ? { width: 192, height: 187 }
                : variant === 'finishStrip'
                  ? { width: '100%' as const, maxWidth: 370 }
                  : variant === 'nextLeg'
                    ? { width: '100%' as const, maxWidth: 370 }
                    : { width: 260, height: 253 }

          return (
            <YStack
              key={variant}
              testID={`shootout-row-${variant}`}
              gap="$2.5"
              p="$3"
              rounded="$3"
              bg={gfInstrument}
              borderWidth={1}
              borderColor={palette.text}
            >
              <XStack items="center" justify="space-between" gap="$2">
                <Text fontSize={15} fontWeight="700" color={gfText}>
                  {info.title.toUpperCase()}
                </Text>
                <Text fontSize={12} fontWeight="700" color={gfMarker}>
                  {info.animated ? 'Animated · Click Replay' : 'Still'}
                </Text>
              </XStack>

              <XStack flexWrap="wrap" gap="$3" items="stretch">
                {/* Option A: 25m Sled Turf (Plan View) */}
                <YStack
                  testID={`shootout-option-a-${variant}`}
                  gap="$2"
                  p="$2.5"
                  rounded="$3"
                  bg={gfSurface}
                  borderWidth={1}
                  borderColor={gfText}
                  style={{ flexGrow: 1, flexBasis: 260, minWidth: 240 }}
                >
                  <YStack gap="$0.5">
                    <Text fontSize={14} fontWeight="700" color={gfText}>
                      Option A · 25m Sled Turf
                    </Text>
                    <Text fontSize={12} color={gfText} opacity={0.82}>
                      Plan view · 0–25m turf lane + flanking bays
                    </Text>
                  </YStack>
                  <View
                    minH={variant === 'finishStrip' ? 124 : 210}
                    items="center"
                    justify="center"
                    rounded="$2"
                    overflow="hidden"
                    bg={gfSurface}
                  >
                    <SportBoard
                      key={`opt-a-${variant}-${replayTick}`}
                      sport="general-fitness"
                      scheme={scheme}
                      variant={variant}
                      testID={`shootout-board-a-${variant}`}
                      style={previewStyle}
                    />
                  </View>
                </YStack>

                {/* Option B: 3-Zone Conditioning Climb (Side-View Elevation Prototype) */}
                <YStack
                  testID={`shootout-option-b-${variant}`}
                  gap="$2"
                  p="$2.5"
                  rounded="$3"
                  bg={gfSurface}
                  borderWidth={1}
                  borderColor={gfText}
                  style={{ flexGrow: 1, flexBasis: 260, minWidth: 240 }}
                >
                  <YStack gap="$0.5">
                    <Text fontSize={14} fontWeight="700" color={gfText}>
                      Option B · 3-Zone Strength/Conditioning Climb
                    </Text>
                    <Text fontSize={12} color={gfText} opacity={0.82}>
                      Side-view elevation · Floor → Box/Bar → Overhead Peak
                    </Text>
                  </YStack>
                  <View
                    minH={variant === 'finishStrip' ? 124 : 210}
                    items="center"
                    justify="center"
                    rounded="$2"
                    overflow="hidden"
                    bg={gfSurface}
                  >
                    <SpecBoardPreview
                      key={`opt-b-${variant}-${replayTick}`}
                      spec={GENERAL_FITNESS_OPTION_B}
                      scheme={scheme}
                      variant={variant}
                      accessibilityLabel={`General Fitness Option B side-view elevation prototype in ${info.title} view.`}
                      testID={`shootout-board-b-${variant}`}
                      style={previewStyle}
                    />
                  </View>
                </YStack>
              </XStack>
            </YStack>
          )
        })}
      </YStack>
    </ScrollView>
  )
}

// ---------- Story 2: All 7 Redesigned Spatial-Grammar Sports Gallery
function RedesignedSevenComparison() {
  const { sport, scheme, palette } = useFrame()
  const [variant, setVariant] = useState<'program' | 'reveal'>('program')
  const [replayTick, setReplayTick] = useState(0)

  return (
    <ScrollView
      testID="redesigned-seven-gallery"
      contentContainerStyle={{ padding: 20, paddingBottom: 36, gap: 16 }}
    >
      <XStack flexWrap="wrap" items="center" justify="space-between" gap="$3">
        <YStack gap="$1" shrink={1} maxW="100%">
          <Text
            fontFamily="$display"
            fontSize={28}
            lineHeight={34}
            fontWeight="700"
            color={palette.text}
          >
            7 REDESIGNED SPORT BOARDS
          </Text>
          <Text fontSize={13} color={palette.text} opacity={0.82}>
            {scheme === 'chalkboard' ? 'Chalkboard' : 'Whiteboard'} · Elevation, combat, floor
            pattern &amp; sled turf spatial grammar
          </Text>
        </YStack>

        <XStack flexWrap="wrap" items="center" gap="$2">
          <ToolbarPill
            label="Program (still)"
            active={variant === 'program'}
            pressed={variant === 'program'}
            onPress={() => setVariant('program')}
            palette={palette}
            scheme={scheme}
            sport={sport}
            testID="seven-mode-program"
          />
          <ToolbarPill
            label="Reveal (animated)"
            active={variant === 'reveal'}
            pressed={variant === 'reveal'}
            onPress={() => setVariant('reveal')}
            palette={palette}
            scheme={scheme}
            sport={sport}
            testID="seven-mode-reveal"
          />
          <ToolbarPill
            label="Replay"
            onPress={() => setReplayTick((n) => n + 1)}
            palette={palette}
            scheme={scheme}
            sport={sport}
            testID="seven-replay"
          />
        </XStack>
      </XStack>

      <XStack flexWrap="wrap" gap="$3" items="stretch">
        {REDESIGNED_SEVEN.map((slug) => {
          const spec = boardSpecFor(slug)
          const t = sportTheme(slug, scheme)
          const cardText = (scheme === 'chalkboard' ? t.chalk.hex : t.ink.hex) as FrameColor
          return (
            <YStack
              key={slug}
              testID={`seven-card-${slug}`}
              gap="$2"
              p="$2.5"
              rounded="$3"
              bg={t.boardSurface.hex as FrameColor}
              borderWidth={1}
              borderColor={cardText}
              style={{ flexGrow: 1, flexBasis: 190, minWidth: 180, maxWidth: 255 }}
            >
              <YStack gap="$0.5">
                <Text fontSize={14} fontWeight="700" color={cardText}>
                  {SPORT_NAMES[slug]}
                </Text>
                <Text fontSize={12} color={cardText} opacity={0.82}>
                  {spec.surface} · {spec.finish}
                </Text>
              </YStack>
              <View rounded="$2" overflow="hidden" flex={1} justify="center">
                <SportBoard
                  key={`${slug}-${replayTick}`}
                  sport={slug}
                  scheme={scheme}
                  variant={variant}
                  testID={`seven-board-${slug}`}
                />
              </View>
            </YStack>
          )
        })}
      </XStack>
    </ScrollView>
  )
}

const meta = {
  title: 'Workbench/SportBoard A/B Shootout',
  component: GeneralFitnessShootout,
  parameters: { frame: 'fluid' },
} satisfies Meta<typeof GeneralFitnessShootout>

export default meta

export const GeneralFitnessAB: StoryObj<typeof meta> = {
  name: 'General Fitness A/B (Plan vs Elevation)',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByTestId('shootout-ab-container')).toBeVisible()
    for (const v of SHOOTOUT_VARIANTS) {
      await expect(canvas.getByTestId(`shootout-board-a-${v}`)).toBeVisible()
      await expect(canvas.getByTestId(`shootout-board-b-${v}`)).toBeVisible()
    }
    const allBtn = canvas.getByTestId('shootout-filter-all')
    const revealFilterBtn = canvas.getByTestId('shootout-filter-reveal')
    await expect(allBtn).toHaveAttribute('aria-pressed', 'true')
    await expect(revealFilterBtn).toHaveAttribute('aria-pressed', 'false')

    await userEvent.click(revealFilterBtn)
    await expect(revealFilterBtn).toHaveAttribute('aria-pressed', 'true')
    await expect(allBtn).toHaveAttribute('aria-pressed', 'false')
    await expect(canvas.getByTestId('shootout-board-a-reveal')).toBeVisible()
    await expect(canvas.getByTestId('shootout-board-b-reveal')).toBeVisible()
    await expect(canvas.queryByTestId('shootout-row-program')).toBeNull()

    const replayBtn = canvas.getByTestId('shootout-replay')
    await userEvent.click(replayBtn)
    await expect(canvas.getByTestId('shootout-board-b-reveal')).toBeVisible()

    // Restore All 5 Variants for deterministic full-page shootout captures.
    await userEvent.click(allBtn)
    await expect(allBtn).toHaveAttribute('aria-pressed', 'true')
    await expect(canvas.getByTestId('shootout-row-program')).toBeVisible()
  },
}

export const RedesignedSevenGallery: StoryObj<typeof meta> = {
  name: 'Redesigned 7 Sports (Gallery)',
  render: () => <RedesignedSevenComparison />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByTestId('redesigned-seven-gallery')).toBeVisible()
    for (const slug of REDESIGNED_SEVEN) {
      await expect(canvas.getByTestId(`seven-board-${slug}`)).toBeVisible()
    }
    const revealBtn = canvas.getByTestId('seven-mode-reveal')
    const programBtn = canvas.getByTestId('seven-mode-program')
    const liveRegion = canvas.getByTestId('seven-board-weightlifting-live-region')
    const expectedAnnouncement =
      'Weightlifting training play showing Build, Train, and Sharpen leading to your first meet.'
    await expect(programBtn).toHaveAttribute('aria-pressed', 'true')
    await expect(revealBtn).toHaveAttribute('aria-pressed', 'false')

    await userEvent.click(revealBtn)
    await expect(revealBtn).toHaveAttribute('aria-pressed', 'true')
    await expect(liveRegion).toHaveTextContent(expectedAnnouncement)

    await userEvent.click(programBtn)
    await expect(programBtn).toHaveAttribute('aria-pressed', 'true')
    await expect(liveRegion).toHaveTextContent('')

    await userEvent.click(revealBtn)
    await expect(revealBtn).toHaveAttribute('aria-pressed', 'true')
    await expect(liveRegion).toHaveTextContent(expectedAnnouncement)

    await userEvent.click(programBtn)
    await expect(programBtn).toHaveAttribute('aria-pressed', 'true')
  },
}
