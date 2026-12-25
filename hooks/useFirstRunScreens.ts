import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { AppState, Keyboard } from 'react-native'
import * as WebBrowser from 'expo-web-browser'
import { useQueries, useQuery, type RequestForQueries } from 'convex/react'
import type { FunctionReturnType } from 'convex/server'
import {
  useFocusEffect,
  useLocalSearchParams,
  useNavigation,
  useRouter,
  type Href,
} from 'expo-router'
import type {
  FirstRunAboutScreenProps,
  FirstRunDaysScreenProps,
  FirstRunEquipmentScreenProps,
  FirstRunPositionScreenProps,
  FirstRunRevealScreenProps,
  FirstRunSeasonScreenProps,
  FirstRunSportScreenProps,
} from '../components/screens/onboarding'
import { useBirthPicks } from '../components/screens/onboarding/FirstRunStage'
import { api } from '../convex/_generated/api'
import { AGE_CHECK_VERSION, checkAge, parseBirthYear } from '../lib/ageCheck'
import { ageCheckRestriction } from '../lib/ageCheckRestrictionStorage'
import { LEGAL_URLS } from '../lib/legal'
import { analytics, FIRST_RUN_STEP_INDEX, type FirstRunStepAdvancedProps } from '../lib/analytics'
import {
  checkMonth,
  DEFAULT_SEASON_WEEKS,
  hasCurrentAgeCheck,
  hasDateAnswer,
  isComplete,
  seasonWeeksArg,
  skillLevelLabel,
} from '../lib/firstRun'
import { athleteForGender } from '../lib/exerciseFigure/athlete'
import { clearFirstRunGender, setFirstRunGender, useFirstRunGender } from '../lib/firstRunGender'
import { categoryFor, openingWeek } from '../lib/firstRunPayoff'
import type { FirstRunStep } from '../lib/firstRunDraft'
import { STEP_ROUTES } from '../lib/firstRunRoutes'
import {
  asksPosition,
  availableSportSlugs,
  comesAfter,
  draftSportSlug,
  equipmentAnswer,
  equipmentPatch,
  equipmentReady,
  firstUnanswered,
  needsEquipment,
  shownSport,
  shownTrainingDays,
  sportIdForSlug,
  type FirstRunQuestion,
} from '../lib/firstRunScreens'
import { genderToSave } from '../lib/gender'
import { categoryForPosition } from '../lib/positions'
import { selectionFeedback } from '../lib/haptics'
import type { SportSlug } from '../lib/sportTokens'
import { useFirstRunDraft } from './useFirstRunDraft'
import { useCurrentDate } from './useCurrentDate'
import { useSportScheme } from './useSportScheme'

/**
 * The First Run adapter: one hook per screen, each turning the draft and the
 * sports list into that screen's props. `ready` is false until both have
 * loaded, so a screen mounts once with the real answers (the season calendar
 * picks its month from them on mount).
 */
type Adapted<P> = { ready: false; props: null } | { ready: true; props: P }

const href = (route: string) => route as Href

/** A question opened from the finish goes straight back to it when it is answered. */
const EDIT_PARAM = { edit: '1' } as const
function useEditing(): boolean {
  return useLocalSearchParams<{ edit?: string }>().edit === EDIT_PARAM.edit
}
const editHref = (route: string) => ({ pathname: route, params: EDIT_PARAM }) as unknown as Href

/**
 * Records the step when its screen comes into focus, so a relaunch resumes
 * there. Only on focus: earlier screens stay mounted under the stack, and
 * reacting to every draft change made them fight over the step.
 */
