/**
 * What the end of a workout celebrates (docs: DESIGN.md, "The finish"): the
 * last workout of a planned week, and a lift done with more weight than ever.
 * The screen asks once, before the athlete finishes, so this tells what was
 * true before the workout; the device knows what was lifted in it.
 */
import { v } from 'convex/values'
import type { Doc, Id } from './_generated/dataModel'
import { query, type QueryCtx } from './_generated/server'
import { getCurrentUser } from './authHelpers'
import { ASSISTANCE_LIFTS, isLoggedSet } from './gppWorkoutSessions'
import { loadProgramCompletion } from './programCompletion'
import { canSwapBarForPair, weightIsEachHand } from './relatedLoads'
import { trainingSchedule, type Phase } from './trainingDays'

type Session = Doc<'gpp_workout_sessions'>

/**
 * How many finished workouts back to look: about two years at five a week.
 * Each is read whole and a query can only read so much, so there is a limit.
 */
const WORKOUTS_SEARCHED = 500

/**
 * Whether an exercise's weight in a session is one dumbbell's. Undefined when
 * the session doesn't say: before the app wrote "each hand", a pair's weight
 * could be one dumbbell or both, and a bar lift at home could be a pair.
 */
function savedEachHand(session: Session, exercise: Doc<'exercises'>): boolean | undefined {
  const snapshot = session.scalingSnapshot
  const saved = snapshot?.prescriptions?.find((row) => row.exerciseId === exercise._id)?.eachHand
  if (saved !== undefined) return saved
  // Only a home workout saved its warm-up's exercises
  const atHome = snapshot?.warmupPrescriptions !== undefined
  const unclear = weightIsEachHand(exercise.slug) || (atHome && canSwapBarForPair(exercise.slug))
  return unclear ? undefined : false
}

/**
 * The most weight logged on each of this workout's exercises in earlier ones.
 * `unsure` is a heavier one that may have been two dumbbells together: too
 * unclear to say was beaten, or to call less than today's.
 */
async function heaviestBefore(ctx: QueryCtx, session: Session) {
  const ids = [...new Set(session.exercises.map((record) => record.exerciseId))]
  const docs = await Promise.all(ids.map((id) => ctx.db.get(id)))
  const exercises = new Map(
    docs.flatMap((exercise) =>
      // On an assisted lift, more weight is more help
      exercise && !ASSISTANCE_LIFTS.has(exercise.slug)
        ? [[exercise._id, { exercise, eachHand: savedEachHand(session, exercise) }] as const]
        : []
    )
  )
  const heaviest = new Map<Id<'exercises'>, number>()
  const unclear = new Map<Id<'exercises'>, number>()
  let searched = 0
  const finished = ctx.db
    .query('gpp_workout_sessions')
    .withIndex('by_user_completedAt_startedAt', (q) =>
      q.eq('userId', session.userId).gt('completedAt', 0)
    )
    .order('desc')
  for await (const earlier of finished) {
    if (searched++ >= WORKOUTS_SEARCHED) break
    if (earlier.status !== 'completed') continue
    for (const { exerciseId, sets } of earlier.exercises) {
      const now = exercises.get(exerciseId)
      if (!now || now.eachHand === undefined) continue
      const weight = Math.max(0, ...sets.filter(isLoggedSet).map((set) => set.weight ?? 0))
      const eachHand = savedEachHand(earlier, now.exercise)
      const most = eachHand === undefined ? unclear : heaviest
      if (eachHand !== undefined && eachHand !== now.eachHand) continue
      if (weight > (most.get(exerciseId) ?? 0)) most.set(exerciseId, weight)
    }
  }
  return [...heaviest].map(([exerciseId, weight]) => {
    const unsure = unclear.get(exerciseId) ?? 0
    return { exerciseId, weight, ...(unsure > weight && { unsure }) }
  })
}

/**
 * The planned week this workout is the last open one of. Null when others are
 * still open, or for a workout that fills no slot: a Redo, or an extra from
 * before the athlete's days changed.
 */
async function weekCompleted(ctx: QueryCtx, session: Session) {
  if (session.redo) return null
  const program = await ctx.db.get(session.userProgramId)
  if (!program || program.userId !== session.userId) return null
  const completion = await loadProgramCompletion(ctx, program)
  const slot = completion.openSlot(session)
  if (!slot || !completion.intake || completion.isSlotDone(slot)) return null
  const at = { phase: slot.phase as Phase, week: slot.week }
  const workouts = trainingSchedule(program, completion.intake).workoutsInWeek(at)
  if (slot.day > workouts) return null
  for (let day = 1; day <= workouts; day++) {
    if (day !== slot.day && !completion.isSlotDone({ ...at, day })) return null
  }
  return { week: slot.week, workouts }
}

/**
 * For the workout in progress: the week it completes, if it does, and the most
 * weight logged before on each exercise that has any. Null for a workout that
 * isn't the caller's, or is over.
 */
export const getBeforeFinish = query({
  args: { sessionId: v.id('gpp_workout_sessions') },
  handler: async (ctx, { sessionId }) => {
    const user = await getCurrentUser(ctx)
    const session = user && (await ctx.db.get(sessionId))
    if (!session || session.userId !== user._id || session.status !== 'in_progress') return null
    const [week, heaviest] = await Promise.all([
      weekCompleted(ctx, session),
      heaviestBefore(ctx, session),
    ])
    return { week, heaviest }
  },
})
