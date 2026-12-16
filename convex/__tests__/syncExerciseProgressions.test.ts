import { convexTest } from 'convex-test'
import schema from '../schema'
import { internal } from '../_generated/api'
import { convexModules } from '../../jest/convexModules'
import { EXERCISES } from '../seedData'

const modules = convexModules()

type Seeded = (typeof EXERCISES)[number] & {
  progressions?: { easier?: string; harder?: string }
}
const seeded = EXERCISES as readonly Seeded[]
const seedLinks = (slug: string) => seeded.find((e) => e.slug === slug)?.progressions

/** A database seeded before this change: every exercise, with today's links rolled back. */
async function seedWithOldLinks() {
  const t = convexTest(schema, modules)
  await t.mutation(internal.seed.seedExercises, {})
  await t.run(async (ctx) => {
    const old: Record<string, { easier?: string; harder?: string } | undefined> = {
      depth_jump: { easier: 'box_jump', harder: 'drop_jump' },
      db_shoulder_press: { easier: 'pike_pushup', harder: 'overhead_press' },
      nordic_curl: undefined,
      med_ball_chest_pass: { easier: 'explosive_pushup' },
    }
    for (const [slug, progressions] of Object.entries(old)) {
      const row = await ctx.db
        .query('exercises')
        .withIndex('by_slug', (q) => q.eq('slug', slug))
        .first()
      await ctx.db.patch(row!._id, { progressions })
    }
  })
  return t
}

async function linksInDb(t: Awaited<ReturnType<typeof seedWithOldLinks>>, slug: string) {
  return t.run(
    async (ctx) =>
      (
        await ctx.db
          .query('exercises')
          .withIndex('by_slug', (q) => q.eq('slug', slug))
          .first()
      )?.progressions ?? null
  )
}

describe('seed.syncExerciseProgressions', () => {
  it('previews the changes without writing them', async () => {
    const t = await seedWithOldLinks()
    const preview = await t.mutation(internal.seed.syncExerciseProgressions, { dryRun: true })
    expect(preview.dryRun).toBe(true)
    expect(preview.changed.map((c) => c.slug).sort()).toEqual([
      'db_shoulder_press',
      'depth_jump',
      'med_ball_chest_pass',
      'nordic_curl',
    ])
    expect(preview.changed.find((c) => c.slug === 'depth_jump')).toMatchObject({
      slug: 'depth_jump',
      before: { easier: 'box_jump', harder: 'drop_jump' },
      after: { easier: 'drop_landing', harder: 'drop_jump' },
    })
    expect(await linksInDb(t, 'depth_jump')).toEqual({ easier: 'box_jump', harder: 'drop_jump' })
  })

  it('writes the seed links, removes dropped ones, and does nothing the second time', async () => {
    const t = await seedWithOldLinks()
    const first = await t.mutation(internal.seed.syncExerciseProgressions, {})
    expect(first.changed).toHaveLength(4)

    expect(await linksInDb(t, 'depth_jump')).toEqual(seedLinks('depth_jump'))
    expect(await linksInDb(t, 'nordic_curl')).toEqual({ easier: 'band_assisted_nordic_curl' })
    expect(await linksInDb(t, 'db_shoulder_press')).toEqual(seedLinks('db_shoulder_press'))
    expect(await linksInDb(t, 'med_ball_chest_pass')).toBeNull()

    const second = await t.mutation(internal.seed.syncExerciseProgressions, {})
    expect(second.changed).toEqual([])
    expect(second.unchanged).toBe(seeded.length)
  })

  it('touches nothing but the links, and leaves exercises the seed does not list', async () => {
    const t = await seedWithOldLinks()
    const before = await t.run(async (ctx) => {
      const coach = await ctx.db.insert('exercises', {
        name: 'Coach Drill',
        slug: 'coach_drill',
        tags: ['lower_body'],
        progressions: { easier: 'goblet_squat' },
      })
      const depth = await ctx.db
        .query('exercises')
        .withIndex('by_slug', (q) => q.eq('slug', 'depth_jump'))
        .first()
      await ctx.db.patch(depth!._id, { instructions: 'Edited in the dashboard.' })
      return coach
    })
    await t.mutation(internal.seed.syncExerciseProgressions, {})
    await t.run(async (ctx) => {
      expect((await ctx.db.get(before))?.progressions).toEqual({ easier: 'goblet_squat' })
      const depth = await ctx.db
        .query('exercises')
        .withIndex('by_slug', (q) => q.eq('slug', 'depth_jump'))
        .first()
      expect(depth?.instructions).toBe('Edited in the dashboard.')
    })
  })

  it('updates every row of a slug that was imported twice', async () => {
    const t = await seedWithOldLinks()
    await t.run((ctx) =>
      ctx.db.insert('exercises', {
        name: 'Imported again',
        slug: 'db_shoulder_press',
        tags: [],
        progressions: { easier: 'pike_pushup' },
      })
    )
    await t.mutation(internal.seed.syncExerciseProgressions, {})
    const links = await t.run(async (ctx) =>
      (
        await ctx.db
          .query('exercises')
          .withIndex('by_slug', (q) => q.eq('slug', 'db_shoulder_press'))
          .collect()
      ).map((row) => row.progressions)
    )
    expect(links).toEqual([seedLinks('db_shoulder_press'), seedLinks('db_shoulder_press')])
  })

  it('refuses to link to an exercise the database does not have yet', async () => {
    const t = await seedWithOldLinks()
    await t.run(async (ctx) => {
      const row = await ctx.db
        .query('exercises')
        .withIndex('by_slug', (q) => q.eq('slug', 'drop_landing'))
        .first()
      await ctx.db.delete(row!._id)
    })
    await expect(t.mutation(internal.seed.syncExerciseProgressions, {})).rejects.toThrow(
      /drop_landing.*seedExercises/
    )
    expect(await linksInDb(t, 'depth_jump')).toEqual({ easier: 'box_jump', harder: 'drop_jump' })
  })

  it('reports seed exercises that are not in the database, and does not create them', async () => {
    const t = await seedWithOldLinks()
    await t.run(async (ctx) => {
      const row = await ctx.db
        .query('exercises')
        .withIndex('by_slug', (q) => q.eq('slug', 'hamstring_curl'))
        .first()
      await ctx.db.delete(row!._id)
      // Nothing links to it once the curl is gone, so the sync can still run.
      const band = await ctx.db
        .query('exercises')
        .withIndex('by_slug', (q) => q.eq('slug', 'band_assisted_nordic_curl'))
        .first()
      await ctx.db.delete(band!._id)
      const nordic = await ctx.db
        .query('exercises')
        .withIndex('by_slug', (q) => q.eq('slug', 'nordic_curl'))
        .first()
      await ctx.db.delete(nordic!._id)
    })
    const result = await t.mutation(internal.seed.syncExerciseProgressions, {})
    expect(result.notInDatabase.sort()).toEqual([
      'band_assisted_nordic_curl',
      'hamstring_curl',
      'nordic_curl',
    ])
    const recreated = await t.run((ctx) =>
      ctx.db
        .query('exercises')
        .withIndex('by_slug', (q) => q.eq('slug', 'hamstring_curl'))
        .first()
    )
    expect(recreated).toBeNull()
  })
})