export function useReachStep(step: FirstRunStep, visible = true) {
  const { reach } = useFirstRunDraft()
  const router = useRouter()
  const editing = useEditing()
  const viewed = useRef(false)
  const advanced = useRef(false)
  const captureReady = useSyncExternalStore(
    analytics.subscribeCaptureReady,
    () => analytics.isCaptureReady(),
    () => false
  )
  useFocusEffect(
    useCallback(() => {
      advanced.current = false
      // A relaunch during an edit lands on the finish, where the edit began.
      // A screen that only redirects is not where the athlete got to.
      if (visible && (!editing || step === 'reveal')) void reach(step)
      // An answer still saving as the athlete leaves must not move the next screen on.
      return () => {
        advanced.current = true
      }
    }, [reach, step, visible, editing])
  )

  // Wait for consent and the actual screen. Loading and redirecting aren't views.
  useFocusEffect(
    useCallback(() => {
      // An edit is not another trip through the funnel.
      if (!visible || editing || !captureReady || viewed.current) return
      viewed.current = true
      analytics.trackFirstRunStepViewed({ step, step_index: FIRST_RUN_STEP_INDEX[step] })
    }, [step, visible, editing, captureReady])
  )

  return (
    next: FirstRunStep,
    answers: Omit<FirstRunStepAdvancedProps, 'step' | 'step_index'> = {},
    /** A question this edit has opened again. It is part of the same edit. */
    reopened?: FirstRunStep
  ) => {
    if (advanced.current) return
    advanced.current = true
    if (editing) {
      if (reopened) router.push(editHref(STEP_ROUTES[reopened]))
      // Still part of the edit: a finish drawn afresh here is not a new view of it.
      else router.dismissTo(editHref(STEP_ROUTES.reveal))
      return
    }
    analytics.trackFirstRunStepAdvanced({
      step,
      step_index: FIRST_RUN_STEP_INDEX[step],
      ...answers,
    })
    router.push(href(STEP_ROUTES[next]))
  }
}

/**
 * One question's answer while storage is slow. Writes are serialized, so an
 * answer can wait behind the one before it: the screen shows the latest tap at
 * once, and Continue saves that, never the answer it was drawn with. Another
 * tap, Back or leaving cancels a Continue that is still saving.
 */
function useLatestAnswer<T>(stored: T, write: (answer: T) => Promise<unknown>) {
  const attempt = useRef(0)
  const cancelAdvance = useCallback(() => {
    attempt.current++
  }, [])
  useFocusEffect(useCallback(() => cancelAdvance, [cancelAdvance]))
  const pending = useRef<{ answer: T } | null>(null)
  // The ref is for taps before the next render, the state is for that render.
  const [shown, setShown] = useState<{ answer: T } | null>(null)
  const latest = () => (pending.current ? pending.current.answer : stored)
  const persist = async (answer: T) => {
    const mine = { answer }
    pending.current = mine
    setShown(mine)
    try {
      await write(answer)
    } finally {
      if (pending.current === mine) {
        pending.current = null
        setShown(null)
      }
    }
  }
  return {
    answer: shown ? shown.answer : stored,
    latest,
    cancelAdvance,
    change: (answer: T) => {
      cancelAdvance()
      selectionFeedback()
      void persist(answer)
    },
    submit: async (then: (answer: T) => void) => {
      const answer = latest()
      const mine = ++attempt.current
      await persist(answer)
      if (mine === attempt.current) then(answer)
    },
  }
}

/** How many pages in the stack ask a question after this one. */
function laterPages(routes: readonly { name: string }[], question: FirstRunQuestion): number {
  return routes.filter(({ name }) => comesAfter(name, question)).length
}

