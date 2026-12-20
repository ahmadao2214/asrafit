# Which tests protect a saved workout?

[Audit #282](https://github.com/ahmadao2214/asrafit/issues/282) · December 20, 2026 · main at `d1abecf9`

**Keep the progression replay and strengthen the checks between screens.** At this revision a green model job reproduces three known failures. The largest gap for the pilot is one new athlete reaching a saved first workout. The next cleanup can consolidate three pairs of fixture assertions. No tests, checks or budgets change in this audit.

[Filter the inventory of 311 test files](test-audit-282.csv) by runner or suggested owner area. Each row includes one example from a test title, a count and two timings. Owner areas indicate which part of the product should maintain a suite. They are suggestions based on its path. A title describes intent. The findings below examine what selected tests actually detect.

## Changes in priority order

1. **Keep the model and turn the three known failures into passing requirements with #408 and #409.** Running `bash scripts/progression/run.sh` on disposable local Convex took 7.873 seconds including startup. Suggested owner is Workout and Training plan. The run seeded 152 synthetic athletes. The eight two-device traces and seven boundaries in `check.mjs` used 15. The concurrency, pause, phase and retry schedules in `sessions.mjs` used 137. A confirmed set disappeared in 30 of 70 orders. All 23 schedules with repeated advancement moved too far. Dropping an advance at each possible day blocked check-in in 8 of 8 cases. These counts describe simulated event orders. Athlete failure rates remain unknown. See `scripts/progression/{check,sessions}.mjs` and the three `it.failing` cases in `convex/__tests__/finishRules.test.ts`. Require each acknowledged set to survive unless explicitly edited, one advance per saved Finish even after a retry, and check-in after the last workout even if the app closes immediately. Replay older and updated clients together. Include independent removal of two identical extras and replacement after a reload.
2. **Extend First Run through History.** The web journey stops at “Start Workout” in `.maestro/journeys/first-run.yaml`. The full loop uses a separate prepared athlete. Carry one fresh identity through choosing today's plan, saving a distinctive set, relaunching and reading that exact set in History. In `workout-log-finish.yaml`, “Log Set” can already be visible before adding an extra. Check the count increase, record distinct reps, unlog one saved extra, then verify the surviving values. A “Done” row alone misses lost data. Keep the separate exit-without-Done and pause/resume checks.
3. **Rewrite the copied workout rules.** In `lib/__tests__/workoutSession.test.ts` the helper near line 490 expects automatic advancement. [Regression for #106](https://github.com/ahmadao2214/asrafit/commit/68f4f9c4). Keep the native no-auto-advance journey and assert that the actual screen stays on the lift after its final set until Next. The focus stub near line 740 always returns false. Trace the real selection on Today after Finish and after the day changes. Add a regression only where the selected workout is unverified. The hook tests in `app/__tests__/workout-execution-hooks.test.tsx` already check the real debounce and cancellation of pending saves. The screen test in `app/__tests__/workout-finish.test.tsx` at line 171 also starts a ten-rep autosave, finishes with nine and confirms the summary still shows nine when the older save resolves. Compare the simulation near line 824 against these existing cases before combining anything. Retain the separate Convex late-write rejection and failed-save retry checks. In `lib/__tests__/trainingScreens.test.ts`, `calendarWeekOffset` already crosses both week boundaries and a clock change. Before replacing the copies in `lib/__tests__/seasonTimeline.test.ts`, check which callers still need leap-month padding and rounding of partial weeks. Preserve those cases through the production caller if applicable.
4. **Rewrite Program's successful move.** In `app/__tests__/program-route.test.tsx` near lines 121 and 333 every mutation gets the same spy. The calendar remains on the old day even after a success announcement. Fail on an unexpected function, return a changed week and check both days, then reopen. Keep the rejected move, pending second tap and spoken announcement. The backend move test covers persistence. The web Today/Program journey cancels the move. Add a saved move and reload before claiming end-to-end coverage.
5. **Combine overlapping Today setup.** Keep data mapping, loading, navigation and double-press protection in `app/__tests__/today-card.test.tsx`. Keep accessible labels, control state and sheet behavior in `components/screens/training/__tests__/TodayScoreboard.test.tsx`. Share fixture setup where it represents the same athlete. Require a failing example before dropping any interaction assertion. Retain account isolation and ownership checks in Convex. A screen mock cannot catch access to someone else's session.
6. **Remove only the three duplicate assertion bodies below in a follow-up.** Keep the canonical seed tests and the surrounding program checks. The fault experiment supports these specific pairs only.

## Fault experiment

In a disposable copy of `convex/seedData.ts` and the two test files, run the six named checks in Bun. All six passed on the original fixture. Restore the original between edits. Each edit failed exactly the paired tests and left four passing. Line numbers refer to `convex/__tests__/` at the snapshot.

| Single edit | Failure detected | Candidate in gpp.test.ts | Keep in seedData.test.ts |
| --- | --- | ---: | ---: |
| Assign the first exercise slug to the second | Duplicate slug | 113 | 302 |
| Append an unknown tag to the first exercise | Tag absent from glossary | 129 | 315 |
| Delete the plane glossary entry | Missing category | 188 | 170 |

```sh
bun test ./__tests__/gpp.test.ts ./__tests__/seedData.test.ts -t 'should have unique slugs|all slugs should be unique|exercise tags should be valid|should have all expected tag categories|should have all required tag categories'
```

## Test cost and the worker warning

Bun 1.3.5 ran 4,858 tests in 208 files twice. Jest 30.5.2 on Node 22.12 ran 1,532 tests in 103 files, including 121 in nine Node files and 1,411 in 94 React Native files. The split follows `scripts/ci/node-test-split.cjs`. All 311 tracked test files appeared once per pass.

| Run | Seconds | Result |
| --- | ---: | --- |
| Bun first / repeat | 15.70 / 46.26 | Both passed |
| Jest parallel, empty dedicated cache | 79.944 | Passed with forced worker shutdown |
| Jest parallel, reused cache | 24.636 | Passed without warning |
| Jest serial with handle detection | 97.898 | Passed without reported open handles |
| Jest parallel shards 1–4, run separately | 12.593 / 8.957 / 9.301 / 10.746 | All passed without warning |

Use a new directory for the first Jest run. Repeat the parallel commands with the same directory and seeds. The cache distinction applies to Jest only. OS caches were uncontrolled and other local work overlapped. The CSV sums Bun case seconds converted to milliseconds and uses Jest file end minus start times. Parallel file elapsed times overlap. These observations cannot establish CI budget regressions or a cache speedup. On the repeat run, first-run-save (18.6 s), TodayProgram (16.1 s) and the landing workout browser test (14.3 s) warrant isolated measurement before tuning.

```sh
audit=$(mktemp -d)
bun run test:unit -- --randomize --seed 3927534702 --reporter=junit --reporter-outfile="$audit/bun.xml"
jest_audit() {
  node_modules/.bin/jest --ci --seed=1730604154 --randomize --showSeed --cacheDirectory="$audit/cache" "$@"
}
jest_audit --json --outputFile="$audit/first.json"
jest_audit --json --outputFile="$audit/repeat.json"
jest_audit --runInBand --detectOpenHandles
for shard in 1 2 3 4; do jest_audit --shard="$shard/4"; done
```

**The warning remains unexplained.** Serial execution changes concurrency. No individual shard reproduced it. On recurrence record the worker, last suite and seed, then narrow the parallel group with a fresh cache. Check browser shutdown, timers and subscriptions. Require repeated parallel runs without the warning before declaring a fix. Avoid forced exit flags.

## Journey inventory for #69

[Main run 50659662310](https://github.com/ahmadao2214/asrafit/actions/runs/50659662310) reports elapsed seconds for Playwright flows at the same revision. Each name identifies one `.maestro/web/<name>.yaml` entry and its shared journey. Common sign-in and evidence subflows are included in the parent. Main and nightly include workout-loop. PR selection excludes it.

| Web entry | Suggested owner | Behavior | Seconds |
| --- | --- | --- | ---: |
| first-run | Onboarding | Intake to first workout preview | 68 |
| feedback | Support | Private feedback form | 54 |
| workout-log-finish | Workout | Log, finish, relaunch and read History | 40 |
| workout-equipment | Workout | Equipment selection through execution | 37 |
| settings-legal | Settings | Legal links | 37 |
| workout-loop | Workout | Complete the workout and progress | 36 |
| app-settings | Settings | Open and use settings | 29 |
| workout-exit-resume | Workout | Pause and reopen | 24 |
| today-program | Training plan | Today and calendar controls | 23 |
| app-tour | Onboarding | Guided tour | 23 |
| profile | Profile | Athlete profile and maxes | 21 |
| reassessment | Training plan | Phase check-in | 17 |
| sign-in | Identity | Sign in and out | 14 |
| settings-telemetry | Settings | Analytics choice | 12 |
| signed-in-no-plan | Onboarding | Signed-in athlete without a plan | 12 |
| history | Workout | Completed workouts and details | 11 |
| repeated-week | Training plan | Repeat a week | 8 |

[Android run 50598402200](https://github.com/ahmadao2214/asrafit/actions/runs/50598402200) at `bd15837d` used the same native wrappers. The shared workout-equipment flow has since added checks for edited reps after resume. Its 143 seconds cover the older flow only. Times below come from Maestro's flow results. The app revision differs. A dash means no measured run in this sample. No iOS or physical-device result is inferred. Native entries live in `.maestro/native/`. The ANR dismissal helper runs inside its caller.

| Maestro entry | Suggested owner | Behavior | Android seconds |
| --- | --- | --- | ---: |
| native-launch | App shell | Launch and relaunch | 30 |
| oauth-return | Identity | Handle the callback link without a missing route | 25 |
| sign-in | Identity | Sign in | 69 |
| workout-equipment | Workout | Equipment and session setup (older flow) | 143 |
| training-science-navigation | App shell | Navigate to training science | — |
| workout-exit-resume | Workout | Restore after exit | — |
| workout-navigation | Workout | Open workout detail from Today | — |
| workout-no-auto-advance | Workout | Stay on the lift until Next | — |
| workout-queue-reorder | Workout | Keep upcoming rows visible after drag | — |
| workout-reorder | Workout | Match logs to reordered lifts after resume | — |

Other Maestro browser entries under `.maestro/` have no measured timing here. Landing owns `landing/beta-signup.yaml` (preview form) and `landing/workout-demo.yaml` (interactive demo). The suggested owner is Identity for `sign-in-screen.yaml` (email field focus). Native drag setup remains a separate action. Prioritize a saved Android workout through History (#283) and iOS coverage (#84).

For any cleanup run `bun run test:ci`, `bun run typecheck` and affected journeys. Retain the required web summary, the 30-second Bun budget, 75 seconds per Jest shard, 45 seconds for static checks and the ten-minute web target. Move slow journeys to nightly only with measured evidence.
