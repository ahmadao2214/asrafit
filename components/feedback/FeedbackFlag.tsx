import { useContext } from 'react'
import { Platform, Pressable, View } from 'react-native'
import { Flag } from '@tamagui/lucide-icons'
import { MUTED_OPACITY, SystemThemeContext } from '../system'
import { useSendFeedback, type FeedbackOrigin } from './opener'

/**
 * The touch area is larger than the flag. The margins line the flag up with the
 * screen's edge, and leave a row no taller than its heading (34).
 */
const EDGE = { width: 44, height: 44, marginRight: -13, marginVertical: -5 }

/** The quiet flag that sends feedback from the screen it is on, at the end of its top row. */
export function FeedbackFlag({
  testID = 'send-feedback',
  ...origin
}: Partial<FeedbackOrigin> & { testID?: string }) {
  const send = useSendFeedback(origin)
  const theme = useContext(SystemThemeContext)
  if (!send) return null
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel="Send feedback"
      onPress={send}
      style={({ pressed }) => ({
        ...EDGE,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: pressed ? 0.5 : MUTED_OPACITY,
        cursor: Platform.OS === 'web' ? 'pointer' : 'auto',
      })}
    >
      <View pointerEvents="none" aria-hidden>
        <Flag size={18} color={theme?.roles.words ?? '$color12'} />
      </View>
    </Pressable>
  )
}
