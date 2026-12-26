import { Image, Platform, View, type ImageSourcePropType } from 'react-native'
import { Text, type ColorTokens } from 'tamagui'
import sheets from '../../assets/images/equipment/weights.json'
import type { WeightKind } from '../../lib/homeRack'
import type { Scheme } from '../../lib/sportTokens'
import { MIN_FONT_SIZE } from '../../lib/typeScale'
import { markerInk, numeric, useSystemRoles } from '../system'

type SheetName = keyof typeof sheets

/**
 * Every weight of a kind, drawn by the exercise figure's own renderer. One picture for each board;
 * weights.json says where each weight is on it. `bun scripts/equipment-art/build.ts weights` makes
 * them again.
 */
const PICTURES: Record<SheetName, Record<Scheme, ImageSourcePropType>> = {
  dumbbell: {
    whiteboard: require('../../assets/images/equipment/weights-dumbbell-light.webp'),
    chalkboard: require('../../assets/images/equipment/weights-dumbbell-dark.webp'),
  },
  kettlebell: {
    whiteboard: require('../../assets/images/equipment/weights-kettlebell-light.webp'),
    chalkboard: require('../../assets/images/equipment/weights-kettlebell-dark.webp'),
  },
  adjustable: {
    whiteboard: require('../../assets/images/equipment/weights-adjustable-light.webp'),
    chalkboard: require('../../assets/images/equipment/weights-adjustable-dark.webp'),
  },
}

/** The rack's steel and its painted uprights: the figure's own materials, the same on both boards. */
export const RACK_PAINT = {
  shelf: '#b9c3dc' as ColorTokens,
  upright: '#27406f' as ColorTokens,
}

/** Pixels of the picture to a point (scripts/equipment-art/build.ts). */
const RACK_DENSITY = 3
const HERO_DENSITY = 2
/** How much of a weight they don't own shows. */
const GHOST = 0.26

/** The drawing nearest to a weight. The number on it is always the real one. */
function frameOf(sheet: SheetName, weight: number) {
  const frames = Object.entries(sheets[sheet].frames)
  const [, frame] = frames.reduce((best, next) =>
    Math.abs(Number(next[0]) - weight) < Math.abs(Number(best[0]) - weight) ? next : best
  )
  const [x, y, width, height, faceX, faceY, radius] = frame
  return { x, y, width, height, faceX, faceY, radius }
}

/** One weight, cut from its sheet. */
function Still({
  sheet,
  weight,
  scale,
  scheme,
}: {
  sheet: SheetName
  weight: number
  /** Points to a pixel of the picture. */
  scale: number
  scheme: Scheme
}) {
  const { x, y, width, height } = frameOf(sheet, weight)
  return (
    <View style={{ width: width * scale, height: height * scale, overflow: 'hidden' }}>
      <Image
        source={PICTURES[sheet][scheme]}
        style={{
          position: 'absolute',
          left: -x * scale,
          top: -y * scale,
          width: sheets[sheet].width * scale,
          height: sheets[sheet].height * scale,
        }}
        resizeMode="stretch"
        // Android fades images in unless told not to.
        fadeDuration={0}
        accessible={false}
        aria-hidden
      />
    </View>
  )
}

/** Where the second of a pair stands, behind the first. */
const BEHIND: Record<WeightKind, { x: number; y: number }> = {
  dumbbell: { x: -13, y: -4 },
  kettlebell: { x: 15, y: -4 },
}

/** A dumbbell or kettlebell on the rack, with its number on it. Faint until they own it. */
export function RackWeight({
  kind,
  lb,
  number,
  count,
  scale,
}: {
  kind: WeightKind
  lb: number
  /** What it says on it, in pounds or kilograms. */
  number: number
  count: 0 | 1 | 2
  scale: number
}) {
  const { sport, scheme, words } = useSystemRoles()
  const { width, height, faceX, faceY, radius } = frameOf(kind, lb)
  const point = scale / RACK_DENSITY
  const label = String(number)
  const size = Math.max(
    MIN_FONT_SIZE,
    Math.min(19, radius * point * (label.length > 2 ? 0.82 : 1.12))
  )
  const still = <Still sheet={kind} weight={lb} scale={point} scheme={scheme} />
  const behind = BEHIND[kind]
  const pair = count === 2
  return (
    <View
      aria-hidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={{
        width: width * point,
        height: height * point,
        // A pair stands in the middle of its slot, not the front one.
        transform: [{ translateX: pair ? (-behind.x * scale) / 2 : 0 }],
      }}
    >
      {pair ? (
        <View style={{ position: 'absolute', left: behind.x * scale, top: behind.y * scale }}>
          {still}
        </View>
      ) : null}
      <View style={{ opacity: count ? 1 : GHOST }}>{still}</View>
      <Text
        position="absolute"
        l={faceX * point - 24}
        t={faceY * point - size * 0.62}
        width={48}
        text="center"
        fontFamily="$display"
        fontWeight="700"
        fontSize={size}
        lineHeight={size * 1.24}
        // It has to fit on the weight. The line over the rack says it at the athlete's text size.
        maxFontSizeMultiplier={1}
        color={count ? markerInk(sport, scheme) : words}
        style={numeric}
      >
        {label}
      </Text>
    </View>
  )
}

/** An adjustable dumbbell loaded to `to` pounds: more plates as it gets heavier. */
export function AdjustableWeight({
  to,
  scale = 1,
  ghost = false,
}: {
  to: number
  scale?: number
  ghost?: boolean
}) {
  const { scheme } = useSystemRoles()
  return (
    <View
      aria-hidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={{ opacity: ghost ? GHOST : 1 }}
    >
      <Still sheet="adjustable" weight={to / 10} scale={scale / HERO_DENSITY} scheme={scheme} />
    </View>
  )
}

/** On web the pictures come over the network. The page before loads them, so none pops in. */
export function WeightArtPreload({ scheme }: { scheme: Scheme }) {
  if (Platform.OS !== 'web') return null
  return (
    <View
      aria-hidden
      style={{ position: 'absolute', width: 0, height: 0, overflow: 'hidden', opacity: 0 }}
    >
      {Object.entries(PICTURES).map(([name, picture]) => (
        <Image key={name} source={picture[scheme]} style={{ width: 1, height: 1 }} />
      ))}
    </View>
  )
}
