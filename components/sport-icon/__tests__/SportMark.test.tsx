import React from 'react'
import { render, screen } from '@testing-library/react-native'
import { Path } from 'react-native-svg'
import { ALL_SPORTS } from '../../../lib/sportTokens'
import { SPORT_MARKS } from '../../../lib/sportMarks'
import { SportMark, sportMarkWeights } from '../SportMark'

const INK = '#fb5d35'
const GROUND = '#1b1511'

type PathProps = {
  d: string
  fill?: string
  stroke?: string
  strokeWidth?: number
  fillOpacity?: number
}

function paths(): PathProps[] {
  return screen.UNSAFE_getAllByType(Path).map((node) => node.props as PathProps)
}

describe('SportMark', () => {
  it.each(ALL_SPORTS)('draws every layer of %s', (slug) => {
    render(<SportMark sport={slug} color={INK} ground={GROUND} testID="mark" />)
    const drawn = new Set(paths().map((p) => p.d))
    expect(SPORT_MARKS[slug].filter((layer) => !drawn.has(layer.d))).toEqual([])
  })

  it('leaves a line mark unfilled', () => {
    render(<SportMark sport="soccer" finish="line" color={INK} ground={GROUND} testID="mark" />)
    const body = paths().find((p) => p.d === SPORT_MARKS.soccer[0].d)
    expect(body).toMatchObject({ fill: 'none', stroke: INK })
  })

  it('fills a solid mark and cuts its seams out in the ground colour', () => {
    render(<SportMark sport="soccer" finish="solid" color={INK} ground={GROUND} testID="mark" />)
    const [body, patches, seams] = SPORT_MARKS.soccer.map((layer) =>
      paths().find((p) => p.d === layer.d)
    )
    expect(body).toMatchObject({ fill: INK, fillOpacity: 1 })
    expect(patches).toMatchObject({ fill: GROUND })
    expect(seams).toMatchObject({ stroke: GROUND })
  })

  it('tints the body at 18%', () => {
    render(<SportMark sport="football" finish="tint" color={INK} ground={GROUND} testID="mark" />)
    const body = paths().find((p) => p.d === SPORT_MARKS.football[0].d)
    expect(body).toMatchObject({ fill: INK, fillOpacity: 0.18 })
  })

  it('is hidden from screen readers', () => {
    render(<SportMark sport="golf" color={INK} ground={GROUND} testID="mark" />)
    expect(screen.queryByTestId('mark')).toBeNull()
    expect(screen.getByTestId('mark', { includeHiddenElements: true })).toBeTruthy()
  })

  it('accepts the name stored in Convex', () => {
    render(<SportMark sport="Track (Sprints/Jumps)" color={INK} ground={GROUND} testID="mark" />)
    expect(paths().map((p) => p.d)).toContain(SPORT_MARKS['track-sprints-jumps'][0].d)
  })

  it('keeps the picked weights at 60pt and up', () => {
    expect(sportMarkWeights(60)).toEqual({ outline: 2, seam: 1.4, fine: 1 })
    expect(sportMarkWeights(120)).toEqual({ outline: 2, seam: 1.4, fine: 1 })
  })

  it('holds a one point outline at 28pt', () => {
    const { outline, seam, fine } = sportMarkWeights(28)
    expect(
      [outline, seam, fine].map((units) => Math.round(((units * 28) / 100) * 10) / 10)
    ).toEqual([1, 0.7, 0.6])
  })
})
