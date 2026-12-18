import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { athleteForGender } from '../exerciseFigure/athlete'
import { GENDER_CHOICES, genderToSave } from '../gender'

describe('athleteForGender', () => {
  it('draws the female athlete only for Female', () => {
    expect(athleteForGender('female')).toBe('female')
  })

  it('draws the standard athlete for Male', () => {
    expect(athleteForGender('male')).toBe('standard')
  })

  it('draws the standard athlete when there is no answer', () => {
    expect(athleteForGender(undefined)).toBe('standard')
    expect(athleteForGender(null)).toBe('standard')
  })

  it('maps every answer the app offers, Prefer not to say included, as it is saved', () => {
    const drawn = GENDER_CHOICES.map(({ value }) => [value, athleteForGender(genderToSave(value))])
    expect(drawn).toEqual([
      ['male', 'standard'],
      ['female', 'female'],
      ['prefer_not_to_say', 'standard'],
    ])
  })
})

describe('where the athlete value goes', () => {
  // Every file that reads gender for the figure or carries the athlete to it.
  const carriers = [
    'lib/exerciseFigure/athlete.ts',
    'hooks/useAthleteTheme.ts',
    'app/(athlete)/workout/execute/[id].tsx',
    'components/screens/training/ExerciseDetailScreen.tsx',
    'components/screens/training/ExerciseDemoCard.tsx',
    'components/exercise-figure/ExerciseDemoFigure.tsx',
    'components/exercise-figure/LiveExerciseFigure.tsx',
    'app/dev/exercise-figure.tsx',
  ]

  it('is carried by files that import no analytics, Sentry or telemetry module', () => {
    const root = join(__dirname, '..', '..')
    const telemetry = carriers.filter((file) =>
      /from '[^']*(analytics|sentry|posthog|telemetry)[^']*'/i.test(
        readFileSync(join(root, file), 'utf8')
      )
    )
    expect(telemetry).toEqual([])
  })
})
