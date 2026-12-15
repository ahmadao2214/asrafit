# Rig golden fixtures

Golden data for `packFrame()` (`lib/__tests__/exerciseFigureRig.test.ts`), 4 frames per clip.

- `<clip>/clip.json`: `ClipConsts` (camera from the dump's `clip.json`, `aspect` from its `res`, `frameCount = last - first + 1`).
- `<clip>/inputs.json`: `{ frames: { "<n>": FrameInputs } }` for goblet 0, 18, 37, 55; lunge 0, 18, 36, 54;
  rdl 1, 21, 42, 62; plank 0, 37, 74, 111; wgs 1, 31, 61, 92 (recording frame numbers).
- `<clip>/f_NNNN.f32`: that frame's packed block, 2440 little-endian float32 (layout in the runtime figure contract).
- `../rig-parity/<clip>_<pp>.f32`: the committed motion (`assets/exercise-figure/<clip>.wfm`) sampled at
  loop phase 0.<pp> (0, 0.33, 0.66) and packed the same way.

Inputs source: `runtime_fig/data/<clip>/` from `dump_inputs.py`, which runs the approved build script
(`exp_3d/scripts/build_scene.py`, BUILD r5) in Blender. The inputs are copied unchanged, with the
snake_case keys renamed (`foot_up_l` -> `footUpL`, `head_R` -> `headR`, `prop_M` -> `propM`).

Blocks source (2026-12-02, Chalk-Rub Pastel · The Wedge): the character-discovery prototype's
`packFrame` (`.demo-work/character-directions/src/lib/exerciseFigure/rig/packFrame.ts` on
`t3/character-discovery`) with the Wedge style (`directions12.mjs` `SPECIES.wedge`, sleeve 0.095,
sock 0.22) and `CHAIN_REACH` raised to 0.30, run from a temporary copy. They are independent of the
runtime rig they check. The recorded joints are unchanged (0 m drift; the rig test checks it).

Model overhaul (2026-12-02, after the live WebGPU review): the blocks in `rig/<clip>/f_NNNN.f32` and
`rig-parity/` were rewritten from the runtime `packFrame` itself, for the re-sculpted body (trimmed
glute seats and shoulder caps, fuller thighs and biceps, round knees, a smooth calf), the fixed-length
trainer shoe and the wider barbell plates. From here they pin the runtime rig against regressions;
they are no longer an independent check of the port. The recorded inputs are unchanged.

Toe crease (2026-12-02): the blocks in `rig/` and `rig-parity/` were rewritten from the runtime
`packFrame` again when the shoe gained a toe pad and a bend at the ball (40 body parts, the bend in
the w of each sole-plane row). The inputs are unchanged.

Cross-trainer (2026-12-14): the blocks in `rig/` and `rig-parity/` were rewritten from the runtime
`packFrame` when each shoe became the approved flagship cross-trainer (character discovery
`wedge_soccer_dark`, seed 1, `foot` 1.18, `footH` 0.82, `crossTrainer: true`): one `KIND.trainer`
part per foot in place of the two uppers, toe box, three sole pads and tongue, so 28 body parts
(was 40). Before writing, every float outside the shoe parts was checked equal to the previous
blocks: the header (toe bend in the sole rows, collars, head, prop), the trunk chain, the finger
cones and the 16 parts packed before the first shoe. The inputs are unchanged.
