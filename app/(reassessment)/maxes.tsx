import { ReassessmentMaxesScreen } from '../../components/screens/record/ReassessmentMaxesScreen'
import { ReassessmentLoading } from '../../components/screens/record/ReassessmentScreen'
import { useMaxesStep } from '../../hooks/useReassessment'

/** Step 2 of 3 of the end-of-block check-in: update the core-lift maxes, or skip. */
export default function MaxesRoute() {
  const step = useMaxesStep()
  if (step.kind === 'loading')
    return <ReassessmentLoading sport={step.sport} scheme={step.scheme} />
  return <ReassessmentMaxesScreen {...step.props} />
}
