import React from 'react'
import { act, render, screen } from '@testing-library/react-native'
import {
  clearMockCanvasCalls,
  mockCanvasCalls,
  recordMockCanvasCalls,
} from '../../../jest/skiaMock'
import { ALL_SPORTS, SCHEMES, type SportSlug } from '../../../lib/sportTokens'
import { BrokenKit } from '../BrokenKit'
import type { BrokenKitProps } from '../brokenKitProps'

const board = { width: 390, height: 420, ground: '#111', scheme: 'chalkboard' as const }
const kit = (props: Partial<BrokenKitProps> & { sport: SportSlug }) => (
  <BrokenKit {...board} fixing={false} still {...props} />
)

describe('BrokenKit', () => {
  beforeEach(() => recordMockCanvasCalls(true))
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

  it('draws once when still, and every frame when it moves, until it is gone', () => {
    jest.useFakeTimers()
    const pictures = () => {
      const before = mockCanvasCalls().length
      act(() => jest.advanceTimersByTime(200))
      return mockCanvasCalls().length > before
    }
    const view = render(kit({ sport: 'tennis' }))
    expect(mockCanvasCalls()).toContain('drawPath')
    expect(pictures()).toBe(false)
    view.rerender(kit({ sport: 'tennis', still: false }))
    expect(pictures()).toBe(true)
    view.unmount()
    expect(pictures()).toBe(false)
  })

  it('is hidden from screen readers: the words say what happened', () => {
    render(kit({ sport: 'tennis' }))
    expect(screen.queryByTestId('broken-kit')).toBeNull()
    expect(screen.getByTestId('broken-kit', { includeHiddenElements: true })).toBeTruthy()
  })
})
