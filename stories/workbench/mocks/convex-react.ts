import { fn } from 'storybook/test'

// Stands in for 'convex/react' in Storybook (aliased in .storybook/main.ts).
// Storybook can't automock it: its entry re-exports with `export *`.
// Stories give these spies data in beforeEach; nothing talks to a backend.
export const useQuery = fn().mockName('useQuery')
export const useMutation = fn(() => fn()).mockName('useMutation')
export const useAction = fn(() => fn()).mockName('useAction')
export const useConvex = fn().mockName('useConvex')
export const useConvexAuth = fn(() => ({ isLoading: false, isAuthenticated: true })).mockName(
  'useConvexAuth'
)
export const usePaginatedQuery = fn(() => ({
  results: [],
  status: 'Exhausted',
  loadMore: fn(),
})).mockName('usePaginatedQuery')
export const useQueries = fn(() => ({})).mockName('useQueries')
export class ConvexReactClient {}
export function ConvexProvider({ children }: { children: unknown }) {
  return children
}
