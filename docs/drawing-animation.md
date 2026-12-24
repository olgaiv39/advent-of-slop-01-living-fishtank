# Drawing and animation

The studio keeps the original transparent 640 × 360 drawing. Imported PNG, JPEG or WebP images are scaled into the studio. The paper option removes near-white pixels connected to the outside edge, preserving disconnected highlights. Undo and redo retain bounded pixel snapshots.

Head and tail establish an axis. The centre landmark places the lateral wave relative to the body. The rig rotates the drawing to align that axis, measures its alpha bounds and copies the cropped result. A nearly coincident set of landmarks falls back to a horizontal axis. Tall drawings keep their aspect ratio within the display envelope.

Overlapping affine strips follow the same continuous displacement on adjacent boundaries. For a normalized body coordinate `u`, the envelope is `max(0,(u−0.12)/0.88)^1.75`. The tail displacement combines a travelling sine wave with a bounded turn bias. The head stays anchored, the tail amplitude rises toward the rear, and the travel speed sets phase velocity. The renderer foreshortens and mirrors around heading as the fish turns. This works with open outlines, blobs and invented animals. Strongly asymmetric drawings show an illustrative flip at a turn, since one image supplies both sides.
