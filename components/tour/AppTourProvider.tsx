import {
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { AccessibilityInfo, Platform, useWindowDimensions } from 'react-native'
import { useWindowInsets } from '../../hooks/useWindowInsets'
import { useIsFocused, useRouter, useSegments } from 'expo-router'
import { useMutation } from 'convex/react'
import { api } from '../../convex/_generated/api'
import { useAuth } from '../../hooks/useAuth'
import { useOptionalQuery } from '../../hooks/useOptionalQuery'
import { ATHLETE_TAB_ROUTES, type AthleteTabId } from '../../lib/athleteTabs'
import { hasUsableProgram } from '../../lib/firstRunRoutes'
import { locate, type Screen } from './placement'
import { TourContext, steps, type Step, type Target } from './targets'
import { FeedbackOpener } from '../feedback/opener'
import { TapCatcher } from './TapCatcher'
import { TourOverlay } from './TourOverlay'

type Cursor = { index: number; direction: 1 | -1 }
const beginning: Cursor = { index: 0, direction: 1 }
/** How long a new athlete sees their plan before the tour opens over it. */
export const TOUR_OPEN_DELAY_MS = 800
/** Longer than the overlay's fade out, which a native screen reader can't focus through. */
const RESTORE_FOCUS_MS = 500

function currentTab(segments: readonly string[]): AthleteTabId | null {
  if (segments[0] !== '(athlete)') return null
  const route = segments[1] ?? 'index'
  if (route === 'index') return 'today'
  if (route === 'program' || route === 'history' || route === 'profile') return route
  return null
}

function usePlacement(target: Target | undefined, screen: Screen) {
  const [measured, setMeasured] = useState<{
    target: Target
    placement: ReturnType<typeof locate>
  }>()
  const {
    width,
    height,
    insets: { top, bottom, left, right },
  } = screen
  useLayoutEffect(() => {
    if (!target) {
      setMeasured(undefined)
      return
    }
    // The welcome notice can arrive after its week, and Today's board can
    // still be rising. Follow those changes without animating the spotlight.
    let timer: ReturnType<typeof setTimeout>
    const start = Date.now()
    let previous: ReturnType<typeof locate> | undefined
    function measure() {
      if (!target) return
      const placement = locate(
        target.node,
        { width, height, insets: { top, bottom, left, right } },
        Date.now() - start < 600
      )
      const a = previous?.target
      const b = placement?.target
      if (
        previous === undefined ||
        a?.top !== b?.top ||
        a?.left !== b?.left ||
        a?.width !== b?.width ||
        a?.height !== b?.height
      ) {
        setMeasured({ target, placement })
        previous = placement
      }
      timer = setTimeout(measure, Date.now() - start < 600 ? 32 : 350)
    }
    measure()
    return () => clearTimeout(timer)
  }, [target, width, height, top, bottom, left, right])
  return measured?.target === target ? (measured?.placement ?? null) : null
}

export function AppTourProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  // An outstanding claim or a replay must never follow another athlete.
  return (
    <AthleteTour
      key={user?._id}
      pending={user?.appTour === 'pending'}
      eligible={!!user?.intakeCompletedAt}
    >
      {children}
    </AthleteTour>
  )
}

