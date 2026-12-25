# Changelog

## v1.10.0 — 2026-12-25
- Shows how many files have been downloaded.

## v1.9.0 — 2026-12-14
- Radial rebuilt: fins around an open centre, locked together by horizontal rings. Every fin-ring crossing is a half-lap joint (the ring's slot opens outwards, the fin's slot towards the centre), labelled on both parts, with dog-bone or T-bone corners if chosen.
- New sliders: rings (1–12) and centre hole (auto keeps the fins clear of each other).
- Assembly steps: rings first, then each fin slides in towards the middle. Spread out pushes the fins outwards.

## v1.8.0 — 2026-12-14
- Tilt: change the slice direction by tilting the model.
- Flat base: sink the model below the bed to cut a flat bottom.
- Hollow (stacked): middle layers keep only a wall; dowels get a washer ring.
- Corner relief for CNC (dog-bone or T-bone) with a bit diameter, and a warning when the bit is wider than the slots.
- Slot labels: each slot is engraved with the number of the part that goes in it.
- Assembly steps: play or step through the build order in 3D.
- STL 3D: download the sliced model, assembled, as an STL.
- Fix: overlapping circles and slots now cut together correctly.

## v1.7.0 — 2026-12-14
- Randomize button: scrambles the construction (style, turn, material thickness, slice and fin counts, dowel holes, slot play) and keeps the model, height and sheet. Back goes to the settings before.

## v1.6.1 — 2026-12-14
- The preview no longer has the scanline stripes; the rest of the page keeps them.

## v1.6.0 — 2026-12-13
- The face sample is now an anatomically correct head and neck, cut from the MakeHuman base mesh (CC0) and closed at the neck (`web/head.js`, made by `tools/extract_head.js`).
- Tests: the head is checked to be a closed solid and to slice into layers and slices.

## v1.5.0 — 2026-12-13
- Bolder face sample: squarer skull with a flat top, heavier brow over deeper eye sockets, sharper cheekbones with hollow cheeks, a longer nose, a square chin and a clear jaw corner.

## v1.4.0 — 2026-12-13
- The face sample is now a planes-of-the-head study: 14 rows of 12 points in big flat planes, with a strong brow shelf over deep eye sockets, angular cheekbones, a wedge nose, an angular jaw, a wider skull and a thick neck set back.

## v1.3.0 — 2026-12-13
- The face sample is now a low-poly head with hand-placed points (22 rows of 16): a proper profile with forehead, brow, closed eyes, nose, lips and chin, a jaw, ears and a neck.

## v1.2.0 — 2026-12-13
- New face sample: a neutral head on a neck, built from a side profile (forehead, nose, lips, chin), a V-shaped jaw, a dome skull, closed eyes and ears.

## v1.1.0 — 2026-12-13
- New sample models: a face (the default), a torus knot and a wave wall.
- Interlocked is now the default construction.

## v1.0.0 — 2026-12-13
- First version: STL and OBJ in; stacked layers with dowel holes, interlocked (egg-crate) slices or radial fins out.
- Kerf compensation, slot play, engraved part numbers, sheet presets and sizes, packing onto sheets.
- SVG (one sheet or all) and DXF (one sheet) downloads, 1:1 in mm.
- Green-phosphor terminal look, same as the Spiral Ornament Maker and the Vase Mode Generator.
