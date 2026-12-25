/**
 * The coaching numbers behind a plan that is built for a date. Greg owns them:
 * change a value here, no app build needed. Convex saves plans with them once it
 * is deployed. The first run previews the plan with the app's own copy, which
 * follows in the over-the-air update of the same merge, so deploy Convex right
 * after merging. A change applies to new plans and from the next check-in,
 * never to weeks already planned.
 *
 * A week is named by its template week (1-4): 70, 85, 100 and 60% of the sets.
 * Changing those percentages is not done here: it needs a new `doseVersion`
 * (convex/doses.ts), so finished workouts keep their old numbers.
 */
export const PEAK_SETTINGS = {
  /** The template week trained when it has to be easy: 60% of the sets, same weights. */
  lightWeek: 4,
  /** Whole weeks before the date that are light. The odd days after them are light too. */
  lightWeeksBeforeDate: 1,
  /** Days before the date with no workout. The date itself never has one. */
  freeDaysBeforeDate: 1,

  /** A phase is this many weeks, unless the date leaves room for no phase of this length. */
  minPhaseWeeks: 3,
  maxPhaseWeeks: 8,
  /** Phases too short for the usual climb (`generateWeekMapping`), by their number of weeks. */
  shortPhases: { 1: [4], 2: [1, 4], 3: [1, 2, 4] } as Record<number, readonly number[]>,
  /** Which phase gets the weeks that don't share out evenly. */
  spareWeeksTo: 'last' as 'first' | 'last',

  /**
   * Which phases stay when there is no room for all three. `first`: Build, then
   * Train. `last`: Train, then Sharpen, or Sharpen alone.
   */
  newerKeeps: 'first' as 'first' | 'last',
  experiencedKeeps: 'last' as 'first' | 'last',
  /** Who is newer: these ages, and these answers about strength training. No answer is newer too. */
  newerAges: ['14-17'] as readonly string[],
  newerStrengthTraining: ['new'] as readonly string[],
}
