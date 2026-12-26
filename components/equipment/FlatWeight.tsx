import { memo, useState } from 'react'
import { Pressable, View, useWindowDimensions } from 'react-native'
import { XStack, YStack } from 'tamagui'
import Svg, { G, Path } from 'react-native-svg'
import type { WeightKind } from '../../lib/homeRack'
import { weightText, type Shelf } from '../../lib/rowWeight'
import type { Scheme } from '../../lib/sportTokens'
import {
  PAIR_STEP,
  SHELF_HEIGHT,
  WEIGHT_BOX,
  groupWidth,
  heightOf,
  outlineScale,
  shelfOf,
  widthOf,
} from '../../lib/weightShelf'
import { Body, MUTED_OPACITY, Supporting, hexWithAlpha, useSystemRoles } from '../system'

/** The parts of a weight, in `WEIGHT_BOX`. Flat, so it reads at 12 points beside a line of text. */
const DUMBBELL = {
  left: 'M19 1 85 11 94 27 87 84 73 93 10 85 0 70 2 23Z',
  leftFace: 'M83 15 93 30 88 78 74 89 64 78 60 55 66 28Z',
  grip: 'M80 40 138 48 138 72 78 63Z',
  right: 'M153 20 218 29 227 44 226 81 208 112 142 103 134 88 137 38Z',
  rightFace: 'M216 32 227 46 225 82 209 109 196 101 190 78 196 48Z',
  hub: 'M209 58 215 61 216 74 210 83 204 79 203 67Z',
}
const KETTLEBELL = {
  handle:
    'M19 56 12 34 15 14 28 2 60 2 73 14 76 34 69 56 56 50 62 34 60 22 53 15 35 15 28 22 26 34 32 50Z',
  ball: 'M30 42 58 42 76 54 86 74 84 94 70 112 18 112 4 94 2 74 12 54Z',
  face: 'M35 60 53 60 64 71 64 87 53 98 35 98 24 87 24 71Z',
}

const PAINT: Record<Scheme, { body: string; line: string; end: string; rim: string }> = {
  whiteboard: { body: '#0f1b28', line: '#25211d', end: '#b9afa4', rim: '#9c9187' },
  chalkboard: { body: '#0b1622', line: '#d8d0c4', end: '#5d544b', rim: '#3d362f' },
}
const STEEL = '#c4cfe6'
/** Under this height the small parts would run together. */
const SMALL = 20

interface Placed {
  kind: WeightKind
  x: number
  /** Where it stands. */
  floor: number
  height: number
}

const moved = ({ kind, x, floor, height }: Placed) => {
  const scale = height / WEIGHT_BOX[kind].height
  return { scale, transform: `translate(${x} ${floor - height}) scale(${scale})` }
}

/** A weight in colour. `ground`: what it stands in front of, cut clear around it. */
function Solid({ ground, ...placed }: Placed & { ground: string }) {
  const { marker, scheme } = useSystemRoles()
  const { scale, transform } = moved(placed)
  const isSmall = placed.height < SMALL
  const paint = PAINT[scheme]
  const cut = { fill: ground, stroke: ground, strokeWidth: (isSmall ? 3 : 4) / scale }
  const line = { stroke: paint.line, strokeWidth: (isSmall ? 0.7 : 1) / scale }
  const face = String(marker)
  if (placed.kind === 'kettlebell') {
    const { handle, ball, face: front } = KETTLEBELL
    return (
      <G transform={transform}>
        <Path d={handle} {...cut} />
        <Path d={ball} {...cut} />
        <Path d={handle} fill={STEEL} {...line} />
        <Path d={ball} fill={paint.body} {...line} />
        <Path d={front} fill={face} />
      </G>
    )
  }
  const { left, leftFace, grip, right, rightFace, hub } = DUMBBELL
  return (
    <G transform={transform}>
      <Path d={left} {...cut} />
      <Path d={grip} {...cut} />
      <Path d={right} {...cut} />
      <Path d={left} fill={paint.body} {...line} />
      <Path d={leftFace} fill={face} />
      <Path d={grip} fill={STEEL} {...line} />
      <Path d={right} fill={paint.body} {...line} />
      <Path d={rightFace} fill={face} />
      {isSmall ? null : <Path d={hub} fill={STEEL} />}
    </G>
  )
}

