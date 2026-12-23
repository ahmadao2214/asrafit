import React from 'react'
import { act, render, screen } from '@testing-library/react-native'
import {
  clearMockCanvasCalls,
  mockCanvasCalls,
  recordMockCanvasCalls,
} from '../../../jest/skiaMock'
import { ALL_SPORTS, SCHEMES, type SportSlug } from '../../../lib/sportTokens'
import * as kits from '../../../lib/brokenKit'

const mockReport = jest.fn()
jest.mock('../../../lib/sentry', () => ({
  captureBoundaryError: (...args: unknown[]) => mockReport(...args),
}))

import { BrokenKit } from '../BrokenKit'
import type { BrokenKitProps } from '../brokenKitProps'

const board = { width: 390, height: 420, ground: '#111', scheme: 'chalkboard' as const }
const kit = (props: Partial<BrokenKitProps> & { sport: SportSlug }) => (
  <BrokenKit {...board} fixing={false} still {...props} />
)

describe('BrokenKit', () => {
  beforeEach(() => {
    mockReport.mockClear()
    recordMockCanvasCalls(true)
  })
  afterEach(() => {
    recordMockCanvasCalls(false)
    jest.useRealTimers()
  })

  it.each(SCHEMES)('draws every sport’s kit with Skia on the %s', (scheme) => {
    const undrawn = ALL_SPORTS.filter((sport) => {
      clearMockCanvasCalls()
      render(kit({ sport, scheme })).unmount()
      const saved = mockCanvasCalls().filter((call) => call === 'save' || call === 'saveLayer')
      const restored = mockCanvasCalls().filter((call) => call === 'restore')
      return !mockCanvasCalls().includes('drawPath') || saved.length !== restored.length
    })
    expect(undrawn).toEqual([])
  })

  /** Whether anything is drawn in the next stretch of time. */
  const draws = (ms = 200) => {
    clearMockCanvasCalls()
    act(() => jest.advanceTimersByTime(ms))
    return mockCanvasCalls().length > 0
  }

  it('draws once when still, and every frame when it moves, until it is gone', () => {
    jest.useFakeTimers()
    const view = render(kit({ sport: 'swimming' }))
    expect(mockCanvasCalls()).toContain('drawPath')
    expect(draws()).toBe(false)
    view.rerender(kit({ sport: 'swimming', still: false }))
    expect(draws()).toBe(true)
    view.unmount()
    expect(draws()).toBe(false)
  })

  it('stops drawing once the kit is at rest, unless something in it keeps moving', () => {
    jest.useFakeTimers()
    const rested = render(kit({ sport: 'tennis', still: false }))
    draws(kits.KIT_REST_MS + 100)
    expect(draws()).toBe(false)
    // And again for the mend
    rested.rerender(kit({ sport: 'tennis', still: false, fixing: true }))
    expect(draws()).toBe(true)
    rested.unmount()
    render(kit({ sport: 'swimming', still: false }))
    draws(kits.KIT_REST_MS + 100)
    expect(draws()).toBe(true)
  })

  it.each([
    ['the first frame', 1],
    ['a later frame', 4],
  ])('reports a drawing that throws on %s once, and the screen stays', (_, frame) => {
    jest.useFakeTimers()
    let count = 0
    const draw = jest.spyOn(kits, 'drawBrokenKit').mockImplementation(() => {
      if (++count >= frame) throw new Error('no such shape')
    })
    const view = render(kit({ sport: 'tennis', still: false }))
    draws()
    view.rerender(kit({ sport: 'tennis', still: false, fixing: true }))
    draws()
    expect(mockReport.mock.calls).toEqual([
      [expect.objectContaining({ message: 'no such shape' }), { boundary: 'broken-kit' }],
    ])
    expect(screen.getByTestId('broken-kit', { includeHiddenElements: true })).toBeTruthy()
    draw.mockRestore()
  })

  it('is hidden from screen readers: the words say what happened', () => {
    render(kit({ sport: 'tennis' }))
    expect(screen.queryByTestId('broken-kit')).toBeNull()
    expect(screen.getByTestId('broken-kit', { includeHiddenElements: true })).toBeTruthy()
  })
})
