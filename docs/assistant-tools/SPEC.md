# Everything the app can do with a plan, in the assistant: build spec

Status: draft, waits for Azhar's approval. No code is written. Follows #307. Code facts were read on `origin/main` at `76314b54`.

## Goal

An athlete can ask Claude or ChatGPT about their plan, and change it, wherever the app lets them. One pull request, so athletes turn access on again only once.

## Decisions for Azhar

| # | Question | Recommendation | Why |
|---|----------|----------------|-----|
| 1 | Can the assistant read the prescribed sets and reps? | Yes, read-only | "What's my workout today?" has no full answer without them. |
| 2a | Can it read weights, maxes and logged sets? | Open: Azhar asked why not | Nothing technical stops it. Leaving them out was a cautious default. With them the assistant can answer "what did I squat last week?". Without them less is shared. |
| 2b | Can it change sets and reps, or log sets? | Open: Azhar asked why not | The app works prescribed sets and reps out from level, age group, week and exercise, and has no screen to edit them. Logging what was done is different: the app has that, and saves it to the open workout. |
| 3 | May we add one optional database field for an order set before starting? | Yes | The phone forgets that order today when the screen closes, so the assistant has nowhere to save it. No existing data changes. |

The field in decision 3 is `plannedOrders` on `user_schedule_overrides`: an optional list of `{ phase, week, day, templateId, exerciseOrder }`. It holds "do these exercises in this order" for a workout that hasn't started.

## Fixes

1. **Finished workouts say so.** `read_today` calls a finished workout `scheduled` when it was the athlete's pick for today, or when the phase is done and the check-in is due. It will return `finished`, decided by the same rule as the app's Today card.
2. **`read_day` returns a status:** not started, in progress or finished. The permission screen already promises this.

Each fix starts with a test that fails on main. These two cases were found by reading the code and have not been reproduced.

## Tools: 7 now, 18 after

### Reads

| Tool | New? | Returns |
|------|------|---------|
| `read_program` | Extended | Also: sport, phase names as the app says them (Build, Train, Sharpen), weeks per phase, season start, training days, equipment setup, check-in due |
| `read_today` | Extended | Also: status, minutes, sets and reps, equipment used, exercises swapped for equipment |
| `read_day` | Extended | Also: status, date, minutes, sets and reps |
| `read_schedule` | New | Workouts by real date for up to 6 weeks: name, slot, minutes, status, whether it can move |
| `read_history` | New | Past workouts between two dates, up to 12 weeks a call: name, date, minutes, exercises done and skipped. Also workouts finished and weeks on plan |
| `read_exercise` | New | Form tips for one exercise in the athlete's unlocked plan |

### Changes

Each has a preview that saves nothing and a save that needs the athlete's yes and the preview's version. If anything changed in between, the save is refused as `stale`.

| Pair | New? | What it does |
|------|------|--------------|
| `preview_swap` / `commit_swap` | Same | Swaps two workouts in a phase |
| `preview_reorder` / `commit_reorder` | Extended | Also works on a workout that hasn't started |
| `preview_move` / `commit_move` | New | Moves a workout to another date, or trades places if the date is taken |
| `preview_training_days` / `commit_training_days` | New | Changes the weekly training days, including the app's keep-or-plan questions |
| `preview_equipment` / `commit_equipment` | New | Sets Gym, Home with gear, or Bodyweight, and shows which exercises change in the next workout. A started workout keeps its own setup |
| `preview_today` / `commit_today` | New | Picks a different unfinished workout for today, or clears the pick |

## Rules

- **One set of rules.** The app's mutation and the assistant's tool call the same function for move, equipment, today's pick and training days. The approved calendar work (`docs/training-calendar/SPEC.md`, PRs 3 to 5) will change the move rules, and the assistant then follows without a second edit.
- **Every call checks permission first,** in the same transaction, as now.
- **A locked phase stays unread.** The schedule shows its dates as locked, with no workout names or exercises.
- **Dates use the athlete's day.** Date tools take the local date and time zone, as `read_today` does. The three that change something by date require them.
- **An order set before starting** is saved for one workout in one slot. The app shows it on the workout page and Start uses it. If the slot gets another workout, the order is ignored. Dragging in the app wins over it. Starting clears it.

## Stays in the app

Logging sets, starting or finishing a workout, weights and maxes, easier or harder versions, level, phase, doing a check-in, and account settings. Intake and adding library exercises stay later slices (ADR 0001).

One limit remains: an order dragged on the phone before starting is still not visible to the assistant until the workout starts.

## Permission and policy

- `ASSISTANT_DISCLOSURE` gets new text for what is read and changed, and `ASSISTANT_ACCESS_VERSION` goes up. Everyone's access then stops until they agree again.
- New dated privacy policy, and terms if they list the tools. No notice to existing users, as decided on 2026-12-22.
- `docs/ASSISTANT_DATA_ACCESS.md`, ADR 0001, the tool instructions and the App settings feature map match the new list. The instructions stop saying sets and reps are unavailable.
- The server's old name `wander-fit` becomes `asrafit`, after a check that a connected client keeps working.

## Build order, one commit each

1. The two fixes, with failing tests first.
2. Sets, reps and the extra `read_program`, `read_today` and `read_day` fields.
3. `read_schedule`, `read_history`, `read_exercise`.
4. Shared move rules, with the app's existing move tests unchanged, then the move tools.
5. Training days tools.
6. Equipment and today's pick tools.
7. Order before starting: the field, the app's workout page and Start, then the tools.
8. Permission screen, policy, docs and the Maestro flow.

New tools go in their own files beside `convex/chatHands.ts`, which is already 552 lines.

**Estimated size:** 2,300 to 3,000 lines, about a third of them tests. Any large overrun gets explained in the pull request.

## Tests: only what could break something

A test stays only if it would catch a real mistake that nothing else catches. Rules the app already tests are not tested again through a tool.

| Test | Catches |
|------|---------|
| One test over the whole tool list: access off refuses every tool | A new tool that skips permission |
| One test over the whole tool list: a token reaches only its own athlete | Reading someone else's plan |
| One test over the read tools: a locked phase shows no workout names or exercises | Leaking a locked phase |
| Per new save (move, training days, equipment, today's pick, early order): saves after a yes, refuses without one, refuses a stale preview | A change the athlete didn't agree to |
| Finished workout: the picked one, and the check-in one | The two bugs being fixed |
| `read_today` and `read_schedule` match the app's own queries | The assistant and the app disagreeing |
| Early order: Start uses it, and it is ignored once the slot holds another workout | The one new stored field |

Not written: a test per description or label, per bad argument (the validators already refuse those), per refusal reason the shared app function already tests, or per field returned.

## Done when

- `bun run test:ci` and `bun run typecheck` pass.
- An Opus reviewer that did not write the code finds no way around permission or the athlete's yes.
- The pull request has a recording that plays on Azhar's phone: assistant changes made on a test account, then seen in the app.

## Release, each step on Azhar's yes

1. Publish the privacy policy.
2. Deploy the Convex backend. The new field is optional.
3. Merge, which sends the app update. Until a phone has it, access can't be turned back on there.
4. Azhar turns access on and refreshes the connector in Claude and ChatGPT.
5. Live test on Azhar's account. Each saved change is agreed first and undone after.

## Risks

- **Moving workouts** touches code the app relies on. The existing tests must pass without edits.
- **#448** (first intake redesign) also edits `convex/schema.ts` and `convex/userPrograms.ts`. Whichever merges second updates first.
- **More tools can confuse an assistant.** Names and descriptions are tried in Claude and ChatGPT before release, with ten everyday questions such as "Move Thursday to Saturday".
