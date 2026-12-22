/**
 * Read-only lookups in the services the founder page shows next to Convex.
 *
 * Each one stands alone: a missing key or a failed request becomes a status
 * the page shows as unknown, never a zero. Only our own reasons are logged: a
 * runtime error can quote the key or the response.
 */

export type Source<T> =
  | { status: 'ok'; data: T }
  | { status: 'not_connected' }
  | { status: 'failed' }

type Env = Record<string, string | undefined>
type Fetcher = typeof fetch

const TIMEOUT_MS = 10_000

class Unavailable extends Error {}

async function getJson(fetcher: Fetcher, url: string, init: RequestInit) {
  const response = await fetcher(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) })
  // Any other success, such as 202 or 206, means the answer isn't all there
  if (response.status !== 200) throw new Unavailable(`status ${response.status}`)
  return { body: (await response.json()) as any, headers: response.headers }
}

async function source<T>(name: string, connected: boolean, read: () => Promise<T>) {
  if (!connected) return { status: 'not_connected' } as const
  try {
    return { status: 'ok', data: await read() } as const
  } catch (error) {
    console.error(
      `Founder page: ${name} unavailable:`,
      error instanceof Unavailable ? error.message : 'no usable answer'
    )
    return { status: 'failed' } as const
  }
}

// ── PostHog ──────────────────────────────────────────────────────────────────

const POSTHOG_QUERY_URL = 'https://us.posthog.com/api/projects/763488/query/'
const MAX_USAGE_ROWS = 5000

const screen = (...names: string[]) =>
  `countIf(event = '$screen' AND properties.screen_name IN (${names.map((n) => `'/(athlete)${n}'`).join(', ')}))`
const action = (name: string) => `countIf(event = '${name}')`

/** What the Usage tab lists, in order. The page finds each count by its key. */
export const USAGE_COLUMNS = {
  screens: `countIf(event = '$screen')`,
  today: screen('', '/index'),
  program: screen('/program'),
  history: screen('/history'),
  profile: screen('/profile'),
  settings: screen('/settings'),
  science: screen('/training-science', '/training-science/index'),
  opened: action('workout_opened'),
  started: action('workout_started'),
  paused: action('workout_paused'),
  left: action('workout_abandoned'),
}
export type UsageKey = keyof typeof USAGE_COLUMNS
export type UsageRow = {
  userId: string
  day: string
  seenAt: number
  counts: Record<UsageKey, number>
}

const isDay = (value: unknown): value is string =>
  typeof value === 'string' &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(Date.parse(`${value}T00:00:00Z`))

const USAGE_KEYS = Object.keys(USAGE_COLUMNS) as UsageKey[]

/** Per account and Pacific day, for the last 28 days. Accounts are opaque Convex IDs. */
export const USAGE_QUERY = `SELECT distinct_id,
  toString(toDate(toTimeZone(timestamp, 'America/Los_Angeles'))) AS day,
  toUnixTimestamp(max(timestamp)) AS seen_at,
  ${USAGE_KEYS.map((key) => `${USAGE_COLUMNS[key]} AS n_${key}`).join(',\n  ')}
FROM events
WHERE properties.$is_identified = true AND timestamp >= now() - INTERVAL 29 DAY
  AND ((event = '$screen' AND startsWith(properties.screen_name, '/(athlete)'))
    OR event IN ('workout_opened', 'workout_started', 'workout_paused', 'workout_abandoned'))
GROUP BY distinct_id, day ORDER BY day DESC LIMIT ${MAX_USAGE_ROWS}`

