import { FirstRunLoading, FirstRunSeasonScreen } from '../../components/screens/onboarding'
import { useFirstRunSeason } from '../../hooks/useFirstRunScreens'
import { useSportScheme } from '../../hooks/useSportScheme'

/** First Run step: the screen, from the draft through `useFirstRunSeason`. */
export default function FirstRunSeason() {
  const scheme = useSportScheme()
  const adapted = useFirstRunSeason()
  if (!adapted.ready) return <FirstRunLoading scheme={scheme} />
  return <FirstRunSeasonScreen {...adapted.props} />
}
