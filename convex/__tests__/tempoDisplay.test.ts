import { PHASES } from '../generateTemplates'
import {
  CURRENT_DOSE_VERSION,
  formatTempo,
  getExerciseDose,
  prescribeTemplateExercise,
} from '../intensityScaling'
import { EXERCISES } from '../seedData'
import { exerciseDetailData } from '../../lib/workoutScreens'

// The lift sheet decides again, on the phone, whether a tempo belongs to the exercise, because
// a session started before 2026-12-15 (dose version 1) has one on everything. This holds that
// decision to the scaler's, for every exercise, category and phase.

const row = { sets: 3, reps: '8', restSeconds: 60, section: 'main' }

function* cases() {
  for (const exercise of EXERCISES)
    for (const categoryId of [1, 2, 3, 4, 5, 6, 7] as const)
      for (const phase of PHASES) yield { exercise, categoryId, phase }
}

/** The tempo the sheet shows, in the scaler's own form ("2.1.2"), or undefined for none. */
function shown(
  { exercise, categoryId, phase }: ReturnType<typeof cases> extends Iterable<infer C> ? C : never,
  doseVersion?: number
) {
  const profile = {
    categoryId,
    phase,
    ageGroup: '18-35' as const,
    yearsOfExperience: 3,
    doseVersion,
  }
  const prescribed = prescribeTemplateExercise({ row, exercise, profile })
  const { terms } = exerciseDetailData({
    workoutName: 'W',
    exercise: { ...row, exerciseId: exercise.slug, exercise, ...prescribed },
    primaryLabel: null,
  })
  const text = terms.find((term) => term.id === 'tempo')?.text
  return { sent: prescribed.tempo, shown: text?.replace('Tempo ', '').replaceAll('-', '.') }
}

const current = ({ exercise, categoryId, phase }: Parameters<typeof shown>[0]) => {
  const { tempo } = getExerciseDose({
    categoryId,
    phase,
    ageGroup: '18-35',
    yearsOfExperience: 3,
    exercise,
  })
  return tempo ? formatTempo(tempo) : undefined
}

describe('the tempo on the lift sheet', () => {
  it('is exactly what the scaler prescribes now, for every exercise', () => {
    const wrong = [...cases()].filter((c) => shown(c, CURRENT_DOSE_VERSION).shown !== current(c))
    expect(wrong.map((c) => `${c.exercise.slug} ${c.categoryId} ${c.phase}`)).toEqual([])
  })

  it('in an old session is never one the rules leave out, and never seconds on explosive work', () => {
    const results = [...cases()].map((c) => ({ c, now: current(c), ...shown(c, 1) }))
    // Version 1 sent a tempo with everything: without that this would prove nothing
    expect(results.filter((r) => !r.sent)).toEqual([])
    // Build has seconds for all but explosive work, so it tells the three groups apart
    const inBuild = (r: (typeof results)[number]) => current({ ...r.c, phase: 'GPP' })
    const wrong = results.filter((r) => {
      const build = inBuild(r)
      if (build === undefined) return r.shown !== undefined
      if (build === 'x.x.x') return r.shown !== undefined && r.shown !== 'x.x.x'
      // An "x" gives way to a controlled lowering; otherwise the session's own dose
      if (r.sent === 'x.x.x' && r.now === undefined) return r.shown !== undefined
      return r.shown !== r.sent
    })
    expect(wrong.map((r) => `${r.c.exercise.slug} ${r.c.phase} ${r.shown}`)).toEqual([])
    // A pause in the middle of a hop or a push press
    const slugs = ['pogo_hops', 'push_press', 'kettlebell_swing']
    const explosive = results.filter(
      (r) => slugs.includes(r.c.exercise.slug) && r.c.phase === 'GPP'
    )
    expect(explosive).toHaveLength(21)
    expect(explosive.filter((r) => r.shown !== undefined)).toEqual([])
  })
})