export function readUsage(env: Env, fetcher: Fetcher = fetch): Promise<Source<UsageRow[]>> {
  const key = env.POSTHOG_QUERY_KEY
  return source('PostHog', !!key, async () => {
    const { body } = await getJson(fetcher, POSTHOG_QUERY_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: { kind: 'HogQLQuery', query: USAGE_QUERY } }),
    })
    // A cut-off answer would undercount without saying so
    if (
      !Array.isArray(body?.results) ||
      body.error ||
      body.query_status?.complete === false ||
      body.hasMore ||
      body.results.length >= MAX_USAGE_ROWS
    )
      throw new Unavailable('incomplete result')
    return body.results.map((row: unknown[]): UsageRow => {
      const [userId, day, seenAt, ...counts] = row
      if (
        typeof userId !== 'string' ||
        !isDay(day) ||
        typeof seenAt !== 'number' ||
        counts.length !== USAGE_KEYS.length ||
        !counts.every((count) => typeof count === 'number')
      )
        throw new Unavailable('unexpected row')
      return {
        userId,
        day,
        seenAt: seenAt * 1000,
        counts: Object.fromEntries(USAGE_KEYS.map((k, i) => [k, counts[i]])) as UsageRow['counts'],
      }
    })
  })
}

// ── Sentry ───────────────────────────────────────────────────────────────────

const SENTRY_LIMIT = 100
const SENTRY_URL =
  'https://sentry.io/api/0/organizations/asrafit/issues/?' +
  new URLSearchParams({
    query: 'is:unresolved',
    environment: 'production',
    statsPeriod: '24h',
    limit: String(SENTRY_LIMIT),
  }).toString()

export function readErrors(
  env: Env,
  fetcher: Fetcher = fetch
): Promise<Source<{ count: number; more: boolean }>> {
  const token = env.SENTRY_READ_TOKEN
  return source('Sentry', !!token, async () => {
    const { body: issues, headers } = await getJson(fetcher, SENTRY_URL, {
      headers: { Authorization: `Bearer ${token}` },
    })
    if (!Array.isArray(issues)) throw new Unavailable('unexpected answer')
    const more =
      issues.length >= SENTRY_LIMIT ||
      /rel="next";\s*results="true"/.test(headers.get('link') ?? '')
    if (more && issues.length === 0) throw new Unavailable('incomplete result')
    return { count: issues.length, more }
  })
}

// ── Notion go/no-go list ─────────────────────────────────────────────────────

/** `parent` boxes hold the boxes that follow them. */
export type LaunchCheck = { text: string; done: boolean; parent: boolean }
export type LaunchGroup = { title: string; checks: LaunchCheck[] }
/** A section with a higher `rank` than the one before it sits inside that one. */
export type LaunchSection = { title: string; rank: number; groups: LaunchGroup[] }

type Block = {
  id: string
  type: string
  has_children?: boolean
  children?: Block[]
  [type: string]: any
}

const plain = (block: Block): string =>
  ((block[block.type]?.rich_text ?? []) as { plain_text?: string }[])
    .map((part) => part.plain_text ?? '')
    .join('')
    .replace(/\s+/g, ' ')
    .trim()

const isBold = (block: Block) => {
  const parts = ((block.paragraph?.rich_text ?? []) as any[]).filter((p) => p.plain_text?.trim())
  return parts.length > 0 && parts.every((part) => part.annotations?.bold)
}

/** iPhone and iPad keep their small i. */
const capital = (text: string) =>
  /^i[A-Z]/.test(text) ? text : text.charAt(0).toUpperCase() + text.slice(1)

/** Notion's list is written as running text, so a box can end in a comma. */
const tidy = (text: string) => capital(text.replace(/^[·\s]+|(\s+and)?[\s,;.]*$/g, ''))

/**
 * Reads the boxes out of the page. A heading starts a section, a bold line
 * names whose boxes follow. A box holding other boxes is one check too: it
 * needs its own tick, as the page asks for every box. Boxes count wherever
 * they sit, and a section left without boxes stays in the list, so the page
 * can tell an emptied section from a finished one.
 */
