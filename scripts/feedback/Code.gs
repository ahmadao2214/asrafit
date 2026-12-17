// Google Apps Script (V8). See README.md for deployment and Script Properties.
function doPost(e) {
  let nonce = ''
  try {
    const post = e.postData
    if (post.type !== 'application/json' || post.contents.length > 1024) return reply_('', 'rejected')
    const request = JSON.parse(post.contents)
    if (!validRequest_(request)) return reply_('', 'rejected')
    nonce = request.nonce
    const properties = PropertiesService.getScriptProperties()
    const secret = (properties.getProperty('FEEDBACK_RELAY_SECRET') || '').trim()
    if (secret.length < 32 || !authenticated_(request, secret)) return reply_(nonce, 'rejected')

    const lock = LockService.getScriptLock()
    if (!lock.tryLock(5000)) return reply_(nonce, 'retry')
    try {
      return reply_(nonce, sendOnce_(properties, nonce, request.counts))
    } finally {
      lock.releaseLock()
    }
  } catch {
    // Never put request contents, recipient addresses or exceptions in the reply or logs.
    return reply_(nonce, 'retry')
  }
}

function reply_(nonce, result) {
  return ContentService.createTextOutput(JSON.stringify({ nonce, result }))
    .setMimeType(ContentService.MimeType.JSON)
}

function validRequest_(request) {
  if (!request || Object.keys(request).length !== 4) return false
  const { nonce, timestamp, counts, signature } = request
  if (typeof nonce !== 'string' || !/^[a-f0-9]{32}$/.test(nonce)) return false
  if (typeof signature !== 'string' || signature.length !== 44) return false
  if (!Number.isSafeInteger(timestamp) || Math.abs(Date.now() - timestamp) > 300000) return false
  if (!counts || Object.keys(counts).length !== 4) return false
  const values = [counts.rating, counts.bug_report, counts.feature_request, counts.blocking]
  if (!values.every(n => Number.isSafeInteger(n) && n >= 0)) return false
  const hasDigest = values.slice(0, 3).some(n => n > 0)
  return counts.blocking === 0 ? hasDigest : counts.blocking === 1 && !hasDigest
}

function authenticated_(request, secret) {
  const { nonce, timestamp } = request
  const { rating, bug_report, feature_request, blocking } = request.counts
  const counts = { rating, bug_report, feature_request, blocking }
  const body = JSON.stringify({ nonce, timestamp, counts })
  const expected = Utilities.base64Encode(Utilities.computeHmacSha256Signature(body, secret))
  let diff = 0
  for (let i = 0; i < expected.length; i++) {
    diff |= expected.charCodeAt(i) ^ request.signature.charCodeAt(i)
  }
  return diff === 0
}

function sendOnce_(properties, nonce, counts) {
  const settings = properties.getProperties()
  const key = 'feedback_' + nonce
  // Convex stops retries after 36 hours. Retain receipts longer than that
  // plus the signature tolerance, then reclaim Script Properties space.
  const now = Date.now()
  for (const name of Object.keys(settings)) {
    if (!/^feedback_[a-f0-9]{32}$/.test(name)) continue
    const [state, created] = settings[name].split(':')
    if (Number(created) < now - 48 * 3600000) {
      properties.deleteProperty(name)
    } else if (name === key) {
      return state === 'sent' ? 'sent' : 'uncertain'
    }
  }

  const recipients = [settings.FEEDBACK_RECIPIENT_1, settings.FEEDBACK_RECIPIENT_2]
  const address = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i
  if (!recipients.every(value => address.test(value))) return 'rejected'
  if (recipients[0].toLowerCase() === recipients[1].toLowerCase()) return 'rejected'
  const requiredSlots = recipients.length * (counts.blocking ? 2 : 1)
  if (MailApp.getRemainingDailyQuota() < requiredSlots) return 'quota'

  const subject = counts.blocking ? 'AsraFit blocking bug' : 'AsraFit daily feedback'
  const body = counts.blocking
    ? 'Blocking bugs: ' + counts.blocking
    : ['Ratings: ' + counts.rating, 'Bug reports: ' + counts.bug_report,
       'Feature requests: ' + counts.feature_request].join('\n')

  // MailApp and PropertiesService cannot commit atomically. Reserve first.
  // A crash or exception during send must never trigger a second email.
  properties.setProperty(key, 'reserved:' + now)
  try {
    MailApp.sendEmail({ to: recipients[0], bcc: recipients[1], subject, body })
    properties.setProperty(key, 'sent:' + now)
    return 'sent'
  } catch {
    return 'uncertain'
  }
}