/** The draft, the sports list, and the sport the screens paint with. */
function useFirstRunBase(here: FirstRunQuestion = 'about') {
  const router = useRouter()
  const navigation = useNavigation()
  const editing = useEditing()
  // One page change per visit: a second tap must not open the question twice.
  const opening = useRef(false)
  useFocusEffect(
    useCallback(() => {
      opening.current = false
    }, [])
  )
  const scheme = useSportScheme()
  const { draft, save } = useFirstRunDraft()
  const sports = useQuery(api.sports.list)
  const chosen = draftSportSlug(sports, draft?.answers.sportId)
  const sport = shownSport(chosen)
  const ready = draft !== null && sports !== undefined
  const positionAsked = asksPosition(sports, sport)
  // The screens name dates and count days, so they move on at midnight.
  const now = useCurrentDate()
  // Back without history (a relaunch that resumed mid-way) goes to the step before.
  const backTo = (route: string) => () =>
    router.canGoBack() ? router.back() : router.replace(href(editing ? STEP_ROUTES.reveal : route))
  const scorebug = {
    asksPosition: positionAsked,
    position: draft?.answers.position,
    seasonStart: draft?.answers.seasonStart,
    trainingDays: draft?.answers.trainingDays,
    // Only once answered: a draft that hasn't met the step shows no gear yet.
    equipmentPreset:
      draft?.answers.equipmentSetup === undefined ? null : equipmentAnswer(draft.answers).preset,
    ageGroup: draft?.answers.ageGroup ?? null,
    now,
    onOpenQuestion: (question: FirstRunQuestion) => {
      if (opening.current) return
      opening.current = true
      const route = STEP_ROUTES[question]
      // Still one edit: whichever question it ends on goes back to the finish.
      if (editing) router.replace(editHref(route))
      else if (comesAfter(question, here)) router.push(href(route))
      else {
        // Back to it, and past every later question, so the stack stays in the
        // questions' order: Android's Back and the swipe never lead forward.
        const later = laterPages(navigation.getState()?.routes ?? [], question)
        if (later > 1) router.dismiss(later - 1)
        router.dismissTo(href(route))
      }
    },
  }
  const primaryLabel = editing ? 'Done' : 'Continue'
  return {
    router,
    editing,
    scheme,
    draft,
    save,
    sports,
    chosen,
    sport,
    ready,
    positionAsked,
    now,
    scorebug,
    backTo,
    primaryLabel,
  }
}

type FirstRunBase = ReturnType<typeof useFirstRunBase>

/** The category the plan trains in: the position's, or the sport's own without one. */
function resolvedCategory(
  { sports, sport, positionAsked }: Pick<FirstRunBase, 'sports' | 'sport' | 'positionAsked'>,
  position: string | null | undefined
) {
  const own = sports?.find((row) => row._id === sportIdForSlug(sports, sport))?.gppCategoryId
  return categoryFor(
    positionAsked && own !== undefined ? categoryForPosition(sport, position, own) : own
  )
}

/**
 * The sport's category and its plan's first week, for the screens that show
 * the workouts. The week only fills in real names and lengths: the screens
 * draw without it, so nothing waits for it, and a server that can't answer
 * leaves them as they are.
 */
function useFirstRunWeek(base: FirstRunBase) {
  const { draft, sports } = base
  const categoryId = resolvedCategory(base, draft?.answers.position)
  const loaded = !!draft && !!sports
  const skillLevel = skillLevelLabel(draft?.answers.years ?? 'new')
  const { seasonStart = null, ageGroup, strengthTrainingExperience } = draft?.answers ?? {}
  // A plan for a date can open on a later phase, or on a light week
  const { phase, week: openingAt } = openingWeek(
    { seasonStart, ageGroup, strengthTrainingExperience },
    base.now
  )
  // useQueries hands back an error where useQuery throws it at the error boundary.
  const queries = useMemo(
    (): RequestForQueries =>
      loaded
        ? {
            week: {
              query: api.programTemplates.getWeekOverview,
              args: { gppCategoryId: categoryId, phase, skillLevel, week: openingAt },
            },
          }
        : {},
    [loaded, categoryId, phase, skillLevel, openingAt]
  )
  const week: FunctionReturnType<typeof api.programTemplates.getWeekOverview> | Error | undefined =
    useQueries(queries).week
  return { categoryId, templates: week instanceof Error ? undefined : week }
}

