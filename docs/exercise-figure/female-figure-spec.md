# Female athlete in the exercise figure

Status: Azhar answered the seven decisions on 2026-12-17 and chose live simulation for the ponytail (decision 2). This version follows his answers. He said go on 2026-12-18, and it is built on this branch.
Branch `t3/female-figure-app`, from origin/main 12e3d4e7. Written as the root SPEC.md and moved here before the pull request, so the redesign spec stays at the root.

Phone page with pictures and a reply builder: https://claude.ai/artifact/YFocH3QpYSToH1QZw8dekF

Goal: an athlete who picks Female (#339) sees a woman in the live exercise figure on Execute and Exercise detail. She matches the female athlete on the landing page (#340).

## Decisions (Azhar, 2026-12-17)

| # | Decision | Azhar's answer |
|---|---|---|
| 1 | Which figure "Prefer not to say" and no answer get | **The athlete everyone sees today.** Nobody who skips the question notices a change. |
| 2 | Ponytail: simulate live on the phone, or bake into files | **Simulate live** (my recommendation was to bake; he chose live). It runs one frame at a time on the phone and costs 0.8 ms a frame with the JIT off. Details below. |
| 3 | A figure choice separate from gender | **Not in v1.** The gender row stays the one control. |
| 4 | Screens that change | **Execute and Exercise detail**, plus the dev viewer. No list shows a figure today. |
| 5 | Checking the female figure against the 175 motions | **Every clip gets an automated check, and a person looks at every clip once.** With the live tail, 12 clips fail a check today (below). |
| 6 | Wording: the in-app reason and the privacy policy | **Yes, as written below.** The landing thread adds the policy line to the unpublished 2026-12-17 revision. |
| 7 | When it ships | **With the gender release or after it**, as an over-the-air update. It needs no new build. |

### 6. Proposed wording

- In-app reason (`GENDER_REASON`, shown in Save plan and the Profile sheet):
  - Today: "You can add your gender to your private profile. It won't change your training plan."
  - Proposed: "You can add your gender to your private profile. It picks the athlete in your exercise demos and won't change your training plan."
- Privacy policy, section 3 "How we use information":
  - Today: "Show the optional gender you add on your private profile."
  - Proposed: "Show the optional gender you add on your private profile, and choose the athlete drawn in your exercise demos."
- The App Store answer ("gender, linked to the athlete, used for app functionality, not for tracking") already covers this, so no store change.
- The policy lives in `landing/`, which this thread doesn't touch. The landing thread makes the change before the 2026-12-17 revision is published. If it has already been published, the line needs a new revision date, and the app's recorded revision moves with it.

## What the measurements say

All numbers come from the landing page's own `female.ts` and `hair.ts`, run on all 175 motion files on 2026-12-17 (Mac, Bun). The script is in this thread's scratchpad.

### Live ponytail cost (decision 2)

The landing page simulates a whole loop up front, four laps, before it draws. On the phone that would take seconds. Live, the app instead advances the tail one frame at a time as the figure plays. I rewrote the landing page's step as a one-frame function with no allocations (`docs/exercise-figure/ponytail-live-spike.md`). It gives the same tail as the landing code, 0 mm apart on goblet squat, reverse lunge and kettlebell swing.

| Per frame | JIT on (Mac) | JIT off (stand-in for Hermes) |
|---|---|---|
| Landing code, per frame of its 4-lap run | about 1.6 ms | 11–21 ms |
| **Live step, rewritten** | **0.016 ms** | **0.8 ms median** (5 clips), p99 under 1 ms on 4 of them, 2.5 ms on plank |
| Build the tail's tube | 0.23 ms | 2.0–4.3 ms, so it goes to the GPU |
| Reshape the female body, once | 55 ms | 142 ms, so it's baked |

- **Frame budget.** The live step takes 0.8 ms of a 16.7 ms frame on the JavaScript thread. The vertex shader builds the tube from the ten chain points, so the only other CPU work per frame is copying 160 bytes.
- **Phone gate.** On an iPhone, the step stays under 2 ms at p99, read from the dev viewer's frame meter. If it doesn't, the fallbacks in order are fewer solver passes (14 → 8), then the same step as a WebGPU compute pass.
- **Timing.** Fixed 60 Hz steps from an accumulator, so 120 Hz screens and dropped frames give the same tail. Each figure starts with half a second of settling at its first pose (30 steps, about 24 ms). A held frame (Reduce Motion, paused) runs no steps.
- **Nothing to download.** There are no tail files; the bundle only grows by the baked female body (positions and normals; weights and triangles shared; about +255 KB of base64).

### Clip checks (decision 5)

The landing page used 17 clips, checked by eye. I ran the live tail on all 175, six laps each:

| Check | Landing's baked loops | Live tail |
|---|---|---|
| Loop snap: the tail jumps at the loop's end while the head doesn't | 17 | **0.** A live tail never restarts. |
| Whip: a tail point moves more than 6 cm in one frame beyond the head's own movement | 15 | **12** (rotational slam, shuttle sprint, jump squat, vertical jump, kettlebell swing, box and depth jumps, broad jumps, skater jump, burpee, squat thrust) |
| Through the floor | 1 | **0.** The floor holds for every clip. |
| Unstable (a point runs off or goes to NaN) | n/a | **0** |
| Any of these | 31 of 175 | **12 of 175** |
| Uses equipment the tail can't collide with yet (bench, box, bars, wall, ball, roller) | 59, unchecked | 59, unchecked |

The landing page's RDL snap is visible today: between frames 82 and 83 of `romanian_deadlift-fl.mp4` the tail flips from the back to swung out. That belongs to the landing thread (#340).

What slice B fixes, then the gate runs again:

- **Equipment.** Colliders for the bench, box, bars, wall, ball and roller, from each clip's `envDims` and `envM`.
- **Whip.** Limit how far a point may move in one substep, and give the tail more drag on jumps and throws. A clip that still fails, or looks wrong on the contact sheet, gets the standard athlete until it's repaired. The PR lists those clips.

## How it's built

### Look

The landing page reached her look by patching the shader text and wrapping WebGPU calls at run time. The app version does it properly:

- **Shader.** `chalk/shader.ts` gets one `athlete` flag in the scene uniform. Under it: the slimmer torso width for kit seams, the hair colour behind the hairline and on the tail, the racerback cut and the shorter shorts hem. With the flag off, a fixed frame renders the same pixels as today. The gate script checks this headless with Dawn, the way the earlier renderer's gates ran.
- **Body.** `chalk/female.ts`: `reshape` and `narrow` from the landing page, unchanged. `narrow` brings the shoulders in 34 mm and solves each elbow again for the recorded hand, so hands, feet, grips and props stay where the recording put them.
- **Tail mesh.** Twenty rings of 12 sides plus a tip: 241 vertices, appended to the female body's buffers so it shares depth and outlines. The vertex shader places each ring on a Catmull-Rom curve through the ten chain points and skins it with the head bone.

### Live tail

- `lib/exerciseFigure/chalk/ponytail.ts` holds the step from the spike, plus equipment colliders and the whip limit. State is two `Float64Array`s of ten points, with no allocation per frame.
- The player owns one tail per figure. Each frame it steps once per 60 Hz tick and writes the ten points into the frame block for the shader.
- `scripts/exercise-figure/ponytail-gate.ts` plays every clip in `FIGURE_CLIP_BY_SLUG` for six laps and checks for whip, floor, equipment and stability. It also writes a contact sheet of every clip, which a person looks at once.

### App

- `lib/exerciseFigure/athlete.ts`: `athleteForGender(gender)` returns `'female'` for Female and `'standard'` for everything else.
- The screens read gender from `useAuth`, whose user (Convex `getCurrentUser`) already carries it. No new query.
- `ExerciseDemoFigure` and `LiveExerciseFigure` take an `athlete` prop. Changing it rebuilds the renderer.
- `createChalkPlayer(clip, base64, { athlete })` applies `narrow` before `adapt`, steps the tail and writes its points into the frame block.
- Dev viewer: an Athlete switch next to Sport and Board.
- Privacy guard: the athlete value never goes into analytics events, Sentry tags or breadcrumbs, or the assistant connector, since it would reveal gender. A test on the sanitisers checks it. `lib/gender.ts`'s comment changes from "shown on Profile and nowhere else" to name the figure as the one other reader.

### Not in scope

- A third, neutral figure.
- A face, eyes, or hair on the standard athlete.
- The landing page and its RDL snap (#340's thread).
- Fixing the men's clips that highlight goblet-squat muscles (listed in #340).

## Slices

| Slice | Who | What | Done when |
|---|---|---|---|
| A | Lead | Shader flag, GPU tail tube, female body bake, renderer and player changes, the tail's fixed-step clock | The dev viewer draws her on 5 clips; renderer unit tests pass |
| B | Builder 1 | `ponytail.ts` from the spike, with equipment colliders and the whip limit; the gate script and a contact sheet of every clip | The gate passes on 175 of 175, or lists the clips held back |
| C | Builder 2 | `athleteForGender`, screen wiring, dev switch, copy, privacy-guard tests, Maestro and feature-map updates | `bun run test:ci` and `bun run typecheck` pass |

B and C run alongside A. C uses the standard athlete until A merges into the branch. One PR, three commits, or three stacked PRs if the diff passes 1,500 lines.

A clip that still fails the gate after the fixes is held back: a female athlete on that clip gets the standard figure until it's repaired. The PR lists those clips.

## Test plan

**Unit tests**

- `athleteForGender` maps all three answers and a missing one.
- `narrow` keeps both hands within 0.1 mm and keeps bone lengths.
- The female body has the same vertex count, part ids and weights as the standard body, and unit normals.
- The tail step matches the landing page's simulation on three fixture clips (0 mm today), so a refactor can't change her motion unnoticed.
- The tail allocates nothing per step, and stepping at 120 Hz gives the same points as 60 Hz.
- Tail gate, per clip: no whip beyond the head's own movement, never below the floor or inside equipment, stable over six laps.
- With the `athlete` flag off, the shader source matches today's apart from the flag's branches (a string test). The gate script runs the pixel check.
- `ExerciseDemoFigure` passes the athlete through, and a change of gender redraws the figure.
- The analytics and Sentry sanitisers never carry the athlete value.

**Maestro and feature map**

- No new journey. The profile journey changes: `profile.yaml` checks the new reason text.
- The feature-map entries `profile.md` and `workout-log-finish.md` describe the figure following gender.
- The web suite can't prove the drawing: headless browsers have no WebGPU, so `workout-log-finish.md` already keeps the live figure out of the flow. The unit tests and the recording below cover it.

**Proof recording** (local simulator, the shared iPhone 17, taking turns; no cloud minutes)

- Profile → Gender → Female → start a workout → Execute shows her on a goblet squat → swipe to a bench press (lying, tail on the bench) → Exercise detail.
- Then Profile → Prefer not to say → the same lift shows the standard athlete.
- Synthetic test account, no real data. It goes in the PR's Proof section and plays on a phone.
- The simulator draws with the Mac's GPU. Frame time on a real iPhone is still the open gate in `docs/exercise-figure/README.md`; the female figure adds 241 vertices and the tail step, so her gate adds: tail step under 2 ms at p99 on the iPhone.

**Review**

Astra reviews the diff before Azhar sees it. If its usage limit is still out, ask Azhar before using another reviewer.

## Risks

- **Bundle size.** About +255 KB for the female body, in a module that loads on first use. If that is too much for an over-the-air update, quantise the body to 16-bit (about 95 KB).
- **Phone speed.** Measured on a Mac with the JIT off, not on an iPhone. If the step misses 2 ms at p99 on a device, fall back to fewer solver passes, then a compute pass.
- **Same lift, different tail.** A live tail depends on what came before, so two plays of a lift aren't identical. That's how hair behaves. Tests step from a fixed start, so they stay exact.
- **Clips held back.** If many clips fail the gate after the fixes, a woman sees the standard athlete on those lifts. The PR names them, and each is a follow-up.
- **Release order.** Gender ships landing → Convex → store answers → app. This feature rides on the app step and changes nothing before it.
