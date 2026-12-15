/** The redesign's Figma file (DESIGN.md). */
export const FIGMA_FILE = 'https://www.figma.com/design/gK252qSTkr3F7wLEyHXFZ6'

/** `parameters.design` for @storybook/addon-designs: a frame in the redesign file. */
export function figmaDesign(nodeId?: string) {
  return {
    design: {
      type: 'figma' as const,
      url: nodeId ? `${FIGMA_FILE}?node-id=${nodeId}` : FIGMA_FILE,
    },
  }
}
