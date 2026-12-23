import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  FUNNEL,
  audience,
  byPerson,
  dayOf,
  filterIssues,
  finishesIn,
  lastDays,
  launchState,
  openIssues,
  personName,
  reports,
  trainingNote,
  usageIn,
  usedApp,
  usedFeature,
  workSummary,
} from '../../public/founders/view.mjs'
import { VERCEL_CONFIG } from '../release/deploy-web.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const at = (iso) => Date.parse(iso)
const person = (id, extra = {}) => ({
  id,
  name: id,
  ours: false,
  createdAt: 0,
  setupAt: 1,
  ...extra,
})
const trained = (id, finishes = [], extra = {}) => ({
  id,
  opened: 0,
  week1: 0,
  week2: 0,
  finishes,
  ...extra,
})

describe('founder page days', () => {
  it('uses Pacific days, so a late workout stays on its own evening', () => {
    expect(dayOf(at('2026-12-22T07:30:00Z'))).toBe('2026-12-21')
    expect(lastDays(at('2026-12-22T07:30:00Z'), 7).map((d) => d.iso)).toEqual([
      '2026-12-15',
      '2026-12-16',
      '2026-12-17',
      '2026-12-18',
      '2026-12-19',
      '2026-12-20',
      '2026-12-21',
    ])
  })

  it('has no gap or repeat across the clock change', () => {
    const days = lastDays(at('2026-11-03T20:00:00Z'), 5).map((d) => d.iso)
    expect(days).toEqual(['2026-10-30', '2026-10-31', '2026-11-01', '2026-11-02', '2026-11-03'])
  })
})

describe('founder page people', () => {
  const data = {
    people: [person('ann'), person('bo'), person('tester', { ours: true })],
    training: [
      trained('ann', [at('2026-12-21T20:00:00Z'), at('2026-12-21T22:00:00Z')], {
        week1: 2,
        opened: 2,
      }),
      trained('bo'),
      trained('tester', [at('2026-12-21T20:00:00Z')]),
    ],
    usage: {
      status: 'ok',
      data: [
        { userId: 'bo', day: '2026-12-21', seenAt: 5, counts: { today: 2, history: 0 } },
        { userId: 'bo', day: '2026-12-20', seenAt: 3, counts: { today: 1, history: 0 } },
        {
          userId: 'someone-deleted',
          day: '2026-12-21',
          seenAt: 9,
          counts: { today: 4, history: 1 },
        },
      ],
    },
  }

  it('leaves our own accounts out until asked', () => {
    expect(audience(data, { withOurs: false }).map((p) => p.id)).toEqual(['ann', 'bo'])
    expect(audience(data, { withOurs: true })).toHaveLength(3)
  })

  it('counts someone who trained with analytics off as having used the app', () => {
    const people = audience(data, { withOurs: false })
    const finishes = finishesIn(people, ['2026-12-21'])
    expect(byPerson(finishes)).toEqual([{ id: 'ann', count: 2, at: at('2026-12-21T22:00:00Z') }])
    const rows = usageIn(data, people, ['2026-12-21'])
    expect(
      usedApp(rows, finishes)
        .map((row) => row.id)
        .sort()
    ).toEqual(['ann', 'bo'])
  })

  it('adds a feature up across days and skips people who never opened it', () => {
    const rows = usageIn(data, audience(data, { withOurs: false }), ['2026-12-20', '2026-12-21'])
    expect(usedFeature(rows, 'today')).toEqual([{ id: 'bo', count: 3, at: 5 }])
    expect(usedFeature(rows, 'history')).toEqual([])
  })

  it('keeps app use unknown when PostHog did not answer', () => {
    expect(usageIn({ usage: { status: 'failed' } }, data.people, ['2026-12-21'])).toBe(null)
  })

  it('leaves our own bug reports out until asked, and keeps signed-out ones', () => {
    const bugs = [{ userId: 'tester' }, { userId: 'bo' }, { userId: null }, { userId: 'gone' }]
    const from = (withOurs) => reports({ ...data, bugs }, { withOurs }).map((bug) => bug.userId)
    expect(from(false)).toEqual(['bo', null, 'gone'])
    expect(from(true)).toHaveLength(4)
  })

  it('describes each step a person reached', () => {
    const [ann, bo] = audience(data, { withOurs: false })
    expect(FUNNEL.map(([, test]) => [ann, bo].filter(test).length)).toEqual([2, 2, 1, 1])
    expect(trainingNote(ann)).toBe('2 workouts finished in the first two weeks')
    expect(trainingNote(bo)).toBe('Set up, no workout opened')
    expect(personName({ id: 'abcdwxyz', name: '' })).toBe('No name (ID ending wxyz)')
  })
})

