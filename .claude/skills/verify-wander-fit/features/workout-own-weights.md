# Own weights in a workout

At home, a workout follows the weights the athlete owns (`docs/RELATED_LIFT_WEIGHTS.md`, "When their weights don't match"). The rule is `convex/gearFit.ts`; the numbers and lists a coach may change are there and in `convex/fitRows.ts`.

## Sub-features

- `own-weights-row`: a row at home draws the weight and says it ("25 lb × 2"). One that is too light has a range ("4 × 8–20") and a thin outline of the planned weight behind the drawing. One step too heavy goes down instead ("3 × 5–8"), for adults only. The row's label says it all: "25 pounds, two of them, the plan wants 40".
- `own-weights-shelf`: an open row shows what they own on a shelf (`workout-lift-<slug>-shelf`), with the planned weight dashed when theirs is too light.
- `own-weights-changed`: a weight that is far too light, or too heavy, gives the row another exercise with the same sets and rest. Swap has the one it replaced first, with its weight. Starting with that one is remembered until their weights change.
- `own-weights-place`: in **Where are you training?**, Home with Dumbbells or Kettlebells ticked has a row for each (`workout-weights-dumbbell`), which opens the same rack as Profile. The weights are saved when the rack closes, and Start waits for the rows that follow. They are the ones in Profile.
- At the gym, and with no weights saved, a workout is as it was.

## How to get to it (user POV)

On Today, tap the workout title. Tap **At the gym** under the exercises, then **Home**, tick **Dumbbells** and **Bench**, and tap **Your dumbbells**. A row needs a core max (or a logged weight) before it has a weight to compare.

## Driving it with Maestro

Preconditions: `node scripts/verify/run.mjs doctor` passed; the e2e deployment has functions that send `homeWeights`.

- `node scripts/verify/run.mjs all workout-own-weights` creates an `onboarded` persona, runs `.maestro/web/workout-own-weights.yaml`, and deletes the persona.
- The journey gives a 300 lb back squat max, so Goblet Squat wants 55 lb. With one pair of 25s it becomes Bulgarian Split Squat for 8 to 20. It swaps back, starts, and logs a set.
- **Proof.** `04-changed.png` shows the changed row, `05-shelf.png` the shelf with the dashed plan, `06-swap.png` Goblet Squat first, `07-swapped-back.png` and `08-started.png` the way back.

## Gotchas

- The exercises come from the Basketball Novice GPP week 1, day 1 workout. A new swap list or dose changes what the journey expects.
- Too heavy, ages 14 to 17, one dumbbell where a lift takes two, and the server remembering a swap back are covered by `convex/__tests__/gearFit.test.ts`. A failed save of the weights is in `app/__tests__/workout.test.tsx`.
