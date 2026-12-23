# Runtime exercise figure

The app draws **Chalk-Cel with Warm skin (B)** on a WebGPU canvas. The same character,
navy sleeveless kit and cross-trainers appear in Execute, Exercise detail and the developer viewer.
All three use the bundled motion files offline.

## Pipeline

- `lib/exerciseFigure/clips.ts` maps 200 exercise slugs to 179 motion
  files. The original box
  jump remains in the developer viewer for clip repair. Both box jumps use the warm-up recording with a clear landing
  and step down because the original recording intersects the box.
- `chalk/player.ts` decodes one motion and samples its 55 recorded joints. The camera stays fixed
  throughout each rep. In the lift sheet on Workout details the athlete can turn the figure with a
  sideways drag (`components/exercise-figure/figureTurn.tsx`), as the developer viewer does.
  Execute's figure stays fixed: a sideways swipe there goes to the next lift.
- `chalk/pose.ts` derives joint rotations and stabilizes limb twist over the loop.
  The lateral step adjusts the lead foot path and solves the knee to clear the step.
  The raised row and pulls fit the platform to the heels or recess the front for toe clearance.
- `chalk/sculpt.ts` and `chalk/apparatus.ts` define the athlete and equipment.
  Run `bun scripts/exercise-figure/bake-chalk.ts` after changing the body or kettlebell.
  Their packed buffers ship in `assets/exercise-figure/chalkMeshes.ts` so the first workout
  skips mesh generation. Other equipment is built per clip.
- `chalk/muscles.ts` maps exercise slugs to primary and supporting regions. These are editorial
  movement profiles, not measured activation. Ambiguous drills and unsupported regions stay unlit.
- `chalk/palette.ts` fills primary regions with the chalkboard accent, on both boards and for every sport, and
  stripes supporting regions a step lighter. The skin ramp is identical on both boards. Dark contours separate the athlete from the
  paper on Whiteboard. A palette change updates a uniform and redraws a held frame.
- `chalk/renderer.ts` and `chalk/shader.ts` run two passes. The first deforms the triangle mesh
  and shades four samples per pixel. The second combines depth, material and coverage to draw the
  contours and floor line. Supporting stripes use the undeformed surface so they follow the body.
- `components/exercise-figure/ExerciseFigure.tsx` manages canvas sizing, animation, GPU errors,
  focus and background pauses. `ExerciseDemoFigure.tsx` loads the drawing code on demand.
- `app/dev/exercise-figure.tsx` provides motion, sport, board and orbit controls plus a frame-time readout.

## In the workout

