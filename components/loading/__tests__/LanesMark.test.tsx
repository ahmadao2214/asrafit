import React from 'react'
import { render } from '@testing-library/react-native'
import {
  clearMockCanvasCalls,
  mockCanvasCalls,
  recordMockCanvasCalls,
} from '../../../jest/skiaMock'
import { LANES_LOOP_MS } from '../../../lib/loadingLanes'
import type { Scheme } from '../../../lib/sportTokens'
import { LanesMark } from '../LanesMark'
import { LanesMark as WebLanesMark } from '../LanesMark.web'

const BOARD = { sport: 'soccer', width: 390, height: 800, size: 280, centerY: 344 } as const
const MID_LOOP = LANES_LOOP_MS * 0.4
const SCHEMES: readonly Scheme[] = ['chalkboard', 'whiteboard']

describe('the loading mark on a phone', () => {
  beforeEach(() => recordMockCanvasCalls(true))
  afterEach(() => recordMockCanvasCalls(false))

  /** Lines drawn, less the smudge of the last drawing, which is always there. */
  const linesAt = (scheme: Scheme, props: { startMs?: number; still?: boolean }) => {
    const paths = (more: typeof props) => {
      clearMockCanvasCalls()
      render(<LanesMark {...BOARD} scheme={scheme} {...more} />).unmount()
      return mockCanvasCalls().filter((call) => call === 'drawPath').length
    }
    return paths(props) - paths({ startMs: 0 })
  }

  it.each(SCHEMES)('draws its lines on the %s, moving and still', (scheme) => {
    expect(linesAt(scheme, { startMs: MID_LOOP })).toBeGreaterThan(5)
    expect(linesAt(scheme, { still: true })).toBeGreaterThan(5)
  })

  it('drops dust from the chalk while it draws, and none once it is still', () => {
    const specks = (scheme: Scheme, props: { startMs?: number; still?: boolean }) => {
      clearMockCanvasCalls()
      render(<LanesMark {...BOARD} scheme={scheme} {...props} />).unmount()
      return mockCanvasCalls().filter((call) => call === 'drawRect').length
    }
    expect(specks('chalkboard', { startMs: MID_LOOP })).toBeGreaterThan(0)
    expect(specks('chalkboard', { still: true })).toBe(0)
    expect(specks('whiteboard', { startMs: MID_LOOP })).toBe(0)
  })
})

describe('the loading mark in the browser', () => {
  const calls: string[] = []
  const context = () => {
    const pattern = { setTransform: () => {} }
    return new Proxy({} as Record<string, unknown>, {
      get: (own, key: string) => {
        if (key in own) return own[key]
        return (...args: number[]) => {
          calls.push(key)
          if (key === 'getTransform') return { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }
          if (key === 'createPattern') return pattern
          if (key === 'createImageData')
            return { data: new Uint8ClampedArray(args[0] * args[1] * 4) }
        }
      },
    })
  }
  const canvas = () => {
    const only = context()
    return { width: 0, height: 0, getContext: () => only }
  }
  const page = globalThis as Record<string, unknown>
  const before = { document: page.document, Path2D: page.Path2D, DOMMatrix: page.DOMMatrix }
  beforeEach(() => {
    page.document = { createElement: canvas }
    page.Path2D = class {}
    page.DOMMatrix = class {}
    // One frame is enough
    jest.spyOn(globalThis, 'requestAnimationFrame').mockReturnValue(0)
  })
  afterEach(() => {
    Object.assign(page, before)
    jest.restoreAllMocks()
  })

  const count = (call: string, scheme: Scheme, props: { startMs?: number; still?: boolean }) => {
    calls.length = 0
    render(<WebLanesMark {...BOARD} scheme={scheme} {...props} />, {
      createNodeMock: canvas,
    }).unmount()
    return calls.filter((made) => made === call).length
  }

  it.each(SCHEMES)('draws its lines on the %s, moving and still', (scheme) => {
    const smudge = count('stroke', scheme, { startMs: 0 })
    expect(count('stroke', scheme, { startMs: MID_LOOP }) - smudge).toBeGreaterThan(5)
    expect(count('stroke', scheme, { still: true }) - smudge).toBeGreaterThan(5)
  })

  it('puts the chalk on the board', () => {
    expect(count('drawImage', 'chalkboard', { still: true })).toBeGreaterThan(0)
  })
})
