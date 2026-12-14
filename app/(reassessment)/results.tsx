import {
  ReassessmentLoading,
  ReassessmentScreen,
} from '../../components/screens/record/ReassessmentScreen'
import { useDecisionStep } from '../../hooks/useReassessment'

/**
 * Step 3 of 3 of the end-of-block check-in: the result in words, then move on
 * or repeat. Confirming saves the check-in and draws the next leg on this
 * screen; the athlete leaves for Today with the one button.
 */
export default function DecisionRoute() {
  const step = useDecisionStep()
  if (step.kind === 'loading')
    return <ReassessmentLoading sport={step.sport} scheme={step.scheme} />
  return <ReassessmentScreen {...step.props} />
}
