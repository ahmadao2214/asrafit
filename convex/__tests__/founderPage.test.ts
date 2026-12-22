import { internal } from '../_generated/api'
import { convexTest } from 'convex-test'
import schema from '../schema'
import type { Id } from '../_generated/dataModel'
import { convexModules } from '../../jest/convexModules'
import { ISSUER, jwksFetch, makeKey, sign, type SigningKey } from '../../jest/clerkTokens'
import { clearJwksCache } from '../clerkOAuth'
import { FOUNDER_CODE_MAX_AGE_MINUTES, FOUNDER_ORIGIN, mailbox } from '../founderAccess'
import {
  USAGE_COLUMNS,
  launchSections,
  readErrors,
  readLaunchList,
  readUsage,
  readWork,
} from '../founderSources'

const modules = convexModules()
const DAY = 24 * 60 * 60 * 1000
const realFetch = globalThis.fetch
const savedEnv = { ...process.env }

let key: SigningKey
let strangerKey: SigningKey
beforeAll(async () => {
  key = await makeKey('ins_founder')
  strangerKey = await makeKey('ins_founder')
})

const quiet = { error: console.error, warn: console.warn }
beforeEach(() => {
  clearJwksCache()
  process.env.CLERK_JWT_ISSUER_DOMAIN = ISSUER
  for (const name of [
    'FOUNDER_USER_IDS',
    'FOUNDER_TEST_USER_IDS',
    'FOUNDER_LAUNCH_PAGE_ID',
    'POSTHOG_QUERY_KEY',
    'SENTRY_READ_TOKEN',
    'NOTION_READ_TOKEN',
    'GITHUB_READ_TOKEN',
  ])
    delete process.env[name]
  globalThis.fetch = jwksFetch([key]).fetcher
  console.error = () => {}
  console.warn = () => {}
})
afterEach(() => {
  globalThis.fetch = realFetch
  Object.assign(console, quiet)
  process.env = { ...savedEnv }
})

/** A session token as the founder page gets it from Clerk. */
const session = (claims: Record<string, unknown> = {}, signer = key, typ = 'JWT') =>
  sign(signer, {
    typ,
    omit: ['aud', 'client_id', 'scope'],
    claims: {
      sub: 'clerk_founder',
      sid: 'sess_1',
      azp: FOUNDER_ORIGIN,
      sts: 'active',
      fva: [1, -1],
      ...claims,
    },
  })

async function setup() {
  const t = convexTest(schema, modules)
  const ids = await t.run(async (ctx) => {
    const now = Date.now()
    const user = (clerkId: string, name: string, extra = {}) =>
      ctx.db.insert('users', {
        clerkId,
        name,
        email: `${clerkId}@example.test`,
        createdAt: now - 20 * DAY,
        ...extra,
      })
    const founder = await user('clerk_founder', 'Founder Example')
    const athlete = await user('clerk_athlete', ' Sam Example ', {
      intakeCompletedAt: now - 10 * DAY,
    })
    const sportId = await ctx.db.insert('sports', { name: 'Soccer', gppCategoryId: 1 })
    const intakeResponseId = await ctx.db.insert('intake_responses', {
      userId: athlete,
      sportId,
      yearsOfExperience: 1,
      preferredTrainingDaysPerWeek: 3,
      assignedGppCategoryId: 1,
      assignedSkillLevel: 'Novice',
      intakeType: 'initial',
      completedAt: now,
    })
    const userProgramId = await ctx.db.insert('user_programs', {
      userId: athlete,
      intakeResponseId,
      gppCategoryId: 1,
      skillLevel: 'Novice',
      currentPhase: 'GPP',
      currentWeek: 1,
      currentDay: 1,
      phaseStartDate: now,
      createdAt: now,
      updatedAt: now,
    })
    const templateId = await ctx.db.insert('program_templates', {
      gppCategoryId: 1,
      phase: 'GPP',
      skillLevel: 'Novice',
      week: 1,
      day: 1,
      name: 'Lower Body Foundation',
      estimatedDurationMinutes: 30,
      exercises: [],
    })
    const workout = (startedAt: number, status: 'completed' | 'in_progress') =>
      ctx.db.insert('gpp_workout_sessions', {
        userId: athlete,
        templateId,
        userProgramId,
        startedAt,
        completedAt: status === 'completed' ? startedAt + 1000 : undefined,
        status,
        exercises: [],
      })
    await workout(now - 9 * DAY, 'completed')
    await workout(now - 2 * DAY, 'completed')
    await workout(now - DAY, 'in_progress')
    await ctx.db.insert('bug_reports', {
      userId: athlete,
      isInternal: false,
      title: 'PRIVATE TITLE',
      details: 'PRIVATE DETAILS',
      severity: 'annoying',
      source: 'screen',
      context: { platform: 'ios', appVersion: '1.0.0', screenRoute: '/today' },
      status: 'new',
      createdAt: now,
      updatedAt: now,
    })
    await ctx.db.insert('contact_requests', {
      topic: 'support',
      email: 'private@example.test',
      message: 'PRIVATE MESSAGE',
      status: 'open',
      createdAt: now - 2 * DAY,
    })
    return { founder, athlete }
  })
  process.env.FOUNDER_USER_IDS = ` ${ids.founder} ,`
  const get = async (token?: string) =>
    t.fetch('/founders', { headers: token ? { Authorization: `Bearer ${token}` } : {} })
  return { t, get, ...ids }
}

