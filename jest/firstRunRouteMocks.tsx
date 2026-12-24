/**
 * Shared state for First Run route tests: the router calls and what the
 * mocked expo-router hands out. Lives outside app/ so Expo Router never treats
 * it as a route. Each test file still declares its own `jest.mock` calls.
 */
import React from 'react'
import { Text } from 'react-native'

export const router = {
  push: jest.fn(),
  back: jest.fn(),
  replace: jest.fn(),
  dismissTo: jest.fn(),
  canGoBack: jest.fn(() => true),
}

/** The route's own params, e.g. `{ edit: '1' }` for a question opened from the finish. */
export const routeParams: { current: Record<string, string> } = { current: {} }

export function resetRouter() {
  routeParams.current = {}
  for (const fn of Object.values(router)) fn.mockClear()
  router.canGoBack.mockImplementation(() => true)
}

/** The expo-router mock: focus runs once on mount, Redirect prints its href. */
export function expoRouterMock() {
  const ReactActual = jest.requireActual('react') as typeof React
  return {
    useFocusEffect: (cb: () => void) => ReactActual.useEffect(cb, [cb]),
    useNavigation: () => ({ getState: () => undefined }),
    useRouter: () => router,
    useLocalSearchParams: () => routeParams.current,
    Redirect: ({ href }: { href: string | { pathname: string; params?: object } }) => (
      <Text testID="redirect">
        {typeof href === 'string'
          ? href
          : `${href.pathname}?${new URLSearchParams({ ...href.params })}`}
      </Text>
    ),
  }
}

/** Every string a rendered tree shows, joined, for copy checks. */
export function renderedText(tree: unknown): string {
  const out: string[] = []
  const walk = (node: unknown) => {
    if (node == null) return
    if (typeof node === 'string') out.push(node)
    else if (Array.isArray(node)) node.forEach(walk)
    else if (typeof node === 'object' && 'children' in (node as object))
      walk((node as { children: unknown }).children)
  }
  walk(tree)
  return out.join(' ')
}
