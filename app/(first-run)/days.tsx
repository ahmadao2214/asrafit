import {
  EquipmentArtPreload,
  FirstRunDaysScreen,
  FirstRunLoading,
} from '../../components/screens/onboarding'
import { useFirstRunDays } from '../../hooks/useFirstRunScreens'
import { useSportScheme } from '../../hooks/useSportScheme'

/** First Run step: the screen, from the draft through `useFirstRunDays`. */
export default function FirstRunDays() {
  const scheme = useSportScheme()
  const adapted = useFirstRunDays()
  if (!adapted.ready) return <FirstRunLoading scheme={scheme} />
  return (
    <>
      <FirstRunDaysScreen {...adapted.props} />
      <EquipmentArtPreload scheme={scheme} />
    </>
  )
}
