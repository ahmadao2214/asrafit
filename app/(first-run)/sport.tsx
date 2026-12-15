import { FirstRunLoading, FirstRunSportScreen } from '../../components/screens/onboarding'
import { useFirstRunSport } from '../../hooks/useFirstRunScreens'
import { useSportScheme } from '../../hooks/useSportScheme'

/** First Run step: the screen, from the draft through `useFirstRunSport`. */
export default function FirstRunSport() {
  const scheme = useSportScheme()
  const adapted = useFirstRunSport()
  if (!adapted.ready) return <FirstRunLoading scheme={scheme} />
  return <FirstRunSportScreen {...adapted.props} />
}
