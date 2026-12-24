# Behaviour Lab

Each experiment runs for 65 simulation seconds and can run at 1×, 2× or 4×. The default experiment seed is 4217. Replay resets to the same seed. The personal aquarium remains separate.

1. **Do fish remember?** Seven scheduled food drops share one location. Read trajectories and the reward heatmap as repeated discoveries accumulate.
2. **Change of habit.** The scheduled feeder moves at 29 seconds. Compare current and previous cell preferences.
3. **Follow the crowd.** Two groups share an initial seed, traits and schedule. Social cues are enabled for one group.
4. **Personality matters.** Three solitary individuals share initial location, seed and schedule while their traits differ.

First arrival is time from food placement to the first recorded visitor. Mean first arrival includes discovered drops only. A cell preference is a bounded group mean of individual reward scores. The table includes discovered drops and fish that found food so the latency has a denominator. The CSV lists individual discoveries with trial, run, seed, fish and coordinates. Manual feeder moves are shared across paired worlds. Replay restores the built-in schedule, so reproduce any manual actions separately. Lab results illustrate model behaviour.
