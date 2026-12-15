# Redesign build: from Storybook to the app

Status: approved by Azhar on 2026-11-29. He approved the slice order, that slice 0 commits the Storybook work, and that each slice deletes what it replaces. He asked for the slices as a stack of pull requests.
Written 2026-11-29 on branch `t3/page-03-record-storybook`.

## Where things stand

- The redesign lives in `components/screens/` as 33 screens and sheets, shown in Storybook under Page 01 to Page 04. Azhar approved the design on 2026-11-29.
- No route in `app/` uses any of those screens. The app an athlete opens today is still the old one.
- The First Run, record, and onboarding screens take their data as props. Eleven of the 13 training screens do not: Today, Program, Workout detail, Execute and the rest read `components/screens/training/trainingSample.ts`, a fixed basketball sample.
- The live routes hold their own logic. `app/(athlete)/workout/execute/[id].tsx` is 1,185 lines and `app/(athlete)/index.tsx` is 510.

## The reframe

The job is not to restyle the old routes. The pictures are done. The job is to connect each approved screen to real data, then point the route at it and delete what it replaced.

Each journey is rebuilt in three moves:

1. **Contract.** The screen states the data it needs as props. Sample data moves out of the screen and into its story.
2. **Adapter.** A hook turns the Convex queries the old route already makes into those props. The logic that lives in the route today (timers, set logging, pause and resume) moves into hooks that both tests and the route can call.
3. **Swap.** The route renders the new screen from the adapter. The old components for that journey are deleted in the same pull request.

A journey is done when its Maestro flow passes against the new screen and nothing in `app/` imports the old one.

## The sharpened plan

One journey per pull request, in the order an athlete meets them. Each one ships on its own and leaves the app working.

| # | Journey | Routes | New screens | Main risk |
|---|---------|--------|-------------|-----------|
| 0 | Clean base | none | none | 78 uncommitted files, 2 failing tests |
| 1 | First Run | `(first-run)/*` | Splash, Sport, Season, Days, About, Reveal, Save plan | Draft state and the reveal animation |
| 2 | Sign in | `(auth)/sign-in` | Sign in | Code entry and Google and Apple buttons |
| 3 | Today and Program | `(athlete)/index`, `program` | Today, Today paused, Program, Program month, Week schedule | Training screens have no data contract yet |
| 4 | Workout | `workout/[id]`, `execute/[id]` | Workout detail, Exercise detail, Execute, Queue, Pause, Set edit, Review, Finish strip | 1,185 lines of execution logic to lift out |
| 5 | History and Profile | `history`, `profile`, `training-science` | History, History empty, Profile, Max sheet, Settings, Training Science, Understanding Your Numbers | Low |
| 6 | Reassessment | `(reassessment)/*` | Check-in, Reassessment, Reassessment maxes | Four old routes map onto three screens |
| 7 | Sweep | none | none | Old components, old theme code, `lib/directionB.ts` |

### Slice 0: clean base

- Commit the Storybook work as it stands, in a few commits by area.
- Fix the two failing tests: the track Lottie file that no longer matches its generator, and `RecordShell.tsx` forcing uppercase.
- Add `DECISIONS.md` and start logging routine calls there.
- Done when: `bun run test:ci` and `bun run typecheck` pass on a clean checkout.

### Slice 1: First Run

- The five steps already take props, so this is mostly adapter and swap.
- `hooks/useFirstRunDraft` stays the source of the draft. A new adapter maps it onto the screens.
- The reveal moves to the new sport marks here. The colour animation plays once on the reveal or is retired; Azhar picks when he sees it running.
- The old `components/first-run/` folder is deleted.
- Done when: `.maestro/journeys/first-run.yaml` passes, and a recording of the run on the iPhone 17 simulator is in the pull request.

### Slice 2: Sign in

- Swap `(auth)/sign-in` to `SignInScreen`. Keep the keyboard handling in AGENTS.md.
- Done when: `.maestro/journeys/sign-in.yaml` passes.

### Slice 3: Today and Program

- Define the data contract for the header, the scorebug, the workout card, and the program weeks. Move `trainingSample.ts` into the stories.
- Adapters: `useTodayScreen` and `useProgramScreen`, built from the queries `(athlete)/index.tsx` and `program.tsx` make now.
- The tab bar swaps here, since Today is where it first appears.
- Done when: a new Maestro flow for Today to Program passes, with a feature-map entry.

### Slice 4: Workout

The hardest slice. The Lead builds it.

- Lift the execution logic out of the route first, into hooks with unit tests: the session, the set log, the rest timer, pause and resume, and the warm-up sequence. No screen changes in that step.
- Then define contracts for the eight screens and swap the two routes.
- Execute and Set edit never show a court.
- Done when: `.maestro/journeys/workout-exit-resume.yaml` passes, and a new flow covers start, log a set, edit a set, finish.

### Slice 5: History and Profile

- These screens already take props. Adapter and swap.
- Done when: `.maestro/journeys/history.yaml` passes and a profile flow is added.

### Slice 6: Reassessment

- Map the four old routes onto the three new screens. Decide in the pull request whether `celebration` and `results` merge or one is dropped.
- Done when: `.maestro/journeys/reassessment.yaml` passes.

### Slice 7: Sweep

- Delete every component no route imports. Remove the old theme code. Remove or rewrite `lib/directionB.ts`.
- Done when: a search for the old component folders finds nothing, and the bundle builds.

## Rules for every slice

- The screen in the app must match its story. If the real data cannot fit the picture (a long exercise name, an empty week), fix the screen and its story together, in that pull request.
- Use real worst-case data in the stories as each contract is written: the longest name, zero sessions, a paused workout.
- Unit tests for every adapter and lifted hook. A Maestro flow and a feature-map entry for every new or changed journey.
- Show the journey on the local iPhone 17 simulator before review. No EAS build and no cloud simulator run unless Azhar asks in the same message.
- Astra reviews every diff before Azhar sees it. At most three rounds.

## Who does what

- **Lead (Fable):** this spec, slice 4, and splitting the rest.
- **Builders (Opus, two):** slices 1, 2, 3, 5, 6, one worktree each. Slices 1 and 3 can run side by side. So can 5 and 6.
- **Playtester (Astra):** reads and runs every diff. Writes no code.
- **Copywriter (Neon):** pull request text and any screen copy that changes.
- **Ops (Haiku):** test runs and disk checks.

Slices that touch the same file wait their turn. `components/system/` and `lib/sportTokens.ts` are shared, so a change there is its own small pull request first.

## Out of scope

- `main`. Everything targets `redesign/system`. Merging to `main` is Azhar's call at the end.
- Season length, price, and the plan after the first game. No screen states 12 weeks, 13 weeks, or $35.
- Athlete notes on issue #207.
- Paywall and Landing as live routes. The screens exist; there is no route for them yet and price is undecided.
- New Convex schema or migrations. If a slice needs one, it stops and asks.
- Redrawing icons, boards, or screens. Design changes come from running the real thing, one at a time.

## Open, and not blocking

- 25 of the 27 sport marks are a first pass. They get fixed when one looks wrong on a phone.
- The reveal's colour animation: keep or retire, decided in slice 1.
- Nothing has run on a phone yet. Slice 1 is the first check of line weights and the board ball at real size.

## What Azhar approves here

1. The order of the slices.
2. That slice 0 commits the current work.
3. That each slice deletes what it replaces.
