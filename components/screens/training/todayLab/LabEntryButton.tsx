import React from 'react'
import { Pressable, Text } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

/** The tab bar's height above the home indicator, so the pill clears it. */
const TAB_BAR = 72

/**
 * Dev builds only: a small pill on Today that opens the Today lab. Harness
 * chrome, like the lab's own picker, so it takes none of the product's
 * colours (emil-prototype PICKER.md). The long-press on the date still works;
 * this is the way in you can see.
 */
export function LabEntryButton({ onPress }: { onPress: () => void }) {
  const insets = useSafeAreaInsets()
  return (
    <Pressable
      testID="today-lab-open"
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="Open Today lab"
      hitSlop={8}
      style={({ pressed }) => ({
        position: 'absolute',
        right: 16,
        bottom: insets.bottom + TAB_BAR + 12,
        minHeight: 36,
        paddingHorizontal: 14,
        justifyContent: 'center',
        borderRadius: 18,
        backgroundColor: 'rgba(10, 10, 10, 0.82)',
        borderWidth: 1,
        borderColor: 'rgba(255, 255, 255, 0.12)',
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <Text style={{ color: 'rgba(255, 255, 255, 0.9)', fontSize: 13, fontWeight: '600' }}>
        Today lab
      </Text>
    </Pressable>
  )
}
