# Beneath the Palace: After Hours

**Draw a fish. Give it a life.** An illustrated night pond inspired by Warsaw’s Royal Łazienki. Draw or import a fish, watch the tail bend in the preview, and release it among carp, gobies and a brown bullhead. Feed the pond to see individual fish develop preferences for familiar places.

[Open the aquarium](https://olgaiv39.github.io/advent-of-slop-01-living-fishtank/) · [Companion ecosystem](https://olgaiv39.github.io/advent-of-slop-22-pocket-ecosystem/) · [Advent of AI Slop, Day 1](https://advent-of-slop.quesma.com/day/1/)

![Beneath the Palace: After Hours at blue hour](public/preview.png)

- **Drawing studio** with mouse, stylus, touch and keyboard input, four editable outlines, local imports, fill, undo and adjustable swim landmarks.
- **Living pond** with individual fish profiles, a follow camera, five times of day and distraction-free viewing.
- **Behaviour Lab** with four repeatable experiments on feeding, relocation, social cues and individual differences.
- **Personal aquarium** saved in this browser. Export a 2400 × 1500 postcard, fish portrait, transparent drawing, portable fish JSON or lab CSV.
- **English and Polish** via the language switch or `?lang=en` and `?lang=pl`.

Start with **Draw your fish**. Draw head-left or set the landmarks yourself, then release the preview. Use **Feed** and tap the water, or Tab to the feeding target and press Enter. In the studio, the arrow keys move the drawing cursor, Space places a mark, and Shift + arrows draw a line. Follow residents from their guide and custom fish from **Your fish**.

## Local development

```sh
pnpm install --frozen-lockfile
pnpm test
pnpm build
pnpm dev
```

[Architecture](docs/architecture.md) · [Behaviour](docs/behaviour.md) · [Drawing and animation](docs/drawing-animation.md) · [Experiments](docs/experiments.md) · [Sources](docs/sources.md) · [Validation](docs/validation.md)

## Credits

Day 1 of Quesma’s Advent of AI Slop, **Living fishtank**. Built with GPT-6 in Codex and OpenAI ImageGen for the winter illustration, using the original Day 22 artwork as a reference. A session-wide token total was unavailable. The [sources](docs/sources.md) distinguish survey records, original artwork and illustrative simulation.

## Docker

Run `docker compose up --build` to serve the production build locally. See the [Docker guide](docs/docker.md) for the port, development and validation commands.