describe('who can open the founder page', () => {
  it('gives a founder with a fresh code the data, to the founder page only and uncached', async () => {
    const { get } = await setup()
    const response = await get(await session())
    expect(response.status).toBe(200)
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe(FOUNDER_ORIGIN)
    expect(response.headers.get('Cache-Control')).toBe('no-store')
  })

  it('turns away an athlete before asking for a code', async () => {
    const { get } = await setup()
    for (const fva of [
      [1, -1],
      [9999, -1],
    ]) {
      const response = await get(await session({ sub: 'clerk_athlete', fva }))
      expect([response.status, await response.json()]).toEqual([403, { error: 'not_founder' }])
    }
  })

  it('lets nobody in while the founder list is empty', async () => {
    const { get } = await setup()
    process.env.FOUNDER_USER_IDS = ''
    expect((await get(await session())).status).toBe(403)
  })

  it.each([
    ['older than the limit', [FOUNDER_CODE_MAX_AGE_MINUTES + 1, -1]],
    ['never confirmed', [-1, -1]],
    ['missing', undefined],
    ['not a number', ['0', -1]],
  ])('asks a founder for a code when the last one is %s', async (_name, fva) => {
    const { get } = await setup()
    const response = await get(await session({ fva }))
    expect([response.status, await response.json()]).toEqual([403, { error: 'needs_code' }])
  })

  it('refuses every token that is not a live session on the founder page', async () => {
    const { get } = await setup()
    const past = Math.floor(Date.now() / 1000) - 600
    const tokens = {
      none: undefined,
      expired: await session({ exp: past }),
      'another site': await session({ azp: 'https://asrafit.app' }),
      'no site': await session({ azp: undefined }),
      'no session': await session({ sid: undefined }),
      'someone signed in as the founder': await session({ act: { sub: 'user_other' } }),
      'pending session': await session({ sts: 'pending' }),
      'another issuer': await session({ iss: 'https://other.example' }),
      'forged signature': await session({}, strangerKey),
      'assistant access token': await session({}, key, 'at+jwt'),
    }
    const statuses: Record<string, number> = {}
    for (const [name, token] of Object.entries(tokens)) statuses[name] = (await get(token)).status
    expect(Object.entries(statuses).filter(([, status]) => status !== 401)).toEqual([])
  })

  it('is closed while sign-in is paused', async () => {
    const { get } = await setup()
    process.env.IDENTITY_CUTOVER_PAUSED = '1'
    expect((await get(await session())).status).toBe(503)
  })
})