describe('founder page go/no-go', () => {
  const section = (title, ...done) => ({
    title,
    rank: 2,
    groups: [{ title: '', checks: done.map((d) => ({ done: d })) }],
  })

  const before = 'Before inviting friends and family'
  const clear = (...sections) => launchState(sections).clear

  it('is clear only when every box before inviting is ticked', () => {
    expect(clear(section(before, true, true), section('Flyers', false))).toBe(true)
    expect(clear(section(before, true, false), section('Flyers', true))).toBe(false)
  })

  it('holds when the list is empty, renamed or missing, or a box sits above it', () => {
    expect({
      none: clear(),
      emptied: clear(section(before), section('Flyers', true)),
      renamed: clear(section('Step one', true), section('Flyers', true)),
      above: clear(section('', false), section(before, true)),
    }).toEqual({ none: false, emptied: false, renamed: false, above: false })
  })

  it('counts smaller headings inside the part before inviting, and nothing after it', () => {
    const under = (...done) => ({ ...section('Safety', ...done), rank: 3 })
    expect({
      open: clear(section(before, true), under(false), section('Flyers', false)),
      ticked: clear(section(before, true), under(true), section('Flyers', false)),
      onlyUnder: clear(section(before), under(true)),
    }).toEqual({ open: false, ticked: true, onlyUnder: true })
  })

  it('holds when another heading mentions inviting, or two look like the one', () => {
    expect({
      after: clear(section(before), section('After inviting', true)),
      onlyAfter: clear(section('After inviting', true)),
      two: clear(section(before, true), section('Before inviting teams', true)),
    }).toEqual({ after: false, onlyAfter: false, two: false })
    expect(launchState([section('Step one', true)]).found).toBe(false)
  })

  const go = 'Go for beta · decided Dec 22'

  it('says go when a Go heading is there, with the steps left under it', () => {
    const state = launchState([section(go, true, false, false), section(before, false)])
    expect(state).toMatchObject({
      found: true,
      decided: 'go',
      decisionTitle: go,
      remaining: 2,
      clear: true,
    })
    expect(state.sections.map((s) => s.title)).toEqual([go, before])
  })

  it('has nothing left once every step under Go is ticked', () => {
    expect(launchState([section(go, true, true), section(before, false)])).toMatchObject({
      decided: 'go',
      remaining: 0,
    })
  })

  it('counts steps under smaller headings inside Go', () => {
    const under = { ...section('Flyers', false), rank: 3 }
    expect(launchState([section(go, true), under, section('Later', false)]).remaining).toBe(1)
  })

  it('tells a Go with no boxes from one with every box ticked', () => {
    const under = { ...section('Flyers', true, false), rank: 3 }
    const goTotal = (...sections) => launchState(sections).goTotal
    expect([
      goTotal(section(go), section('Later', false)),
      goTotal(section(go, true), section('Later', false)),
      goTotal(section(go, true), under, section('Later', false)),
    ]).toEqual([0, 1, 3])
  })

  const hold = 'Hold · decided Dec 23'

  it('holds under a newer Hold, even with a Go and a fully ticked list below it', () => {
    const state = launchState([section(hold), section(go, true), section(before, true, true)])
    expect(state).toMatchObject({
      found: true,
      decided: 'hold',
      decisionTitle: hold,
      goTotal: 0,
      clear: false,
    })
    expect(state.sections.map((s) => s.title)).toEqual([go, before])
  })

  it('holds under a Hold heading on its own', () => {
    expect(launchState([section(hold)])).toMatchObject({
      sections: [],
      found: true,
      decided: 'hold',
      decisionTitle: hold,
      clear: false,
    })
  })

  const decided = (...titles) => launchState(titles.map((title) => section(title, true))).decided

  it('takes every way of saying stop above Go as a hold, but not one below it', () => {
    const titles = [
      'Hold',
      'On hold',
      'Pause',
      'Paused',
      'No-go',
      'No\u2011go',
      'No\u2013go',
      'No go',
      'No-go for now',
      'Stop',
      'Not go',
    ]
    expect(titles.filter((title) => decided(title, go, before) !== 'hold')).toEqual([])
    expect(decided(go, 'Hold for a week')).toBe('go')
  })

  it('takes only a spelled-out Go as a go', () => {
    const titles = [
      'Go',
      'GO',
      'Go for beta',
      'Go for launch',
      go,
      'Go · decided Dec 22',
      'Go: friends and family',
      'Go - decided Dec 22',
      'Go \u2013 decided Dec 22',
      'Go \u2014 decided Dec 22',
    ]
    expect(titles.filter((title) => decided(title) !== 'go')).toEqual([])
  })

  it('does not take a question, another word or a small heading for a decision', () => {
    const titles = [
      'Go/no-go',
      'Go / no-go',
      'Go or no-go',
      'Go no-go',
      'Go, no-go',
      'Go vs no-go',
      'Go & no-go',
      'Go \u2013 no-go',
      'Go \u2013 no\u2011go',
      'Go: no-go',
      'Go for beta or no-go',
      'Go?',
      'Go for beta?',
      'Go criteria',
      'Go: criteria',
      'Go to market',
      'Go-to-market',
      'Go live checklist',
      'Go-live list',
      'Go\u2011live',
      'Go - live',
      'Goals',
    ]
    expect(titles.filter((title) => decided(title))).toEqual([])
    const small = { ...section(go, true), rank: 3 }
    expect(launchState([section('Notes'), small]).decided).toBe(null)
    // With nothing bigger on the page, it is the top level
    expect(launchState([small]).decided).toBe('go')
  })

  it('still holds without a Go heading, and says how many boxes are open', () => {
    expect(launchState([section(before, true, false), section('Flyers', false)])).toMatchObject({
      found: true,
      decided: null,
      decisionTitle: '',
      remaining: 1,
      clear: false,
    })
    expect(launchState([])).toMatchObject({ found: false, decided: null, clear: false })
  })

  it('lists only sections with boxes', () => {
    const { sections } = launchState([section(before, true), section('Notes')])
    expect(sections.map((s) => [s.title, s.done, s.total])).toEqual([[before, 1, 1]])
  })
})