export function useFirstRunSport(): Adapted<FirstRunSportScreenProps> {
  const base = useFirstRunBase('sport')
  const { scheme, draft, save, sports, chosen, sport, ready, scorebug, backTo, primaryLabel } = base
  const advance = useReachStep('sport', ready)
  const availableSports = useMemo(() => availableSportSlugs(sports), [sports])
  if (!ready || !draft) return { ready: false, props: null }

  return {
    ready: true,
    props: {
      sport,
      scheme,
      scorebug,
      availableSports,
      onSelectSport: (slug: SportSlug) => {
        const id = sportIdForSlug(sports, slug)
        if (!id) return
        selectionFeedback()
        // The same sport keeps its years and position, even when the draft holds a row from before a rename.
        void save(
          slug === chosen ? { sportId: id } : { sportId: id, years: undefined, position: undefined }
        )
      },
      onContinue: async () => {
        // Nothing tapped yet: keep the sport shown as picked.
        const id = chosen ? draft.answers.sportId : sportIdForSlug(sports, sport)
        if (!id) return
        if (!chosen) await save({ sportId: id, years: undefined, position: undefined })
        // A new sport has its own position and years, so an edit asks for them on the way back.
        const missing = base.positionAsked && draft.answers.position === undefined
        advance(
          base.positionAsked ? 'position' : 'season',
          { sport_category_id: sports?.find((row) => row._id === id)?.gppCategoryId },
          missing ? 'position' : draft.answers.years ? undefined : 'about'
        )
      },
      onBack: backTo(STEP_ROUTES.promise),
      primaryLabel,
    },
  }
}

/**
 * The position step, for the sports that have one. "Not sure yet" is an answer
 * (null) and keeps the sport's own category. A relaunch or a link can land here
 * with a sport that doesn't ask: that goes on to the season.
 */
export function useFirstRunPosition(): Adapted<FirstRunPositionScreenProps> {
  const base = useFirstRunBase('position')
  const { router, editing, scheme, draft, save, sport, ready, scorebug, backTo, primaryLabel } =
    base
  const visible = ready && base.positionAsked
  const advance = useReachStep('position', visible)
  const skip = ready && !base.positionAsked
  useFocusEffect(
    useCallback(() => {
      if (skip) router.replace(editing ? editHref(STEP_ROUTES.reveal) : href(STEP_ROUTES.season))
    }, [skip, editing, router])
  )
  const { answer, latest, change, submit, cancelAdvance } = useLatestAnswer<
    string | null | undefined
  >(draft?.answers.position, (position) => save({ position }))
  if (!visible || !draft) return { ready: false, props: null }

  return {
    ready: true,
    props: {
      sport,
      scheme,
      scorebug: { ...scorebug, position: answer },
      position: answer,
      primaryLabel,
      onSelectPosition: (position) => {
        if (position !== latest()) change(position)
      },
      onContinue: async () => {
        if (latest() === undefined) return
        await submit((position) =>
          advance(
            'season',
            { sport_category_id: resolvedCategory(base, position) },
            draft.answers.years ? undefined : 'about'
          )
        )
      },
      onBack: () => {
        cancelAdvance()
        backTo(STEP_ROUTES.sport)()
      },
    },
  }
}

export function useFirstRunSeason(): Adapted<FirstRunSeasonScreenProps> {
  const { scheme, draft, save, sport, ready, positionAsked, now, scorebug, backTo, primaryLabel } =
    useFirstRunBase('season')
  const advance = useReachStep('season', ready)
  const { answer, latest, change, submit, cancelAdvance } = useLatestAnswer<
    string | null | undefined
  >(draft?.answers.seasonStart, (seasonStart) => save({ seasonStart }))
  // A saved draft's date can pass: the question opens again with nothing picked.
  const holds = (seasonStart: string | null | undefined) => hasDateAnswer({ seasonStart }, now)
  if (!ready || !draft) return { ready: false, props: null }

  return {
    ready: true,
    props: {
      sport,
      scheme,
      scorebug,
      seasonStart: holds(answer) ? answer : undefined,
      primaryLabel,
      onChangeSeasonStart: (seasonStart) => {
        if (seasonStart !== latest()) change(seasonStart)
      },
      onContinue: async () => {
        if (!holds(latest())) return
        await submit((seasonStart) =>
          advance('days', {
            weeks_until_season: seasonWeeksArg(seasonStart ?? null, now) ?? DEFAULT_SEASON_WEEKS,
          })
        )
      },
      onBack: () => {
        cancelAdvance()
        backTo(positionAsked ? STEP_ROUTES.position : STEP_ROUTES.sport)()
      },
    },
  }
}

