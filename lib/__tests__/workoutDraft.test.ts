import { GYM, HOME, workoutFixture } from '../../jest/workoutFixture'
import {
  atTime,
  brokenRule,
  edit,
  isPlan,
  isSame,
  mainRows,
  minutesShown,
  onNewPlan,
  placeKey,
  planDraft,
  rowsOf,
  type Draft,
  type Edit,
  type HandRow,
  type Workout,
} from '../workoutDraft'
import { isTraining } from '../workoutFit'

const lower = workoutFixture('lower')
const teen = workoutFixture('teen')

const change = (workout: Workout, draft: Draft, ...edits: Edit[]) =>
  edits.reduce((now, one) => {
    const next = edit(workout, now, one)
    if ('refused' in next) throw new Error(`${JSON.stringify(one)}: ${next.refused}`)
    return next.draft
  }, draft)
const lifts = (workout: Workout) =>
  mainRows(rowsOf(workout, planDraft(GYM))).filter((row) => row.kind === 'lift')
const row = (workout: Workout, draft: Draft, id: string) =>
  rowsOf(workout, draft).find((one) => one.id === id)
const [first, second] = lifts(lower).map((lift) => lift.id)

describe('a draft the app would never make', () => {
  const plan = planDraft(GYM)
  const withRow = (id: string, hand: HandRow): Draft => ({
    ...plan,
    hand: { ...plan.hand, rows: { [id]: hand } },
  })
  const withAdded = (slug: string, sets = 3, restSeconds = 60, id = `added:${slug}`): Draft => ({
    ...plan,
    hand: { ...plan.hand, added: [{ id, slug, sets, restSeconds }] },
  })
  const asking = (asked: number): Draft => ({
    ...plan,
    time: { is: 'fit', asked, typed: true, around: plan.hand },
  })
  const held = (n: number) => ({ n, held: true })
  const allOut = Object.fromEntries(
    mainRows(rowsOf(lower, plan))
      .filter(isTraining)
      .map((one) => [one.id, { removed: true as const }])
  )

  it.each<[string, Draft, string | null]>([
    ['the plan', plan, null],
    ['57 minutes', asking(57), null],
    ['9 minutes', asking(9), 'not allowed'],
    ['121 minutes', asking(121), 'not allowed'],
    ['half a minute', asking(50.5), 'not allowed'],
    ['a row the plan has not', withRow('nothing', { removed: true }), 'not here'],
    ['7 sets', withRow(first, { sets: held(7) }), 'most sets'],
    ['no sets', withRow(first, { sets: held(0) }), 'last set'],
    ['part of a set', withRow(first, { sets: held(2.5) }), 'last set'],
    ['a heavy lift on a short rest', withRow(first, { rest: held(60) }), 'least rest'],
    ['a rest over 5 minutes', withRow(first, { rest: held(315) }), 'most rest'],
    ['an advanced exercise', withAdded('depth_jump'), 'not allowed'],
    ['an unknown exercise', withRow(first, { swap: 'nothing' }), 'not allowed'],
    ['an exercise twice', withAdded(first), 'already here'],
    ['an id twice', withAdded('push_up', 3, 60, first), 'already here'],
    ['7 sets of an added exercise', withAdded('push_up', 7), 'most sets'],
    ['nothing left', { ...plan, hand: { ...plan.hand, rows: allOut } }, 'last exercise'],
    ['a place not loaded', planDraft({ mode: 'home', gear: ['cable'] }), 'not loaded'],
    ['a row twice in the order', { ...plan, order: [first, first] }, 'not allowed'],
  ])('%s', (_, draft, broken) => {
    expect(brokenRule(lower, draft)).toBe(broken)
  })

  it('keeps gym exercises out of a home workout, and holds the day limit under 18', () => {
    const noGear = lower.places[placeKey(HOME)].choices.find((choice) => choice.needs.length > 0)!
    const atHome = { ...withAdded(noGear.slug), place: HOME }
    expect(brokenRule(lower, atHome)).toBe('not allowed')

    const more = Object.fromEntries(
      mainRows(rowsOf(teen, plan))
        .filter(isTraining)
        .map((one) => [one.id, { sets: held(one.sets + 1) }])
    )
    const broken = brokenRule(teen, { ...plan, hand: { ...plan.hand, rows: more } })
    expect(['day is full', 'most sets']).toContain(broken)
  })
})

