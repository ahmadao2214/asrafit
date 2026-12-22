import type { ReactTestInstance } from 'react-test-renderer'

/**
 * Whether React Native gives this view a native view of its own for a reason that can change
 * while the app runs: the accessibility and touch props in `ViewShadowNode::initialize`.
 * `collapsable={false}` settles it for good.
 */
function ownsNativeView({ props }: ReactTestInstance): boolean {
  return (
    props.collapsable === false ||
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
