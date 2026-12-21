import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { AppState, Keyboard } from 'react-native'
import * as WebBrowser from 'expo-web-browser'
import { useQuery } from 'convex/react'
import { useFocusEffect, useLocalSearchParams, useRouter, type Href } from 'expo-router'
import type {
  FirstRunAboutScreenProps,
  FirstRunDaysScreenProps,
  FirstRunEquipmentScreenProps,
  FirstRunRevealScreenProps,
  FirstRunSeasonScreenProps,
  FirstRunSportScreenProps,
} from '../components/screens/onboarding'
import { api } from '../convex/_generated/api'
import { AGE_CHECK_VERSION, checkAge, parseBirthYear } from '../lib/ageCheck'
import { ageCheckRestriction } from '../lib/ageCheckRestrictionStorage'
import { LEGAL_URLS } from '../lib/legal'
import { analytics, FIRST_RUN_STEP_INDEX, type FirstRunStepAdvancedProps } from '../lib/analytics'
import {
  checkMonth,
  DEFAULT_SEASON_WEEKS,
  hasCurrentAgeCheck,
  isComplete,
  seasonWeeksArg,
} from '../lib/firstRun'
import type { FirstRunStep } from '../lib/firstRunDraft'
import { STEP_ROUTES } from '../lib/firstRunRoutes'
import {
  availableSportSlugs,
  draftSportSlug,
  equipmentAnswer,
  equipmentPatch,
  equipmentReady,
  type EquipmentAnswer,
  firstUnanswered,
  seasonScreenState,
  shownSport,
  shownTrainingDays,
  sportIdForSlug,
} from '../lib/firstRunScreens'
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
      if (!editing) void reach(step)
    }, [reach, step, editing])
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
    answers: Omit<FirstRunStepAdvancedProps, 'step' | 'step_index'> = {}
  ) => {
    if (advanced.current) return
    advanced.current = true
    if (editing) {
      router.dismissTo(href(STEP_ROUTES.reveal))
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

/** The draft, the sports list, and the sport the screens paint with. */
function useFirstRunBase() {
  const router = useRouter()
  const editing = useEditing()
  const scheme = useSportScheme()
  const { draft, save } = useFirstRunDraft()
  const sports = useQuery(api.sports.list)
  const chosen = draftSportSlug(sports, draft?.answers.sportId)
  const sport = shownSport(chosen)
  const ready = draft !== null && sports !== undefined
  const now = useMemo(() => new Date(), [])
  // Back without history (a relaunch that resumed mid-way) goes to the step before.
  const backTo = (route: string) => () =>
    router.canGoBack() ? router.back() : router.replace(href(editing ? STEP_ROUTES.reveal : route))
  const scorebug = {
    seasonStart: draft?.answers.seasonStart,
    trainingDays: draft?.answers.trainingDays,
    // Only once answered: a draft that hasn't met the step shows no gear yet.
    equipmentPreset:
      draft?.answers.equipmentSetup === undefined ? null : equipmentAnswer(draft.answers).preset,
    ageGroup: draft?.answers.ageGroup ?? null,
    complete: editing,
    now,
  }
  const primaryLabel = editing ? 'Done' : 'Continue'
  return {
    router,
    scheme,
    draft,
    save,
    sports,
    chosen,
    sport,
    ready,
    now,
    scorebug,
    backTo,
    primaryLabel,
  }
}

export function useFirstRunSport(): Adapted<FirstRunSportScreenProps> {
  const { scheme, draft, save, sports, chosen, sport, ready, scorebug, backTo, primaryLabel } =
    useFirstRunBase()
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
        void save(
          id === draft.answers.sportId ? { sportId: id } : { sportId: id, years: undefined }
        )
      },
      onContinue: async () => {
        // Nothing tapped yet: keep the sport shown as picked.
        const id = chosen ? draft.answers.sportId : sportIdForSlug(sports, sport)
        if (!id) return
        if (!chosen) await save({ sportId: id, years: undefined })
        advance('season', {
          sport_category_id: sports?.find((row) => row._id === id)?.gppCategoryId,
        })
      },
      onBack: backTo(STEP_ROUTES.promise),
      primaryLabel,
    },
  }
}

export function useFirstRunSeason(): Adapted<FirstRunSeasonScreenProps> {
  const { scheme, draft, save, sport, ready, now, scorebug, backTo } = useFirstRunBase()
  const advance = useReachStep('season', ready)
  // The date before No set season, so a tap on the calendar row brings it back.
  const lastPicked = useRef<string | null>(null)
  const stored = draft?.answers.seasonStart
  if (typeof stored === 'string') lastPicked.current = stored
  if (!ready || !draft) return { ready: false, props: null }

  const { seasonStart, defaultDate } = seasonScreenState(stored, now, lastPicked.current)
  return {
    ready: true,
    props: {
      sport,
      scheme,
      scorebug,
      seasonStart,
      dateChosen: typeof stored === 'string',
      defaultDate,
      onChangeSeasonStart: (next: string | null) => {
        selectionFeedback()
        void save({ seasonStart: next })
      },
      onContinue: async () => {
        // Stores the default date too, if the athlete kept it.
        await save({ seasonStart })
        advance('days', {
          weeks_until_season: seasonWeeksArg(seasonStart, now) ?? DEFAULT_SEASON_WEEKS,
        })
      },
      onBack: backTo(STEP_ROUTES.sport),
    },
  }
}

