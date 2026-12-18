import type { Doc } from './_generated/dataModel'
import type { QueryCtx } from './_generated/server'
import { mainTemplateIndices } from '../lib/executionOrder'
import {
  BLOCKED_CONVEX_HOSTS,
  E2E_DEV_HOST,
  SEEDED_PERSONA_EMAIL,
} from '../scripts/verify/targets.mjs'

// The app can edit name and email. Only internal provisioning can set the
// marker. A copied user must also be on the E2E dev host or a seeded preview.
export function isEquipmentFixture(user: Doc<'users'>): boolean {
  if (user.equipmentFixture !== true || !SEEDED_PERSONA_EMAIL.test(user.email)) return false
  const host = /^https:\/\/([a-z0-9-]+\.convex\.cloud)$/.exec(
    process.env.CONVEX_CLOUD_URL ?? ''
  )?.[1]
  if (!host || BLOCKED_CONVEX_HOSTS.includes(host)) return false
  return host === E2E_DEV_HOST || /^[a-f0-9]{16}$/.test(process.env.E2E_SEED_HASH ?? '')
}

export async function equipmentFixtureIds(ctx: QueryCtx) {
  const idFor = async (slug: string) => {
    const exercise = await ctx.db
      .query('exercises')
      .withIndex('by_slug', (q) => q.eq('slug', slug))
      .unique()
    if (!exercise) throw new Error(`Equipment fixture needs seeded exercise ${slug}.`)
    return exercise._id
  }
  return {
    back_squat: await idFor('back_squat'),
    bodyweight_squat: await idFor('bodyweight_squat'),
    trap_bar_deadlift: await idFor('trap_bar_deadlift'),
  }
}

// Use the real generated assignment. Never rewrite a shared template to
// manufacture a swap, and fail before the UI runs if the seed has drifted.
export async function checkEquipmentWorkout(ctx: QueryCtx, gppCategoryId: number) {
  const ids = await equipmentFixtureIds(ctx)
  const template = await ctx.db
    .query('program_templates')
    .withIndex('by_assignment', (q) =>
      q
        .eq('gppCategoryId', gppCategoryId)
        .eq('phase', 'GPP')
        .eq('skillLevel', 'Moderate')
        .eq('week', 1)
        .eq('day', 1)
    )
    .unique()
  const rows = template?.exercises ?? []
  const [first, second] = mainTemplateIndices(rows)
  if (
    rows[first]?.exerciseId !== ids.back_squat ||
    rows[second]?.exerciseId !== ids.trap_bar_deadlift ||
    rows.some((row) => row.exerciseId === ids.bodyweight_squat)
  ) {
    throw new Error(
      'Equipment fixture needs Football Moderate GPP W1D1 with Back Squat then Trap Bar Deadlift.'
    )
  }
}
