# Everything the app can do with a plan, in the assistant: build spec

Status: approved by Azhar on 2026-12-22, with maxes saved only in the app. Follows #307. Code facts were read on `origin/main` at `76314b54`. Council: Claude Opus 5.6 6.5 then 8, Gemini 4 Neon 6.5 then 9. GPT-6.3 Astra was out of usage. Both blockers Opus left in round 2 are fixed below.

## Goal

An athlete can ask Claude or ChatGPT about their plan, and change it, wherever the app lets them. One pull request, so athletes turn access on again only once.

## Decisions for Azhar

| # | Question | Recommendation | Why |
|---|----------|----------------|-----|
| 1 | Prescribed sets and reps | Read, not change | The app works them out from level, age group, week and exercise, and has no screen to change them. Changing them would be a new feature with its own safety rules. |
| 2 | Weights, maxes and logged sets | Read them | Nothing technical stops it, and the athlete agrees first. Without them the assistant can't answer "what did I squat last week?" |
| 3 | Logging a set | Stays in the app | The phone holds unsaved sets during a workout. A second writer can make the athlete's own save fail with a conflict. |
| 4 | Saving a max | Stays in the app for now | The council split on this. A misheard number, or kg for lb, raises the weights the app prescribes. |
| 5 | One optional database field, `plannedOrders` | Yes | The phone forgets an order set before starting when the screen closes, so the assistant has nowhere to save it. |

`plannedOrders` goes on `user_schedule_overrides`: an optional list of `{ phase, week, day, templateId, exerciseOrder }`. No existing data changes.

## Fixes to what is live

1. **Finished workouts say so.** `read_today` calls a finished workout `scheduled` when it was the athlete's pick for today, or when the phase is done and the check-in is due. It will return `finished`.
2. **`read_day` returns a status:** not started, in progress or finished, for that exact slot. Today it finds an open workout by its template, so in a phase longer than four weeks another week's copy would match too.

Both were found by reading the code. Each starts with a test that fails on main.

## Tools: 7 now, 18 after

### Reads

| Tool | New? | Returns |
|------|------|---------|
| `read_program` | Extended | Also: sport, phase names as the app says them (Build, Train, Sharpen), weeks per phase, season start, training days, equipment setup, check-in due, maxes |
| `read_today` | Extended | Also: slot, status, minutes, sets, reps, target weight, equipment used, exercises swapped for equipment |
| `read_day` | Extended | The same for any unlocked slot, plus its date. A finished one also returns what was logged |
| `read_schedule` | New | Workouts by real date for up to 6 weeks: name, slot, minutes, status, whether it can move |
| `read_history` | New | Past workouts between two dates, up to 12 weeks a call: name, date, minutes, and each lift's logged sets, reps, weight and effort. Also workouts finished and weeks on plan |
| `read_exercise` | New | Form tips for one exercise. These are library text, the same for everyone |

Sets come from the slot's own week, so easier weeks show fewer sets, as the app does. Notes an athlete typed are never returned.

### Changes

Each has a preview that saves nothing and a save that needs the athlete's yes and the preview's version.

| Pair | New? | What it does |
|------|------|--------------|
| `preview_swap` / `commit_swap` | Same | Swaps two workouts in a phase, in any week |
| `preview_reorder` / `commit_reorder` | Extended | Takes a started workout, or a slot that hasn't started |
| `preview_move` / `commit_move` | New | Moves a workout to a date, or trades places if the date is taken |
| `preview_training_days` / `commit_training_days` | New | Changes the weekly training days. The preview takes the athlete's keep-or-plan answers and lists what is still open |
| `preview_equipment` / `commit_equipment` | New | Sets Gym, Home with gear, or Bodyweight. It applies to every later workout. Shows what changes in the next one not yet started, including lifts with no replacement. Unknown gear is refused |
| `preview_today` / `commit_today` | New | Picks a different unfinished workout for today, or clears the pick |

## Rules

**Permission and access**

- Every call checks permission first, in the same transaction, as now.
- A locked phase stays unread, in reads and in previews. Its dates show as locked with no workout names. The training-days preview returns only days and counts when the change waits for a check-in.
- Finished workouts stay readable in history after a new cycle locks their phase again.

**A yes covers exactly what was shown**

- One helper makes every version from the tool, all its arguments and the state it was worked out from. That includes the training-days answers and the proposed order, which today's versions leave out.
- One guard runs in every save: permission, yes, version. It runs before any "nothing to change" shortcut. A mismatch is `stale`, saves nothing and returns only the reason.
- A save never reports success when nothing was saved. `commit_today` refuses unless Today would then show that exact workout. The app's own Start still gets the success it relies on for a repeated workout.

**One set of rules for the app and the assistant**

