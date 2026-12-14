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
            └─ lib/exerciseFigure/renderer   createFigureRenderer: six WGSL passes -> pixels
                 (colours: lib/exerciseFigure/palette.ts, from the athlete's sport and scheme)
```

- `lib/exerciseFigure/figurePlayer.ts` ties the first three together: `createFigurePlayer(bytes)`
  gives `packed(tSeconds, azimuthDeg)`. It also finds the ground line's span and turns the camera.
- `components/exercise-figure/ExerciseFigure.tsx` hosts any renderer on a WebGPU canvas. It pauses
  when the screen loses focus or the app goes to the background, and renders a plain view where
  WebGPU is missing (Expo Go, Jest).
- `app/dev/exercise-figure.tsx` is a development-only screen: all five clips, drag to turn, frame times.
- `components/exercise-figure/ExerciseDemoFigure.tsx` is the figure for a workout card. See below.

## In the workout

Execute (`app/(athlete)/workout/execute/[id].tsx`, under the lift's name) and Exercise detail
(the **Form demo** card) show the figure, in release and development builds, when all of these
hold (`useLiveDemo` in `figureSwitch.ts`):

- the figure switch is on. It is on by default. A development build lets a developer turn it
  off with **In workouts** on the dev screen until the next reload; a release build has no off
  switch;
- the exercise has a motion (`lib/exerciseFigure/clips.ts` maps exercise slugs to motions);
- WebGPU is there and the GPU reports no error.

Otherwise Execute shows no stage and Exercise detail no card, so the screen reads as it does
without the demo: an unknown exercise, Expo Go, a browser without WebGPU, or a GPU error never
leave an empty frame or a "cannot draw" message. Developer controls (the GPU timing switch on
Execute's stage and the frame-time readout) exist only in development builds.

With Reduce Motion on, the figure holds one frame. Touches pass through it, so the swipe between
exercises still works. In development, with GPU timing on, a frame-time readout sits under it.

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

**Chalk-Rub Pastel · The Wedge** (locked by Azhar 2026-12-02; spec:
`docs/exercise-figure/chalk-rub-pastel-handoff.md` on `t3/character-discovery`).

The body is the signed-distance character: round cones and ellipsoids on the recorded joints, a
smooth union per body part, limb blends near each attachment, garments a few millimetres proud
of the skin, everything clipped at the floor. The rig reshapes the r5 body into the Wedge
(`WEDGE_RIG` in `rig/constants.ts`): pinches at shoulder, elbow, hip and knee, reverse-flared
forearms and calves, a narrow pelvis, larger hands and lower, longer shoes, and a tapered shield
head with no hair and no face. Short sleeves and low socks are drawn on it. **The recorded joints
never move** (0 m drift; the rig test checks the packed joint rows).

Golden tests pin the rig to the character-discovery prototype's Wedge packer, run independently
(`lib/__tests__/exerciseFigureRig.test.ts`, `exerciseFigureParity.test.ts`; provenance in
`lib/exerciseFigure/__fixtures__/rig/README.md`).

The shader's passes:

1. **march**: sphere-trace the body, each hand's fingers, the head and the prop per pixel; write
   object id, material id, depth, and the surface's exact light (dot of the SDF normal and the
   light, from a 4-tap tetrahedron gradient at the hit).
2. **marks**: the contour, one pixel wide: object, material and depth changes.
3. **cover**: anti-aliased inner-stroke coverage from the distance to the nearest mark.
4. **dist_h**, 5. **dist_v**: distance to the silhouette, as two bounded 1D scans (exact out to the
   rim's reach; `r16float`, 4096 meaning nothing near).
6. **compose**: the fills rubbed into the board as chalk (Chalkboard) or washed on as dry-erase
   ink (Whiteboard), one flat shadow step, the Whiteboard's peel shadow, the powdery rim
   (4.8 px at 720), the wobbling hand-drawn inner line (1.85 px), the ground line. Always opaque.

Colour comes from `deriveFigurePalette(sport, scheme, kit?)` as a uniform: a sport, scheme or
earned-kit change rewrites 192 bytes, never a shader or a pipeline. A jersey that would read too
close to the skin on the Chalkboard (10 warm and tan sports) is lifted to its sport's own hue.
White shoes and socks get charcoal seams on the Chalkboard. Hosts sit the canvas on the scheme's
instrument background, the colour the figure clears to.

Reduce Motion holds each clip's clearest teaching pose (`FIGURE_KEY_PHASE` in `clips.ts`).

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

- Frame time on a physical iPhone. The gate: all six passes within 4.0 ms of GPU time on the
  200 pt Execute stage, a 16.7 ms median frame interval with under 1% dropped (8.5 ms and 2% at
  120 Hz). Development builds measure it: **GPU timing** on the dev screen turns on per-pass
  timestamps (where the GPU has them) and adds a median and dropped-frame readout, here and on
  Execute.
- The Gates table above was measured on the r5 look (2026-11-30). The Wedge's reference frames
  are still to re-capture and approve; until then the offline references are
  `.demo-work/character-directions/r18-viewer` and `r19-viewer` on `t3/character-discovery`.
- A still frame for lists. One live canvas per list row is too many. (Reduce Motion holds one frame of the live figure.)
- Android: the config plugin raises `minSdkVersion` to 26. Not yet run on a device.
