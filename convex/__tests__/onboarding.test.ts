import { convexTest } from 'convex-test'
import { convexModules } from '../../jest/convexModules'
import { api } from '../_generated/api'
import schema from '../schema'

it('keeps the last valid onboarding step when the client sends an out-of-range step', async () => {
  const t = convexTest(schema, convexModules())
  await t.run((ctx) =>
    ctx.db.insert('users', {
      clerkId: 'athlete',
      name: 'Athlete',
      email: 'athlete@example.com',
      role: 'client',
      createdAt: Date.now(),
    })
  )
  const athlete = t.withIdentity({ subject: 'athlete' })
  const { advanceOnboarding, getOnboardingState } = api.onboarding
  await athlete.mutation(advanceOnboarding, { screenIndex: 9 })
  for (const screenIndex of [-1, 10]) {
    await expect(athlete.mutation(advanceOnboarding, { screenIndex })).rejects.toThrow(
      'Invalid screen index'
    )
  }
  expect(await athlete.query(getOnboardingState, {})).toMatchObject({
    onboardingProgress: 9,
    totalScreens: 10,
  })
})
