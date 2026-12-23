# Exercise figure motion format (.wfm)

Each exercise ships as one small motion file. The app decodes it once
(`decodeMotion`) and samples it every animation frame (`sampleMotion`). Each sample
gives the `FrameInputs` the rig consumes: 55 joints, both `foot_up` vectors, `head_R`
and `prop_M`.

- Decoder: `lib/exerciseFigure/motion/` (no Node APIs, no dependencies; `sampleMotion`
  allocates nothing once it has an `out`).
- Encoder: `node scripts/exercise-figure/encode-motion.mjs <data dir>/<clip> assets/exercise-figure`
  writes `<clip>.wfm` and `<clip>.wfm.ts` (the same bytes as base64).
- Import the bytes in the app through `assets/exercise-figure/index.ts` (`MOTION_BASE64`), then
  call `decodeMotion(base64ToBytes(...))`. A bare `./goblet.wfm` import resolves to the
  binary file in Metro and Jest, so the index requires the modules by their full `.wfm.ts` name.
- Experiment table: `bun scripts/exercise-figure/measure-motion.mjs <data dir>`. It
  measures the shipped format through the app's TypeScript decoder.

## Result

Measured on the first five clips on 2026-11-30. The shipped lunge has been encoded again since (1200 bytes).

| clip | frames | bytes | max joint error | RMS | planted feet | hands | prop |
|---|---|---|---|---|---|---|---|
| goblet | 74 | 1225 | 0.524 mm | 0.179 mm | 0.402 mm | 0.524 mm | 0.517 mm |
| lunge | 75 | 1137 | 0.397 mm | 0.103 mm | 0.397 mm | 0.300 mm | 0.243 mm |
| rdl | 83 | 1568 | 0.560 mm | 0.199 mm | 0.394 mm | 0.560 mm | 0.319 mm |
| plank | 149 | 570 | 0.366 mm | 0.181 mm | 0.040 mm | 0.366 mm | none |
| wgs | 122 | 1847 | 0.466 mm | 0.138 mm | 0.414 mm | 0.415 mm | none |

Both targets are met on all five clips: each file is under 3 KB and the max joint error is
under 1 mm (≤ 0.56 mm) over all 55 joints and every recorded frame. A test holds every
shipped file to 3,072 bytes. The largest is 3,051.

## How it works

The figure is a set of rigid parts, and the format stores motion per part, not per
joint position:

1. **Bones as world directions with fixed lengths.** Every joint except the root is
   `parent + length × direction(t)`. A direction is two numbers (a stereographic
   projection about one of 26 fixed poles; the encoder picks the pole nearest all of
   the bone's directions, so the projection never nears its singular point). Each bone
   stores its length once. A bone whose length changes over the clip by more than 0.5 mm
   cannot be stored this way, so its joint is stored as a position (three channels).
   This happens where a retargeted limb was stretched to reach the floor: the left
   forearm and hand in the stretch (2.9 mm), the calves and feet in the plank (0.6 mm).
   Without it the stretch's hand was 4 mm off.
2. **Closed loop.** The encoder fits each bone against the *decoded* parent position,
   not the recorded one. The direction then aims at where the joint really is, so
   errors do not add up from the pelvis to the fingertips. This is why the measured
   format (d) beats local rotations (c): in (c), a small pelvis or spine error swings
   everything above it.
3. **Rigid groups.** The 30 finger joints are rigid relative to the hand (0.001 mm
   residual in goblet and lunge). When both hands also keep a fixed distance (a two-handed
   grip: 0.12 mm residual in goblet, 0.001 mm in lunge), the right hand, both hands'
   fingers and the kettlebell form one rigid group on `hand_l`. The group is one
   rotation track plus constant offsets. The hands then cannot drift off the handle:
   the hand-in-prop-frame error ("grip") is 0.15 mm, against 1.09 mm for raw positions.
   The plank's clasped hands form one group too. In the RDL and the stretch the hands
   move apart by more than 0.5 mm, so each hand is its own group and the barbell has
   its own position and rotation tracks.
4. **Curves.** Every channel is a periodic uniform cubic B-spline over the loop, with
   the fewest control points that keep that channel inside its error budget. Control
   points are quantised to a power of two and stored as 0th, 1st or 2nd differences
   (whichever is smallest), Rice coded. A still channel costs one value. The fit is
   least squares with a few reweighting passes towards minimax.
5. **Loop.** Four recordings repeat frame 0 as their last frame (within 0.25 mm; lunge
   exactly, goblet within 0.06 mm). The encoder then loops over the other N − 1 frames
   (`Motion.loopFrames`), so playback does not stall for one frame at the wrap. The
   repeated frame is reproduced by frame 0. The RDL does not repeat its first frame and
   loops over all 83. `ClipConsts.frameCount` stays the recorded count. The loop period
   is `loopFrames / fps`.

Error budget: the encoder gets one number, the joint tolerance (shipped: 0.4 mm). A
bone direction gets `tol / length` radians. A rotation gets `tol / lever` radians, where
the lever is the farthest group member: 0.3 m for the grip and the prop, 0.15 m for the
head, 0.25 m for `foot_up`. Positions get `tol / √3` per axis. Quantisation takes at
most half of each channel's budget.

## Why this format

Five encodings were compared on goblet and lunge, each at its smallest file with a max joint
error under 1 mm.

| Encoding | goblet | lunge |
|---|---|---|
| Quantised positions, every frame | 8405 B | 9959 B |
| The same, with delta and Rice coding | 4381 B | 4792 B |
| Quantised positions, B-spline per coordinate | 2678 B | 3439 B |
| Root position and local bone rotations, B-spline | 2060 B | 1771 B |
| **World directions, closed loop (shipped)** | **989 B** | **945 B** |

The shipped format is also the best at keeping the hands on the handle: within 0.17 mm, against
about 1 mm for raw positions.

**Shipped budget: 0.4 mm.** The smallest files sit at 0.95–0.98 mm, with no margin for faster
exercises. At 0.4 mm the measured max is 0.40–0.52 mm for 190–230 extra bytes per clip. One
physical pixel at 3x on a 330 pt card is about 2.3 mm.

## Byte layout (versions 2 and 3)

The decoder reads both. Version 3 adds a second prop and a fixed object, such as a bench or a
rower, and allows the newer prop kinds. Version 2 files use prop kinds 0 to 2 only.

Little-endian header, then an MSB-first bit stream to the end of the file.

| offset | size | field |
|---|---|---|
| 0 | 3 | magic `WFM` |
| 3 | 1 | version (2 or 3) |
| 4 | 1 | fps |
| 5 | 2 | frameCount (recorded frames) |
| 7 | 2 | loopFrames (frames in one loop; frameCount or frameCount − 1) |
| 9 | 1 | prop kind: 0 none, 1 kettlebell, 2 barbell. The rest are in `PROP_KINDS` in `decode.ts` |
| 10 | 1 | skeleton id (1 = the 55 joints in `skeleton.ts`) |
| 11 | 52 | camera, 13 × float32: right xyz, dir xyz, up xyz, uc, zc, ortho, aspect (frame width / height: 1 for most clips, 2 for most floor work) |
| 63 | 1 | clip name length L |
| 64 | L | clip name, ASCII |
| 64 + L | … | version 2: bit stream |

In version 3 these come between the clip name and the bit stream:

| size | field |
|---|---|
| 1 | second prop kind (0 none) |
| 1 | fixed object kind (0 none), from `ENV_KINDS` in `decode.ts` |
| 64 | only with a fixed object: its matrix, 3 rows × 4 float32, then its 4 sizes as float32 |

Bit stream, in order:

1. `groups` (3 bits), then for each group: anchor joint index (6 bits, in
   `JOINT_ORDER`) and a **rotation track**.
2. For each of the 55 joints in `JOINT_ORDER` (topological: every joint after its
   parent): mode (2 bits), then
   - `0 POS`: 3 **channels** (x, y, z in metres). Used for the root, and for a joint
     whose bone changes length.
   - `1 DIR`: length (EG8 unsigned, × 2⁻¹⁴ m), then a **direction track**. The joint is
     `parent + length × direction`.
   - `2 RIGID`: group (3 bits), offset (3 × EG8 signed, × 2⁻¹⁴ m, in the group's frame;
     added to the parent's offset when the parent rides the same group). The joint is
     `anchor + G(t) × offset`.
3. `head_R`: a rotation track.
4. `foot_up_l`, `foot_up_r`: a direction track each.
5. If the prop kind is not 0: 1 bit.
   - `0`: rigid in a group: group (3 bits), rotation (quaternion), origin offset (3 × EG8
     signed × 2⁻¹⁴ m). `prop_M = [G(t) × R | anchor + G(t) × offset]`.
   - `1`: its own track: 3 channels (origin), then a rotation track.
6. Version 3, if the second prop kind is not 0: the same as step 5 for the second prop.

Building blocks:

- **Quaternion**: smallest three. Index of the largest component (2 bits), then the other
  three as 16 bits each, mapping [−1/√2, 1/√2]. The largest is rebuilt positive.
- **Rotation track**: a quaternion `R0`, then 3 channels holding a rotation vector `v(t)`
  (axis × angle). `R(t) = R0 × exp(v(t))`.
- **Direction track**: pole (5 bits: index `9(i+1) + 3(j+1) + (k+1)` of the unit vector
  along `(i, j, k) ∈ {−1, 0, 1}³`, never 13), then 2 channels (a, b). With `r` the pole,
  `e1 = normalize(A × r)` (A = x if |r.z| > 0.9, else z) and `e2 = r × e1`:
  `u = ((1 − s) r + 2a e1 + 2b e2) / (1 + s)`, where `s = a² + b²`.
- **Channel**: `M − 1` (8 bits, M ≤ loopFrames), `exp + 8` (5 bits; control points are
  integers × 2^−exp). If M = 1: one signed Exp-Golomb integer (a constant). Otherwise:
  difference order d (2 bits, 0–2), d signed Exp-Golomb heads (the first value of each
  lower-order difference), Rice parameter k (4 bits), then the M − d order-d differences,
  zigzag and Rice(k).
- The curve is a periodic uniform cubic B-spline. At loop position `s` frames
  (0 ≤ s < loopFrames), `u = s × M / loopFrames`, `i = ⌊u⌋`, `f = u − i`, and the value is
  `Σₖ Bₖ(f) × c[(i − 1 + k) mod M]` with the uniform cubic B-spline weights `B₀..B₃`.
- EG8 is Exp-Golomb of order 8 (`⌊v / 256⌋` as order 0, then 8 low bits). Signed values are
  zigzagged first (`0, −1, 1, −2, …` → `0, 1, 2, 3, …`).

`sampleMotion(motion, t)` computes `s = (t × fps) mod loopFrames`, evaluates every
channel, the group rotations, then the joints in order. At `t = n / fps` it reproduces
recorded frame `n`. Between frames the curves interpolate.

Errors: a file that is not a motion file throws `wfm: not a motion file (bad magic)`. One
that ends early throws `wfm: file is truncated`. Other versions, skeletons and corrupt
fields throw a `wfm:` error that names the problem.