/** Only its outline: a weight the lift wants and they don't have. */
function Outline({ ground, isDashed, ...placed }: Placed & { ground: string; isDashed: boolean }) {
  const { words } = useSystemRoles()
  const { scale, transform } = moved(placed)
  const stroke = {
    fill: ground,
    stroke: hexWithAlpha(words, 0.55) as string,
    strokeWidth: (isDashed ? 1.25 : 1) / scale,
    strokeLinejoin: 'round' as const,
    strokeLinecap: 'round' as const,
    ...(isDashed && { strokeDasharray: `${3.5 / scale} ${2.5 / scale}` }),
  }
  const { left, grip, right } = DUMBBELL
  const { handle, ball } = KETTLEBELL
  const parts =
    placed.kind === 'kettlebell'
      ? [handle, ball]
      : // Behind a small one the grip is hidden anyway
        isDashed
        ? [grip, left, right]
        : [left, right]
  return (
    <G transform={transform}>
      {parts.map((d) => (
        <Path key={d} d={d} {...stroke} />
      ))}
    </G>
  )
}

/** One left on the shelf: a dumbbell end on, a kettlebell from the front. */
function Resting({ kind, x, floor, height }: Placed) {
  const paint = PAINT[useSystemRoles().scheme]
  if (kind === 'kettlebell') {
    const { transform } = moved({ kind, x, floor, height })
    return (
      <G transform={transform}>
        <Path d={KETTLEBELL.handle} fill={paint.rim} />
        <Path d={KETTLEBELL.ball} fill={paint.end} />
      </G>
    )
  }
  const r = height / 2
  const eight = (share: number) =>
    `M${Array.from({ length: 8 }, (_, i) => {
      const angle = Math.PI / 8 + (i * Math.PI) / 4
      const [px, py] = [
        x + r * 0.93 + r * share * Math.cos(angle),
        floor - r + r * share * Math.sin(angle) * 1.08,
      ]
      return `${px.toFixed(1)} ${py.toFixed(1)}`
    }).join('L')}Z`
  return (
    <>
      <Path d={eight(1)} fill={paint.end} />
      <Path d={eight(0.36)} fill={paint.rim} />
    </>
  )
}

const HIDDEN = {
  'aria-hidden': true,
  importantForAccessibility: 'no-hide-descendants',
  pointerEvents: 'none',
} as const

const MARK: Record<WeightKind, number> = { dumbbell: 11.5, kettlebell: 14 }
const MARK_ROOM = 17

/**
 * A weight as small as text, for the line under a name. Where the plan wants a
 * heavier one, the outline of a bigger one stands behind it.
 */
export const WeightMark = memo(function WeightMark({
  kind,
  lb,
  plan,
  ground,
}: {
  kind: WeightKind
  lb?: number
  plan?: number
  ground: string
}) {
  const height = MARK[kind]
  const behind = lb && plan ? height * outlineScale(lb, plan) : 0
  // The outline is drawn on its edge
  const width = widthOf(kind, Math.max(height, behind)) + 1
  return (
    <View {...HIDDEN}>
      <Svg width={width} height={MARK_ROOM + 1} viewBox={`-0.5 0 ${width} ${MARK_ROOM + 1}`}>
        {behind ? (
          <Outline
            kind={kind}
            x={0}
            floor={MARK_ROOM}
            height={behind}
            ground={ground}
            isDashed={false}
          />
        ) : null}
        <Solid kind={kind} x={0} floor={MARK_ROOM} height={height} ground={ground} />
      </Svg>
    </View>
  )
})

const GUTTER = 8
const GAP = 16
/** Until it is measured: a phone's width without the screen's own gutters. */
const FIRST_WIDTH = { inset: 32, most: 430 }

