import { Stack } from 'expo-router'

/**
 * Training Science stack, opened from App settings or Profile (not a tab). The screen draws
 * its own Back and title (RecordShell), so the native header is off.
 */
export default function TrainingScienceLayout() {
  return <Stack screenOptions={{ headerShown: false }} />
}
