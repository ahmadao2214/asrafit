import { generateTemplate, PHASE_EXERCISE_POOLS, PHASES, WEEKS, DAYS } from '../generateTemplates'
import type { GppCategoryId } from '../generateTemplates'
import { EXERCISES } from '../seedData'
import {
  ADVANCED_MIN_TRAINING_YEARS,
  earnedSkillLevel,
  skillLevelFromYears,
  trainingYears,
} from '../programShape'
import { YEARS_CHOICES } from '../../lib/firstRun'

const CATEGORIES: GppCategoryId[] = [1, 2, 3, 4, 5, 6, 7]
const GATED_LEVELS = ['Novice', 'Moderate'] as const
const difficultyOf = new Map<string, string>(EXERCISES.map((e) => [e.slug, e.difficulty]))

function gatedWorkouts() {
  return CATEGORIES.flatMap((category) =>
    GATED_LEVELS.flatMap((level) =>
      PHASES.flatMap((phase) =>
        WEEKS.flatMap((week) =>
          DAYS.map((day) => ({
            name: `category ${category} ${level} ${phase} week ${week} day ${day}`,
            exercises: generateTemplate(category, phase, level, week, day).exercises,
          }))
        )
      )
    )
  )
}

/** Every exercise a pool lists for a level, whether or not a workout picks it today. */
function pooled(node: unknown, level: 'basic' | 'moderate', path = ''): string[] {
  if (!node || typeof node !== 'object') return []
  return Object.entries(node).flatMap(([key, value]) =>
    key === level && Array.isArray(value)
      ? value.map((slug) => `${path}/${level}: ${slug}`)
      : pooled(value, level, `${path}/${key}`)
  )
}

describe('Novice and Moderate plans', () => {
  it('list no advanced exercise in any pool, picked or not', () => {
    const entries = [
      ...pooled(PHASE_EXERCISE_POOLS, 'basic'),
      ...pooled(PHASE_EXERCISE_POOLS, 'moderate'),
    ]
    expect(entries.length).toBeGreaterThan(500)
    expect(entries.filter((e) => difficultyOf.get(e.split(': ')[1]) === 'advanced')).toEqual([])
  })

  it('hold no advanced exercise, warm-up included', () => {
    const found = gatedWorkouts().flatMap(({ name, exercises }) =>
      exercises
        .filter((e) => difficultyOf.get(e.exerciseSlug) === 'advanced')
        .map((e) => `${name}: ${e.exerciseSlug}`)
    )
    expect(found).toEqual([])
  })

  it('use only exercises the library has', () => {
    const missing = gatedWorkouts().flatMap(({ name, exercises }) =>
      exercises
        .filter((e) => !difficultyOf.has(e.exerciseSlug))
        .map((e) => `${name}: ${e.exerciseSlug}`)
    )
    expect(missing).toEqual([])
  })

  it('never list a main exercise twice in one workout', () => {
    const repeats = gatedWorkouts().flatMap(({ name, exercises }) => {
      const slugs = exercises.filter((e) => e.section === 'main').map((e) => e.exerciseSlug)
      return slugs.filter((s, i) => slugs.indexOf(s) !== i).map((s) => `${name}: ${s}`)
    })
    expect(repeats).toEqual([])
  })
})

describe('who gets the Advanced plan', () => {
  it('only athletes at or over the minimum start on it', () => {
    const starters = YEARS_CHOICES.filter((c) => skillLevelFromYears(c.years) === 'Advanced')
    expect(starters.map((c) => c.value)).toEqual(['3+'])
    expect(starters.every((c) => c.years >= ADVANCED_MIN_TRAINING_YEARS)).toBe(true)
  })

  const ready = {
    skillLevel: 'Moderate' as const,
    completionRate: 1,
    completedReassessments: 2,
    trainingYears: ADVANCED_MIN_TRAINING_YEARS,
  }

  it('a Moderate athlete moves up at two years, not before', () => {
    expect(earnedSkillLevel(ready)).toBe('Advanced')
    expect(earnedSkillLevel({ ...ready, trainingYears: 1.99 })).toBeNull()
  })

  it('years alone are not enough', () => {
    expect(earnedSkillLevel({ ...ready, completionRate: 0.79 })).toBeNull()
    expect(earnedSkillLevel({ ...ready, completedReassessments: 1 })).toBeNull()
  })

  it('a Novice still moves to Moderate on attendance, and never skips it', () => {
    const novice = { ...ready, skillLevel: 'Novice' as const, trainingYears: 0 }
    expect(earnedSkillLevel({ ...novice, completionRate: 0.75 })).toBe('Moderate')
    expect(earnedSkillLevel({ ...novice, completionRate: 0.74 })).toBeNull()
    expect(earnedSkillLevel({ ...novice, trainingYears: 10 })).toBe('Moderate')
  })

  it('an Advanced athlete has nowhere to go', () => {
    expect(earnedSkillLevel({ ...ready, skillLevel: 'Advanced' })).toBeNull()
  })
})

describe('trainingYears', () => {
  const at = (iso: string) => Date.parse(iso)
  const years = (answered: string, now: string, yearsOfExperience = 1) =>
    trainingYears([{ yearsOfExperience, completedAt: at(answered) }], at(now))

  it('adds a year on each anniversary of the answer, not before', () => {
    expect(years('2025-01-01T00:00:00Z', '2025-12-31T23:59:59Z')).toBe(1)
    expect(years('2025-01-01T00:00:00Z', '2026-01-01T00:00:00Z')).toBe(2)
    expect(years('2025-01-01T00:00:00Z', '2028-06-01T00:00:00Z')).toBe(4)
  })

  it('counts calendar years across a leap day', () => {
    expect(years('2023-03-01T00:00:00Z', '2024-02-29T06:00:00Z')).toBe(1)
    expect(years('2023-03-01T00:00:00Z', '2024-03-01T00:00:00Z')).toBe(2)
    expect(years('2024-02-29T00:00:00Z', '2025-02-28T23:00:00Z')).toBe(1)
    expect(years('2024-02-29T00:00:00Z', '2025-03-01T00:00:00Z')).toBe(2)
  })

  it('ignores check-ins, which copy the years under a new date', () => {
    const records = [
      { yearsOfExperience: 0, completedAt: at('2025-06-01') },
      { yearsOfExperience: 0, completedAt: at('2026-06-01'), completedPhase: 'GPP' },
    ]
    expect(trainingYears(records, at('2026-07-01'))).toBe(1)
  })

  it('uses the newest answer, and the later record when two share a time', () => {
    const now = at('2026-12-15')
    const answer = (yearsOfExperience: number, completedAt: number) => ({
      yearsOfExperience,
      completedAt,
    })
    expect(trainingYears([answer(3, now), answer(0, at('2026-01-01'))], now)).toBe(3)
    expect(trainingYears([answer(3, now), answer(1, now)], now)).toBe(1)
  })

  it('is 0 with no answer, and a clock ahead of us takes nothing away', () => {
    expect(trainingYears([], at('2026-12-15'))).toBe(0)
    expect(years('2027-12-15', '2026-12-15')).toBe(1)
  })
})