- Move, equipment, today's pick and training days each have one shared function that returns a typed reason. The app's mutation turns the reason into the message it shows today. The assistant gets the reason, not "The tool failed".
- The move function refuses dates that don't exist, which the app's code accepts today.
- It also refuses trading a missed workout with a later one, a rule already approved in `docs/training-calendar/SPEC.md`. The later calendar work changes this one function.
- Every preview and save that depends on today requires `timezoneOffsetMinutes`, and works out today from the server's clock. A missing or impossible offset is refused, never treated as UTC. The database stores no time zone. Reads keep the optional date and offset they take now.
- Swap keeps its own rules, so it can still put another workout in a missed slot. Move can't.

**An order set before starting**

- The server never applies it by itself. The updated app shows it on the workout page and Today, and sends it when the athlete starts. Older app versions ignore it, so they never show one order and run another.
- It wins over the order left by an abandoned workout. Dragging in the app wins over it, including dragging back to the original order.
- It counts only while its slot holds the same workout. Starting clears it on the slot the athlete opened, even if the workout then moves to today's slot. The check-in clears it too.

## Stays in the app

Logging sets, saving a max, starting or finishing a workout, changing sets and reps, easier or harder versions, level, phase, doing a check-in, and account settings. Intake and adding library exercises stay later slices (ADR 0001).

One limit remains: an order dragged on the phone is not visible to the assistant until the workout starts.

## Permission and policy

- `ASSISTANT_DISCLOSURE` says plainly that weights, maxes and logged sets are shared, and what can change. `ASSISTANT_ACCESS_VERSION` goes up, so everyone's access stops until they agree again.
- New dated privacy policy, and terms if they list the tools. No notice to existing users, as decided on 2026-12-22.
- The legal review in #369 should cover athletes aged 14 to 17 sharing training logs with an AI company on their own yes. The council could not settle that. It applies to what is live now too.
- `docs/ASSISTANT_DATA_ACCESS.md`, ADR 0001, the tool instructions and the App settings feature map match the new list.
- The old name `wander-fit` goes from the server info and the sign-in header, after a check that a connected client keeps working.

## Build order, one commit each

1. The two fixes, with failing tests first.
2. One table of tools in place of the three lists kept today, one version helper, one save guard.
3. Extended reads.
4. `read_schedule`, `read_history`, `read_exercise`.
5. Shared move function, then the move tools. The existing move tests stay unchanged, except `athleteDay.test.ts:303`. It trades a missed workout on some weekdays, so it gets a fixed one.
6. Training days, equipment and today's pick tools.
7. Order before starting: the field, the app, then the tools.
8. Permission screen, policy, docs and the existing App settings flow.

New tools go in their own files beside `convex/chatHands.ts`, which is already 552 lines.

**Estimated size:** 2,300 to 3,000 lines, about a quarter of them tests. Any large overrun gets explained in the pull request.

## Tests: only what could break something

A test stays only if it catches a real mistake that nothing else catches.

**Existing tests that grow by a few lines**

| Test | Catches |
|------|---------|
| Access off refuses every tool (`mcp.test.ts`) | A new tool that skips permission |
| Gender never leaves (`mcp.test.ts`), plus typed notes | Sharing something the athlete didn't agree to |
| Locked phase stays unread (`chatHands.test.ts`), plus the new reads and the training-days preview | Leaking a locked phase |
| `read_today` matches the query the app sends, with its slot (`chatHands.test.ts`), plus sets and status | The assistant and the app disagreeing |

**New tests**

| Test | Catches |
|------|---------|
| Finished workout: the picked one, and the check-in one | The two live bugs |
| One table over every save: no yes, changed arguments and changed state save nothing, then a yes saves. It includes picking a workout for today while another is in progress | A change the athlete didn't agree to |
| `read_day` in an easier week and a repeated week | Wrong sets, or another week's status |
| Training days: an open question blocks the save, and answering it saves | Saving a choice nobody made |
| Move refuses a date that doesn't exist, and a missed workout trading places | Bad dates in the plan |
| Early order: Start sends it from both screens, dragging back wins, the check-in clears it | The one new field |

**Not written:** a separate cross-athlete test for each tool, since every tool finds the athlete from the verified sign-in and the existing test covers it. Also no test per description, per returned field, or per refusal reason the app already tests. The existing check that lists bad arguments for every tool shrinks to two: a date change with no time zone, and unknown gear.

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

- **Moving workouts** touches code the app relies on. Apart from the one test named above, the existing tests must pass without edits.
- **#448** (first intake redesign) also edits `convex/schema.ts` and `convex/userPrograms.ts`. Whichever merges second updates first.
- **More tools can confuse an assistant,** swap and move most of all. Names and descriptions are tried in Claude and ChatGPT before release, with ten everyday questions such as "Move Thursday to Saturday".
