import { useEffect, useMemo, useState } from 'react'
import { useQueries } from 'convex/react'
import {
  getFunctionName,
  type FunctionArgs,
  type FunctionReference,
  type FunctionReturnType,
} from 'convex/server'
import { captureBoundaryError } from '../lib/sentry'

/**
 * A query for something the athlete can do without, such as the app tour. `useQuery` throws when
 * its query fails, which takes the screens around it down. This stays `undefined`, as if still
 * loading, and reports the failure under `name`.
 *
 * It also lets go of the failed query: Convex runs one again only once nobody holds it, so holding
 * on would leave a screen's "Try again" with the same error. It asks again after a `'skip'`.
 */
export function useOptionalQuery<Query extends FunctionReference<'query'>>(
  query: Query,
  args: FunctionArgs<Query> | 'skip',
  name: string
): FunctionReturnType<Query> | undefined {
  const key = args === 'skip' ? null : `${getFunctionName(query)} ${JSON.stringify(args)}`
  const [failedKey, setFailedKey] = useState<string | null>(null)
  if (key === null && failedKey !== null) setFailedKey(null)

  const asking = key !== null && key !== failedKey
  const requests = useMemo(
    () => (asking ? { answer: { query, args: args as FunctionArgs<Query> } } : {}),
    // The query reference and the arguments are new objects on every render; the key says whether they changed
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [asking, key]
  )
  const { answer } = useQueries(requests as Parameters<typeof useQueries>[0])
  const error = answer instanceof Error ? answer : null

  useEffect(() => {
    if (!error) return
    captureBoundaryError(error, { boundary: name })
    setFailedKey(key)
  }, [error, key, name])

  return error ? undefined : answer
}
