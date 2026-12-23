import { Redirect } from 'expo-router'
import { LoadingGround } from '../components/launch/LoadingGround'
import { useFirstRunAccount } from '../hooks/useFirstRunEntryGuard'
import { useFirstRunDraft } from '../hooks/useFirstRunDraft'
import { rootRoute } from '../lib/firstRunRoutes'

export { EntryErrorBoundary as ErrorBoundary } from '../components/ScreenErrorBoundary'

/**
 * Where the app opens. Signed-in athletes with a program go to their tabs;
 * everyone else goes to the First Run at the step they last reached. See
 * `lib/firstRunRoutes.ts`.
 */
export default function IndexPage() {
  const account = useFirstRunAccount()
  const { draft, anothers } = useFirstRunDraft()

  const route = rootRoute({
    ...account,
    lastStep: anothers ? 'promise' : (draft?.lastStep ?? null),
  })

  if (!route) return <LoadingGround testID="root-loading" />

  return <Redirect href={route} />
}