export function useFirstRunDays(): Adapted<FirstRunDaysScreenProps> {
  const base = useFirstRunBase('days')
  const { scheme, draft, save, sport, ready, now, scorebug, backTo, primaryLabel } = base
  const { templates } = useFirstRunWeek(base)
  const advance = useReachStep('days', ready)
  const { answer, change, submit, cancelAdvance } = useLatestAnswer(
    shownTrainingDays(draft?.answers.trainingDays),
    (trainingDays) => save({ trainingDays })
  )
  if (!ready || !draft) return { ready: false, props: null }

  return {
    ready: true,
    props: {
      sport,
      scheme,
      scorebug,
      trainingDays: answer,
      templates,
      now,
      onChangeTrainingDays: (next: number[]) => change(shownTrainingDays(next)),
      onContinue: () =>
        // Stores the preselected days too, if the athlete kept them.
        submit((latest) => advance('equipment', { training_days_per_week: latest.length })),
      onBack: () => {
        cancelAdvance()
        backTo(STEP_ROUTES.season)()
      },
      primaryLabel,
    },
  }
}

/**
 * The equipment step. Every tap saves the choice, the gear it remembers and
 * the setup the program gets, so Back, Change answers and a relaunch all read
 * the step back as the athlete left it. Some equipment is only picked once its
 * gear is saved, so there is never a home setup with nothing in it.
 */
export function useFirstRunEquipment(): Adapted<FirstRunEquipmentScreenProps> {
  const { scheme, draft, save, sport, ready, scorebug, backTo, primaryLabel } =
    useFirstRunBase('equipment')
  const advance = useReachStep('equipment', ready)
  const [active, setActive] = useState(true)
  useFocusEffect(
    useCallback(() => {
      setActive(true)
      return () => setActive(false)
    }, [])
  )
  const { answer, latest, change, submit, cancelAdvance } = useLatestAnswer(
    equipmentAnswer(draft?.answers ?? {}),
    (next) => save(equipmentPatch(next))
  )
  if (!ready || !draft) return { ready: false, props: null }

  return {
    ready: true,
    props: {
      sport,
      scheme,
      scorebug,
      preset: answer.preset,
      gear: answer.gear,
      active,
      primaryLabel,
      onSelectPreset: (preset) => {
        const { preset: picked, gear } = latest()
        if (preset !== picked) change({ preset, gear })
      },
      onSaveGear: (gear) => change({ preset: 'home', gear }),
      onContinue: async () => {
        if (!equipmentReady(latest())) return
        await submit(({ preset }) => advance('about', { equipment_preset: preset }))
      },
      onBack: () => {
        cancelAdvance()
        backTo(STEP_ROUTES.days)()
      },
    },
  }
}

/** Shown for a birth month or year that can't be real; nothing is restricted. */
export const BIRTH_INVALID_MESSAGE = 'Check your birth month and year.'

/** Longer than the slide to the finish. */
const BIRTH_CLEAR_MS = 500

/**
 * The About step. The birth month and year live in memory only (`useBirthPicks`):
 * never in the draft, analytics, logs or the network. On Continue they become
 * an age group (`lib/ageCheck.ts`), which is saved with the check's version,
 * and the fields are cleared once the page has left. An underage answer clears any group and
 * restricts the step on this device (`lib/ageCheckRestriction.ts`).
 *
 * The optional gender is held in memory too (`lib/firstRunGender.ts`), never in
 * the draft or analytics, and Continue never waits for it.
 */
