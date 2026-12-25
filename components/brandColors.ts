/**
 * The sign-in buttons' colors, set by Google and Apple rather than by the app's own tokens, and
 * the same on a chalkboard and a whiteboard. With `GoogleIcon`, the only place they appear.
 * Google: https://developers.google.com/identity/branding-guidelines
 * Apple: https://developer.apple.com/design/human-interface-guidelines/sign-in-with-apple
 */
export const BRAND_BUTTON = {
  google: { face: '#FFFFFF', line: '#747775', words: '#1F1F1F' },
  apple: { face: '#FFFFFF', line: '#000000', words: '#000000' },
} as const
