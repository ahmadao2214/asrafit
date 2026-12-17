# PostHog browser dispatch evidence for #322

Tested on December 16, 2026 using the web export from `82cea40c` (same client after rebase at `fd68bede`) and synthetic athletes on wander-fit-e2e. All four browser journeys passed.

| Event | First Run | Log and finish | Exit and resume | Settings |
|---|---:|---:|---:|---:|
| `$identify` | 1 | 1 | 1 | 3 |
| `$screen` | 8 | 6 | 10 | 5 |
| `first_run_completed` | 1 | 0 | 0 | 0 |
| `first_run_save_sheet_opened` | 1 | 0 | 0 | 0 |
| `first_run_step_advanced` | 5 | 0 | 0 | 0 |
| `first_run_step_viewed` | 6 | 1 | 1 | 1 |
| `workout_completed` | 0 | 1 | 0 | 0 |
| `workout_opened` | 0 | 1 | 1 | 0 |
| `workout_paused` | 0 | 0 | 2 | 0 |
| `workout_started` | 0 | 1 | 1 | 0 |

## What changed with the backend

The earlier test backend had the reporting and tour APIs but lacked the atomic workout start marker response. The same browser journeys sent two workout opens and zero starts. After deploying the combined test backend from `5f8bf3d7`, each workout sent one start. Resume produced no duplicate start. The exit journey saves and exits twice.

Deploy the compatible workout mutations before releasing this client. Session completions and week-two retention remain authoritative in Convex.

## How to interpret this evidence

The app used its normal posthog-js transport with a synthetic project token and a reserved test hostname. The SDK filters automated Chromium by default. For this controlled test the local app page used a regular browser profile. The harness intercepted the outgoing POSTs in Playwright, examined the batch in memory, and returned a simulated success. No event was sent to PostHog.

All 58 events used the synthetic token, targeted `/e/`, and set `$geoip_disable`. No snapshot was present. The checks found no email marker, HTTP URL, test account suffix, session entry field, raw current URL or referrer. This is a limited pattern check. The accompanying event trace contains only the journey, event name and check results.

This verifies what left the app for the tested paths. Live ingestion, dashboard configuration, server-side IP handling, native delivery and abandonment remain outside this browser test. Keep #287 open for production verification.
