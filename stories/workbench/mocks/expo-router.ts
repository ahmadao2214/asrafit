import { fn } from 'storybook/test'

// Stands in for 'expo-router' in Storybook (aliased in .storybook/main.ts).
// Storybook's automocker can't handle its CommonJS build (`exports is not defined`).
const routerApi = () => ({
  push: fn(),
  replace: fn(),
  back: fn(),
  navigate: fn(),
  canGoBack: () => false,
})

export const router = routerApi()
export const useRouter = fn(routerApi).mockName('useRouter')
export const useIsFocused = fn(() => true).mockName('useIsFocused')
export const useLocalSearchParams = fn(() => ({})).mockName('useLocalSearchParams')
export const useGlobalSearchParams = fn(() => ({})).mockName('useGlobalSearchParams')
export const usePathname = fn(() => '/').mockName('usePathname')
export const useSegments = fn(() => []).mockName('useSegments')
export const useFocusEffect = fn().mockName('useFocusEffect')
export const useNavigation = fn(() => ({ setOptions: fn(), addListener: fn(() => fn()) })).mockName(
  'useNavigation'
)
export function Link({ children }: { children: unknown }) {
  return children
}
export function Redirect() {
  return null
}
