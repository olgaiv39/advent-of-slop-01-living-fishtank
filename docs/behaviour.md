# Behaviour

Positions, speed and distance use simulation units in a 1600 × 1000 plane. Depth and occlusion are visual cues in a split-level illustration. The target direction combines a goal vector, separation in nearby spatial buckets, selective alignment and cohesion, root and stone repulsion, boundary forces and avoidance of fresh disturbances. Angular error is wrapped to ±π and multiplied by 2.7. Turning speed is limited by curiosity. Speed eases toward the selected pace at 1.65 per second. Activity and geometry change the pace and tail frequency. Local projection out of obstacle circles protects against accidental intersection.

Goals change at individual intervals. Food detection depends on distance, appetite and curiosity. Compatible agents can use nearby fish as cues. Shelter and preferred depth affect wandering. The illustrative brown bullhead spends more time near shelter in strong daylight and moves more at dusk. Personality presets and small seeded trait changes are fictional modelling choices. Drawing aspect ratio has a small effect on cruising speed.

Each fish has two 8 × 4 reward grids for lighter and darker hours. The reward at a visited cell updates as `m ← m + η(1 − m)` on food consumption, with individual learning rate η. Decay multiplies each entry by `exp(−ln(2) × Δt/92)`. Other-hour memory contributes at a weight of 0.29. The agent may return to its strongest known cell, with preference, appetite and curiosity determining how much it explores. Food relocation allows old memory to decay as the new cell gains reward.

These rules produce illustrative behaviour. They have no biological calibration and do not estimate the psychology, feeding needs or performance of real animals.
