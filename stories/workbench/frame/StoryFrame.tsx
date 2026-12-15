import React, { createContext, useContext } from 'react'
import { View } from 'react-native'
import { SafeAreaFrameContext, SafeAreaInsetsContext } from 'react-native-safe-area-context'
import { TamaguiProvider, Theme } from 'tamagui'
import config from '../../../tamagui.config'
import { sportThemeKey } from '../../../lib/sportTamaguiTheme'
import { SPORT_NAMES, themeFor, tokenSport, type Scheme, type SportSlug } from './sports'

/** iPhone 17 Pro in points: the size every story is checked at. */
export const FRAME = { width: 402, height: 874 } as const
/** Dynamic Island top and home-indicator bottom, in points. */
export const FRAME_INSETS = { top: 62, bottom: 34, left: 0, right: 0 } as const

/** A literal colour a Tamagui colour prop accepts. */
export type FrameColor = `#${string}`

/** The sport's colours for the current scheme, from lib/sportTokens.ts. */
export interface FramePalette {
  /** The ground: the screen background. */
  background: FrameColor
  /** The board, a sport-tinted surface. */
  board: FrameColor
  /** The words: chalk on a chalkboard, ink on a whiteboard. */
  text: FrameColor
  /** The neutral button face. */
  button: FrameColor
  /** The pen. */
  marker: FrameColor
}

export interface FrameValue {
  sport: SportSlug
  /** The sport's display name, e.g. "Track (Sprints/Jumps)". */
  sportName: string
  /** False while lib/sportTokens.ts has no tokens of its own for this sport. */
  hasOwnTokens: boolean
  scheme: Scheme
  palette: FramePalette
}

const FrameContext = createContext<FrameValue | null>(null)

/** The current sport and scheme, from the Storybook toolbar. */
export function useFrame(): FrameValue {
  const value = useContext(FrameContext)
  if (!value)
    throw new Error('useFrame() needs a StoryFrame; stories get one from .storybook/preview')
  return value
}

const SAFE_AREA_FRAME = { x: 0, y: 0, ...FRAME }

export function framePalette(sport: SportSlug, scheme: Scheme): FramePalette {
  const t = themeFor(sport, scheme)
  const hex = (value: string) => value as FrameColor
  return {
    background: hex(t.instrumentBackground.hex),
    board: hex(t.boardSurface.hex),
    text: hex(scheme === 'chalkboard' ? t.chalk.hex : t.ink.hex),
    button: hex(t.button.hex),
    marker: hex(t.marker.hex),
  }
}

/**
 * The providers every story renders in: Tamagui with the app config on the
 * scheme's sport theme (chalkboard or whiteboard), the sport's palette, and
 * fixed safe-area insets.
 *
 * On web SafeAreaProvider replaces initialMetrics with measured zeros on
 * mount, so the frame provides the two contexts it would provide, directly.
 */
export function StoryFrame({
  sport,
  scheme,
  mode = 'phone',
  children,
}: {
  sport: SportSlug
  scheme: Scheme
  /** 'phone' locks to 402×874 (iPhone 17 Pro). 'fluid' fills the browser window for galleries/contact sheets. */
  mode?: 'phone' | 'fluid'
  children: React.ReactNode
}) {
  const palette = framePalette(sport, scheme)
  const value: FrameValue = {
    sport,
    sportName: SPORT_NAMES[sport],
    hasOwnTokens: tokenSport(sport) === sport,
    scheme,
    palette,
  }
  const frameStyle =
    mode === 'fluid'
      ? {
          width: '100%' as const,
          minHeight: FRAME.height,
          flex: 1,
          backgroundColor: palette.background,
        }
      : {
          width: FRAME.width,
          height: FRAME.height,
          backgroundColor: palette.background,
          overflow: 'hidden' as const,
        }
  return (
    <SafeAreaFrameContext.Provider value={SAFE_AREA_FRAME}>
      <SafeAreaInsetsContext.Provider value={FRAME_INSETS}>
        {/* Keep TamaguiProvider mounted across sport/scheme toolbar switches so
            scrollable stories keep their scroll position when comparing variants. */}
        <TamaguiProvider config={config} defaultTheme={scheme}>
          <Theme name={scheme}>
            <Theme name={sportThemeKey(sport)}>
              <FrameContext.Provider value={value}>
                <View testID="story-frame" style={frameStyle}>
                  {children}
                </View>
              </FrameContext.Provider>
            </Theme>
          </Theme>
        </TamaguiProvider>
      </SafeAreaInsetsContext.Provider>
    </SafeAreaFrameContext.Provider>
  )
}
