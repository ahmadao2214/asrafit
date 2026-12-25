import { SPORTS as SEEDED } from '../../convex/seedData'
import { seasonStartForWeeks } from '../firstRun'
import {
  FIRST_RUN_SCHEME,
  availableSportSlugs,
  dateHint,
  draftSportSlug,
  equipmentAnswer,
  equipmentPatch,
  equipmentReady,
  equipmentSetupFor,
  firstUnanswered,
  programWelcomeParams,
  shownSport,
  shownTrainingDays,
  sportIdForSlug,
} from '../firstRunScreens'
import { ALL_SPORTS, knownSportSlug } from '../sportTokens'

/** What `api.sports.list` returns in a seeded deployment, ids aside. */
const SEEDED_NAMES = SEEDED.map((sport) => sport.name)
const SPORTS = [
  { _id: 'id-basketball', name: 'Basketball' },
  { _id: 'id-track', name: 'Track (Sprints/Jumps)' },
  { _id: 'id-fitness', name: 'General Fitness' },
  { _id: 'id-curling', name: 'Curling' },
]

describe('sport mapping', () => {
  it('maps every seeded sport name onto its own board slug', () => {
    const slugs = SEEDED_NAMES.map(knownSportSlug)
    expect(slugs.filter((s) => s === null)).toEqual([])
    expect([...slugs].sort()).toEqual([...ALL_SPORTS].sort())
  })

  it('knows the legacy track name and nothing it has no board for', () => {
    expect(knownSportSlug('Track')).toBe('track-sprints-jumps')
    expect(knownSportSlug('Diving')).toBeNull()
    expect(knownSportSlug('Curling')).toBeNull()
  })

  it('reads the draft sport as a slug, or null when unchosen, unseeded or still loading', () => {
    expect(draftSportSlug(SPORTS, 'id-track')).toBe('track-sprints-jumps')
    expect(draftSportSlug(SPORTS, undefined)).toBeNull()
    expect(draftSportSlug(SPORTS, 'id-gone')).toBeNull()
    expect(draftSportSlug(SPORTS, 'id-curling')).toBeNull()
    expect(draftSportSlug(undefined, 'id-track')).toBeNull()
  })

  it('finds the Convex id for a tapped slug, or null when this deployment lacks it', () => {
    expect(sportIdForSlug(SPORTS, 'general-fitness')).toBe('id-fitness')
    expect(sportIdForSlug(SPORTS, 'soccer')).toBeNull()
    expect(sportIdForSlug(undefined, 'basketball')).toBeNull()
  })

  it('offers Running once, over the rows a deployment kept from before it', () => {
    const before = [
      { _id: 'id-xc', name: 'Cross Country' },
      { _id: 'id-distance', name: 'Track (Distance)' },
      { _id: 'id-diving', name: 'Diving' },
    ]
    const now = [...before, { _id: 'id-running', name: 'Running' }]
    expect([availableSportSlugs(before), availableSportSlugs(now)]).toEqual([
      ['running'],
      ['running'],
    ])
    expect(sportIdForSlug(now, 'running')).toBe('id-running')
    // Before the deployment has the new row, the old one saves the same plan.
    expect(sportIdForSlug(before, 'running')).toBe('id-xc')
    expect(draftSportSlug(now, 'id-xc')).toBe('running')
    expect(draftSportSlug(now, 'id-diving')).toBeNull()
  })

  it('offers only sports both the app and the deployment know', () => {
    expect(availableSportSlugs(SPORTS)).toEqual([
      'basketball',
      'track-sprints-jumps',
      'general-fitness',
    ])
    expect(availableSportSlugs(undefined)).toEqual([])
    const rows = SEEDED_NAMES.map((name) => ({ _id: name, name }))
    expect(availableSportSlugs(rows).sort()).toEqual([...ALL_SPORTS].sort())
    const before = rows.filter((row) => row.name !== 'Pickleball')
    expect(availableSportSlugs(before)).not.toContain('pickleball')
    expect(availableSportSlugs(before)).toHaveLength(ALL_SPORTS.length - 1)
  })

  it('paints with the chosen sport, or the default before one is picked', () => {
    expect(shownSport('soccer')).toBe('soccer')
    expect(shownSport(null)).toBe('basketball')
    expect(FIRST_RUN_SCHEME).toBe('chalkboard')
  })
})

