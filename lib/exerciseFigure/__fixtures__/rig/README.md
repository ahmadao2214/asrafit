# Rig golden fixtures

Golden data for `packFrame()` (`lib/__tests__/exerciseFigureRig.test.ts`), 4 frames per clip.

- `<clip>/clip.json`: `ClipConsts` (camera from the dump's `clip.json`, `aspect` from its `res`, `frameCount = last - first + 1`).
- `<clip>/inputs.json`: `{ frames: { "<n>": FrameInputs } }` for goblet 0, 18, 37, 55; lunge 0, 18, 36, 54;
  rdl 1, 21, 42, 62; plank 0, 37, 74, 111; wgs 1, 31, 61, 92 (recording frame numbers).
- `<clip>/f_NNNN.f32`: that frame's packed block, 2440 little-endian float32 (layout in the runtime figure contract).

Source: `runtime_fig/data/<clip>/` from `dump_inputs.py`, which runs the approved build script
(`exp_3d/scripts/build_scene.py`, BUILD r5) in Blender; its `pack_frame()` wrote the blocks.
The inputs are copied unchanged, with the snake_case keys renamed (`foot_up_l` -> `footUpL`,
`head_R` -> `headR`, `prop_M` -> `propM`).