Execute (`app/(athlete)/workout/execute/[id].tsx`, under the lift's name) and Exercise detail
(the form demo card) show the figure, in release and development builds, when all of these
hold (`useLiveDemo` in `figureSwitch.ts`):

- the figure switch is on. It is on by default. A development build lets a developer turn it
  off with **In workouts** on the dev screen until the next reload; a release build has no off
  switch;
- the exercise has a usable teaching motion (`lib/exerciseFigure/clips.ts` maps exercise slugs to motions);
- WebGPU is there and the GPU reports no error.

Otherwise Execute shows no stage and Exercise detail no card, so the screen reads as it does
without the demo: an unknown exercise, Expo Go, a browser without WebGPU, or a GPU error never
leave an empty frame or a "cannot draw" message.

With Reduce Motion on, the figure holds one frame. Touches pass through it, so the swipe between
exercises still works.

Historical checks on the earlier renderer, on an iOS simulator on 2026-11-30, in a real workout (goblet squat, reverse lunge and
plank with figures; hip thrust and a stretch without):

| Check | Result |
|---|---|
| Scrolling the card with the figure on screen | The figure kept drawing at the same rate (about 50 fps on a busy Mac) |
| Opening and closing the figure card 60 times | Memory grew 0.7 MB a cycle; with the switch off the same cycles grew 0.6 MB, so no leak shows above the development build's own growth |
| App to the background and back | The workout came back with the figure drawing |
| No WebGPU | Unit tests only: the card shows the icon |

A simulator draws with the Mac's GPU. Frame rate on a real device is still to measure.

## The female athlete

An athlete who chose Female in Profile sees a woman in the figure. Everyone else, including
"Prefer not to say" and no answer, sees the standard athlete. The gender row is the only control
(`lib/exerciseFigure/athlete.ts`). The athlete value reveals gender, so it never goes to
analytics, Sentry or the assistant connector.

- `chalk/female.ts` slims the standard body and brings the shoulders in. It solves the elbows
  again, so hands, feet, grips and equipment stay where the motion file puts them.
- `chalk/ponytail.ts` simulates the ponytail live at a fixed 60 steps a second. The
  prototype step, before equipment collisions, took 0.8 ms (median) on a Mac with the JIT off, a
  stand-in for Hermes.
- `bun scripts/exercise-figure/ponytail-gate.ts` plays every clip for six laps and checks the
  tail for whip, floor, equipment and stability. A clip that can't pass goes in
  `PONYTAIL_HELD_BACK_REASONS` and gets the standard athlete. The list is empty today.
- Still to measure on an iPhone: the tail step should stay under 2 ms at p99. If it doesn't, use
  fewer solver passes first, then move the step to a WebGPU compute pass.

## Earlier renderer

The prior Wedge player, signed-distance renderer and rig remain for reference tests and tooling.
Their six-pass timings and silhouette comparisons do not measure the current character.

## Assets

| File | Size | What |
|---|---|---|
| `goblet.wfm`, `lunge.wfm`, `rdl.wfm`, `plank.wfm`, `wgs.wfm` | 1225, 1137, 1568, 570, 1847 B | Motion files. Format: `motion-format.md`. |
| `kettlebell.sdf.ts` | 40,920 B (55 KB as base64) | The kettlebell's distance grid, 7 mm voxels. Shipped once per prop. |

Synthesized clips (`build-warmups-core-custom.py` and its siblings) are checked as code before anyone looks at a render: `python3 scripts/exercise-figure/pose-gates.py knee_plank snap_down` measures the coaching points (joint angles, contacts, alignment) on every frame and exits non-zero on a miss. Make a motion file with `node scripts/exercise-figure/encode-motion.mjs`, and a prop grid with
`node scripts/exercise-figure/encode-prop.mjs`.

### Lat Pulldown and Drop Landing

Both lat pulldown grips use a `cable_bar` (prop 7) and `lat_machine` (environment 10).
The machine dimensions are seat height, pad height, pulley height and the pad’s horizontal
distance forward of the pulley, in metres. The lower ring of the cable moves with the clamp.
Its upper ring stays on the pulley. The wide grip sits on the angled ends and the close
grip sits on the straight section.

To regenerate, set `TEMPLATE` to the extracted bench press dump directory from
`batch-encode.mjs` and `OUT` to a scratch directory. The adapted motions need Python with
NumPy. The landing generator only needs Python and Bun.

```sh
python3 scripts/exercise-figure/adapt-fbx.py "$TEMPLATE" scripts/exercise-figure/manifest-adapt.json "$OUT" adapt_lat_pulldown,adapt_close_grip_lat_pulldown
for clip in adapt_lat_pulldown adapt_close_grip_lat_pulldown; do
  bun scripts/exercise-figure/encode-motion.mjs "$OUT/$clip" assets/exercise-figure --split-hands
done
python3 scripts/exercise-figure/pose-gates.py drop_landing
python3 scripts/exercise-figure/build-lower-plyo-custom.py --only drop_landing --out "$OUT"
cp "$OUT"/assets/drop_landing.wfm* assets/exercise-figure/
bun test lib/__tests__/exerciseFigureTeaching.test.ts lib/__tests__/exerciseFigureClips.test.ts
```

The teaching tests sample the bundled motions, including the two-second hold after
stepping off the 30 cm box. The clip tests list intended aliases and check the motion
the athlete sees for each seeded exercise.

### Rower and Ski Erg

Both are scripted, not recorded: `build-machines.py` solves the motion from the technique
checklist in `machine-demos-spec.md`, and the moving parts follow the body.

The rower uses a
`rower_handle` (prop 9), a `rower_seat` (prop 10) and a `rower` (environment 12). The machine
dimensions are seat height, how far forward and how high the ball of the foot sits, and its distance
from the center line, in metres. The front end of the chain moves with the handle and the other
stays on the tower.

The ski erg uses a `ski_handle` (prop 11) in each hand and a `ski_erg` (environment 13). The machine
dimensions are pulley height, how far forward and how far from the center line each pulley sits, and
the platform's height, in metres. Each cord runs from its handle to its own pulley.

`lib/__tests__/exerciseFigureMachines.test.ts` checks the technique, grips and
clearances on the shipped file, for both athletes. `manifest-machines.json` records its sources.

```sh
python3 scripts/exercise-figure/build-machines.py --out "$OUT"
cp "$OUT"/assets/{rower,ski_erg}.wfm* assets/exercise-figure/
bun run test -- exerciseFigureMachines
```

## Historical gates for the signed-distance renderer

The gates need the approved frames and Blender, which are not in the repo. They live with the
character work in `.demo-work/character/runtime_fig/harness/` and draw with this repo's renderer
through Dawn in Node (the `webgpu` package), headless.

| Gate | Command | Passes when |
|---|---|---|
| Rig matches the approved script | `bun run test -- exerciseFigureRig` | every float within 1e-5 on 20 frames (4 per clip) |
| Motion file reproduces the recording | `bun run test -- exerciseFigureMotion` | joints within 1 mm, files under 3 KB |
| Every frame against the approved frame | `score_loop.py <clip> --packed <dir>` | see the numbers below |
| Hits sit on the approved field at any camera angle | `verify_hits.py <clip> <frame> 0 <angles>` | no missed rays; far-off hits only at clothing edges |
| No ray through the barbell is dropped | `bun barbell_check.ts <t> <angles>` | every ray that meets the barbell shows it, at ten camera angles |

Numbers on 2026-11-30, the whole runtime path (motion file, rig, shader) against the approved
frames at exercise-card width (330 px):

| Clip | Frames | Silhouette IoU mean / min | Stroke F1 mean / min | Fill IoU mean / min |
|---|---|---|---|---|
| Goblet | 74 | 0.977 / 0.976 | 0.954 / 0.936 | 0.997 / 0.991 |
| Lunge | 75 | 0.972 / 0.923 | 0.950 / 0.936 | 0.995 / 0.992 |
| RDL | 83 | 0.974 / 0.971 | 0.967 / 0.950 | 0.996 / 0.993 |
| Plank | 149 | 0.981 / 0.979 | 0.953 / 0.938 | 0.993 / 0.988 |
| Stretch | 122 | 0.980 / 0.976 | 0.949 / 0.928 | 0.991 / 0.983 |

The lunge's 0.923 is frame 8: a raised foot and the ground line enclose a gap, and the scorer
fills it in one image and not the other. The figure matches.

The ground line's ends are found by the player from the shapes near the floor. They land within
6 px (at 720) of the approved line's ends on every clip; the ends fade over 12 px.

## Not done yet

- Frame time on a physical iPhone. The gate: both Chalk-Cel passes within 4.0 ms of GPU time on the
  200 pt Execute stage, a 16.7 ms median frame interval with under 1% dropped (8.5 ms and 2% at
  120 Hz). The developer viewer reports per-pass timestamps on supported hardware, along
  with median frame time and dropped frames. Workout screens have no timing controls or readouts.
- Have a coach review the muscle assignments and check rear views before release.
- Repair the original box jump motion and verify foot contact before restoring it in place of the warm-up recording.
- A still frame for lists. One live canvas per list row is too many. (Reduce Motion holds one frame of the live figure.)
- Android: the config plugin raises `minSdkVersion` to 26. Not yet run on a device.