describe('what the founder page receives', () => {
  it('joins names to saved workouts and counts the first two weeks after setup', async () => {
    const { get, athlete, founder } = await setup()
    const body = await (await get(await session())).json()
    const person = (id: Id<'users'>) => body.people.find((entry: any) => entry.id === id)
    expect(person(athlete)).toMatchObject({ name: 'Sam Example', ours: false })
    expect(person(founder)).toMatchObject({ ours: true, setupAt: null })
    const trained = body.training.find((row: any) => row.id === athlete)
    expect(trained).toMatchObject({ opened: 3, week1: 1, week2: 1 })
    expect(trained.finishes).toHaveLength(2)
  })

  it('marks accounts on a founder inbox, and listed test accounts, as ours', async () => {
    const { t, get, founder, athlete } = await setup()
    const alias = await t.run((ctx) =>
      ctx.db.insert('users', {
        clerkId: 'clerk_alias',
        name: 'Founder Again',
        email: 'Clerk_Founder+ipad@example.test',
        createdAt: 1,
      })
    )
    const ours = async () => {
      const { people } = await (await get(await session())).json()
      return people.filter((entry: any) => entry.ours).map((entry: any) => entry.id)
    }
    expect(await ours()).toEqual([founder, alias])
    process.env.FOUNDER_TEST_USER_IDS = athlete
    expect(await ours()).toEqual([founder, athlete, alias])
  })

  it('treats plus-addresses and Gmail dots as one inbox, and nothing else', () => {
    expect(mailbox('S.am+one@gmail.com')).toBe(mailbox('sam@googlemail.com'))
    expect(mailbox('s.am@example.test')).not.toBe(mailbox('sam@example.test'))
    expect(mailbox('sam@example.test')).not.toBe(mailbox('sam@gmail.com'))
  })

  it('never sends account emails or what people wrote', async () => {
    const { get, athlete } = await setup()
    const text = await (await get(await session())).text()
    expect(text).not.toMatch(/PRIVATE|@example\.test|clerk_/)
    const body = JSON.parse(text)
    expect(body.bugs).toEqual([
      {
        userId: athlete,
        isNew: true,
        severity: 'annoying',
        platform: 'ios',
        at: expect.any(Number),
      },
    ])
    expect(body.help).toEqual([{ topic: 'support', at: expect.any(Number) }])
  })

  it('lists the waitlist newest first, with our own test sign-ups marked', async () => {
    const { t, get, founder } = await setup()
    await t.run(async (ctx) => {
      await ctx.db.patch(founder, { email: 'founder@gmail.com' })
      const signup = (email: string, createdAt: number, extra = {}) =>
        ctx.db.insert('waitlist_signups', {
          role: 'athlete_18_plus',
          email,
          intent: 'monthly',
          source: 'PRIVATE SOURCE',
          createdAt,
          updatedAt: createdAt,
          ...extra,
        })
      await signup('teen@example.com', 1, {
        role: 'athlete_14_17',
        parentEmail: 'parent@example.com',
      })
      await signup('founder+flyer@gmail.com', 2)
      await signup('check@example.test', 3)
      await signup('mum@example.com', 4, { role: 'parent' })
    })
    const text = await (await get(await session())).text()
    expect(text).not.toContain('PRIVATE')
    const none = { parentEmail: null }
    expect(JSON.parse(text).waitlist).toEqual([
      { ...none, role: 'parent', email: 'mum@example.com', ours: false, at: 4 },
      { ...none, role: 'athlete_18_plus', email: 'check@example.test', ours: true, at: 3 },
      { ...none, role: 'athlete_18_plus', email: 'founder+flyer@gmail.com', ours: true, at: 2 },
      {
        role: 'athlete_14_17',
        email: 'teen@example.com',
        parentEmail: 'parent@example.com',
        ours: false,
        at: 1,
      },
    ])
  })

  it('drops a help request from the page once it is closed', async () => {
    const { t, get } = await setup()
    const request = await t.run((ctx) => ctx.db.query('contact_requests').first())
    await t.mutation(internal.contact.close, { id: request!._id })
    expect((await (await get(await session())).json()).help).toEqual([])
  })

  it('says a service without a key is not connected, and still loads', async () => {
    const { get } = await setup()
    const { usage, errors, launch, work } = await (await get(await session())).json()
    expect([usage, errors, launch, work]).toEqual(
      [1, 2, 3, 4].map(() => ({ status: 'not_connected' }))
    )
  })
})