export function useFirstRunAbout(): Adapted<FirstRunAboutScreenProps> {
  const { router, editing, scheme, draft, save, sport, ready, scorebug, backTo, primaryLabel } =
    useFirstRunBase('about')
  // A draft saved on this step before Equipment had its own: ask that first,
  // or the finish would assume a full gym nobody chose.
  const skippedEquipment = !!draft && !editing && needsEquipment(draft.answers)
  useFocusEffect(
    useCallback(() => {
      if (skippedEquipment) router.replace(href(STEP_ROUTES.equipment))
    }, [skippedEquipment, router])
  )
  const gender = useFirstRunGender()
  const [{ month: birthMonth, year: birthYear }, setBirth] = useBirthPicks()
  const [birthError, setBirthError] = useState<string | undefined>()
  const [restrictedUntil, setRestrictedUntil] = useState<number | null | undefined>(undefined)
  const checking = useRef(false)
  useEffect(() => {
    let live = true
    const refresh = async () => {
      const status = await ageCheckRestriction.status()
      if (live && !checking.current) setRestrictedUntil(status.restricted ? status.retryAt : null)
    }
    void refresh()
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refresh()
    })
    return () => {
      live = false
      subscription.remove()
    }
  }, [])
  useEffect(() => {
    if (restrictedUntil == null) return
    let live = true
    let timer: ReturnType<typeof setTimeout>
    const recheck = async () => {
      const remaining = restrictedUntil - Date.now()
      // Thirty days exceeds the maximum delay of a single JS timer.
      if (remaining > 0) {
        timer = setTimeout(recheck, Math.min(remaining, 24 * 60 * 60 * 1000))
        return
      }
      const status = await ageCheckRestriction.status()
      if (live) setRestrictedUntil(status.restricted ? status.retryAt : null)
    }
    void recheck()
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [restrictedUntil])
  const visible = ready && !skippedEquipment && restrictedUntil !== undefined
  const advance = useReachStep('about', visible)
  if (!visible || !draft) return { ready: false, props: null }

  const { years, strengthTrainingExperience } = draft.answers
  const checked = hasCurrentAgeCheck(draft.answers) ? draft.answers.ageGroup : undefined
  const clearBirth = () => setBirth({ month: '', year: '' })

  return {
    ready: true,
    props: {
      sport,
      scheme,
      scorebug: { ...scorebug, ageGroup: checked ?? null },
      ageGroup: checked,
      ageAnswered: !!checked,
      years,
      strengthTrainingExperience,
      trainingDays: shownTrainingDays(draft.answers.trainingDays),
      birthMonth,
      birthYear,
      birthError,
      restrictedUntil,
      onChangeBirthMonth: (text) => {
        setBirthError(undefined)
        setBirth({ month: text })
      },
      onChangeBirthYear: (text) => {
        setBirthError(undefined)
        setBirth({ year: text })
      },
      onSelectYears: (next) => {
        selectionFeedback()
        void save({ years: next })
      },
      onSelectStrengthTrainingExperience: (next) => {
        selectionFeedback()
        void save({ strengthTrainingExperience: next })
      },
      gender,
      onSelectGender: (next) => {
        selectionFeedback()
        setFirstRunGender(next)
      },
      onContactSupport: () => void WebBrowser.openBrowserAsync(LEGAL_URLS.support),
      onContinue: async () => {
        if (!years || !strengthTrainingExperience || checking.current) return
        checking.current = true
        try {
          const status = await ageCheckRestriction.status()
          if (status.restricted) {
            clearBirth()
            setRestrictedUntil(status.retryAt)
            await save({ ageGroup: undefined, ageCheck: undefined, ageCheckedMonth: undefined })
            return
          }
          const started = birthMonth !== '' || birthYear.trim() !== ''
          const now = new Date()
          let ageGroup = hasCurrentAgeCheck(draft.answers, now) ? draft.answers.ageGroup : undefined
          if (started || !ageGroup) {
            const year = parseBirthYear(birthYear)
            const month = Number(birthMonth)
            if (!Number.isInteger(month) || month < 1 || month > 12 || year === null) {
              setBirthError(BIRTH_INVALID_MESSAGE)
              return
            }
            const result = checkAge(month, year, now)
            Keyboard.dismiss()
            if (result.status === 'invalid') {
              setBirthError(BIRTH_INVALID_MESSAGE)
              return
            }
            if (result.status === 'underage') {
              clearBirth()
              clearFirstRunGender()
              const restricted = await ageCheckRestriction.restrict()
              setRestrictedUntil(restricted.restricted ? restricted.retryAt : null)
              await save({ ageGroup: undefined, ageCheck: undefined, ageCheckedMonth: undefined })
              return
            }
            ageGroup = result.ageGroup
            await save({
              ageGroup,
              ageCheck: AGE_CHECK_VERSION,
              ageCheckedMonth: ageGroup === '14-17' ? checkMonth(now) : undefined,
            })
          }
          advance('reveal', { age_group: ageGroup })
          // Cleared any sooner, the fields blank while the page slides away.
          setTimeout(clearBirth, BIRTH_CLEAR_MS)
        } finally {
          checking.current = false
        }
      },
      onBack: backTo(STEP_ROUTES.equipment),
      primaryLabel,
    },
  }
}

