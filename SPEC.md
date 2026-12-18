# Female athlete in the exercise figure

Status: draft for Azhar, 2026-12-17. Nothing is built yet. Building starts when he says go.
Branch `t3/female-figure-app`, from origin/main 12e3d4e7. (The redesign spec that was here, approved 2026-11-29, is in git history at 894c12e6.)

Phone page with pictures and a reply builder: https://claude.ai/artifact/YFocH3QpYSToH1QZw8dekF

Goal: an athlete who picks Female (#339) sees a woman in the live exercise figure on Execute and Exercise detail. She matches the female athlete on the landing page (#340).

## Decisions for Azhar

Each decision has a recommendation. Reply with the numbers you'd change; silence on a number means the recommendation stands.

| # | Decision | Recommendation |
|---|---|---|
| 1 | Which figure "Prefer not to say" and no answer get | **The athlete everyone sees today.** Nobody who skips the question notices a change. |
| 2 | Ponytail: simulate live on the phone, or bake into files | **Bake.** Live simulation of one clip took 6.6–25 s on a Mac with the JIT off (the phone's engine has no JIT). Baked tracks add at most 286 KB for all 175 clips, measured with a naive codec. |
| 3 | A figure choice separate from gender | **Not in v1.** The gender row stays the one control. Revisit if athletes ask for it. |
| 4 | Screens that change | **Execute and Exercise detail**, plus the dev viewer. No list shows a figure today, so there are no thumbnails to change. |
| 5 | Checking the female figure against the 175 motions | **Every clip gets an automated check, and a person looks at every clip once.** Today 31 clips fail an automated check (below), including the RDL loop already on the landing page. |
| 6 | Wording: the in-app reason and the privacy policy | **Yes to the new wording below.** Gender has not shipped yet, so fold the policy line into the unpublished 2026-12-17 revision, done in the landing thread. |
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

### Ponytail cost (decision 2)

| | JIT on (Mac) | JIT off (stand-in for Hermes) |
|---|---|---|
| Simulate one clip's loop, once per clip | median 0.43 s, p90 1.1 s, max 6.3 s | goblet 6.6 s, lunge 10.9 s, plank 24.8 s |
| Build the tail's tube, every frame | median 0.23 ms, max 1.6 ms | 2.0–4.3 ms |
| Reshape the female body, once | 55 ms | 142 ms |

- Live simulation would freeze the workout for seconds before each figure. Ruled out.
- The tube costs 2–4 ms of a 16.7 ms frame on the phone's JavaScript thread. The plan builds it on the GPU instead, from the ten chain points, so the CPU only copies 160 bytes per frame.
- Baked size: eight moving points per frame in the head's frame, 0.25 mm steps, delta and gzip: median 1.1 KB per clip, max 7.7 KB, **286 KB for all 175**. Today's motion files total 229 KB. The motion format's own spline codec should do better; the gate is "no tail track larger than its clip's motion file".
- The female body is baked with the male one (`bake-chalk.ts`). Positions and normals only; weights and triangles are shared. About +255 KB of base64 in the bundle.

### Clip checks (decision 5)

The landing page used 17 clips, checked by eye. Across all 175:

| Check | Clips that fail |
|---|---|
| Loop snap: the tail jumps at the loop's end while the head doesn't (more than 25 mm and more than 1.5× its largest normal step) | 17 (RDL 15 cm, deadlift 12 cm, kettlebell swing, burpee, cat-cow 25 cm, rotational slam 50 cm …) |
| Whip: a tail point moves more than 6 cm in one frame (3.6 m/s) | 15 (jump squat, shuttle sprint, depth jump …) |
| Through the floor | 1 (glute bridge march, 3 cm under) |
| Any of the three | **31 of 175** |
| Uses equipment the tail can't collide with yet (bench, box, bars, wall, ball, roller) | 59, unchecked |

The RDL snap is visible on the landing page today: between frames 82 and 83 of `romanian_deadlift-fl.mp4` the tail flips from the back to swung out. That belongs to the landing thread (#340).

The bake fixes the causes, then the gate runs again:

- **Snap.** Simulate until the tail repeats (the landing stops after four laps, whether it repeats or not), then blend the last 0.3 s of the loop into its start.
- **Floor.** The floor applies to every clip, not only clips lying face up.
- **Equipment.** Add colliders for the bench, box, bars, wall, ball and roller from each clip's `envDims` and `envM`.
- **Whip.** Kept only where the head itself moves that fast (jumps). Otherwise the clip fails.

## How it's built

### Look

The landing page reached her look by patching the shader text and wrapping WebGPU calls at run time. The app version does it properly:

- **Shader.** `chalk/shader.ts` gets one `athlete` flag in the scene uniform. Under it: the slimmer torso width for kit seams, the hair colour behind the hairline and on the tail, the racerback cut and the shorter shorts hem. With the flag off, a fixed frame renders the same pixels as today. The gate script checks this headless with Dawn, the way the earlier renderer's gates ran.
- **Body.** `chalk/female.ts`: `reshape` and `narrow` from the landing page, unchanged. `narrow` brings the shoulders in 34 mm and solves each elbow again for the recorded hand, so hands, feet, grips and props stay where the recording put them.
- **Tail mesh.** Twenty rings of 12 sides plus a tip: 241 vertices, appended to the female body's buffers so it shares depth and outlines. The vertex shader places each ring on a Catmull-Rom curve through the ten chain points and skins it with the head bone.

### Data

- `scripts/exercise-figure/bake-ponytail.ts` runs the simulation offline for every clip in `FIGURE_CLIP_BY_SLUG`. It writes one module, `assets/exercise-figure/ponytail.ts`, with tracks in the head's frame, keyed by clip and stamped with a hash of the motion file.
- A test fails when a motion file changes without a new bake.
- The app loads the tracks with the figure code (on first use), not with the screen.

### App

- `lib/exerciseFigure/athlete.ts`: `athleteForGender(gender)` returns `'female'` for Female and `'standard'` for everything else.
- The screens read gender from `useAuth`, whose user (Convex `getCurrentUser`) already carries it. No new query.
- `ExerciseDemoFigure` and `LiveExerciseFigure` take an `athlete` prop. Changing it rebuilds the renderer.
- `createChalkPlayer(clip, base64, { athlete })` applies `narrow` before `adapt` and writes the tail points into the frame block.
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
| A | Lead | Shader flag, GPU tail tube, female body bake, renderer and player changes | The dev viewer draws her on 5 clips; renderer unit tests pass |
| B | Builder 1 | `bake-ponytail.ts` with the four fixes, tracks for all 175, the gate script and a contact sheet of every clip | The gate passes on 175 of 175, or lists the clips held back |
| C | Builder 2 | `athleteForGender`, screen wiring, dev switch, copy, privacy-guard tests, Maestro and feature-map updates | `bun run test:ci` and `bun run typecheck` pass |

B and C run alongside A. C uses the standard athlete until A merges into the branch. One PR, three commits, or three stacked PRs if the diff passes 1,500 lines.

A clip that still fails the gate after the fixes is held back: a female athlete on that clip gets the standard figure until it's repaired. The PR lists those clips.

## Test plan

**Unit tests**

- `athleteForGender` maps all three answers and a missing one.
- `narrow` keeps both hands within 0.1 mm and keeps bone lengths.
- The female body has the same vertex count, part ids and weights as the standard body, and unit normals.
- Every clip in `FIGURE_CLIP_BY_SLUG` has a tail track, its hash matches its motion file, and it decodes to ten points per frame.
- Tail gate, per clip: no snap, no whip beyond the head's own speed, never below the floor or inside equipment.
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
- The simulator draws with the Mac's GPU. Frame time on a real iPhone is still the open gate in `docs/exercise-figure/README.md`; the female figure adds 241 vertices and no CPU work, so it doesn't change that gate.

**Review**

Astra reviews the diff before Azhar sees it. If its usage limit is still out, ask Azhar before using another reviewer.

## Risks

- **Bundle size.** About +255 KB for the body and up to 286 KB for tails, in a module that loads on first use. If that is too much for an over-the-air update, quantise the body to 16-bit (about 95 KB).
- **Clips held back.** If many clips fail the gate after the fixes, a woman sees the standard athlete on those lifts. The PR names them, and each is a follow-up.
- **Release order.** Gender ships landing → Convex → store answers → app. This feature rides on the app step and changes nothing before it.
