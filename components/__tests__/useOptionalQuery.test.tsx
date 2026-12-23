import React from 'react'
import { act, renderHook } from '@testing-library/react-native'
import { ConvexProvider, type ConvexReactClient } from 'convex/react'
import { makeFunctionReference } from 'convex/server'
import { useOptionalQuery } from '../../hooks/useOptionalQuery'

const mockReport = jest.fn()
jest.mock('../../lib/sentry', () => ({
  captureBoundaryError: (...args: unknown[]) => mockReport(...args),
}))

const query = makeFunctionReference<'query', Record<string, never>, string>('tour:state')

/** Convex's own `useQueries` runs here, over a client that answers what the test says. */
let answer: () => string | undefined
const holders = new Set<() => void>()
const client = {
  watchQuery: () => ({
    localQueryResult: () => answer(),
    onUpdate: (callback: () => void) => {
      holders.add(callback)
      return () => holders.delete(callback)
    },
    journal: () => undefined,
  }),
} as unknown as ConvexReactClient

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <ConvexProvider client={client}>{children}</ConvexProvider>
)
const ask = (args: Record<string, never> | 'skip' = {}) =>
  renderHook((props: Record<string, never> | 'skip') => useOptionalQuery(query, props, 'tour'), {
    wrapper,
    initialProps: args,
  })
const fail = () => {
  throw new Error('Server Error')
}

describe('useOptionalQuery', () => {
  beforeEach(() => {
    mockReport.mockClear()
    holders.clear()
  })

  it('returns what the query answers, and asks nothing for skip', () => {
    answer = () => 'ready'
    expect(ask().result.current).toBe('ready')
    expect(holders.size).toBe(1)
    holders.clear()
    expect(ask('skip').result.current).toBeUndefined()
    expect(holders.size).toBe(0)
  })

  it('stays undefined when the query fails, reports it once and lets go of it', () => {
    answer = () => 'ready'
    const { result, rerender } = ask()
    answer = fail
    act(() => holders.forEach((update) => update()))
    expect(result.current).toBeUndefined()
    rerender({})
    expect(mockReport).toHaveBeenCalledTimes(1)
    expect(mockReport).toHaveBeenCalledWith(expect.any(Error), { boundary: 'tour' })
    expect(holders.size).toBe(0)
  })

  it('asks again after a skip', () => {
    answer = fail
    const { result, rerender } = ask()
    expect(result.current).toBeUndefined()
    answer = () => 'ready'
    rerender('skip')
    rerender({})
    expect(result.current).toBe('ready')
  })
})
