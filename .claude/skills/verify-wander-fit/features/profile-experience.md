# Profile experience

An athlete who answered the experience question wrong, or whose answer is out of date, corrects it from Profile (#385). The answer sets the skill level, and every workout they haven't started moves to the new one. It is a correction, not a new assessment.

## Sub-features

- `profile-experience`: the Experience row opens `ExperienceSheet` (`components/screens/record/ExperienceSheet.tsx`) on the saved answer. The choices are the First Run's own (`YEARS_CHOICES`: New to training, 1–2 years, 3+ years). An older exact answer, such as half a year, opens on the choice it falls in. Without a training plan the row explains the answer instead.
- `experience-sheet-preview`: a different pick says what saving does, before it is saved: the level it goes from and to, what changes and what stays. The button names the result (`Switch to Moderate`). When the level stays the same (an athlete already moved up at a check-in), it says that and the button reads `Save`. With the saved answer picked there is nothing to save. Close saves nothing.
- `experience-sheet-save`: calls `userPrograms.changeExperience` with the account the sheet opened for. The choices lock until it lands, but the sheet can be closed: offline, Convex holds the save until the connection is back. Opened again, it shows that save. A failure keeps the pick for a retry and gives the server's reason when there is one.
- `experience-keeps-finished-work`: finished workouts stay done in their slots at the level they were done at, an open or paused one can be finished as it was, and the phase, week, maxes, training days and season don't move. Swaps and today's pick carry over to the same workouts at the new level.
- `experience-level-gate`: only 3+ years gives the Advanced plan and its advanced exercises (#187). After a move down, a finished harder workout can be read but not started again, so it has no `Do workout again`. An unfinished one, opened from History, has no Start and says `This workout is above your current level.`; one still open can be resumed. No flow step: reaching it takes a second workout and a second level change, so `app/__tests__/workout-detail-start.test.tsx` covers it.

## How to get to it (user POV)

Sign in as an athlete with a plan, tap the `Profile` tab, then `Experience` under Training info.

## Driving it with Maestro

Preconditions: `node scripts/verify/run.mjs doctor` passed, `EXPO_PUBLIC_CONVEX_URL_E2E` is set, and that backend has `userPrograms:changeExperience`.

- `node scripts/verify/run.mjs all profile-experience` creates a `with-history` persona (Novice, day 1 done today, 15 finished workouts), runs `.maestro/web/profile-experience.yaml`, and deletes the persona.
- The journey `.maestro/journeys/profile-experience.yaml` picks 3+ years and closes without saving, then switches to 1–2 years. It checks Profile reads Moderate, Program still marks the finished day Done, and History still counts all 15 workouts (`15 of N in Build`, with Build picked).
- Proof: `01-experience-sheet` to `05-history-kept` and the recording under `e2e-artifacts/profile-experience/web/`.

## Gotchas

- Each level has its own workout templates. A finished session is matched to its slot by its saved slot, not by its template, once the level changes (`heldByLevel` in `convex/programCompletion.ts`). If finished workouts come back undone after a level change, look there.
- The seeded sessions predate saved slots, so this journey covers the older fallback. Sessions with a slot, open sessions, every transition and refusals are in `convex/__tests__/changeExperience.test.ts`.
- The sheet's failure and mid-save states are covered by `app/__tests__/profile-experience.test.tsx`.