describe('founder page work', () => {
  it('sorts issues by priority', () => {
    const issue = (number, ...labels) => ({
      number,
      title: 't',
      labels,
    })
    const list = openIssues([
      issue(1),
      issue(2, 'P1', 'area:product'),
      issue(4, 'P0', 'greg', 'needs review'),
    ])
    expect(list.map((i) => i.number)).toEqual([4, 2, 1])
    expect(list[0]).toMatchObject({ greg: true, review: true, area: 'Other' })
    expect(list[1].area).toBe('Product')
  })

  const issue = (number, title, ...labels) => ({ number, title, labels })
  const items = [
    issue(1, 'Swap keeps the lift', 'P1', 'area:product'),
    issue(2, 'Warm-ups', 'greg', 'area:programming'),
    issue(3, 'Sign-in', 'P0', 'greg', 'needs review'),
    issue(14, 'Later', 'P3', 'area:product'),
  ]

  it('sums up the lists, counting an issue once when it waits for two reasons', () => {
    const work = {
      issues: { items },
      open: { items: [{ number: 5 }, { number: 6 }] },
      merged: { items: [{ number: 7 }] },
    }
    expect(workSummary(work)).toEqual({
      openIssues: 4,
      urgentIssues: 2,
      openPrs: 2,
      mergedPrs: 1,
      waitingOnFounder: 2,
    })
    const none = { items: [] }
    expect(Object.values(workSummary({ issues: none, open: none, merged: none }))).toEqual([
      0, 0, 0, 0, 0,
    ])
  })

  it('filters by search, area and priority together', () => {
    const found = (choice) => filterIssues(openIssues(items), choice).map((i) => i.number)
    expect(found({})).toEqual([3, 1, 14, 2])
    expect(found({ query: '#14' })).toEqual([14])
    expect(found({ query: ' SWAP ' })).toEqual([1])
    expect(found({ priority: 'P0' })).toEqual([3])
    expect(found({ priority: 'none' })).toEqual([2])
    expect(found({ area: 'Product', priority: 'P3' })).toEqual([14])
    expect(found({ area: 'Product', priority: 'P0' })).toEqual([])
  })
})

describe('founder page setup', () => {
  const page = fs.readFileSync(path.join(root, 'public/founders/page.mjs'), 'utf8')
  const { env } = JSON.parse(fs.readFileSync(path.join(root, 'eas.json'), 'utf8')).build.production
  const site = env.EXPO_PUBLIC_CONVEX_URL.replace('.convex.cloud', '.convex.site')
  const route = VERCEL_CONFIG.routes.find((r) => r.headers?.['Content-Security-Policy'])

  it('signs in and reads data where the production app does', () => {
    expect(page).toContain(`'${env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY}'`)
    expect(page).toContain(`'${site}/founders'`)
    expect(route.headers['Content-Security-Policy']).toContain(site)
  })

  it('serves its own page before the app, with its headers on nothing else', () => {
    const hits = (url) => new RegExp(`^${route.src}$`).test(url)
    expect(['/founders', '/founders/', '/founders/page.mjs'].filter((url) => !hits(url))).toEqual(
      []
    )
    expect(['/', '/foundersx', '/sign-in'].filter(hits)).toEqual([])
    const { routes } = VERCEL_CONFIG
    const own = routes.findIndex((r) => r.dest === '/founders/index.html')
    expect(own).toBeGreaterThan(-1)
    expect(own).toBeLessThan(routes.findIndex((r) => r.dest === '/index.html'))
  })

  it('keeps nothing in the browser', () => {
    expect(page).not.toMatch(/localStorage|sessionStorage|indexedDB|document\.cookie/)
  })
})
