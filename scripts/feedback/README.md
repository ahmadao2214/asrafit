# Feedback email relay

The app saves feedback in Convex. When enabled, each blocking bug queues an immediate alert. Ratings, other bugs and feature requests share a daily digest due at 9 AM in Los Angeles. A submission at exactly 9 AM goes into the next digest. Empty days produce no email.

The relay receives four integer counts, a random nonce for duplicate protection, a timestamp and an HMAC-SHA256 signature. Email contains category counts only. Read submissions through the existing private Convex triage functions. The relay has no access to feedback records, app users or Convex credentials.

## Enable on one approved deployment

Keep this disabled for development, previews, E2E and CI. Enabling it lets future submissions send real email. The script owner needs permission to use MailApp and deploy a web app accessible without a Google login.

1. Create a standalone Apps Script project with the V8 runtime and paste [Code.gs](Code.gs) into its script editor. Restrict project editor access to trusted operators.
2. In **Project Settings → Script Properties**, set the following values. Use a password manager to generate a unique random secret with at least 32 bytes of entropy, encoded as a printable string. Keep these settings out of app configuration, version control and logs.

   | Script property         | Value                                                                 |
   | ----------------------- | --------------------------------------------------------------------- |
   | `FEEDBACK_RELAY_SECRET` | Shared signing secret                                                 |
   | `FEEDBACK_RECIPIENT_1`  | First approved mailbox, one bare email address                        |
   | `FEEDBACK_RECIPIENT_2`  | Second distinct approved mailbox, one bare email address, sent by Bcc |

3. Choose **Deploy → New deployment → Web app**. Execute as the script owner and grant access to **Anyone**. Authorize MailApp. The public endpoint verifies the signature and a five-minute freshness window before taking the send lock. If the organization disallows anonymous access, leave the relay disabled.
4. In the intended Convex deployment's dashboard, set these server environment variables. Set the deployment binding last.

   | Convex variable                 | Value                                                                                                        |
   | ------------------------------- | ------------------------------------------------------------------------------------------------------------ |
   | `FEEDBACK_RELAY_URL`            | The deployed web app URL matching `https://script.google.com/macros/s/<deployment>/exec`                     |
   | `FEEDBACK_RELAY_SECRET`         | The same signing secret as in Script Properties                                                              |
   | `FEEDBACK_RELAY_DEPLOYMENT_URL` | The exact built-in `CONVEX_CLOUD_URL` of the approved deployment, including `https://` and no trailing slash |

## Signed-in feedback limit

Ratings, bug reports and feature requests from a signed-in athlete share one rolling hourly limit. When it refuses a submission, the sheet tells the athlete how many minutes until they can send more. Internal testers (verified addresses in `INTERNAL_EMAILS`) are never limited. The Convex server environment variable `FEEDBACK_RATE_LIMIT_PER_HOUR` sets the limit:

| `FEEDBACK_RATE_LIMIT_PER_HOUR`  | Limit                                           |
| ------------------------------- | ----------------------------------------------- |
| unset                           | 20 an hour (the default for the public release) |
| a positive whole number         | that many an hour                               |
| `off` (any case) or exactly `0` | no limit (`00` counts as unreadable)            |
| anything else (`abc`, `-3`)     | 20 an hour, so a typo never turns the limit off |

During the beta, production is set to `off`. Remove the variable before the public release so the default of 20 applies. Changing it takes effect on the next submission, with no deploy.

Set a separate random `BUG_REPORT_RATE_LIMIT_SECRET` in Convex to rate-limit signed-out reports by a keyed address hash. Without it, signed-out reports share a limit of five per 15 minutes. An additional limit of 100 accepted signed-out reports per 15 minutes applies across all sources. A retry with the same random key and report within 15 minutes returns success without a second report, notification or charge against either limit. The existing rate-limit cleanup expires these receipts.

Convex checks for expired signed-out reports every minute and deletes up to 100 per pass. Expiry is 90 days after submission, regardless of triage status or later edits. Account-linked reports remain subject to account deletion.

Do not set an Apps Script time trigger. Convex checks due batches every minute. The cutoff calculation uses the US daylight saving rules in effect since 2007. Update it if those rules change.

## Verify locally

Run `bun run test:unit -- feedbackNotifications` from the repository root. The tests run the actual script in a sandbox with in-memory Google services and mocked HTTP. No accounts, network access, deployment or email are needed.

## Delivery and recovery

- Inspect `feedback_notification_batches` in the Convex dashboard. Each row holds aggregate counts and delivery state. `sent` means MailApp accepted the send. `pending` includes queued retries. `failed` stops automatic delivery. The relay never logs requests, addresses, credentials or exception details.
- Each attempt has a 20-second HTTP timeout and a ten-minute claim lease. Network failures, lock contention and unrecognized responses retry after 1, 5 and 30 minutes, up to four attempts total. Blocking alerts reserve the last two recipient slots for the daily digest. Insufficient quota or HTTP 429 defers the next attempt by 24 hours. Retries stop 36 hours after the batch was due.
- The script reserves the nonce under a script lock before calling MailApp. A confirmed receipt suppresses duplicates even when the response is lost. MailApp and Script Properties cannot commit together. A crash after reservation can leave a message unsent. For `uncertain`, check both mailboxes before taking any manual action. Avoid clearing receipts or changing script projects while deliveries are pending. The script prunes receipts older than 48 hours on subsequent authenticated requests.
- For `rejected`, check the secret and both addresses. Repeated `retry` can indicate a private deployment, invalid endpoint or interrupted request. Deploy an updated version of the existing web app when changing the script.
- To pause, unset `FEEDBACK_RELAY_DEPLOYMENT_URL`. Submissions continue without accumulating new notification batches. Queued batches can resume until their age limit. For key rotation, pause, change the shared secret on both sides, then restore the binding.
