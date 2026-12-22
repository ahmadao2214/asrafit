import type { SessionRecordingOptions } from 'posthog-js'

/**
 * What PostHog's web recorder must never see (#289). Nothing records on web yet:
 * the client starts with `disable_session_recording` on and loads no recorder.
 * These rules are set now so the recorder can't be added without them.
 *
 * PostHog blocks only the class `ph-no-capture`, which React Native Web can't
 * set. Our screens carry the `data-ph-no-capture` attribute instead, and
 * `blockSelector` is what gives it meaning.
 */
export const WEB_REPLAY_PRIVACY: SessionRecordingOptions = {
  blockSelector: '[data-ph-no-capture], img, svg, canvas, video',
  maskAllInputs: true,
  maskTextSelector: '*',
  // Accessibility labels repeat the numbers on screen
  maskAllElementAttributes: true,
  captureCanvas: { recordCanvas: false },
  recordCrossOriginIframes: false,
  recordHeaders: false,
  recordBody: false,
}
