import { useCallback, useEffect, useState } from 'react'
import { BackHandler } from 'react-native'
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router'
import { RecordLoadingScreen } from '../../../components/screens/record/RecordLoadingScreen'
import {
  isScienceLink,
  TrainingScienceScreen,
} from '../../../components/screens/record/TrainingScienceScreen'
import { UnderstandingNumbersScreen } from '../../../components/screens/record/UnderstandingNumbersScreen'
import { useTrainingScienceScreen } from '../../../hooks/useTrainingScienceScreen'

/**
 * Training Science, opened from Profile. Understanding your numbers is the
 * expanded section, shown in place with the athlete's own back squat 1RM; it
 * is not its own route (DESIGN.md), so Back returns to Training Science.
 */
export default function TrainingSciencePage() {
  const router = useRouter()
  // A Profile row links here with the section it explains (?section=factors)
  const { section } = useLocalSearchParams<{ section?: string }>()
  const screen = useTrainingScienceScreen()
  const [showNumbers, setShowNumbers] = useState(false)
  // The tab navigator keeps this screen mounted after Back to Profile. Each
  // arrival starts fresh, so a second link opens its own section, scrolled
  // into view, not the one the last visit left open.
  const [arrival, setArrival] = useState(0)
  useFocusEffect(
    useCallback(() => {
      setArrival((count) => count + 1)
      setShowNumbers(false)
    }, [])
  )

  // Android hardware Back inside Understanding your numbers returns to Training Science.
  useEffect(() => {
    if (!showNumbers) return
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setShowNumbers(false)
      return true
    })
    return () => sub.remove()
  }, [showNumbers])

  if (screen.loading) {
    return (
      <RecordLoadingScreen
        sport={screen.sport}
        scheme={screen.scheme}
        testID="training-science-loading"
      />
    )
  }

  if (showNumbers) {
    return (
      <UnderstandingNumbersScreen
        sport={screen.sport}
        scheme={screen.scheme}
        oneRepMax={screen.backSquatMax}
        onBack={() => setShowNumbers(false)}
      />
    )
  }

  return (
    <TrainingScienceScreen
      key={`${section ?? ''}:${arrival}`}
      sport={screen.sport}
      scheme={screen.scheme}
      currentPhase={screen.currentPhase}
      categoryName={screen.category?.name ?? null}
      categoryEmphasis={screen.category?.emphasis}
      categoryDescription={screen.category?.description}
      initialSection={isScienceLink(section) ? section : null}
      onOpenNumbers={() => setShowNumbers(true)}
      // Tabs keep no back history, so Back names Profile
      onBack={() =>
        router.canDismiss() ? router.dismiss() : router.navigate('/(athlete)/profile')
      }
    />
  )
}
