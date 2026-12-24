# First Run failure paths: what PostHog can tell apart

Issue #287, box 3: separate "intake completed but no first workout available" from "the app crashed on the way to the first workout". This page is traced from the code on `main` (December 18, 2026). It hasn't been checked against live PostHog data.

Convex remains the source of truth for counts. PostHog shows the order of events within one person's session.

## The happy path

| #   | Event                                               | Fired by                               | When                                                                                                                                                                                                                        |
| --- | --------------------------------------------------- | -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `first_run_step_viewed` / `first_run_step_advanced` | First Run screens                      | each step, `promise` through `reveal`; `equipment` joined between `days` and `about` on December 21, 2026, so `step_index` for `about` and `reveal` moved up one (5 and 6). Key funnels on `step`. An answer changed from the finish sends neither                                                                                                                                                                                   |
| 2   | `first_run_save_sheet_opened`                       | `hooks/useSavePlanSheet.ts`            | "Save my plan" opens the sheet                                                                                                                                                                                              |
| 3   | `$identify`                                         | `components/TelemetryLifecycle.tsx`    | the new account's Convex row exists (`createUser` inside the save)                                                                                                                                                          |
| 4   | `first_run_completed`                               | `hooks/useSavePlanSheet.ts` `finish()` | `completeIntake` succeeded. It is _called_ before `router.replace` to Program, but on a new sign-up capture is paused, so it is queued and _sent_ only once capture resumes, which can be after Program renders (see below) |
| 5   | `$screen` `/(athlete)/program`                      | `TelemetryLifecycle`                   | the Program tab rendered and committed                                                                                                                                                                                      |
| 6   | `workout_opened`                                    | `hooks/useStartWorkout.ts`             | Start Workout created a new session, before navigating to the player                                                                                                                                                        |

Before this PR, step 4 never fired for a new email, Google or Apple sign-up. `setActive` starts a new session, and capture pauses while Convex loads the account. The save read that pause as "not allowed to capture" and skipped the event. Only "Save to this account" (an existing session) could send it. That explains the 14 days with no `first_run_completed`. The fix (`AnalyticsService.trackFirstRunCompleted(props, consentPeriod)`) waits for capture to resume and sends the event once. If the athlete opts out, signs out or switches accounts first, the event is dropped. On a new sign-up it goes out on the anonymous First Run ID, and PostHog merges it into the person at `$identify`.

**Called is not sent.** `finish()` navigates straight after the call, so for a new sign-up the event can reach PostHog after `$screen /(athlete)/program`, or not at all if capture never resumes (the app is closed, or the root error boundary unmounts telemetry first, see (b2)). A saved plan with no `first_run_completed` is therefore possible. For an existing session ("Save to this account") capture is already running and the event is sent before navigation.

## (a) No first workout available

**What happens.** `completeIntake` (`convex/userPrograms.ts`) refuses to save a program whose level has no starting template and throws `NO_STARTING_WORKOUT_MESSAGE`. By then `createUser` has already run, so the account exists with no program and no `intakeCompletedAt`. The sheet goes back to its first step and shows "Your first workout isn't available yet…". The draft stays on the device.

**Events, in order:** steps … `reveal` → `first_run_save_sheet_opened` → `$identify` → _nothing more_. No `first_run_completed`, which is correct: no program was saved.

**What PostHog can establish:** the athlete made an account at the save sheet and no program was saved.

**What it can't:** why. This sequence looks the same as an offline save, a Clerk or Convex error, an age check that blocks the save, or an athlete who closed the app mid-save.

**Better source: Convex, as an upper bound.** This path leaves a `users` row with no `intakeCompletedAt` and no `user_programs` row. So does any save where `createUser` succeeded and `completeIntake` then failed (offline, rejected, app closed). Convex can count these _unfinished accounts_, which includes this failure but isn't an exact count of it.

**A variant that looks like success.** The save works, but Program or Today has nothing to start that day (a rest day, or a schedule with no workout). Events: … → `first_run_completed` → `$screen /(athlete)/program` → no `workout_opened`. PostHog can't tell this apart from an athlete who looked and didn't start.

## (b) Crash on the way to the first workout

