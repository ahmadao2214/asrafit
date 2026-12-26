# Workout rules: what we have evidence for

Areas 1 and 2 cover the disposable Convex replay for #408 and #409. Areas 3 to 5 list existing coverage and open questions. [#284](https://github.com/ahmadao2214/wander-fit-app/issues/284)

## Run it

```bash
bash scripts/progression/run.sh
```

This takes 10 to 25 seconds. It starts a temporary Convex backend on `127.0.0.1`, deploys `convex/` to it, replays everything below with made-up athletes and deletes the database. It uses no shared backend and no credentials. It needs Node 22, installed packages and the pinned backend (see `.claude/skills/verify-workout-progression/SKILL.md`). The `progression` job in CI runs the same command.

The replay checks the stored log and program position after each request. `convex/__tests__/finishRules.test.ts` also verifies competing corrections, rereading History and recovering a block stranded by an older client.

## Kinds of evidence

| Word | Meaning |
|------|---------|
| Exhaustive | Every order within the stated bounds was replayed |
| Model | TLC checked every order of a small TLA+ model, not the code itself |
| Sampled | Some runs out of many possible ones |
| Example | One chosen case |
| Reading | From the source code; not run |

There are no formal proofs of the code here.

## What changed

- Finish commits the session and advances the program in one transaction. Installed clients can still send the old advance request with or without the session ID. Retries leave the cursor where Finish put it. A request spanning the upgrade can recover progress from the distinct slots completed in this block. A full block stranded by an older client offers its check-in from the saved slot history.
- Execute sends the set values it edited against. The server combines edits to separate sets and rejects competing edits to the same set. The recovery prompt sends the athlete to Today to resume with the saved log. They can then make the intended correction again. The finish summary and History use the merged log.
- Installed clients can add independent sets and log planned values. Changing a saved result or reusing a cleared set requires an updated client with a fresh copy of the workout. Deploy the compatible backend before releasing that client.

## The five areas

### 1. Saving and finishing a workout

Source of truth: `convex/gppWorkoutSessions.ts`, `lib/sessionTiming.ts`.

| Rule | Evidence |
|------|----------|
| One workout moves the program once | All 70 two-device orders for old, updated and mixed clients and 37 retry orders per API |
| A confirmed set stays saved across stale requests | The same 70 two-device orders for old, updated and mixed clients and 37 retry orders per API |
| Only one finish counts. Another only adds its sets, and the program, the finish time and the streak stay as they were | All orders above and 20 sampled rounds with concurrent finish requests |
| After the finish a phone can fill an empty set at any time, and add sets up to the limit the app shows | 192 cases: 12 late writes, 4 times after the finish, every set-log API, and the kept log sent twice |
| After the finish a phone can correct or un-log its own set for 14 days, and never the other phone's. Later the workout stands, and the phone is told | The same 192 cases, at 0 hours, an hour before and after 14 days, and 30 days |
| At 14–17 the limit for the day is on what the app lets someone add. Sets that were done are kept, also when two phones without a connection pass it together | `convex/__tests__/lateSets.test.ts` |
| Impossible weights and reps are refused, and the phone is told what wasn't kept | The same 192 cases |
| A conflicting correction is rejected and a refreshed correction can be saved | Two independent clients, then a fresh client that opens History |
| Two devices starting the same workout share one session | Same 20 sampled rounds |
| A paused workout blocks starting another, and keeps its sets | Example |
| Leaving a workout loses no logged set, whether by Pause and exit or by the browser's Back, with slow, late and failed requests | Model with three sets: `scripts/models/workout-exit/`. Each bug it was written for has a test that failed before the fix: `workout-exit-pause.test.tsx`, `workout-execution-hooks.test.tsx` |
| 15 minutes without a save or heartbeat pauses the workout | Examples at 14 and 16 minutes; more in `pauseAbandonedSession.test.ts` |

The schedules run atomic mutations in every serial order within their bounds. The old client sends an advance after its own successful finish. The heartbeat examples move the stored times back to make an idle session.

