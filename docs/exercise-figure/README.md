# Runtime exercise figure

The exercise figure is drawn live on the GPU from a small motion file per exercise. No video,
rendered frames or 3D models ship. The renderer and the body ship once, in the app.

It follows the Repio app's approach (x.com/kostyaBash/status/2126234542465863797): a renderer in
the app, a 1–3 KB motion file per exercise, real 3D so the camera can turn. Repio's renderer is
hand-written Metal for iOS. Ours is WGSL on WebGPU (`react-native-webgpu`), so the same code runs
on iPhone (Metal), Android (Vulkan) and the web.

## Pipeline

```
assets/exercise-figure/<clip>.wfm        motion file, 0.6 to 1.8 KB
  └─ lib/exerciseFigure/motion           decodeMotion, sampleMotion(t) -> FrameInputs (55 joints, ...)
       └─ lib/exerciseFigure/rig         packFrame -> 2440 floats: the body's shapes for this frame
            └─ lib/exerciseFigure/renderer   createFigureRenderer: four WGSL passes -> pixels
```

- `lib/exerciseFigure/figurePlayer.ts` ties the first three together: `createFigurePlayer(bytes)`
  gives `packed(tSeconds, azimuthDeg)`. It also finds the ground line's span and turns the camera.
- `components/exercise-figure/ExerciseFigure.tsx` hosts any renderer on a WebGPU canvas. It pauses
  when the screen loses focus or the app goes to the background, and renders a plain view where
  WebGPU is missing (Expo Go, Jest).
- `app/dev/exercise-figure.tsx` is a development-only screen: all five clips, drag to turn, frame times.
- `components/exercise-figure/ExerciseDemoFigure.tsx` is the figure for a workout card. See below.

## In the workout (development switch)

The workout execution screen (`app/(athlete)/workout/execute/[id].tsx`) shows the figure in
place of the exercise icon when all of these hold; otherwise the card shows the icon as before:

- the development switch is on: **In workouts** on the dev screen (`figureSwitch.ts`). It is off
  after every reload and always off in a release build, so athletes see no change;
- the exercise has a motion (`lib/exerciseFigure/clips.ts` maps exercise slugs to motions);
- WebGPU is there and the GPU reports no error.

With Reduce Motion on, the figure holds one frame. Touches pass through it, so the swipe between
exercises still works. In development a frame-time readout sits under it.

Checked on an iOS simulator on 2026-11-30, in a real workout (goblet squat, reverse lunge and
plank with figures; hip thrust and a stretch without):

| Check | Result |
|---|---|
| Scrolling the card with the figure on screen | The figure kept drawing at the same rate (about 50 fps on a busy Mac) |
| Opening and closing the figure card 60 times | Memory grew 0.7 MB a cycle; with the switch off the same cycles grew 0.6 MB, so no leak shows above the development build's own growth |
| App to the background and back | The workout came back with the figure drawing |
| No WebGPU | Unit tests only: the card shows the icon |

A simulator draws with the Mac's GPU. Frame rate on a real device is still to measure.

## The character

The body is the approved signed-distance character: round cones and ellipsoids on the recorded
joints, a smooth union per body part, limb blends near each attachment, garments a few
millimetres proud of the skin, everything clipped at the floor. Every number comes from the
approved build script; the rig and the shader restyle nothing. Golden tests pin the rig to that
script (`lib/__tests__/exerciseFigureRig.test.ts`).

The shader's passes:

1. **march**: sphere-trace the body, each hand's fingers, the head and the prop per pixel; write
   object id, material id and depth.
2. **marks**: the contour, one pixel wide: object, material and depth changes.
3. **cover**: anti-aliased stroke coverage from the distance to the nearest mark.
4. **compose**: flat fills, strokes, the heavier outer contour, the ground line.

Only the figure's rectangle is drawn; the rest of the frame is cleared.

Props: the kettlebell is a small distance grid (below). The barbell needs no asset: the build
script defines it as three cylinders (shaft, sleeve, plate), and the shader evaluates the same
formula. Its centre line is fitted to the script's grid and reproduces it to 0.03 mm.

The motion file's camera carries the approved frame's shape (`aspect`: 1, or 2 for the plank),
so a host can size its canvas to match.

## Assets

| File | Size | What |
|---|---|---|
| `goblet.wfm`, `lunge.wfm`, `rdl.wfm`, `plank.wfm`, `wgs.wfm` | 1225, 1137, 1568, 570, 1847 B | Motion files. Format: `motion-format.md`. |
| `kettlebell.sdf.ts` | 40,920 B (55 KB as base64) | The kettlebell's distance grid, 7 mm voxels. Shipped once per prop. |

Make a motion file with `node scripts/exercise-figure/encode-motion.mjs`, and a prop grid with
`node scripts/exercise-figure/encode-prop.mjs`.

## Gates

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

- Frame time on a physical iPhone. On an M4 Mac the four passes take about 6 ms at 990 x 990 px.
  The simulator's GPU numbers say little about a phone.
- The approved line's hand-drawn wobble. The strokes here are even.
- A still frame for lists. One live canvas per list row is too many. (Reduce Motion holds one frame of the live figure.)
- Android: the config plugin raises `minSdkVersion` to 26. Not yet run on a device.
