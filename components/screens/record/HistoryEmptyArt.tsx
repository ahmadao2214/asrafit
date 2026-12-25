import React from 'react'
import { Platform, View } from 'react-native'
import Svg, { Circle, Ellipse, G, Path } from 'react-native-svg'
import type { SportMarkLayer } from '../../../lib/sportMarks'
import { knownSportSlug, resolveSportSlug, sportTheme, type Scheme } from '../../../lib/sportTokens'
import { ART_HEIGHT, ART_WIDTH, gearArt, HALFTONE } from './historyGear'

// Hidden from screen readers. On web the native props would reach the DOM as
// unknown attributes, so the web gets aria-hidden instead.
const HIDDEN =
  Platform.OS === 'web'
    ? ({ 'aria-hidden': true } as const)
    : ({
        accessible: false,
        accessibilityElementsHidden: true,
        importantForAccessibility: 'no-hide-descendants',
      } as const)

const LINE = { fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round' } as const
/** A four-point spark around 0,0. */
const SPARK = 'M0-13Q1-1 10 0Q1 1 0 13Q-1 1-10 0Q-1-1 0-13Z'

interface GearPaint {
  body: string
  /** Filled details, such as a soccer ball's dark panels. */
  patch: string
  seam: string
  outline: string
}

function GearLayer({ layer, paint }: { layer: SportMarkLayer; paint: GearPaint }) {
  if (layer.kind === 'patch') return <Path d={layer.d} fill={paint.patch} />
  const body = layer.kind === 'body'
  return (
    <Path
      d={layer.d}
      {...LINE}
      fill={body ? paint.body : 'none'}
      fillRule={layer.evenOdd ? 'evenodd' : 'nonzero'}
      stroke={layer.kind === 'seam' ? paint.seam : paint.outline}
      strokeWidth={body ? 2.5 : layer.fine ? 1.1 : 1.85}
      strokeDasharray={layer.dash?.join(' ')}
    />
  )
}

export interface HistoryEmptyArtProps {
  /** Sport slug or the name stored in Convex. One the app doesn't know draws a kettlebell. */
  sport: string
  scheme: Scheme
  testID?: string
}

/**
 * The picture on History empty: the sport's ball, or its gear where it has no ball, come to
 * rest at the end of a bounce. Still, and hidden from screen readers: the words under it
 * say what it means.
 */
export function HistoryEmptyArt({ sport, scheme, testID }: HistoryEmptyArtProps) {
  const theme = sportTheme(resolveSportSlug(sport), scheme)
  const pen = theme.marker.hex
  const words = scheme === 'chalkboard' ? theme.chalk.hex : theme.ink.hex
  const gear = gearArt(sport)
  // A soccer ball is white with dark panels on either board; every other body is the accent
  const paint: GearPaint =
    knownSportSlug(sport) === 'soccer'
      ? {
          body: theme.chalk.hex,
          patch: theme.ink.hex,
          seam: theme.ink.hex,
          outline: words,
        }
      : { body: pen, patch: words, seam: words, outline: words }

  return (
    <View
      testID={testID}
      style={{ width: '100%', maxWidth: ART_WIDTH, aspectRatio: ART_WIDTH / ART_HEIGHT }}
      {...HIDDEN}
    >
      <Svg width="100%" height="100%" viewBox={`0 0 ${ART_WIDTH} ${ART_HEIGHT}`}>
        <Circle cx={160} cy={107} r={91} fill={pen} fillOpacity={0.14} />
        <G opacity={0.17}>
          {HALFTONE.map(({ size, d }) => (
            <Path key={size} d={d} {...LINE} stroke={words} strokeWidth={size} />
          ))}
        </G>
        <Ellipse cx={174} cy={201} rx={66} ry={5.2} fill={words} fillOpacity={0.12} />

        <Path
          d="M38 142q2-46 52-48 27 0 23 16C104 145 58 90 92 57Q120 26 154 45"
          {...LINE}
          stroke={pen}
          strokeWidth={2.3}
          strokeDasharray="5 7"
        />
        <Path d="M137 27l23 20-29 2" {...LINE} stroke={pen} strokeWidth={2.3} />

        <G transform={`translate(${gear.x} ${gear.y}) scale(${gear.scale})`}>
          <G transform={`rotate(${gear.turn}) translate(-50 -50)`}>
            {gear.layers.map((layer, i) => (
              <GearLayer key={i} layer={layer} paint={paint} />
            ))}
            {/* A round ball's rim goes over the ends of its seams */}
            {gear.round ? (
              <Path d={gear.layers[0].d} {...LINE} stroke={paint.outline} strokeWidth={2.5} />
            ) : null}
          </G>
          {gear.round ? (
            <Path
              d="M-25.6 8.7a31 31 0 0 1 11.5-34.4"
              {...LINE}
              stroke={theme.chalk.hex}
              strokeOpacity={0.7}
              strokeWidth={2.6}
            />
          ) : null}
        </G>

        <Path
          d="M54 167l12 12m0-12-12 12m186-143 12 12m0-12-12 12"
          {...LINE}
          stroke={pen}
          strokeWidth={3.4}
        />
        <Path d={SPARK} fill={pen} transform="translate(277 95) scale(0.8)" />
        <Path d={SPARK} fill={pen} transform="translate(96 157) scale(0.7)" />
      </Svg>
    </View>
  )
}
