import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native'
import type { ReactTestInstance } from 'react-test-renderer'

/**
 * Whether React Native gives this view a native view of its own that its children move into.
 * Covers the reasons in `ViewShadowNode::initialize` a screen is likely to switch while it
 * runs: accessibility, touch, fading, moving, stacking and clipping. The rest (filters, blend
 * modes, shadows, event handlers) are not checked. `collapsable={false}` settles it for good.
 */
function ownsNativeView({ props }: ReactTestInstance): boolean {
  const style = StyleSheet.flatten(props.style as StyleProp<ViewStyle>) ?? {}
  return (
    props.collapsable === false ||
    props.accessible === true ||
    props.accessibilityViewIsModal === true ||
    props['aria-modal'] === true ||
    (style.opacity ?? 1) !== 1 ||
    (style.transform ?? []).length > 0 ||
    (style.zIndex !== undefined && style.position !== 'static') ||
    (style.overflow ?? 'visible') !== 'visible' ||
    style.display === 'none' ||
    props.pointerEvents === 'none' ||
    props.pointerEvents === 'box-only' ||
    props.accessibilityElementsHidden === true ||
    props['aria-hidden'] === true ||
    (props.importantForAccessibility ?? 'auto') !== 'auto'
  )
}

/**
 * That answer for every view above `node`, outermost first. When it changes, native takes
 * everything below out of the window and puts it back, and an Android canvas loses its picture
 * (#466). So opening something over a canvas must leave this list as it was.
 */
export function nativeViewsAbove(node: ReactTestInstance): boolean[] {
  const above: boolean[] = []
  for (let at = node.parent; at; at = at.parent) {
    if (typeof at.type === 'string') above.unshift(ownsNativeView(at))
  }
  return above
}
