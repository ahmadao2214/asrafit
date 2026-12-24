# Profile position

An athlete says what they play, or changes it, from Profile (#499). The position decides the training category, so every workout they haven't started moves to the new category's version. Their week, phase, maxes and finished workouts stay.

## Sub-features

- `profile-position`: the row sits after Category under Training info and is named for the sport: Position, Event or Style. It reads `Not set` until there is an answer. The 11 sports that don't ask have no row. It opens `PositionSheet` (`components/screens/record/PositionSheet.tsx`) on the saved answer, with the First Run's own picker (`components/position/PositionPicker.tsx`): the drawn field, or big words for cheerleading, martial arts, swimming and weightlifting, with the same move to each pick.
- `position-sheet-note`: a pick says what saving does, before it is saved (`lib/positionChange.ts`). A new category: `Starts with your next workout. You keep your week and maxes.` and `Switch my plan`. The same category: `Your plan stays the same.` and `Save`. `Not sure yet` with nothing saved: `Your plan stays the same.` and `Keep my plan`, which only closes the sheet. Close saves nothing.
- `position-sheet-save`: calls `userPrograms.changePosition`. A failure keeps the pick for a retry and says so.
- `position-keeps-finished-work`: finished workouts stay done in their slots, and an open or paused one can be finished as it was.
- `profile-category`: Category names the new category, and its explanation says which position it comes from.

## How to get to it (user POV)

Sign in as an athlete with a plan in a sport that asks (Basketball, for one), tap the `Profile` tab, then `Position` under Training info.

## Driving it with Maestro

Preconditions: `node scripts/verify/run.mjs doctor` passed, `EXPO_PUBLIC_CONVEX_URL_E2E` is set, and that backend has `userPrograms:changePosition` and the workouts for all seven categories (`node scripts/verify/run.mjs deploy`).

- `node scripts/verify/run.mjs all profile-position` creates a `with-history` persona (Basketball, Novice, no position, day 1 done today), runs `.maestro/web/profile-position.yaml`, and deletes the persona.
- The journey `.maestro/journeys/profile-position.yaml` keeps the plan with `Not sure yet`, then picks Guard and switches. It checks Profile reads Guard and Speed, and Program still marks the finished day Done.
- Proof: `01-what-changes` to `03-program-keeps-done` and the recording under `e2e-artifacts/profile-position/web/`.

## Gotchas

- The row is missing while the deployment has no workouts for categories 5 to 7. That is the launch gate, not a bug.
- Every transition, an open workout and the refusals are in `convex/__tests__/changePosition.test.ts`. The sheet's failure and mid-save states are in `app/__tests__/profile-position.test.tsx`.