**(b1) `router.replace` throws.** `first_run_completed` has already been called; on a new sign-up it is sent once capture resumes, which it does here because telemetry stays mounted. `finish()` catches the error and shows "We couldn't save your plan…", although the plan _was_ saved. The retry keeps the existing program and isn't counted twice (`completedFor`, tested in `app/__tests__/first-run-save.test.tsx`). Events: … → `first_run_completed` → no `$screen /(athlete)/program`. No Sentry event, because the error is caught and only logged.

**(b2) The Program tab throws while rendering.** The athletes' tabs have no flow boundary, so the root `ErrorBoundary` (`components/RootErrorBoundary.tsx`) replaces the root layout, `TelemetryLifecycle` included. Its cleanup pauses capture (`setCaptureReady(false)`). If the tab throws on its first render, that render never commits, so no `$screen` fires. A tab that renders and then throws later does fire one first. Events: … → `first_run_completed` → _silence until the athlete retries_, but only if the event was sent before the crash. On a new sign-up it may still be queued when the boundary pauses capture, and then it is never sent, so (b2) can look like (a). A bug report from that error screen goes through the anonymous HTTP sender, and capture is paused anyway, so it sends no `feedback_submitted`. A crash inside the First Run itself (reveal, save sheet) is caught by `FlowErrorBoundary` (`flowName="first-run"`). That boundary keeps telemetry mounted.

**Sentry covers (b2):** `captureBoundaryError` sends the exception tagged `error_boundary=root` (or `first-run`) with the component stack. This works only in builds where `EXPO_PUBLIC_SENTRY_DSN` is set. Without a DSN, (b2) leaves no trace anywhere. Sentry doesn't cover (b1).

## Can the events separate (a) from (b)?

| Path                                    |                                  `first_run_completed`                                  | `$screen` Program | `workout_opened` |     Sentry      |
| --------------------------------------- | :-------------------------------------------------------------------------------------: | :---------------: | :--------------: | :-------------: |
| (a) server refuses, no starting workout |                                           no                                            |        no         |        no        |       no        |
| (a') saved, nothing to start today      |                                           yes                                           |        yes        |        no        |       no        |
| (b1) navigation throws                  |                                           yes                                           |        no         |        no        |       no        |
| (b2) Program crashes on render          | yes for an existing session; for a new sign-up only if capture resumed before the crash |        no         |        no        | yes, if DSN set |
| looked and didn't start                 |                                           yes                                           |        yes        |        no        |       no        |

- With this PR's fix, `first_run_completed` separates (a) from (b1), and from (b2) when it was sent before the crash. A new sign-up whose Program crashes before capture resumes looks like (a) in PostHog; Sentry (if a DSN is set) and Convex (a program row exists) tell them apart.
- (b1) and (b2) look the same in PostHog. Only Sentry separates them, and only for (b2).
- (a) looks the same as any other failed save, in PostHog and in Convex's unfinished-account count.
- (a') looks the same as an athlete who chose not to start.

## Proposed, not added: one sanitized event

`first_run_save_failed { reason: 'no_starting_workout' | 'enrollment_blocked' | 'network' | 'other' }`, fired in `finish()`'s `catch`, with `reason` drawn from a fixed enum like every other categorical property. It would separate (a) from other failed saves inside PostHog's funnel, with no free text, IDs or error messages.

It isn't added here because there's no evidence yet that the path happens, and Convex's unfinished-account count gives an upper bound. Only this event would count (a) exactly, which is the reason to add it if that number starts to matter. A new event also widens what PostHog receives, which is Azhar's call. Two more items left out on purpose:

- **An `error_boundary_shown` event.** It would add nothing for (b2): the root boundary unmounts telemetry, so the event would be dropped. Sentry owns errors (DECISIONS.md, 2026-12-18).
- **A `$screen` for the error screen.** Same reason.

## Web: one anonymous ID per page load

posthog-js runs with memory-only persistence on web, so each page load gets a new anonymous ID. A reload between the reveal and the save splits one athlete's First Run across two anonymous IDs, and `$identify` merges only the one active at the save. The earlier steps stay on an orphaned person, so per-person web funnels undercount. Changing this is a consent and privacy decision, so this PR leaves it alone.