function AthleteTour({
  children,
  pending,
  eligible,
}: {
  children: ReactNode
  pending: boolean
  eligible: boolean
}) {
  const router = useRouter()
  const segments: readonly string[] = useSegments()
  const tab = currentTab(segments)
  // Replay app tour is in App settings, which has no tab. A tour can start there,
  // and stays open while the first tab takes over; it can't go on there.
  const onSettings = segments[0] === '(athlete)' && segments[1] === 'settings'
  const [leavingSettings, setLeavingSettings] = useState(false)
  useEffect(() => {
    if (!onSettings) setLeavingSettings(false)
  }, [onSettings])
  const focused = useIsFocused()
  const reporting = useContext(FeedbackOpener)?.isOpen ?? false
  const [cursor, setCursor] = useState<Cursor | null>(null)
  // Keep the destination free of prompts even when Today remounts after Profile.
  const [quietToday, setQuietToday] = useState(false)
  useEffect(() => {
    if (tab !== 'today') setQuietToday(false)
  }, [tab])
  // The server gave this device the new athlete's one automatic tour. It waits
  // for Program to be clear, so a tap at the wrong moment never loses it.
  const [won, setWon] = useState(false)
  const [claiming, setClaiming] = useState(false)
  const check =
    eligible && (onSettings || ((pending || won) && tab === 'program') || claiming || cursor)
  // Without them there is no tour, and no message: the screens say what went wrong
  const program = useOptionalQuery(
    api.userPrograms.getCurrentProgramState,
    check ? {} : 'skip',
    'app-tour'
  )
  const session = useOptionalQuery(
    api.gppWorkoutSessions.getCurrentSession,
    check ? {} : 'skip',
    'app-tour'
  )
  const claim = useMutation(api.onboarding.claimAppTour)
  const finish = useMutation(api.onboarding.finishAppTour)
  const clear = hasUsableProgram(eligible, program) === true && session === null && focused
  const safe = clear && (tab !== null || (onSettings && leavingSettings))
  const canReplay = clear && (tab !== null || onSettings) && !claiming
  const [targets, setTargets] = useState<Partial<Record<Step['id'], Target>>>({})
  const register = useCallback((id: Step['id'], target: Target | null) => {
    setTargets((previous) => ({ ...previous, [id]: target ?? undefined }))
  }, [])
  const automatic = useRef(false)
  const attempted = useRef(false)
  // Replayed first: it is their tour now, even if the claim that spends it fails.
  const replayedFirst = useRef(false)
  const opening = safe && tab === 'program' && (pending || claiming || won) && !cursor
  const step = cursor ? steps[cursor.index] : steps[0]
  const wanted = (opening || (safe && cursor)) && step.tab === tab ? tab : undefined
  const target = wanted ? targets[step.id] : undefined
  const { width, height } = useWindowDimensions()
  const screen = { width, height, insets: useWindowInsets() }
  // Nothing scrolls until the tour is open.
  const placement = usePlacement(cursor ? target : undefined, screen)
  const ready = opening && !!target && !reporting

  // Spend the one automatic tour only after the plan has been on screen a moment.
  useEffect(() => {
    if (tab !== 'program' || !safe) attempted.current = false
    if (!ready || won || claiming || attempted.current || replayedFirst.current) return
    const timer = setTimeout(() => {
      attempted.current = true
      setClaiming(true)
      void claim({})
        .then((mine) => {
          if (mine) setWon(true)
        })
        .catch((error) => console.warn('Could not start the app tour', error))
        .finally(() => setClaiming(false))
    }, TOUR_OPEN_DELAY_MS)
    return () => clearTimeout(timer)
  }, [claim, claiming, ready, safe, tab, won])
  useEffect(() => {
    if (!won || !ready) return
    automatic.current = true
    setWon(false)
    setCursor(beginning)
  }, [won, ready])
  useEffect(() => {
    if (!safe) setCursor(null)
  }, [safe])

  // A native screen reader ignores a focus event while its view is behind
  // the modal. Cancel the restoration if another screen opens in the meantime.
  const restore = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(restore.current), [tab])
  const dismiss = useCallback(
    (outcome: 'skipped' | 'done', restoreFocus = true) => {
      if (outcome === 'done' || tab === 'today') setQuietToday(true)
      setCursor(null)
      if (target && restoreFocus) {
        const node = target.node
        restore.current = setTimeout(
          () => {
            if (!node.isConnected) return
            if (Platform.OS === 'web') {
              const element = node as unknown as HTMLElement
              // Empty History has a heading in place of a button.
              if (element.tabIndex < 0) element.tabIndex = -1
              element.focus({ preventScroll: true })
            } else AccessibilityInfo.sendAccessibilityEvent(node, 'focus')
          },
          Platform.OS === 'web' ? 0 : RESTORE_FOCUS_MS
        )
      }
      if (!automatic.current) return
      automatic.current = false
      void finish({ outcome }).catch((error) =>
        console.warn('Could not save the tour outcome', error)
      )
    },
    [finish, target, tab]
  )

  const [catching, setCatching] = useState(false)
  const stopCatching = useCallback(() => setCatching(false), [])

  const go = useCallback(
    (index: number, direction: 1 | -1) => {
      const next = steps[index]
      if (!next) return dismiss('skipped')
      setCursor({ index, direction })
      if (next.tab !== tab) router.navigate(ATHLETE_TAB_ROUTES[next.tab])
    },
    [dismiss, router, tab]
  )

  // A rest day has no Start. A newly loading tab gets more time than a
  // mounted page. Never display a hint from the previous tab over this one.
  useEffect(() => {
    if (reporting || !cursor || !safe || placement) return
    const hasPage = wanted && steps.some((s) => s.tab === wanted && targets[s.id])
    const timer = setTimeout(
      () => go(cursor.index + cursor.direction, cursor.direction),
      !target && hasPage ? 0 : 3000
    )
    return () => clearTimeout(timer)
  }, [cursor, safe, reporting, placement, wanted, targets, target, go])

  const active = !!cursor && safe
  const last = cursor?.index === steps.length - 1
  const context = useMemo(
    () => ({
      active,
      quietToday,
      tab: wanted,
      register,
      canReplay,
      replay: () => {
        if (canReplay && !active) {
          if (onSettings) setLeavingSettings(true)
          // Replayed before it ever opened by itself: this is the athlete's one automatic tour
          if (pending && !won) {
            replayedFirst.current = true
            claim({}).catch((error) => console.warn('Could not start the app tour', error))
          }
          automatic.current = pending || won
          setWon(false)
          go(0, 1)
        }
      },
    }),
    [active, quietToday, wanted, register, canReplay, onSettings, go, claim, pending, won]
  )
  return (
    <TourContext.Provider value={context}>
      {children}
      {active && cursor && !reporting ? (
        <TourOverlay
          step={step}
          hint={target?.hint ?? step.hint}
          placement={placement}
          screen={screen}
          index={cursor.index}
          onSkip={() => dismiss('skipped')}
          onTapOutside={() => {
            setCatching(true)
            dismiss('skipped')
          }}
          onBack={cursor.index > 0 ? () => go(cursor.index - 1, -1) : undefined}
          onNext={() => {
            if (!last) return go(cursor.index + 1, 1)
            dismiss('done', false)
            router.navigate(ATHLETE_TAB_ROUTES.today)
          }}
          last={last}
        />
      ) : null}
      {catching ? <TapCatcher onGone={stopCatching} /> : null}
    </TourContext.Provider>
  )
}
