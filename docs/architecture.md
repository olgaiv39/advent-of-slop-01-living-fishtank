# Architecture

The static TypeScript application uses Vite and Canvas 2D with a relative Pages base. The project includes all pond and resident art locally. Rendering is separate from the fixed-step simulation. No services are required at runtime.

- `world.ts` owns the 40 Hz simulation, individual seeded random streams, movement, spatial memory and food.
- `drawing.ts` processes pixels and builds rigs. `studio.ts` handles local artwork and editing tools.
- `scene.ts` renders cached time-of-day plates, parallax, shafts of light, ripples and depth layers. Lightweight mode lowers device scale, strip count and particle count. Hidden tabs freeze the simulation and canvas work.
- `lab.ts` runs small isolated study worlds. `storage.ts` validates versioned IndexedDB saves and portable records. `files.ts` creates downloads without sending data.
- `copy.ts` handles English and Polish application text. Stable IDs preserve fish and lab state across languages.

The personal aquarium supports 20 visitor fish and 12 resident agents. Original artwork is retained as a local 640 × 360 transparent PNG. The save stores names, geometry, preferences, memory, recent reward coordinates and a rolling 12-run lab history. Restoring advances at most eight simulation seconds. Fish have no mortality or offline maintenance requirement. Reset removes the saved fish, settings and experiment history. Installed browser storage and quota vary by device. Keep a portable JSON copy of drawings you want to move or retain.
