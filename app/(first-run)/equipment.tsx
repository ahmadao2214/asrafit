import { FirstRunEquipmentScreen, FirstRunLoading } from '../../components/screens/onboarding'
import { useFirstRunEquipment } from '../../hooks/useFirstRunScreens'
import { useSportScheme } from '../../hooks/useSportScheme'

/** First Run step: the screen, from the draft through `useFirstRunEquipment`. */
export default function FirstRunEquipment() {
  const scheme = useSportScheme()
  const adapted = useFirstRunEquipment()
  if (!adapted.ready) return <FirstRunLoading scheme={scheme} />
  return <FirstRunEquipmentScreen {...adapted.props} />
}
