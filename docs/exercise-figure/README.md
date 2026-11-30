# Runtime exercise figure

The exercise figure is drawn live on the GPU from a small motion file per exercise. No video,
rendered frames or 3D models ship. The renderer and the body ship once, in the app.

It follows the Repio app's approach (x.com/kostyaBash/status/2126234542465863797): a renderer in
the app, a 1–3 KB motion file per exercise, real 3D so the camera can turn. Repio's renderer is
hand-written Metal for iOS. Ours is WGSL on WebGPU (`react-native-webgpu`), so the same code runs
on iPhone (Metal), Android (Vulkan) and the web.

## Pipeline

```
assets/exercise-figure/<clip>.wfm        motion file, about 1.2 KB
  └─ lib/exerciseFigure/motion           decodeMotion, sampleMotion(t) -> FrameInputs (55 joints, ...)
       └─ lib/exerciseFigure/rig         packFrame -> 2440 floats: the body's shapes for this frame
            └─ lib/exerciseFigure/renderer   createFigureRenderer: four WGSL passes -> pixels
```

- `lib/exerciseFigure/figurePlayer.ts` ties the first three together: `createFigurePlayer(bytes)`
  gives `packed(tSeconds, azimuthDeg)`. It also finds the ground line's span and turns the camera.
- `components/exercise-figure/ExerciseFigure.tsx` hosts any renderer on a WebGPU canvas. It pauses
  when the screen loses focus or the app goes to the background, and renders a plain view where
  WebGPU is missing (Expo Go, Jest).
- `app/dev/exercise-figure.tsx` is a development-only screen: both clips, drag to turn, frame times.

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

## Assets

| File | Size | What |
|---|---|---|
| `goblet.wfm`, `lunge.wfm` | 1221 B, 1133 B | Motion files. Format: `motion-format.md`. |
| `kettlebell.sdf.ts` | 40,920 B (55 KB as base64) | The kettlebell's distance grid, 7 mm voxels. Shipped once per prop. |

Make a motion file with `node scripts/exercise-figure/encode-motion.mjs`, and a prop grid with
`node scripts/exercise-figure/encode-prop.mjs`.

## Gates

The gates need the approved frames and Blender, which are not in the repo. They live with the
character work in `.demo-work/character/runtime_fig/harness/` and draw with this repo's renderer
through Dawn in Node (the `webgpu` package), headless.

| Gate | Command | Passes when |
|---|---|---|
| Rig matches the approved script | `bun run test -- exerciseFigureRig` | every float within 1e-5 on 8 frames |
| Motion file reproduces the recording | `bun run test -- exerciseFigureMotion` | joints within 1 mm, files under 3 KB |
| Every frame against the approved frame | `score_loop.py <clip> --packed <dir>` | see the numbers below |
| Hits sit on the approved field at any camera angle | `verify_hits.py <clip> <frame> 0 <angles>` | no missed rays; turned angles no worse than the clip's own |

Numbers on 2026-11-30, the whole runtime path (motion file, rig, shader) against the approved
frames at exercise-card width (330 px):

| Clip | Frames | Silhouette IoU mean / min | Stroke F1 mean / min | Fill IoU mean / min |
|---|---|---|---|---|
| Goblet | 74 | 0.977 / 0.976 | 0.954 / 0.936 | 0.997 / 0.991 |
| Lunge | 75 | 0.972 / 0.923 | 0.950 / 0.936 | 0.995 / 0.992 |

The lunge's 0.923 is frame 8: a raised foot and the ground line enclose a gap, and the scorer
fills it in one image and not the other. The figure matches.

## Not done yet

- Frame time on a physical iPhone. On an M4 Mac the four passes take about 6 ms at 990 x 990 px.
  The simulator's GPU numbers say little about a phone.
- The approved line's hand-drawn wobble. The strokes here are even.
- Barbell grid, and the other three exercises (plank, Romanian deadlift, World's Greatest Stretch).
- A still frame for lists and for Reduce Motion. One live canvas per list row is too many.
- Android: the config plugin raises `minSdkVersion` to 26. Not yet run on a device.