const answer = (body: unknown, status = 200) =>
  (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch

describe('services beside Convex', () => {
  const columns = Object.keys(USAGE_COLUMNS)
  const row = ['user_a', '2026-12-21', 1797881029, ...columns.map((_, i) => i)]
  const env = { POSTHOG_QUERY_KEY: 'k', SENTRY_READ_TOKEN: 'k' }

  it('counts the folder screens under both names the app sends', () => {
    expect(USAGE_COLUMNS.today).toContain("'/(athlete)', '/(athlete)/index'")
    expect(USAGE_COLUMNS.science).toContain(
      "'/(athlete)/training-science', '/(athlete)/training-science/index'"
    )
  })

  it('logs a fixed reason, never a runtime error that could quote a key', async () => {
    const logged: unknown[] = []
    console.error = (...parts: unknown[]) => logged.push(...parts)
    const broken = (async () => {
      throw new TypeError("Header 'Authorization' has invalid value: 'Bearer secret-key'")
    }) as unknown as typeof fetch
    expect(await readErrors(env, broken)).toEqual({ status: 'failed' })
    expect(logged.join(' ')).toBe('Founder page: Sentry unavailable: no usable answer')
  })

  it('reads PostHog rows by column', async () => {
    const result = await readUsage(env, answer({ results: [row], hasMore: false }))
    expect(result).toEqual({
      status: 'ok',
      data: [
        {
          userId: 'user_a',
          day: '2026-12-21',
          seenAt: 1797881029000,
          counts: Object.fromEntries(columns.map((name, i) => [name, i])),
        },
      ],
    })
  })

  it.each([
    ['cut-off results', { results: [row], hasMore: true }, 200],
    ['a row of the wrong shape', { results: [row.slice(1)] }, 200],
    ['an unfinished query', { results: [], query_status: { complete: false } }, 200],
    ['a partial answer', { results: [] }, 206],
    ['a day that is not a date', { results: [row.with(1, '2026-13-45')] }, 200],
    ['a refused key', {}, 403],
  ])('reports %s from PostHog as failed, not as zero', async (_name, body, status) => {
    expect(await readUsage(env, answer(body, status))).toEqual({ status: 'failed' })
  })

  it('counts Sentry issues and says when there may be more', async () => {
    expect(await readErrors(env, answer([]))).toEqual({
      status: 'ok',
      data: { count: 0, more: false },
    })
    expect(await readErrors(env, answer(Array.from({ length: 100 }, () => ({}))))).toEqual({
      status: 'ok',
      data: { count: 100, more: true },
    })
  })

  it('reads Sentry’s next-page link, and never shows a partial answer as zero', async () => {
    const linked = (issues: object[], status = 200) =>
      (async () =>
        new Response(JSON.stringify(issues), {
          status,
          headers: { link: '<https://sentry.io/x>; rel="next"; results="true"; cursor="0:100:0"' },
        })) as unknown as typeof fetch
    expect(await readErrors(env, linked([{}]))).toEqual({
      status: 'ok',
      data: { count: 1, more: true },
    })
    expect(await readErrors(env, linked([]))).toEqual({ status: 'failed' })
    expect(await readErrors(env, answer([], 206))).toEqual({ status: 'failed' })
  })
})

describe('the Notion checklist', () => {
  const text = (content: string, bold = false) => [{ plain_text: content, annotations: { bold } }]
  const box = (content: string, checked = false, children?: any[]) => ({
    id: content,
    type: 'to_do',
    has_children: !!children,
    children,
    to_do: { rich_text: text(content), checked },
  })
  const heading = (content: string, has_children = false) => ({
    id: content,
    type: 'heading_2',
    has_children,
    heading_2: { rich_text: text(content) },
  })
  const bold = (content: string) => ({
    id: content,
    type: 'paragraph',
    paragraph: { rich_text: text(content, true) },
  })

  it('groups boxes by section and owner, counting a box that holds others', () => {
    expect(
      launchSections([
        heading('1 · Before inviting'),
        {
          id: 'cols',
          type: 'column_list',
          children: [
            {
              id: 'c1',
              type: 'column',
              children: [bold('Azhar'), box('Fix it. ', false, [box('alerts work, ', true)])],
            },
            { id: 'c2', type: 'column', children: [bold('Greg'), box('safety and ')] },
          ],
        },
        { id: 'p', type: 'paragraph', paragraph: { rich_text: text('Hold for now') } },
        heading('2 · Run the test'),
        box('iPhone'),
        { ...heading('Later', true), children: [box(' ')] },
        heading('Notes'),
        {
          id: 'tg',
          type: 'toggle',
          children: [{ id: 'li', type: 'bulleted_list_item', children: [box('tucked away')] }],
        },
      ] as any)
    ).toEqual([
      {
        title: 'Before inviting',
        rank: 2,
        groups: [
          {
            title: 'Azhar',
            checks: [
              { text: 'Fix it', done: false, parent: true },
              { text: 'Alerts work', done: true, parent: false },
            ],
          },
          { title: 'Greg', checks: [{ text: 'Safety', done: false, parent: false }] },
        ],
      },
      {
        title: 'Run the test',
        rank: 2,
        groups: [{ title: '', checks: [{ text: 'iPhone', done: false, parent: false }] }],
      },
      {
        title: 'Later',
        rank: 2,
        groups: [{ title: '', checks: [{ text: 'Box with no text', done: false, parent: false }] }],
      },
      {
        title: 'Notes',
        rank: 2,
        groups: [{ title: '', checks: [{ text: 'Tucked away', done: false, parent: false }] }],
      },
    ])
  })

  it('counts a box tucked under a bold name, and ranks a heading inside another below it', () => {
    const sections = launchSections([
      heading('Before inviting'),
      box('first', true),
      { ...bold('Greg'), children: [box('second')] },
      { id: 't', type: 'toggle', children: [{ ...heading('Safety'), type: 'heading_1' }] },
    ] as any)
    expect(sections[0].groups.map((g) => [g.title, g.checks.length])).toEqual([
      ['', 1],
      ['Greg', 1],
    ])
    expect(sections[1].rank).toBeGreaterThan(sections[0].rank)
  })

  it.each([
    ['says there is more without saying where', { has_more: true, next_cursor: null }],
    ['does not say whether there is more', {}],
    ['leaves out whether a box holds others', { has_more: false, drop: true }],
  ])('reports a list that %s as failed', async (_name, { drop, ...rest }: any) => {
    const { has_children, ...bare } = box('only', true)
    const results = [drop ? bare : { ...bare, has_children }]
    const env = { NOTION_READ_TOKEN: 'k', FOUNDER_LAUNCH_PAGE_ID: 'a'.repeat(32) }
    expect(await readLaunchList(env, answer({ results, ...rest }))).toEqual({ status: 'failed' })
  })

  it('follows pages of blocks and nested boxes', async () => {
    const page = 'a'.repeat(32)
    const asked: string[] = []
    const fetcher = (async (url: string) => {
      asked.push(url)
      const { pathname, searchParams } = new URL(url)
      const body = pathname.includes('/outer/')
        ? { results: [box('inner', true)], has_more: false }
        : searchParams.get('start_cursor')
          ? { results: [box('last')], has_more: false }
          : { results: [{ ...box('outer'), has_children: true }], has_more: true, next_cursor: 'n' }
      return new Response(JSON.stringify(body))
    }) as unknown as typeof fetch
    const result = await readLaunchList(
      { NOTION_READ_TOKEN: 'k', FOUNDER_LAUNCH_PAGE_ID: page },
      fetcher
    )
    expect(asked).toHaveLength(3)
    expect(
      result.status === 'ok' && result.data.sections[0].groups[0].checks.map((c) => c.text)
    ).toEqual(['Outer', 'Inner', 'Last'])
  })

  it('reports an empty page as failed, so it can never look finished', async () => {
    const env = { NOTION_READ_TOKEN: 'k', FOUNDER_LAUNCH_PAGE_ID: 'a'.repeat(32) }
    expect(await readLaunchList(env, answer({ results: [], has_more: false }))).toEqual({
      status: 'failed',
    })
  })
})

describe('the work in progress', () => {
  const now = Date.parse('2026-12-21T20:00:00Z')
  const ago = (days: number) => new Date(now - days * DAY).toISOString()
  const env = { GITHUB_READ_TOKEN: 'k' }
  const page = (nodes: object[], endCursor: string | null = null) => ({
    data: { repository: { list: { nodes, pageInfo: { hasNextPage: !!endCursor, endCursor } } } },
  })
  /** Answers each list from its own pages, in order. */
  const github = (pages: Record<'issues' | 'OPEN' | 'MERGED', object[]>) => {
    const asked: string[] = []
    const fetcher = (async (_url: string, init: RequestInit) => {
      const { query, variables } = JSON.parse(String(init.body))
      const name = query.includes('issues(')
        ? 'issues'
        : query.includes('MERGED')
          ? 'MERGED'
          : 'OPEN'
      asked.push(`${name}:${variables.after}`)
      return new Response(JSON.stringify(pages[name as 'OPEN'][Number(variables.after ?? 0)]))
    }) as unknown as typeof fetch
    return { asked, fetcher }
  }
  const pull = (number: number, days: number, extra = {}) => ({
    number,
    title: `PR ${number}`,
    isDraft: false,
    updatedAt: ago(days),
    mergedAt: ago(days),
    ...extra,
  })

  it('reads on until the period is covered, and sends only what the page shows', async () => {
    const { asked, fetcher } = github({
      issues: [
        page([{ number: 1, title: 'One', labels: { nodes: [{ name: 'P1' }] }, body: 'private' }]),
      ],
      OPEN: [page([pull(2, 1, { isDraft: true }), pull(3, 20)], '1')],
      // An old merge with a fresh comment is not work finished this week
      MERGED: [page([pull(4, 2), pull(5, 1, { mergedAt: ago(30) })], '1'), page([pull(6, 9)], '2')],
    })
    expect(await readWork(env, now, fetcher)).toEqual({
      status: 'ok',
      data: {
        issues: { more: false, items: [{ number: 1, title: 'One', labels: ['P1'] }] },
        open: { more: false, items: [{ number: 2, title: 'PR 2', draft: true }] },
        merged: { more: false, items: [{ number: 4, title: 'PR 4', at: now - 2 * DAY }] },
      },
    })
    expect(asked.sort()).toEqual(['MERGED:1', 'MERGED:null', 'OPEN:null', 'issues:null'])
  })

  it('says when a list goes on past what it reads', async () => {
    const issue = { number: 1, title: 'One', labels: { nodes: [] } }
    const { fetcher } = github({
      issues: [1, 2, 3, 4, 5].map((next) => page([issue], String(next))),
      OPEN: [page([])],
      MERGED: [page([])],
    })
    const result = await readWork(env, now, fetcher)
    expect(result.status === 'ok' && result.data.issues).toMatchObject({ more: true })
    expect(result.status === 'ok' && result.data.issues.items).toHaveLength(5)
  })

  const listed = (list: object) => ({ data: { repository: { list } } })
  const reachable = { ...pull(1, 1), labels: { nodes: [] } }
  it.each([
    ['an error beside the data', { ...page([reachable]), errors: [{ message: 'x' }] }],
    ['a refused repository', { data: { repository: null } }],
    ['a missing page mark', listed({ nodes: [reachable], pageInfo: { endCursor: '1' } })],
    ['no way on', listed({ nodes: [reachable], pageInfo: { hasNextPage: true, endCursor: '' } })],
    // Every page points at itself
    ['a repeated page', page([reachable], 'same')],
    ['an issue label without a name', page([{ ...reachable, labels: { nodes: [{}] } }])],
    ['a pull request without a date', page([{ ...reachable, updatedAt: 'soon' }])],
    ['a merge without a date', page([{ ...reachable, mergedAt: null }])],
    ['an entry without a title', page([{ ...reachable, title: null }])],
  ])('reports %s as failed, not as no work', async (_name, body) => {
    expect(await readWork(env, now, answer(body))).toEqual({ status: 'failed' })
  })
})
