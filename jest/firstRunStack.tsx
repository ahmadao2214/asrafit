/**
 * A First Run test stack that behaves like the native one. Lives outside app/
 * so Expo Router never treats it as a route. Each test file declares its own
 * `jest.mock('expo-router', …)` with `stackRouterMock()` and hands its pages
 * to `StackApp`.
 */
import React, { createContext, useContext, useEffect, useSyncExternalStore } from 'react'
import { Text, View } from 'react-native'

// A real stack, as the native one keeps it: the pages behind stay mounted, and
// only the one in front runs its focus effects.
interface Entry {
  key: number
  pathname: string
  params: Record<string, string>
}
type Target = string | { pathname: string; params?: Record<string, string> }
export const stack = {
  entries: [] as Entry[],
  listeners: new Set<() => void>(),
  next: 0,
  set(entries: Entry[]) {
    stack.entries = entries
    stack.listeners.forEach((listener) => listener())
  },
  entry(to: Target): Entry {
    const { pathname, params = {} } = typeof to === 'string' ? { pathname: to } : to
    return { key: stack.next++, pathname, params }
  },
}
const StackPage = createContext<Entry | null>(null)
const stackRouter = {
  push: (to: Target) => stack.set([...stack.entries, stack.entry(to)]),
  replace: (to: Target) => stack.set([...stack.entries.slice(0, -1), stack.entry(to)]),
  back: () => stack.set(stack.entries.slice(0, -1)),
  canGoBack: () => stack.entries.length > 1,
  dismiss: (count = 1) => stack.set(stack.entries.slice(0, -count)),
  // Pops to the page, or takes this page's place when it isn't in the stack.
  dismissTo: (to: Target) => {
    const target = stack.entry(to)
    const at = stack.entries.findLastIndex((entry) => entry.pathname === target.pathname)
    if (at === -1) stackRouter.replace(to)
    else {
      const kept = { ...stack.entries[at], params: target.params }
      stack.set([...stack.entries.slice(0, at), kept])
    }
  },
}
const useStackFocus = (effect: () => void | (() => void)) => {
  const page = useContext(StackPage)
  // Outside a page (the layout, the root index) is always in front.
  const front = !page || stack.entries.at(-1)?.key === page.key
  useEffect(() => (front ? effect() : undefined), [effect, front])
}
/** The expo-router mock: focus follows the page in front, Redirect replaces it. */
export function stackRouterMock() {
  return {
    useFocusEffect: useStackFocus,
    useRouter: () => stackRouter,
    useNavigation: () => ({
      getState: () => ({
        routes: stack.entries.map(({ pathname }) => ({ name: pathname.split('/').at(-1) })),
      }),
    }),
    useLocalSearchParams: () => useContext(StackPage)?.params ?? {},
    Redirect: ({ href }: { href: Target }) => {
      useStackFocus(() => stackRouter.replace(href))
      return null
    },
  }
}

/** Every page in the stack, the front one marked. */
export function StackApp({ pages }: { pages: Record<string, React.ComponentType> }) {
  const entries = useSyncExternalStore(
    (listener) => {
      stack.listeners.add(listener)
      return () => stack.listeners.delete(listener)
    },
    () => stack.entries
  )
  return entries.map((entry, i) => {
    const Page = pages[entry.pathname]
    return (
      <StackPage.Provider key={entry.key} value={entry}>
        <View testID={i === entries.length - 1 ? 'front' : 'behind'}>
          {Page ? <Page /> : <Text>{entry.pathname}</Text>}
        </View>
      </StackPage.Provider>
    )
  })
}

/** The routes in the stack, e.g. `['reveal', 'about?edit']`. */
export const stackPath = () =>
  stack.entries.map(
    ({ pathname, params }) => pathname.replace('/(first-run)/', '') + (params.edit ? '?edit' : '')
  )
