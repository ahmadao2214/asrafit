import { Stack } from 'expo-router'
import { FlowErrorBoundary } from '../../components/FlowErrorBoundary'
import { ReplayExcludedSurface } from '../../components/ReplayExcludedSurface'

/**
 * The end-of-block check-in, three steps (SPEC.md slice 6):
 * 1. celebration — Check-in: how the block felt (the path Today links to)
 * 2. maxes — update the core-lift maxes, or skip
 * 3. results — the result in words, then advance to the next phase
 */
export default function ReassessmentLayout() {
  // Never in a session replay: the check-in shows the athlete's maxes
  return (
    <ReplayExcludedSurface>
      <FlowErrorBoundary
        flowName="reassessment"
        fallbackRoute="/(athlete)"
        errorMessage="Something went wrong during your check-in. Your training history is safe."
      >
        <Stack
          screenOptions={{
            headerShown: false,
            animation: 'slide_from_right',
          }}
        >
          <Stack.Screen name="celebration" />
          <Stack.Screen name="maxes" />
          <Stack.Screen name="results" />
        </Stack>
      </FlowErrorBoundary>
    </ReplayExcludedSurface>
  )
}
