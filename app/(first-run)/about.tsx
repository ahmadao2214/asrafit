import { FirstRunLoading, FirstRunAboutScreen } from '../../components/screens/onboarding'
import { useFirstRunAbout } from '../../hooks/useFirstRunScreens'
import { useSportScheme } from '../../hooks/useSportScheme'

/** First Run step: the screen, from the draft through `useFirstRunAbout`. */
export default function FirstRunAbout() {
  const scheme = useSportScheme()
  const adapted = useFirstRunAbout()
  if (!adapted.ready) return <FirstRunLoading scheme={scheme} />
  return <FirstRunAboutScreen {...adapted.props} />
}
