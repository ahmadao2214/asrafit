import { Stack } from 'expo-router'

/**
 * Workout Stack Layout (Nested inside Tabs)
 *
 * This follows Expo Router's recommended pattern for stacks inside tabs.
 * See: https://docs.expo.dev/router/basics/common-navigation-patterns/#stacks-inside-tabs-nested-navigators
 *
 * The workout detail and execution screens live here, separate from the tab bar.
 */
export default function WorkoutLayout() {
  return (
    <Stack
      screenOptions={{
        headerShown: false,
      }}
    >
      <Stack.Screen
        name="[id]"
        options={{
          animation: 'slide_from_right',
        }}
      />
      {/*
        No swipe back from a running workout. This screen holds the execute
        stack, so its gesture popped the whole workout back to the detail:
        it won the right swipe that goes to the previous lift, and it left
        without the pause, so the session kept running. Leaving is the Exit
        or Back control, which pauses. (execute/_layout.tsx turns the gesture
        off for its own screen, which only covers a pop inside that stack.)
      */}
      <Stack.Screen
        name="execute"
        options={{
          headerShown: false,
          gestureEnabled: false,
          fullScreenGestureEnabled: false,
        }}
      />
    </Stack>
  )
}
