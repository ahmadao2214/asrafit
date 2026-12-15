import { generateTemplate, PHASES, WEEKS, DAYS } from '../generateTemplates'
import type { GppCategoryId } from '../generateTemplates'
import { EXERCISES } from '../seedData'
import {
  ADVANCED_MIN_TRAINING_YEARS,
  earnedSkillLevel,
  skillLevelFromYears,
  trainingYears,
} from '../programShape'
import { YEARS_CHOICES } from '../../lib/firstRun'

const CATEGORIES: GppCategoryId[] = [1, 2, 3, 4]
const GATED_LEVELS = ['Novice', 'Moderate'] as const
const difficultyOf = new Map<string, string>(EXERCISES.map((e) => [e.slug, e.difficulty]))
const YEAR = 365.25 * 24 * 60 * 60 * 1000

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

describe('Novice and Moderate plans', () => {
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
  const now = Date.UTC(2026, 11, 15)

  it('adds the time since the answer', () => {
    expect(trainingYears([{ yearsOfExperience: 1, completedAt: now - YEAR }], now)).toBeCloseTo(2)
  })

  it('ignores check-ins, which copy the years under a new date', () => {
    const records = [
      { yearsOfExperience: 0, completedAt: now - YEAR },
      { yearsOfExperience: 0, completedAt: now - 1000, completedPhase: 'GPP' },
    ]
    expect(trainingYears(records, now)).toBeCloseTo(1)
  })

  it('uses the newest answer when the athlete answers again', () => {
    const records = [
      { yearsOfExperience: 3, completedAt: now },
      { yearsOfExperience: 0, completedAt: now - YEAR },
    ]
    expect(trainingYears(records, now)).toBeCloseTo(3)
  })

  it('is 0 with no answer, and a clock ahead of us takes nothing away', () => {
    expect(trainingYears([], now)).toBe(0)
    expect(trainingYears([{ yearsOfExperience: 1, completedAt: now + YEAR }], now)).toBe(1)
  })
})
