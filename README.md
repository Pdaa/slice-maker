# Slice Maker

Turn a 3D model into flat parts for a laser cutter or CNC router, then stack or slot them back together, right in the browser. A free stand-in for Autodesk 123D Make (and Slicer for Fusion 360). Same look as the [Spiral Ornament Maker](https://pdaa.github.io/spiral-ornament-maker/) and the [Vase Mode Generator](https://pdaa.github.io/vase-mode-generator/).

## Use it

**Online:** https://pdaa.github.io/slice-maker/ (published by GitHub Pages on every push to `main`).

**Locally:** `npm run serve`, then http://localhost:8000 (it has to run through a web server because the page uses JavaScript modules).

1. **Model**: open or drop an STL or OBJ, or pick a sample (face, knot, wave wall). The model should be a closed solid.
2. **Placement**: which axis is up in the file (STL is usually Z), a turn around the up axis, and the finished height in mm.
3. **Construction**
   - **Stacked**: horizontal layers, one material thickness each, glued in a stack. Optional dowel holes go through every layer at the two spots that are furthest inside all of them, so the layers line up.
   - **Interlocked**: two sets of vertical slices (front-back and left-right) that slot together like an egg crate. Each crossing gets a half-height slot of material thickness plus slot play.
   - **Radial**: vertical fins around the centre line. Each fin keeps the centre only in its own height band, so they slot in one after another from R1 upwards.
4. **Sheet**: sheet presets or any size, the laser's kerf (outlines are grown by half the kerf so parts come out at size), and engraved part numbers.
5. **Download**: SVG of all sheets, or SVG or DXF of one sheet. Files are 1:1 in mm. Cut lines are red; part numbers are blue text (engrave or mark).

The settings are in the URL, so **Copy link** shares them (but not an opened file).

## How it works

The model is scaled and placed on the plate (Z up). Each slice is the cross-section of the triangle mesh with a plane: triangle edges that cross the plane give line segments, which are joined into closed outlines. [Clipper](http://www.angusj.com/delphi/clipper.php) turns the outlines into clean polygons with holes, cuts the slots and dowel holes, and grows the outlines by the kerf. Slot heights come from where a vertical line through each crossing is inside the solid. Every separate piece is packed onto the sheets in rows, turned 90° when that fits better.

## Repository

| Path | What |
|---|---|
| `web/index.html` | The app: UI, 3D preview (three.js), sheet preview, downloads |
| `web/slice.js` | Geometry: placement, slicing, slots, dowels, kerf, layout, SVG and DXF. Pure functions, shared by the app and the tests |
| `web/head.js` | The face sample: head and neck from the [MakeHuman](https://github.com/makehumancommunity/makehuman) base mesh (CC0 1.0), cut at the neck and closed |
| `tools/extract_head.js` | Makes `web/head.js` from MakeHuman's `base.obj`: `node tools/extract_head.js 5.75 web/head.js` |
| `web/clipper.js` | Clipper 6.4.2 by Angus Johnson (Boost licence), polygon operations |
| `web/vendor/` | three.js r170 (MIT licence) with OrbitControls, STLLoader and OBJLoader, so the app has no outside dependencies |
| `tests/test_slices.js` | Checks on boxes, spheres and a torus: layer counts and areas, rings, slots, dowels, kerf, layout and file output (`npm test`) |

## Versions

See `CHANGELOG.md`. The version number lives in `package.json`, in `APP_VERSION` in `web/index.html` and in the `?v=` of its scripts (the tests check that all agree). Bump them, add a CHANGELOG entry, push, and add a release on GitHub with the tag `vX.Y.Z`.
