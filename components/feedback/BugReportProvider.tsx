import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { BackHandler, View } from 'react-native'
import { useSegments } from 'expo-router'
import { useAuth } from '../../hooks/useAuth'
import { bugScreenForSegments, type BugScreen } from '../../lib/bugScreens'
import { SportOwner, useRememberedSport } from '../../hooks/useRememberAthleteSport'
import { BugReporter, RegisterSheet, type BugOrigin } from './BugAction'
import { BugReportSheet } from './BugReportSheet'

export function BugReportProvider({ children }: { children: ReactNode }) {
  const { user, clerkUser } = useAuth()
  // Clerk identifies the account before its Convex row finishes loading.
  const owner = clerkUser?.id ?? user?._id ?? null
  const current = bugScreenForSegments(useSegments())
  const [sheetCount, setSheetCount] = useState(0)
  const registerSheet = useCallback(() => {
    setSheetCount((count) => count + 1)
    return () => setSheetCount((count) => count - 1)
  }, [])
  const [history, setHistory] = useState<{
    owner: typeof owner
    current: BugScreen
    view?: BugScreen
    previous?: BugScreen
  }>({ owner, current })
  const rememberView = useCallback((view: BugScreen) => {
    setHistory((history) => (history.view === view ? history : { ...history, view }))
  }, [])
  if (owner !== history.owner) {
    setHistory({ owner, current })
  } else if (current !== history.current) {
    setHistory({
      owner,
      current,
      previous: history.current === 'startup' ? undefined : (history.view ?? history.current),
    })
  }

  // Freeze the origin at the tap. Navigation and a changing workout behind
  // the sheet must not silently change what the athlete agreed to share.
  const [report, setReport] = useState<
    (BugOrigin & { owner: typeof owner; anonymous: boolean }) | null
  >(null)
  if (report && report.owner !== owner) setReport(null)
  const open = (origin: BugOrigin) => setReport({ ...origin, owner, anonymous: !user })
  const close = useCallback(() => setReport(null), [])
  // The portal is outside the route theme. Follow its sport without running a
  // program query here, so an error in that query cannot break bug reporting.
  const sport = useRememberedSport(user?._id ?? null)
  const reporting = Boolean(report)
  const covered = sheetCount > 0 || reporting
  useEffect(() => {
    if (!reporting) return
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      close()
      return true
    })
    return () => back.remove()
  }, [reporting, close])

  return (
    <SportOwner.Provider value={user?._id ?? null}>
      <BugReporter.Provider value={{ ...history, rememberView, open, reporting }}>
        <RegisterSheet.Provider value={registerSheet}>
          <View
            // Always a native view, so opening a sheet doesn't move the whole app to a new one.
            // On Android that can empty a canvas, the exercise figure included (#466).
            collapsable={false}
            style={{ flex: 1 }}
            aria-hidden={covered || undefined}
            accessibilityElementsHidden={covered}
            importantForAccessibility={covered ? 'no-hide-descendants' : 'auto'}
          >
            {children}
          </View>
        </RegisterSheet.Provider>
        {report ? (
          <BugReportSheet
            open
            onOpenChange={close}
            anonymous={report.anonymous}
            sport={report.anonymous ? undefined : (sport ?? undefined)}
            screenRoute={report.screen}
            control={report.control}
            source={report.control === 'error' ? 'error_boundary' : 'screen'}
            workoutContext={report.workout}
          />
        ) : null}
      </BugReporter.Provider>
    </SportOwner.Provider>
  )
}
