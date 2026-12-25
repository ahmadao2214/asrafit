import React from 'react'
import { render, screen } from '@testing-library/react-native'
import { Path } from 'react-native-svg'
import { ALL_SPORTS, SCHEMES, sportTheme } from '../../../../lib/sportTokens'
import { HistoryEmptyArt } from '../HistoryEmptyArt'
import { gearArt, HALFTONE } from '../historyGear'

type PathProps = { d: string; fill?: string; stroke?: string }

const paths = () => screen.UNSAFE_getAllByType(Path).map((node) => node.props as PathProps)

describe('gearArt', () => {
  it('gives every sport a drawing of its own', () => {
    // Golf and field hockey are both played with a dimpled ball
    const drawings = ALL_SPORTS.map((sport) => JSON.stringify(gearArt(sport).layers))
    expect(new Set(drawings).size).toBe(ALL_SPORTS.length - 1)
    expect(gearArt('golf').layers).toEqual(gearArt('field-hockey').layers)
    expect(ALL_SPORTS.filter((sport) => gearArt(sport).layers[0]?.kind !== 'body')).toEqual([])
  })

  it('takes the names Convex stores, old ones too', () => {
    expect(gearArt('Track (Sprints/Jumps)')).toEqual(gearArt('track-sprints-jumps'))
    expect(gearArt('Cross Country')).toEqual(gearArt('running'))
  })

  it.each(['Underwater Hockey', ''])(
    'draws the kettlebell for a sport it does not know: "%s"',
    (name) => {
      expect(gearArt(name)).toEqual(gearArt('general-fitness'))
    }
  )

  it('keeps the halftone inside the picture', () => {
    const dots = HALFTONE.flatMap(({ d }) =>
      Array.from(d.matchAll(/M(\d+) (\d+)h/g), ([, x, y]) => [Number(x), Number(y)])
    )
    expect(dots.length).toBeGreaterThan(400)
    expect(dots.filter(([x, y]) => x < 56 || x > 228 || y < 14 || y > 177)).toEqual([])
  })
})

describe('HistoryEmptyArt', () => {
  it.each(ALL_SPORTS)('draws every layer of %s, on both boards, in token colours', (sport) => {
    for (const scheme of SCHEMES) {
      const view = render(<HistoryEmptyArt sport={sport} scheme={scheme} />)
      const drawn = paths()
      const { marker, ink, chalk } = sportTheme(sport, scheme)
      const tokens = [marker.hex, ink.hex, chalk.hex, 'none', undefined]
      expect(gearArt(sport).layers.filter(({ d }) => !drawn.some((p) => p.d === d))).toEqual([])
      expect(drawn.filter((p) => !tokens.includes(p.fill) || !tokens.includes(p.stroke))).toEqual(
        []
      )
      view.unmount()
    }
  })

  it.each(SCHEMES)('keeps a soccer ball white with dark panels on a %s', (scheme) => {
    render(<HistoryEmptyArt sport="soccer" scheme={scheme} />)
    const { chalk, ink } = sportTheme('soccer', scheme)
    const [body, panels] = gearArt('soccer').layers.map(({ d }) => paths().find((p) => p.d === d))
    expect(body?.fill).toBe(chalk.hex)
    expect(panels?.fill).toBe(ink.hex)
  })

  it('is hidden from screen readers', () => {
    render(<HistoryEmptyArt sport="soccer" scheme="chalkboard" testID="art" />)
    expect(screen.queryByTestId('art', { includeHiddenElements: false })).toBeNull()
    expect(screen.getByTestId('art', { includeHiddenElements: true })).toBeTruthy()
  })
})
