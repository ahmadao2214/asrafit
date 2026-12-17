# PostHog person deletion

When an athlete deletes their account, `purgeAthleteRecords` (`convex/users.ts`) schedules `internal.telemetry.deletePostHogPerson` for their `users._id`, which is their PostHog distinct_id.

## How a job runs

Each run looks the person up, sends `DELETE …/persons/<id>/?delete_events=true` for every person that owns the distinct_id, and then schedules the next run. The job finishes only when two successful lookups in a row find no matching person, the second at least an hour after the first (`POSTHOG_DELETION_RECHECK_DELAY_MS`). Then the person record is gone, and PostHog removes the events asynchronously on its own schedule.

The recheck is there because a device can identify the athlete after the first empty lookup. The app drops its unsent events, queued `$identify` included, as soon as `deleteMyAccount` succeeds (`analytics.forgetDeletedAccount()`); an ordinary sign-out reset is not relied on for this, because on web it leaves requests already started. Native checks each batch against the current queue to drop stale snapshots. A request already in flight, or a second device still signed in, can still land late. If the recheck finds the person, the job deletes them again and needs two empty lookups again.

A lookup counts as successful only if PostHog's answer can be read in full:

- every page, following up to 10 pages on the same project’s persons endpoint with the same single `distinct_id` filter, without redirects;
- every person with a non-empty string or finite number `id` and a `distinct_ids` array of strings.

Anything else (a missing or bad `id`, unreadable `distinct_ids`, an unreadable body, a `next` elsewhere or past the cap, a failing later page) is `lookup_malformed` or `lookup_failed` and retried. A match on any page restarts the two empty checks, even when a later page fails.

- A 202 or 204 from DELETE means PostHog accepted the request. It is not confirmation; the next run's lookup decides.
- A 404 from the lookup means the endpoint is wrong (host or project id). It is retried, never read as "already gone".
- Missing `POSTHOG_PERSONAL_API_KEY` or `POSTHOG_PROJECT_ID` is retried too, so setting them on the deployment finishes jobs still pending.

Each attempt has a single 30-second deadline for all lookup pages, response bodies and deletion requests. A timeout counts as `network_error`. The next attempt starts with a new lookup, so it can handle a DELETE that reached PostHog before the timeout.

Runs are spaced 1m, 5m, 30m, 2h, 6h, 12h, 24h, 24h, 24h apart (a recheck waits at least an hour): 10 runs over about three days (`POSTHOG_DELETION_RETRY_DELAYS_MS` in `convex/telemetry.ts`). Each retry logs `[Telemetry] PostHog deletion retry scheduled` with the reason, the attempt and the HTTP status.

## When it gives up

After the last run the job logs one line in the Convex logs:

```
[Telemetry] PostHog deletion needs operator action { distinctId, reason, attempts, deleteRequested, httpStatus? }
```

The line never carries the API key, the request URL or PostHog's response body. To finish by hand:

1. Fix the cause the reason names: `unconfigured` (set the two env vars), `lookup_endpoint_missing` (check `POSTHOG_HOST` and `POSTHOG_PROJECT_ID`), `lookup_failed` or `delete_failed` with 401/403 (rotate the personal API key; it needs person write access), 429/5xx or `network_error` (PostHog outage), `awaiting_confirmation` (DELETE accepted but the person kept showing up), `awaiting_recheck` (the last run found the person absent once; one more empty lookup would have confirmed), `lookup_malformed` (PostHog's persons response changed shape; check it before trusting a manual lookup).
2. Start a fresh job from the Convex dashboard: run `telemetry:deletePostHogPerson` with `{ "distinctId": "<distinctId from the log>" }`. Or delete the person in PostHog under People, with "Delete events" checked.
3. Confirm the person no longer appears in PostHog for that distinct_id, and check again an hour later.

## Deployments without PostHog

Isolated E2E and preview backends usually have no `POSTHOG_PERSONAL_API_KEY`. Their jobs make no requests and end after the same ten runs with an `unconfigured` operator line, which there is expected. The backoff is not shortened for them: a deployment cannot tell "E2E" from "production with a missing secret", and production must keep retrying.