export function useFirstRunDays(): Adapted<FirstRunDaysScreenProps> {
  const { scheme, draft, save, sport, ready, scorebug, backTo, primaryLabel } = useFirstRunBase()
  const advance = useReachStep('days', ready)
  if (!ready || !draft) return { ready: false, props: null }

  const trainingDays = shownTrainingDays(draft.answers.trainingDays)
  return {
    ready: true,
    props: {
      sport,
      scheme,
      scorebug,
      trainingDays,
      onChangeTrainingDays: (next: number[]) => {
        selectionFeedback()
        void save({ trainingDays: shownTrainingDays(next) })
      },
      onContinue: async () => {
        // Stores the preselected days too, if the athlete kept them.
        await save({ trainingDays })
        advance('equipment', { training_days_per_week: trainingDays.length })
      },
      onBack: backTo(STEP_ROUTES.season),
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
  const { scheme, draft, save, sport, ready, scorebug, backTo, primaryLabel } = useFirstRunBase()
  const advance = useReachStep('equipment', ready)
  const [active, setActive] = useState(true)
  useFocusEffect(
    useCallback(() => {
      setActive(true)
      return () => setActive(false)
    }, [])
  )
  // A new choice or Back cancels Continue while the earlier answer is saving.
  const navigationAttempt = useRef(0)
  const cancelAdvance = useCallback(() => {
    navigationAttempt.current++
  }, [])
  useFocusEffect(useCallback(() => cancelAdvance, [cancelAdvance]))
  // Storage writes are serialized. Compose rapid taps against the most recent
  // choice even before its write has notified subscribers.
  const pending = useRef<EquipmentAnswer | null>(null)
  if (!ready || !draft) return { ready: false, props: null }

  const answer = equipmentAnswer(draft.answers)
  const persist = async (next: EquipmentAnswer) => {
    pending.current = next
    try {
      await save(equipmentPatch(next))
    } finally {
      if (pending.current === next) pending.current = null
    }
  }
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
        const latest = pending.current ?? answer
        if (preset === latest.preset) return
        cancelAdvance()
        selectionFeedback()
        void persist({ preset, gear: latest.gear })
      },
      onSaveGear: (gear) => {
        cancelAdvance()
        selectionFeedback()
        void persist({ preset: 'home', gear })
      },
      onContinue: async () => {
        const latest = pending.current ?? answer
        if (!equipmentReady(latest)) return
        const attempt = ++navigationAttempt.current
        await persist(latest)
        if (attempt === navigationAttempt.current) {
          advance('about', { equipment_preset: latest.preset })
        }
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

/**
 * The About step. The birth month and year live in this hook's state only:
 * never in the draft, analytics, logs or the network. On Continue they become
 * an age group (`lib/ageCheck.ts`), which is saved with the check's version,
 * and the fields are cleared. An underage answer clears any group and
 * restricts the step on this device (`lib/ageCheckRestriction.ts`).
 */
export function useFirstRunAbout(): Adapted<FirstRunAboutScreenProps> {
  const { scheme, draft, save, sport, ready, scorebug, backTo } = useFirstRunBase()
  const [birthMonth, setBirthMonth] = useState('')
  const [birthYear, setBirthYear] = useState('')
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
  const advance = useReachStep('about', ready && restrictedUntil !== undefined)
  if (!ready || !draft || restrictedUntil === undefined) return { ready: false, props: null }

  const { years, strengthTrainingExperience } = draft.answers
  const checked = hasCurrentAgeCheck(draft.answers) ? draft.answers.ageGroup : undefined
  const clearBirth = () => {
    setBirthMonth('')
    setBirthYear('')
  }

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
        setBirthMonth(text.replace(/\D/g, '').slice(0, 2))
      },
      onChangeBirthYear: (text) => {
        setBirthError(undefined)
        setBirthYear(text.replace(/\D/g, '').slice(0, 4))
      },
      onSelectYears: (next) => {
        selectionFeedback()
        void save({ years: next })
      },
      onSelectStrengthTrainingExperience: (next) => {
        selectionFeedback()
        void save({ strengthTrainingExperience: next })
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
            clearBirth()
            if (result.status === 'underage') {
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
        } finally {
          checking.current = false
        }
      },
      onBack: backTo(STEP_ROUTES.equipment),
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
 * sent to the first unanswered step. The route owns the Save plan sheet.
 */
export function useFirstRunReveal(): AdaptedReveal {
  const { router, scheme, draft, sport, ready, scorebug, backTo } = useFirstRunBase()
  const now = useCurrentDate()
  const complete = !!draft && isComplete(draft.answers)
  useReachStep('reveal', ready && complete)
  if (!draft) return { state: 'loading' }
  const answers = draft.answers
  if (!isComplete(answers)) return { state: 'redirect', to: href(firstUnanswered(answers)) }
  if (!ready) return { state: 'loading' }

  const edit = (step: 'sport' | 'days' | 'equipment') => () =>
    router.push({ pathname: STEP_ROUTES[step], params: EDIT_PARAM } as unknown as Href)

  return {
    state: 'ready',
    sport,
    now,
    props: {
      sport,
      scheme,
      scorebug: { ...scorebug, now },
      trainingDays: shownTrainingDays(answers.trainingDays),
      // A draft from before the equipment step trained at the gym.
      equipment: equipmentAnswer(answers),
      years: answers.years,
      onBack: backTo(STEP_ROUTES.about),
      onEditSport: edit('sport'),
      onEditDays: edit('days'),
      onEditEquipment: edit('equipment'),
    },
  }
}
