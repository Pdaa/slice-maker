# Slice Maker

Turn a 3D model into flat parts for a laser cutter or CNC router, then put them back together as a stack or a slotted frame.

**Open the app:** https://pdaa.github.io/slice-maker/

## How to use it

1. **Model**: open or drop an STL or OBJ file, or pick a sample.
2. **Placement**: choose which side is up, turn or tilt the model, set the finished height, and sink it below the bed for a flat base.
3. **Construction**:
   - *Stacked*: flat layers glued on top of each other, with optional dowel holes to line them up. *Hollow wall* keeps only a rim in the middle layers.
   - *Interlocked*: two sets of slices that slot together like an egg crate.
   - *Radial*: fins around the centre, locked by horizontal rings. Put the rings in place, then slide each fin in towards the middle.
   - For a CNC router, choose *dog-bone* or *T-bone* corners and your bit size.
4. **Sheet**: pick the sheet size and material thickness, set your laser's kerf, and turn part numbers on or off.
5. **Assemble**: press *Play* or drag the slider to see the parts go together one by one. Each slot is labelled with the part that fits in it.
6. **Download** SVG or DXF at 1:1 in mm. Cut lines are red and part numbers are blue (engrave them or use them as a guide). *STL 3D* saves the sliced model in 3D.

**Randomize** scrambles the construction settings (style, turn, thickness, slice counts, dowels) for a quick new look; **Back** undoes it.

**Copy link** saves your settings as a link, but not the model file.
