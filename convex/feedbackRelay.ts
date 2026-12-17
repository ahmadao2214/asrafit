// Binding configuration to one deployment keeps copied preview/E2E settings inert.
export function feedbackRelayConfig() {
  const url = process.env.FEEDBACK_RELAY_URL?.trim()
  const secret = process.env.FEEDBACK_RELAY_SECRET?.trim()
  const deployment = process.env.FEEDBACK_RELAY_DEPLOYMENT_URL?.trim()
  if (
    !deployment ||
    deployment !== process.env.CONVEX_CLOUD_URL ||
    !url ||
    !/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url) ||
    !secret ||
    secret.length < 32
  ) {
    return null
  }
  return { url, secret }
}
