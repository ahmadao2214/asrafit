import { useCallback } from 'react'
import { useFocusEffect, useRouter } from 'expo-router'
import { WhatsNewScreen } from '../../components/screens/record/WhatsNewScreen'
import { useAndroidBack } from '../../hooks/useAndroidBack'
import { useAthleteTheme } from '../../hooks/useAthleteTheme'
import { whatsNewStore } from '../../lib/whatsNewStorage'

/** What's new, opened from its row in App settings. Opening it clears that row's dot. */
export default function WhatsNewPage() {
  const router = useRouter()
  const { sport, scheme } = useAthleteTheme()
  useFocusEffect(useCallback(() => whatsNewStore.open(), []))
  // By name: dismissing the stack can land on Today
  const toSettings = () => router.navigate('/(athlete)/settings')
  useAndroidBack(toSettings)
  return <WhatsNewScreen sport={sport} scheme={scheme} onBack={toSettings} />
}