/**
 * Their weights in order, the one to take in colour with its number under it. Where
 * none is heavy enough, the one the lift wants stands beside them as an outline. The
 * next one up takes its place when it is due, and a tap adds that to their weights.
 */
export function WeightShelf({
  kind,
  lb,
  isPair,
  plan,
  next,
  rack,
  onNext,
  testID,
}: Shelf & {
  /** Left out where their weights can't be changed: the plan stands there then. */
  onNext?: (lb: number) => void
  testID: string
}) {
  const roles = useSystemRoles()
  const { width: windowWidth } = useWindowDimensions()
  const [measured, setMeasured] = useState<number | null>(null)
  const width = measured ?? Math.min(FIRST_WIDTH.most, windowWidth - FIRST_WIDTH.inset)
  const ground = roles.boardSurface as string
  const add = next !== undefined && onNext ? () => onNext(next) : undefined
  const wanted = add ? next : plan
  const wantedWidth = wanted === undefined ? 0 : groupWidth(kind, wanted, isPair)
  const wantedText = !wanted ? '' : add ? `Next ${wanted} lb` : `Plan ${weightText(wanted, isPair)}`
  // The words under the outline can be wider than it
  const beside = wanted === undefined ? 0 : Math.max(wantedWidth, wantedText.length * 7.5) + GAP
  const { weights, takenX, width: used } = shelfOf(kind, rack, { lb, isPair }, width - beside)
  const line = {
    borderTopWidth: 1.5,
    borderColor: hexWithAlpha(roles.words, 0.16),
    pt: 5,
  } as const
  const ends = (x: number, weight: number) => {
    const height = heightOf(kind, weight)
    return [x, ...(isPair ? [x + widthOf(kind, height) * PAIR_STEP] : [])].map((at) => ({
      kind,
      x: at,
      floor: SHELF_HEIGHT,
      height,
    }))
  }
  const beyond =
    wanted === undefined ? null : (
      <YStack pointerEvents="none">
        <Svg
          width={wantedWidth + 2}
          height={SHELF_HEIGHT + 1}
          viewBox={`-1 0 ${wantedWidth + 2} ${SHELF_HEIGHT + 1}`}
        >
          {ends(0, wanted).map((at) => (
            <Outline key={at.x} {...at} ground={ground} isDashed />
          ))}
        </Svg>
        <YStack {...line}>
          <Supporting numeric lineHeight={20} whiteSpace="nowrap" text="left">
            {wantedText}
          </Supporting>
        </YStack>
      </YStack>
    )
  return (
    <XStack
      mx={GUTTER}
      mt={2}
      mb={6}
      gap={GAP}
      items="flex-end"
      onLayout={({ nativeEvent }) => setMeasured(nativeEvent.layout.width)}
      testID={testID}
    >
      {/* The row above says all of it */}
      <YStack flex={1} minW={0} {...HIDDEN}>
        <Svg width={Math.min(used, width)} height={SHELF_HEIGHT}>
          {weights.map(({ lb: one, x, height, isTaken }) =>
            isTaken ? (
              ends(x, one).map((at) => <Solid key={`${one}-${at.x}`} {...at} ground={ground} />)
            ) : (
              <Resting key={one} kind={kind} x={x} floor={SHELF_HEIGHT} height={height} />
            )
          )}
        </Svg>
        <YStack {...line} pl={Math.round(takenX)}>
          <Body numeric fontWeight="600" lineHeight={20} whiteSpace="nowrap">
            {weightText(lb, isPair)}
          </Body>
        </YStack>
      </YStack>
      {wanted === undefined ? null : add ? (
        <Pressable
          onPress={add}
          accessibilityRole="button"
          accessibilityLabel={`Next, ${wanted} pounds. Add it to your weights`}
          style={({ pressed }) => ({ opacity: pressed ? MUTED_OPACITY : 1 })}
          testID={`${testID}-next`}
        >
          {beyond}
        </Pressable>
      ) : (
        <YStack {...HIDDEN} testID={`${testID}-plan`}>
          {beyond}
        </YStack>
      )}
    </XStack>
  )
}
