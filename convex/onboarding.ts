import { query, mutation } from './_generated/server'
import { v } from 'convex/values'
import { getActiveIdentity, requireCurrentUser } from './authHelpers'

/** Only one device can claim the automatic offer. A paused session takes precedence. */
export const claimAppTour = mutation({
  args: {},
  returns: v.boolean(),
  handler: async (ctx) => {
    const user = await requireCurrentUser(ctx)
    if (user.appTour !== 'pending' || user.intakeCompletedAt === undefined) return false
    const session = await ctx.db
      .query('gpp_workout_sessions')
      .withIndex('by_user_status', (q) => q.eq('userId', user._id).eq('status', 'in_progress'))
      .first()
    if (session) return false
    await ctx.db.patch(user._id, { appTour: 'offered' })
    return true
  },
})

export const finishAppTour = mutation({
  args: { outcome: v.union(v.literal('done'), v.literal('skipped')) },
  returns: v.null(),
  handler: async (ctx, { outcome }) => {
    const user = await requireCurrentUser(ctx)
    if (user.appTour === 'offered') await ctx.db.patch(user._id, { appTour: outcome })
    return null
  },
})

/**
 * Everything below served a ten-screen flow after intake that explained the
 * phases. Its screens are gone: the app calls only the two functions above.
 */

export const TOTAL_ONBOARDING_SCREENS = 10

export const getOnboardingState = query({
  args: {},
  handler: async (ctx) => {
    const identity = await getActiveIdentity(ctx)
    if (!identity) {
      return null
    }

    const user = await ctx.db
      .query('users')
      .withIndex('by_clerk', (q) => q.eq('clerkId', identity.subject))
      .unique()

    if (!user) {
      return null
    }

    // Determine if this is a revisit (completed onboarding but progress reset to 0)
    const isRevisit =
      user.onboardingCompletedAt != null &&
      (user.onboardingProgress === 0 || user.onboardingProgress === undefined)

    return {
      onboardingCompletedAt: user.onboardingCompletedAt ?? null,
      onboardingProgress: user.onboardingProgress ?? 0,
      onboardingSkipped: user.onboardingSkipped ?? false,
      intakeCompletedAt: user.intakeCompletedAt ?? null,
      totalScreens: TOTAL_ONBOARDING_SCREENS,
      isRevisit,
    }
  },
})

export const shouldShowOnboarding = query({
  args: {},
  handler: async (ctx) => {
    const identity = await getActiveIdentity(ctx)
    if (!identity) {
      return false
    }

    const user = await ctx.db
      .query('users')
      .withIndex('by_clerk', (q) => q.eq('clerkId', identity.subject))
      .unique()

    if (!user) {
      return false
    }

    const intakeComplete = user.intakeCompletedAt != null
    const onboardingComplete = user.onboardingCompletedAt != null

    return intakeComplete && !onboardingComplete
  },
})

/**
 * Start or resume the onboarding flow
 * Initializes progress to 0 if not already started
 */
export const startOnboarding = mutation({
  args: {},
  handler: async (ctx) => {
    const identity = await getActiveIdentity(ctx)
    if (!identity) {
      throw new Error('Not authenticated')
    }

    const user = await ctx.db
      .query('users')
      .withIndex('by_clerk', (q) => q.eq('clerkId', identity.subject))
      .unique()

    if (!user) {
      throw new Error('User not found')
    }

    if (user.onboardingProgress === undefined) {
      await ctx.db.patch(user._id, {
        onboardingProgress: 0,
      })
    }

    return {
      currentScreen: user.onboardingProgress ?? 0,
      totalScreens: TOTAL_ONBOARDING_SCREENS,
    }
  },
})

export const advanceOnboarding = mutation({
  args: {
    screenIndex: v.number(),
  },
  handler: async (ctx, { screenIndex }) => {
    const identity = await getActiveIdentity(ctx)
    if (!identity) {
      throw new Error('Not authenticated')
    }

    const user = await ctx.db
      .query('users')
      .withIndex('by_clerk', (q) => q.eq('clerkId', identity.subject))
      .unique()

    if (!user) {
      throw new Error('User not found')
    }

    if (screenIndex < 0 || screenIndex >= TOTAL_ONBOARDING_SCREENS) {
      throw new Error(
        `Invalid screen index: ${screenIndex}. Must be 0-${TOTAL_ONBOARDING_SCREENS - 1}`
      )
    }

    await ctx.db.patch(user._id, {
      onboardingProgress: screenIndex,
    })

    return {
      currentScreen: screenIndex,
      totalScreens: TOTAL_ONBOARDING_SCREENS,
    }
  },
})