Run the model with `TLA_JAR=<tla2tools.jar> bash scripts/models/workout-exit/run.sh`. It takes a few seconds, needs Java, and isn't in CI. It assumes a save sent on the way out reaches the server: the app being killed first is not covered. Finish, set conflicts between devices and the save sent when the app is put away aren't in it either.

Not covered: three or more devices, more than one set per device, exercise reordering during a race, discarding a workout during a race, and network behavior of the app's own Convex client.

### 2. Phases, check-ins, schedule changes and redo

Source of truth: `convex/userPrograms.ts`, `convex/blockCompletion.ts`.

| Rule | Evidence |
|------|----------|
| Each finish moves one day; the last of a phase waits for the check-in | Example: 32 workouts through GPP, GPP repeated, SPP and SSP, back to GPP. Seven more GPP cases in `check.mjs` |
| The next phase is locked until the check-in; repeating unlocks nothing | Same example; `reassessmentDecision.test.ts` |
| A phase run again, and a second trip through all three, start with nothing done | Examples in `blockRuns.test.ts` |
| A redo doesn't move the program, even with a second device | Exhaustive over 8 traces in `check.mjs` |
| Finishing every workout opens the check-in | Eight interruption cases, omitting the old advance at each position and continuing with a fresh client. The next phase unlocks only after the check-in |
| An older stranded block can open its check-in from completed workouts | Unit case with the saved cursor and missing check-in marker. Every scheduled slot has a qualifying non-redo completion, and the history stays intact |

Not covered: changing training days mid-phase, schedule overrides combined with a race, and other phase lengths in the full walk. The workouts here use one made-up exercise, so this says nothing about the doses decided in #187 and #275.

**Needs a decision:** if an athlete skips a workout and never does it, should the phase still reach its check-in? By reading, the program moves once per finished workout, so today it stays short of the check-in. This page doesn't treat that as a bug.

### 3. Accounts, deletion and leftover records

Source of truth: `convex/authHelpers.ts`, `convex/users.ts`.

| Rule | Evidence |
|------|----------|
| An athlete can't read or change another athlete's data | Examples in `authGuards.test.ts` and `pauseAbandonedSession.test.ts`; not checked for every function |
| Deleting an account removes its records and no one else's | Examples in `accountDeletion.test.ts` |
| E2E cleanup leaves nothing behind | **Open gap:** by reading, `clearProgramRows` in `convex/e2e.ts` still leaves `user_maxes` (#180) |

Not covered: deleting an account while a workout is being saved.

### 4. 1RM and target weights

Source of truth: `convex/intensityScaling.ts`, `convex/doseUnits.ts`.

| Rule | Evidence |
|------|----------|
| Percentages and target weights appear only on the barbell lifts | `prescriptionInvariants.test.ts`, over the generated library |
| Reps at a percentage stay within the rep-max table | Same |
| A higher 1RM never gives a lower target weight | **Unverified** by a test |

Current workouts and the Training Science example round with the same function, `workingLoad` (test 7c in `prescriptionInvariants.test.ts`). Workouts started before dose version 2 keep their older rounding. `calculateTargetWeight` rounds differently, but by reading no app code calls it.

### 5. Intake and Save Plan

Source of truth: `completeIntake` in `convex/userPrograms.ts`.

| Rule | Evidence |
|------|----------|
| A second initial intake keeps the existing program | Examples in `userPrograms.test.ts` |
| A half-saved program is repaired without losing progress | Same |
| Two Save Plan requests at the same moment create one program | **Unverified** |
| With equal timestamps, the intended intake wins | **Unverified** |

## What's left for #284

1. Verify the conflict recovery and interrupted finish on two app devices.
2. Replay simultaneous Save Plan requests (area 5).
3. Test that a higher 1RM never lowers the target weight, at the rounding limits.
4. Settle the skipped-workout question above, then model it.
5. Add schedule changes and account deletion to the race schedules.