export function launchSections(blocks: Block[]): LaunchSection[] {
  const sections: LaunchSection[] = []
  let owner = ''

  const add = (check: LaunchCheck) => {
    if (sections.length === 0) sections.push({ title: '', rank: 0, groups: [] })
    const { groups } = sections[sections.length - 1]
    let group = groups.find((g) => g.title === owner)
    if (!group) groups.push((group = { title: owner, checks: [] }))
    group.checks.push(check)
  }

  const walk = (list: Block[], depth = 0) => {
    for (const block of list) {
      const level = /^heading_(\d)$/.exec(block.type)?.[1]
      if (level) {
        sections.push({
          title: plain(block).replace(/^\d+\s*[·.:)]\s*/, ''),
          rank: depth * 10 + Number(level),
          groups: [],
        })
        owner = ''
      } else if (block.type === 'paragraph' && isBold(block)) {
        owner = plain(block)
      }
      if (block.type === 'to_do') {
        // A box with no words still has to be ticked
        const text = tidy(plain(block)) || 'Box with no text'
        const parent = (block.children ?? []).some((child) => child.type === 'to_do')
        add({ text, done: block.to_do.checked === true, parent })
      }
      walk(block.children ?? [], depth + 1)
    }
  }
  walk(blocks)
  return sections
}

const NOTION_VERSION = '2022-06-28'
/** Other pages keep their own boxes. */
const OTHER_PAGES = new Set(['child_page', 'child_database'])
const NOTION_AT_ONCE = 3
const MAX_NOTION_REQUESTS = 60

export function readLaunchList(
  env: Env,
  fetcher: Fetcher = fetch
): Promise<Source<{ url: string; sections: LaunchSection[] }>> {
  const token = env.NOTION_READ_TOKEN
  const page = env.FOUNDER_LAUNCH_PAGE_ID?.replace(/-/g, '')
  return source('Notion', !!token && !!page, async () => {
    if (!/^[0-9a-f]{32}$/i.test(page!))
      throw new Unavailable('FOUNDER_LAUNCH_PAGE_ID is not a page ID')
    let requests = 0
    const children = async (id: string): Promise<Block[]> => {
      const blocks: Block[] = []
      let cursor: string | null = null
      do {
        if (++requests > MAX_NOTION_REQUESTS) throw new Unavailable('page too large')
        const query = new URLSearchParams({ page_size: '100' })
        if (cursor) query.set('start_cursor', cursor)
        const { body } = await getJson(
          fetcher,
          `https://api.notion.com/v1/blocks/${encodeURIComponent(id)}/children?${query}`,
          { headers: { Authorization: `Bearer ${token}`, 'Notion-Version': NOTION_VERSION } }
        )
        // Missing any of these could hide a box that isn't ticked
        if (
          !Array.isArray(body?.results) ||
          typeof body.has_more !== 'boolean' ||
          (body.has_more && !body.next_cursor) ||
          body.results.some((block: Block) => typeof block.has_children !== 'boolean')
        )
          throw new Unavailable('incomplete result')
        blocks.push(...body.results)
        cursor = body.has_more ? body.next_cursor : null
      } while (cursor)
      const nested = blocks.filter((block) => block.has_children && !OTHER_PAGES.has(block.type))
      // A few at a time: Notion allows about three requests a second
      for (let i = 0; i < nested.length; i += NOTION_AT_ONCE)
        await Promise.all(
          nested.slice(i, i + NOTION_AT_ONCE).map(async (block) => {
            block.children = await children(block.id)
          })
        )
      return blocks
    }
    const sections = launchSections(await children(page!))
    if (!sections.some((section) => section.groups.length > 0))
      throw new Unavailable('no boxes found')
    return { url: `https://app.notion.com/p/${page}`, sections }
  })
}

// ── GitHub ───────────────────────────────────────────────────────────────────

const DAY_MS = 86_400_000
/** How far back the Work tab goes, in days: open pull requests with a change, and merged ones. */
const ACTIVE_DAYS = 14
const MERGED_DAYS = 7
const MAX_GITHUB_PAGES = 5

/** `more`: the list goes on past what we read. */
type Listed<T> = { items: T[]; more: boolean }
export type Work = {
  issues: Listed<{ number: number; title: string; labels: string[] }>
  open: Listed<{ number: number; title: string; draft: boolean }>
  merged: Listed<{ number: number; title: string; at: number }>
}