/**
 * Skip the onboarding flow
 * Marks onboarding as completed with skipped flag
 */
export const skipOnboarding = mutation({
  args: {},
  handler: async (ctx) => {
    const identity = await getActiveIdentity(ctx)
    if (!identity) {
      throw new Error('Not authenticated')
    }

    const user = await ctx.db
      .query('users')
      .withIndex('by_clerk', (q) => q.eq('clerkId', identity.subject))
      .unique()

    if (!user) {
      throw new Error('User not found')
    }

    const now = Date.now()

    await ctx.db.patch(user._id, {
      onboardingCompletedAt: now,
      onboardingSkipped: true,
    })

    return {
      completedAt: now,
      skipped: true,
    }
  },
})

export const completeOnboarding = mutation({
  args: {},
  handler: async (ctx) => {
    const identity = await getActiveIdentity(ctx)
    if (!identity) {
      throw new Error('Not authenticated')
    }

    const user = await ctx.db
      .query('users')
      .withIndex('by_clerk', (q) => q.eq('clerkId', identity.subject))
      .unique()

    if (!user) {
      throw new Error('User not found')
    }

    const now = Date.now()

    await ctx.db.patch(user._id, {
      onboardingCompletedAt: now,
      onboardingSkipped: false,
      onboardingProgress: TOTAL_ONBOARDING_SCREENS - 1, // Mark as on last screen
    })

    return {
      completedAt: now,
      skipped: false,
    }
  },
})

/**
 * Reset onboarding progress for revisit flow
 * Keeps completedAt intact but resets progress to 0
 */
export const resetOnboardingForRevisit = mutation({
  args: {},
  handler: async (ctx) => {
    const identity = await getActiveIdentity(ctx)
    if (!identity) {
      throw new Error('Not authenticated')
    }

    const user = await ctx.db
      .query('users')
      .withIndex('by_clerk', (q) => q.eq('clerkId', identity.subject))
      .unique()

    if (!user) {
      throw new Error('User not found')
    }

    // Only reset progress, keep completedAt intact
    await ctx.db.patch(user._id, {
      onboardingProgress: 0,
    })

    return {
      currentScreen: 0,
      totalScreens: TOTAL_ONBOARDING_SCREENS,
      isRevisit: user.onboardingCompletedAt != null,
    }
  },
})

/**
 * Get onboarding data needed for personalized screens
 * Returns user's intake data for displaying in onboarding
 */
export const getOnboardingData = query({
  args: {},
  handler: async (ctx) => {
    const identity = await getActiveIdentity(ctx)
    if (!identity) {
      return null
    }

    const user = await ctx.db
      .query('users')
      .withIndex('by_clerk', (q) => q.eq('clerkId', identity.subject))
      .unique()

    if (!user) {
      return null
    }

    // Get the latest intake response
    const intakeResponse = await ctx.db
      .query('intake_responses')
      .withIndex('by_user', (q) => q.eq('userId', user._id))
      .order('desc')
      .first()

    if (!intakeResponse) {
      return null
    }

    // Get sport details
    const sport = await ctx.db.get(intakeResponse.sportId)

    // Get GPP category details
    const gppCategory = await ctx.db
      .query('gpp_categories')
      .withIndex('by_category_id', (q) => q.eq('categoryId', intakeResponse.assignedGppCategoryId))
      .unique()

    return {
      userName: user.name,
      sport: sport
        ? {
            id: sport._id,
            name: sport.name,
          }
        : null,
      gppCategory: gppCategory
        ? {
            id: gppCategory.categoryId,
            name: gppCategory.name,
            shortName: gppCategory.shortName,
          }
        : null,
      skillLevel: intakeResponse.assignedSkillLevel,
      preferredDays: intakeResponse.preferredTrainingDaysPerWeek,
      weeksUntilSeason: intakeResponse.weeksUntilSeason ?? null,
      ageGroup: intakeResponse.ageGroup ?? null,
    }
  },
})
