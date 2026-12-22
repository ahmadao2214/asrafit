# Native workout reorder

Regression for drag-to-reorder on Workout detail and the Execute queue drawer (including the RN 0.88 `InteractionManager` patch for `react-native-draggable-flatlist` 4.0.3) and preserving reordered sets across pause/resume.

## Sub-features

- `workout-detail-drag-reorder`: an unlocked, uncompleted `WorkoutDetailScreen` with two lifts or more has a Reorder button beside SESSION (`workout-detail-reorder`, labels `Reorder exercises` and `Done reordering`). While it is on, the rows show grip handles instead of arrows and open nothing. The grips are wired through `ReorderableList` (`DraggableFlatList` on native, pointer/HTML5 drag on web) and persist the reordered exercise order when starting the workout.
- `workout-queue-drag-reorder`: `ExecuteQueueScreen` upcoming lifts expose grip handles wired to `queue.reorder` and persist across pause and resume.
- `workout-queue-reorder-keeps-rows`: after a drag in the Exercises drawer mid-workout, both moved lifts stay in the drawer in their new order and Execute's Next agrees (playtest regression, 2026-11-30: the swap showed, then both lifts vanished). `ReorderableList` keys the native list by the order, so a drop mounts it fresh instead of leaving draggable-flatlist's held drag offsets on the moved rows.
- `workout-reorder-resume-integrity`: logging set 1 on the reordered first exercise, pausing via Exit, restarting the app, and resuming keeps set 1 logged on that exercise and leaves the second exercise clean.

## How to get to it (user POV)

Open an unlocked, uncompleted workout on Workout detail, tap Reorder, drag a lift's grip handle, tap Done, start the workout, log set 1, optionally reorder upcoming lifts in the Exercises drawer (the right-edge tab `execute-queue-tab`, the only way in), pause and restart, then resume from Today and confirm the order and logged set persisted.

## Driving it with Maestro

Preconditions: dedicated iOS simulator with a local build targeting `https://modest-kudu-493.convex.cloud`, authenticated as an onboarded E2E athlete on Workout detail with at least two main exercises already dragged into a new order (`FIRST_EXERCISE` and `SECOND_EXERCISE`).

- Because Maestro's swipe does not hold a grip long enough for the 150 ms long-press drag, tap Reorder and perform the drag first with `agent-device` (`gesture pan`), then run `.maestro/native/workout-reorder.yaml` with `FIRST_EXERCISE` and `SECOND_EXERCISE` set to regexes for the first two rows.
- The flow checks the reordered rows (`native-workout-reordered`), starts the workout, skips warm-up (`warmup-skip`) if present, logs set 1 (`execute-primary` -> `execute-set-1-done`), checks the second exercise is clean (`native-reorder-second-clean`), exits via pause (`execute-exit` -> `execute-pause-primary` -> `today-paused`), restarts the app, taps `Resume Workout`, and verifies set 1 stayed on `FIRST_EXERCISE` (`native-reorder-resumed`).
- Drawer reorder regression: open the drawer mid-workout (`execute-queue-tab`), drag the first upcoming lift's grip (`execute-queue-grip-<exerciseId>`) below the second with `agent-device`, then run `.maestro/native/workout-queue-reorder.yaml` with `CURRENT_EXERCISE`, `FIRST_UPCOMING` and `SECOND_UPCOMING` (the two upcoming lifts after the drag, top to bottom).

## Gotchas

- `ReorderableList` (`components/screens/training/ReorderableList.tsx`) uses `react-native-draggable-flatlist` + `GestureHandlerRootView` on native and pointer/HTML5 drag on web.
- This flow creates and mutates a workout session; use an E2E persona only, never the durable review account.
