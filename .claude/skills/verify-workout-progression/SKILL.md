---
name: verify-workout-progression
description: Replay two-device workout saves, retries, Redo races and phase progression against production mutations on a disposable Convex database.
---

Run `bun install --frozen-lockfile`, then `bash scripts/progression/run.sh` with Node 22 and the pinned Convex backend from the progression job in `.github/workflows/checks.yml`. Set `CONVEX_LOCAL_BACKEND` to its executable if not in the default macOS cache. The harness seeds separate athlete programs in temporary loopback SQLite storage, not a hosted deployment.

At W2D2, completing a Redo must leave the program at W2D2. Device A starts a Redo of W2D1, completes it, then asks to advance. Insert B's attempt to start W2D2 at each of the four boundaries, both with and without A supplying its session ID on advance. The model tracks who owns the open workout: a competing start must be rejected, and a rejected start on A skips A's remaining calls. Each transition reads the persisted cursor. Start, complete and advance map respectively to `gppWorkoutSessions.startSession`, `gppWorkoutSessions.completeSession` and `userPrograms.advanceToNextDay`.

The older advance endpoint is now a compatibility call. Finish commits the log and advances together. Seven boundary cases exercise the Finish mutation and check that the compatibility call leaves the cursor in place.

`sessions.mjs` replays the schedules in `session-model.mjs` against each set-log API, checks competing corrections with independent clients and a reconnect, walks through every phase, and omits the old advance at each of eight workout positions. Each trace asserts that acknowledged sets stay saved and a completion moves the program once. It also replays what a phone can send after another one finished the workout (`lateWrites`): it fills empty sets at any time, corrects its own for 14 days, and is told after that, adds sets up to the app's limit, and never finishes twice. See `convex/__tests__/finishRules.test.ts` and `docs/WORKOUT_RULES_EVIDENCE.md` for the matching regressions and scope.
