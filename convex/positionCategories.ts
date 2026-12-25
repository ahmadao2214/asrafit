import type { QueryCtx } from './_generated/server'
import { CATEGORY, positionChoice, positionQuestion } from '../lib/positions'
import { knownSportSlug } from '../lib/sportTokens'

/**
 * Whether this deployment holds the workouts positions lead to. The app asks
 * for a position only once it does, so loading the workouts is what turns the
 * question on. Reads the last workout the generator writes for each category.
 */
export async function positionWorkoutsLoaded(ctx: QueryCtx): Promise<boolean> {
  const last = await Promise.all(
    [CATEGORY.speed, CATEGORY.defense, CATEGORY.keeper].map((gppCategoryId) =>
      ctx.db
        .query('program_templates')
        .withIndex('by_assignment', (q) =>
          q
            .eq('gppCategoryId', gppCategoryId)
            .eq('phase', 'SSP')
            .eq('skillLevel', 'Advanced')
            .eq('week', 4)
            .eq('day', 7)
        )
        .first()
    )
  )
  return last.every((template) => template !== null)
}

/** The question for a sport's name in Convex, or null for a sport without one. */
export function questionForSport(sportName: string | null | undefined) {
  return positionQuestion(knownSportSlug(sportName))
}

/** What an answer gives the plan. An id this sport doesn't have counts as none. */
export function placeAthlete(
  sport: { name: string; gppCategoryId: number },
  position: string | null | undefined
): { gppCategoryId: number; position?: string } {
  const choice = positionChoice(knownSportSlug(sport.name), position)
  return choice
    ? { gppCategoryId: choice.category, position: choice.id }
    : { gppCategoryId: sport.gppCategoryId }
}