it('gives every sport but General Fitness its own word for an event', () => {
  const word = (sport: (typeof ALL_SPORTS)[number]) =>
    dateHint(sport)?.match(/^Your next (\w+), a tryout or another big day$/)?.[1]
  const said = (event: string | undefined) => ALL_SPORTS.filter((sport) => word(sport) === event)
  expect(said(undefined)).toEqual(['general-fitness'])
  expect(said('race')).toEqual(['running'])
  expect([...said('match')].sort()).toEqual(['badminton', 'cricket', 'tennis'])
  expect([...said('competition')].sort()).toEqual([
    'cheerleading',
    'golf',
    'gymnastics',
    'martial-arts',
    'swimming',
    'track-sprints-jumps',
    'weightlifting',
    'wrestling',
  ])
  expect(new Set(ALL_SPORTS.map(word))).toEqual(
    new Set(['game', 'race', 'match', 'competition', undefined])
  )
})

describe('shownTrainingDays', () => {
  it('shows Mon/Wed/Fri until answered, then the sorted answer', () => {
    expect(shownTrainingDays(undefined)).toEqual([1, 3, 5])
    expect(shownTrainingDays([5, 0, 5])).toEqual([0, 5])
    expect(shownTrainingDays([])).toEqual([1, 3, 5])
  })
})

describe('firstUnanswered', () => {
  it('sends the reveal to the first gap in the answers', () => {
    expect(firstUnanswered({})).toBe('/(first-run)/sport')
    expect(firstUnanswered({ sportId: 's' })).toBe('/(first-run)/season')
    expect(firstUnanswered({ sportId: 's', seasonStart: null })).toBe('/(first-run)/days')
    const upToDays = { sportId: 's', seasonStart: null, trainingDays: [1] }
    expect(firstUnanswered(upToDays)).toBe('/(first-run)/equipment')
    expect(
      firstUnanswered({
        ...upToDays,
        equipmentPreset: 'home',
        equipmentSetup: { mode: 'home', gear: [] },
      })
    ).toBe('/(first-run)/equipment')
    const upToEquipment = { ...upToDays, equipmentSetup: { mode: 'gym' as const, gear: [] } }
    expect(firstUnanswered(upToEquipment)).toBe('/(first-run)/about')
    const dated = { ...upToEquipment, seasonStart: '2027-03-29' }
    expect(firstUnanswered(dated, false, new Date(2027, 2, 28))).toBe('/(first-run)/about')
    expect(firstUnanswered(dated, false, new Date(2027, 2, 29))).toBe('/(first-run)/season')
    expect(firstUnanswered({ ...upToEquipment, ageGroup: '18-35' })).toBe('/(first-run)/about')
  })
})

describe('the equipment step', () => {
  it('reads a draft from before the step from its saved setup', () => {
    expect(equipmentAnswer({ equipmentSetup: { mode: 'home', gear: ['band', 'bench'] } })).toEqual({
      preset: 'home',
      gear: ['band', 'bench'],
    })
    expect(equipmentAnswer({ equipmentSetup: { mode: 'home', gear: [] } })).toEqual({
      preset: 'bodyweight',
      gear: [],
    })
  })

  it('keeps ticked gear under another choice, and Some equipment with nothing ticked', () => {
    const gym = equipmentPatch({ preset: 'gym', gear: ['band'] })
    expect(gym).toEqual({
      equipmentSetup: { mode: 'gym', gear: [] },
      equipmentPreset: 'gym',
      homeGear: ['band'],
    })
    expect(equipmentAnswer(gym)).toEqual({ preset: 'gym', gear: ['band'] })
    expect(equipmentAnswer(equipmentPatch({ preset: 'home', gear: [] }))).toEqual({
      preset: 'home',
      gear: [],
    })
  })

  it('sends gear to the program only under Some equipment', () => {
    expect(equipmentSetupFor({ preset: 'gym', gear: ['band'] })).toEqual({ mode: 'gym', gear: [] })
    expect(equipmentSetupFor({ preset: 'bodyweight', gear: ['band'] })).toEqual({
      mode: 'home',
      gear: [],
    })
    expect(equipmentSetupFor({ preset: 'home', gear: ['band'] })).toEqual({
      mode: 'home',
      gear: ['band'],
    })
  })

  it('waits for gear only under Some equipment', () => {
    expect(equipmentReady({ preset: 'home', gear: [] })).toBe(false)
    expect(equipmentReady({ preset: 'home', gear: ['band'] })).toBe(true)
    expect(equipmentReady({ preset: 'gym', gear: [] })).toBe(true)
    expect(equipmentReady({ preset: 'bodyweight', gear: [] })).toBe(true)
  })
})

describe('programWelcomeParams', () => {
  it('marks the first visit, with Day 1’s day or the kept-program note', () => {
    expect(programWelcomeParams(false, 'Tomorrow')).toEqual({ welcome: '1', next: 'Tomorrow' })
    expect(programWelcomeParams(false)).toEqual({ welcome: '1' })
    expect(programWelcomeParams(true, 'Tomorrow')).toEqual({ welcome: '1', kept: '1' })
  })
})