export type AdaptedReveal =
  | { state: 'loading' }
  | { state: 'redirect'; to: Href }
  | {
      state: 'ready'
      props: Omit<FirstRunRevealScreenProps, 'onSavePlan'>
      sport: SportSlug
      now: Date
    }

/**
 * The reveal's props. An athlete who reaches it with a gap in the answers is
 * sent to the first unanswered step. One who had already finished (a new sport
 * cleared its years, or the age check ran out) answers it as an edit, so it
 * comes back here without another trip through the funnel. The route owns the
 * Save plan sheet.
 */
export function useFirstRunReveal(): AdaptedReveal {
  const base = useFirstRunBase()
  const { router, scheme, draft, sport, ready, positionAsked, now } = base
  const { categoryId, templates } = useFirstRunWeek(base)
  const gender = useFirstRunGender()
  const answered = draft?.answers.position !== undefined || !positionAsked
  const complete = !!draft && isComplete(draft.answers) && answered
  useReachStep('reveal', ready && complete)
  if (!draft) return { state: 'loading' }
  const answers = draft.answers
  if (!isComplete(answers) || !answered) {
    const missing = firstUnanswered(answers, positionAsked)
    // Position can turn on, and a date can pass, after they answered the later
    // questions: don't ask those again.
    const wasDone =
      draft.lastStep === 'reveal' ||
      ((missing === STEP_ROUTES.position || missing === STEP_ROUTES.season) &&
        answers.years !== undefined)
    return { state: 'redirect', to: wasDone ? editHref(missing) : href(missing) }
  }
  if (!ready) return { state: 'loading' }

  const edit = (step: FirstRunQuestion) => () => router.push(editHref(STEP_ROUTES[step]))

  return {
    state: 'ready',
    sport,
    now,
    props: {
      sport,
      scheme,
      trainingDays: shownTrainingDays(answers.trainingDays),
      // A draft from before the equipment step trained at the gym.
      equipment: equipmentAnswer(answers),
      years: answers.years,
      strengthTrainingExperience: answers.strengthTrainingExperience,
      categoryId,
      position: positionAsked ? answers.position : undefined,
      onEditPosition: positionAsked ? edit('position') : undefined,
      templates,
      now,
      onBack: () => (router.canGoBack() ? router.back() : router.replace(href(STEP_ROUTES.about))),
      onEditSport: edit('sport'),
      seasonStart: answers.seasonStart,
      onEditSeason: edit('season'),
      onEditDays: edit('days'),
      onEditEquipment: edit('equipment'),
      ageGroup: answers.ageGroup,
      gender,
      athlete: athleteForGender(gender && genderToSave(gender)),
      onEditAbout: edit('about'),
    },
  }
}