it('lets ages 14–17 take back the rest they gave an exercise they added', () => {
  const added = change(teen, planDraft(GYM), { type: 'ADD', slug: 'side_plank' })
  const { id, restSeconds } = rowsOf(teen, added).find((one) => one.slug === 'side_plank')!
  const longer = change(teen, added, { type: 'REST', id, by: 1 })
  const back = change(teen, longer, { type: 'REST', id, by: -1 })
  expect(row(teen, back, id)!.restSeconds).toBe(restSeconds)
  expect(edit(teen, back, { type: 'REST', id, by: -1 })).toEqual({ refused: 'least rest' })
})

it('leaves behind what another place has no equipment for', () => {
  const home = lower.places[placeKey(HOME)]
  const gymOnly = home.choices.filter((choice) => choice.needs.length > 0)
  const inPlan = new Set(lifts(lower).map((lift) => lift.slug))
  const [one, two] = gymOnly.filter((choice) => !inPlan.has(choice.slug))
  const gym = change(
    lower,
    planDraft(GYM),
    { type: 'SWAP', id: first, slug: one.slug },
    { type: 'ADD', slug: two.slug }
  )
  const atHome = change(lower, gym, { type: 'PLACE', to: HOME })
  expect(row(lower, atHome, first)!.slug).toBe(home.rows.find((own) => own.id === first)!.slug)
  expect(rowsOf(lower, atHome).some((own) => own.from === 'hand')).toBe(false)
  expect(brokenRule(lower, atHome)).toBeNull()
})

it('still reaches a longer time after the only pulling exercises were taken out', () => {
  const upper = workoutFixture('upper')
  const plan = planDraft(GYM)
  const pulls = lifts(upper).filter((lift) => lift.side === 'pull')
  expect(pulls.length).toBeGreaterThan(0)
  const pushOnly = change(upper, plan, ...pulls.map(({ id }): Edit => ({ type: 'REMOVE', id })))
  const long = atTime(upper, pushOnly, 90, false)
  expect(minutesShown(upper, long)).toBe(90)
  const rows = rowsOf(upper, long)
  // No other exercise of the plan loses a set for it, and pulls are the first to join
  for (const own of rowsOf(upper, pushOnly).filter((one) => !one.removed)) {
    expect(rows.find((one) => one.id === own.id)!.sets).toBeGreaterThanOrEqual(own.sets)
  }
  expect(rows.find((one) => one.from === 'dial')!.side).toBe('pull')
})

describe('when the plan changes under a draft', () => {
  /** Every lift one set shorter and with other reps, and the last one gone. */
  const gym = lower.places[placeKey(GYM)]
  const last = lifts(lower).at(-1)!.id
  const newPlan: Workout = {
    ...lower,
    places: {
      ...lower.places,
      [placeKey(GYM)]: {
        ...gym,
        rows: gym.rows
          .filter((own) => own.id !== last)
          .map((own) => (own.kind === 'lift' ? { ...own, sets: own.sets - 1, reps: '5' } : own)),
      },
    },
  }
  const mine = change(
    lower,
    planDraft(GYM),
    { type: 'SETS', id: first, by: 1 },
    { type: 'REMOVE', id: second },
    { type: 'REMOVE', id: last },
    { type: 'ADD', slug: 'push_up' },
    { type: 'SETS', id: 'added:push_up', by: 1 }
  )

  it('keeps the exercises and takes the new sets and reps', () => {
    const next = onNewPlan(newPlan, mine)
    const planned = row(newPlan, planDraft(GYM), first)!
    expect(row(newPlan, next, first)).toMatchObject({ sets: planned.sets, reps: '5' })
    expect(row(newPlan, next, second)!.removed).toBe(true)
    const added = lower.places[placeKey(GYM)].choices.find((one) => one.slug === 'push_up')!
    expect(row(newPlan, next, 'added:push_up')!.sets).toBe(Math.min(added.sets, 3))
    expect(Object.keys(next.hand.rows)).toEqual([second])
    expect(brokenRule(newPlan, next)).toBeNull()
  })

  it('keeps the time the athlete asked for', () => {
    const next = onNewPlan(newPlan, atTime(lower, mine, 30, false))
    expect(minutesShown(newPlan, next)).toBe(30)
  })

  it('is the new plan when nothing was changed, or when nothing would be left', () => {
    expect(onNewPlan(newPlan, planDraft(GYM))).toEqual(planDraft(GYM))
    const training = gym.rows.filter(isTraining)
    const only = { ...gym, rows: gym.rows.filter((own) => own.id !== training[0].id) }
    const allButOne = change(
      lower,
      planDraft(GYM),
      ...training.slice(1).map((own): Edit => ({ type: 'REMOVE', id: own.id }))
    )
    const without: Workout = { ...lower, places: { [placeKey(GYM)]: only } }
    expect(onNewPlan(without, allButOne)).toEqual(planDraft(GYM))
  })
})

