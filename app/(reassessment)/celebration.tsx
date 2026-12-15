import { CheckInScreen } from '../../components/screens/record/CheckInScreen'
import { ReassessmentLoading } from '../../components/screens/record/ReassessmentScreen'
import { useCheckInStep } from '../../hooks/useReassessment'

/**
 * Step 1 of 3 of the end-of-block check-in: how the block felt.
 *
 * The path keeps its old name because Today, the workout screen and Execute
 * link here; the recap it used to show is now the result on the last step.
 * Sends the athlete to Today when no check-in is pending.
 */
export default function CheckInRoute() {
  const step = useCheckInStep()
  if (step.kind === 'loading')
    return <ReassessmentLoading sport={step.sport} scheme={step.scheme} />
  return <CheckInScreen {...step.props} />
}