const BY_UPDATE = 'orderBy: {field: UPDATED_AT, direction: DESC}'
const WORK_LISTS = {
  issues:
    'issues(states: OPEN, PAGE) { nodes { number title labels(first: 100) { nodes { name } } }',
  open: `pullRequests(states: OPEN, ${BY_UPDATE}, PAGE) { nodes { number title isDraft updatedAt }`,
  merged: `pullRequests(states: MERGED, ${BY_UPDATE}, PAGE) { nodes { number title mergedAt updatedAt }`,
}

const dated = (value: unknown) => Number.isFinite(Date.parse(String(value)))
/** What each list's entries must hold. One bad entry makes the whole list unknown, not shorter. */
const WORK_ENTRY: Record<keyof typeof WORK_LISTS, (node: any) => boolean> = {
  issues: ({ labels }) =>
    Array.isArray(labels?.nodes) &&
    labels.nodes.every((label: any) => typeof label?.name === 'string'),
  open: ({ isDraft, updatedAt }) => typeof isDraft === 'boolean' && dated(updatedAt),
  merged: ({ mergedAt, updatedAt }) => dated(mergedAt) && dated(updatedAt),
}

export function readWork(env: Env, now: number, fetcher: Fetcher = fetch): Promise<Source<Work>> {
  const token = env.GITHUB_READ_TOKEN
  return source('GitHub', !!token, async () => {
    /** Newest change first, until the list ends or the rest is older than `since`. */
    const list = async (name: keyof typeof WORK_LISTS, since = 0): Promise<Listed<any>> => {
      const items: any[] = []
      let after: string | null = null
      for (let page = 0; page < MAX_GITHUB_PAGES; page++) {
        const query = `query($after: String) { repository(owner: "ahmadao2214", name: "asrafit") { list: ${WORK_LISTS[
          name
        ].replace('PAGE', 'first: 100, after: $after')} pageInfo { hasNextPage endCursor } } } }`
        const { body } = await getJson(fetcher, 'https://api.github.com/graphql', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
            'User-Agent': 'founder-page',
          },
          body: JSON.stringify({ query, variables: { after } }),
        })
        const found: any = body?.data?.repository?.list
        const valid = (node: any) =>
          Number.isInteger(node?.number) && typeof node.title === 'string' && WORK_ENTRY[name](node)
        if (
          body?.errors ||
          !Array.isArray(found?.nodes) ||
          !found.nodes.every(valid) ||
          typeof found.pageInfo?.hasNextPage !== 'boolean'
        )
          throw new Unavailable('incomplete result')
        items.push(...found.nodes)
        const { hasNextPage, endCursor }: any = found.pageInfo
        if (!hasNextPage || Date.parse(items.at(-1)?.updatedAt) < since)
          return { items, more: false }
        if (!endCursor || endCursor === after) throw new Unavailable('incomplete result')
        after = endCursor
      }
      return { items, more: true }
    }
    const active = now - ACTIVE_DAYS * DAY_MS
    const recent = now - MERGED_DAYS * DAY_MS
    const [issues, open, merged] = await Promise.all([
      list('issues'),
      list('open', active),
      list('merged', recent),
    ])
    return {
      issues: {
        more: issues.more,
        items: issues.items.map(({ number, title, labels }) => ({
          number,
          title,
          labels: labels.nodes.map((label: { name: string }) => label.name),
        })),
      },
      open: {
        more: open.more,
        items: open.items
          .filter((pull) => Date.parse(pull.updatedAt) >= active)
          .map(({ number, title, isDraft }) => ({ number, title, draft: isDraft })),
      },
      merged: {
        more: merged.more,
        items: merged.items
          .map(({ number, title, mergedAt }) => ({ number, title, at: Date.parse(mergedAt) }))
          .filter((pull) => pull.at >= recent)
          .sort((a, b) => b.at - a.at),
      },
    }
  })
}
