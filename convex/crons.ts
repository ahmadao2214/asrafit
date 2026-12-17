import { cronJobs } from 'convex/server'
import { internal } from './_generated/api'

const crons = cronJobs()
crons.interval(
  'Expire waitlist rate limits',
  { minutes: 1 },
  internal.waitlist.pruneExpiredRateLimits
)
// Intake admits at most 100 signed-out reports per 15 minutes.
crons.interval(
  'Expire signed-out bug reports',
  { minutes: 1 },
  internal.feedback.expireSignedOutBugs,
  {}
)
crons.interval('Delete closed support requests', { hours: 24 }, internal.contact.pruneClosed, {})
crons.cron(
  'Deliver feedback notifications',
  '* * * * *',
  internal.feedbackNotifications.dispatchDue,
  {}
)
export default crons
