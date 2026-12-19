# Bug report screenshots and recordings: decision memo (#268)

Status: **proposed, waiting on Azhar.** Nothing here is built. The context half of #268 (screen, control, workout, exercise and set; a screen picker from Profile; a preview of what's sent; the bug icon) is on main.

Attachments need native modules (one paid build), Convex file storage and a schema change (an optional `attachments` field on `bug_reports`). Each of those waits for Azhar's approval.

## What reports hold today

- Text the athlete types, a severity, the screen and control the report was opened from, the screen picked from Profile, app version and platform. Signed-in reports can also carry the workout, exercise and set names.
- The sheet says: "Text only. Leave out names, email addresses, sign-in codes and health information."
- Reports live only in Convex `bug_reports`. Feedback alerts by email carry counts only. The `feedback-to-issues` triage never copies athlete text to GitHub.
- Deleting an account deletes its reports (`convex/users.ts`, `ATHLETE_TABLES`). Signed-out reports are deleted 90 days after they're sent.
- Sentry is set up with no screenshots and no view hierarchy, because some athletes are 14–17 (`lib/sentry.ts`).

## Recommendation

Ship in two steps, both opt-in for each report, with the same rules for every age.

1. **Next build: a screenshot the app takes of its own screen.** It captures only AsraFit's view (no status bar, notifications or other apps), at the moment the report opens and before the sheet covers it. The sheet shows a thumbnail with **Attach** off by default. The athlete taps it on, can view it full size, and can remove it. Nothing is attached unless they turn it on.
2. **Later: upload a screen recording the phone made.** A video-only picker, at most 30 seconds and 25 MB, shown before sending. Uploading is far smaller than building our own recorder: in-app recording needs ReplayKit / MediaProjection, an extra system permission prompt on Android, and more native code to maintain.

Hold back for now: the screenshot-taken offer (iOS only tells the app that a screenshot happened, not what's in it, and Android 14+ is similar), and picking images from the camera roll. A gallery upload can contain anything on the phone, which is the biggest risk with 14–17s.

## Rules

| Question | Proposal |
|---|---|
| **Never captured** | Sign in, sign-in code, Google sign-in, Save your plan and its verify step, About you (age group), Profile (name, email), App settings, Delete account, check-in answers and results (free-text notes), and any error screen while signed out. On these screens the sheet offers no screenshot. The list lives in `lib/bugScreens.ts` beside `BUG_SCREENS`, with a test that every new screen is classified. |
| **Signed out** | No attachments at all. The signed-out endpoint stays text-only. |
| **Who sees them** | Only the founders with Convex dashboard access. Files are served through an internal query that returns a short-lived URL. They never go to GitHub, PostHog, Sentry or email alerts. The `feedback-to-issues` skill links to the report ID, never to the file. |
| **Retention** | Deleted 90 days after the report is closed, and never kept longer than 180 days, by a daily cleanup like the signed-out one. |
| **Account deletion** | Deleting the account deletes the files from Convex storage as well as the rows. It's tested with `convex-test`. |
| **Limits** | Screenshot: JPEG, longest side at most 1280 px, at most 1 MB. Recording: at most 30 s and 25 MB. |
| **Failed upload** | The text is sent first and the file attached afterwards, so a failed upload never loses the report. The sheet says the screenshot didn't attach and offers a retry. |

## Copy that would change

- Sheet subtitle, from "Text only. Leave out names, email addresses, sign-in codes and health information." to something like: "You can attach a screenshot of this screen. Check it first, and leave out names, email addresses, sign-in codes and health information."
- Privacy policy, the Feedback line: add "a screenshot or screen recording you choose to attach", who sees it, the 90/180-day retention and deletion with the account. Per the policy's own promise, publish the new version before the build that collects attachments.
- App Store and Play data answers: "Photos or videos" and "Other user content", collected, linked to the account, not used for tracking.

## Decisions for Azhar

1. Screenshot first, with recordings by upload later: yes or no?
2. The same rules for 14–17s (opt-in per report, blocked screens, no gallery), or no attachments for 14–17 until a later review?
3. Retention of 90 days after closing, 180 days at most: OK?
4. The schema change (an optional `attachments` field on `bug_reports`) and the native build that adds a view-capture module (`react-native-view-shot`) and later `expo-image-picker`.
