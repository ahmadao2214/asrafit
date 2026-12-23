import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { AppState, Dimensions, Image, StyleSheet, View, type HostInstance } from 'react-native'
import { useSegments } from 'expo-router'
import { useReducedMotion } from '../../hooks/useReducedMotion'
import { loadingMarkShows } from '../../lib/loadingMark'
import { markObserveInteractive } from '../../lib/observeRuntime'
import { sportTheme } from '../../lib/sportTokens'
import { LaunchArt, type ExitTarget } from './LaunchArt'
import { enclosingScroll } from '../tour/placement'
import { LaunchContext, WelcomeMarkContext } from './LaunchContext'

// If the network stalls, return control to the screen's own loading and error states.
const LOADING_LIMIT_MS = 3000
const EXIT_LIMIT_MS = 1000
const ground = sportTheme('basketball', 'chalkboard').instrumentBackground.hex

function visibleTarget(node: HostInstance | null): ExitTarget | null {
  if (!node) return null
  const box = node.getBoundingClientRect?.()
  const viewport = enclosingScroll(node)?.getBoundingClientRect()
  const { width, height } = Dimensions.get('window')
  if (
    !box ||
    box.width <= 0 ||
    box.height <= 0 ||
    box.left < 0 ||
    box.right > width + 1 ||
    box.top < Math.max(0, viewport?.top ?? 0) ||
    box.bottom > Math.min(height, viewport?.bottom ?? height)
  )
    return null
  return { x: box.left, y: box.top, width: box.width, height: box.height }
}

/**
 * One overlay spans the root redirect into Welcome or Today. Navigation and
 * the real button stay live underneath. A later visit to Today cannot restart it.
 */
export function LaunchBoundary({
  children,
  laidOut = true,
  hideNative,
}: {
  children: ReactNode
  laidOut?: boolean
  hideNative?: () => void
}) {
  const segments: readonly string[] = useSegments()
  const path = segments.join('/').replace(/(^|\/)index$/, '')
  const welcome = path === '(first-run)'
  const eligible = path === '' || path === '(athlete)' || welcome
  const reduced = useReducedMotion()
  const [done, setDone] = useState(!eligible)
  const [exitTo, setExitTo] = useState<ExitTarget | null>()
  const [welcomeMark, setWelcomeMark] = useState<ExitTarget | null>(null)
  const [drawn, setDrawn] = useState(false)
  const didDraw = useCallback(() => setDrawn(true), [])
  const registerMark = useCallback((mark: HostInstance) => {
    const box = mark.getBoundingClientRect?.()
    if (!box?.width || !box.height) return
    setWelcomeMark({ x: box.left, y: box.top, width: box.width, height: box.height })
  }, [])
  const visible = eligible && !done
  const moving = reduced === false
  const started = useRef(false)
  const welcomeReady = welcome && welcomeMark !== null
  const settling = moving && drawn && welcomeReady
  const exiting = settling || exitTo !== undefined
  const dismiss = useCallback(() => setDone(true), [])

  const hidden = useRef(false)
  useLayoutEffect(() => {
    if (laidOut && !hidden.current) {
      hidden.current = true
      hideNative?.()
    }
  }, [laidOut, hideNative])

  useLayoutEffect(() => {
    if (!eligible || (reduced && (welcome ? welcomeReady : started.current))) setDone(true)
    if (moving) started.current = true
  }, [eligible, welcome, welcomeReady, reduced, moving])

  // The art is the first loading mark. If the wait outlasts it, the screen under
  // it carries the mark on instead of going blank and drawing the logo again.
  const showsMark = visible && (drawn || reduced === true)
  useEffect(() => (showsMark ? loadingMarkShows() : undefined), [showsMark])

  const screensMounted = children != null
  // Observe's Time to Interactive: the first screen's content is ready (Today
  // calls finish once its data loads) or the overlay is gone. Only the first
  // call in a session counts. A launch sent to the background records none.
  const entry = path || 'index'
  const marked = useRef(false)
  const markInteractive = useCallback(() => {
    if (marked.current || AppState.currentState !== 'active') return
    marked.current = true
    markObserveInteractive({ params: { entry } })
  }, [entry])
  useEffect(() => {
    if (done && screensMounted) markInteractive()
  }, [done, screensMounted, markInteractive])

  useEffect(() => {
    if (!visible || !laidOut) return
    // A route can arrive just before the loading deadline. Let its exit finish.
    const timer = screensMounted
      ? setTimeout(dismiss, exiting ? EXIT_LIMIT_MS : LOADING_LIMIT_MS)
      : undefined
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') dismiss()
    })
    return () => {
      clearTimeout(timer)
      sub.remove()
    }
  }, [visible, laidOut, screensMounted, exiting, dismiss])

  const finish = useCallback(
    (start?: HostInstance | null) => {
      markInteractive()
      if (start === undefined || !drawn || !moving) {
        setDone(true)
        return
      }
      setExitTo(visibleTarget(start))
    },
    [drawn, moving, markInteractive]
  )

  return (
    <LaunchContext.Provider value={visible && exitTo === undefined ? finish : null}>
      <WelcomeMarkContext.Provider value={visible && welcome ? registerMark : null}>
        {children}
      </WelcomeMarkContext.Provider>
      {visible && (
        <View
          style={StyleSheet.absoluteFill}
          testID="launch-overlay"
          pointerEvents="none"
          aria-hidden
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          {moving ? (
            <LaunchArt
              presented={laidOut}
              onDrawn={didDraw}
              onExited={dismiss}
              exitTo={exitTo}
              today={path === '(athlete)'}
              welcomeMark={settling ? welcomeMark : null}
            />
          ) : (
            <View style={styles.still}>
              {reduced && (
                <Image
                  source={require('../../assets/images/splash-icon.png')}
                  style={styles.mark}
                />
              )}
            </View>
          )}
        </View>
      )}
    </LaunchContext.Provider>
  )
}

const styles = StyleSheet.create({
  still: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: ground },
  mark: { position: 'absolute', width: 150, height: 150 },
})
