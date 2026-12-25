import { FirstRunLoading, FirstRunPositionScreen } from '../../components/screens/onboarding'
import { useFirstRunPosition } from '../../hooks/useFirstRunScreens'
import { useSportScheme } from '../../hooks/useSportScheme'

/** First Run step: the screen, from the draft through `useFirstRunPosition`. */
export default function FirstRunPosition() {
  const scheme = useSportScheme()
  const adapted = useFirstRunPosition()
  if (!adapted.ready) return <FirstRunLoading scheme={scheme} />
  return <FirstRunPositionScreen {...adapted.props} />
}