it('is the plan again once an exercise is back where it was', () => {
  const plan = planDraft(GYM)
  const away = change(lower, plan, { type: 'MOVE', id: first, by: 1 })
  expect(isPlan(away)).toBe(false)
  expect(isPlan(change(lower, away, { type: 'MOVE', id: first, by: -1 }))).toBe(true)
})

it('gives ages 14–17 a workout they can start at every time, with what they added', () => {
  const free = teen.places[placeKey(GYM)].choices.filter((choice) => choice.needs.length === 0)
  let added = atTime(teen, planDraft(GYM), 10, false)
  for (const { slug } of free) {
    const next = edit(teen, added, { type: 'ADD', slug })
    if ('draft' in next && added.hand.added.length < 2) added = next.draft
  }
  expect(added.hand.added).toHaveLength(2)
  const minutes = Array.from({ length: 111 }, (_, i) => 10 + i)
  const at = minutes.map((asked) => atTime(teen, added, asked, true))
  expect(at.map((draft) => brokenRule(teen, draft)).filter(Boolean)).toEqual([])
  expect(at.every((draft) => isSame(draft.hand.added, added.hand.added))).toBe(true)
  // The plan's own sets don't fit beside them, and that was the one time that was refused
  expect(brokenRule(teen, { ...added, time: { is: 'plan' } })).toBe('day is full')
})

it('makes room for what ages 14–17 added in a place with a smaller day', () => {
  const [atGym, atHome] = [GYM, HOME].map((place) => teen.places[placeKey(place)])
  const rows = atGym.rows.map((one) => (isTraining(one) ? { ...one, sets: one.sets + 3 } : one))
  const smaller: Workout = {
    ...teen,
    places: { [placeKey(GYM)]: { ...atGym, rows }, [placeKey(HOME)]: atHome },
  }
  let full = planDraft(GYM)
  for (const { slug } of atHome.choices.filter((choice) => choice.needs.length === 0)) {
    const next = edit(smaller, full, { type: 'ADD', slug })
    if ('draft' in next) full = next.draft
  }
  const moved = change(smaller, full, { type: 'PLACE', to: HOME })
  expect(brokenRule(smaller, { ...moved, time: { is: 'plan' } })).toBe('day is full')
  expect(brokenRule(smaller, moved)).toBeNull()
  expect(moved.hand.added.map((one) => one.slug)).toEqual(full.hand.added.map((one) => one.slug))
})

it('keeps the sets of an added exercise that the plan of another place already has', () => {
  const short = change(
    lower,
    atTime(lower, planDraft(GYM), 24, true),
    { type: 'ADD', slug: 'reverse_lunge' },
    { type: 'ADD', slug: 'inverted_row' }
  )
  const added = short.hand.added.find((one) => one.slug === 'reverse_lunge')!
  const home = change(lower, short, { type: 'PLACE', to: HOME })
  const there = rowsOf(lower, home).filter((one) => one.slug === 'reverse_lunge')
  expect(there.map((one) => [one.from, one.sets])).toEqual([['plan', added.sets]])
})

it('drops the sets set by hand when the smaller day of another place has no other room', () => {
  const [atGym, atHome] = [GYM, HOME].map((place) => teen.places[placeKey(place)])
  const rows = atHome.rows.map((one) =>
    one.kind === 'lift' ? { ...one, sets: one.sets - 1 } : one
  )
  const smaller: Workout = {
    ...teen,
    places: { [placeKey(GYM)]: atGym, [placeKey(HOME)]: { ...atHome, rows } },
  }
  const out = ['goblet_squat', 'plank', 'hip_thrust', 'kickstand_rdl']
  const alone = change(
    smaller,
    planDraft(GYM),
    { type: 'ADD', slug: 'single_leg_squat_box' },
    ...out.map((id): Edit => ({ type: 'REMOVE', id }))
  )
  const moved = change(smaller, alone, { type: 'PLACE', to: HOME })
  expect(brokenRule(smaller, moved)).toBeNull()
})
