# Validation

`pnpm test` checks alpha bounds, paper removal and flood fill, landmarks, stable deformation, spatial constraints, fixed-step learning, memory decay, feeder relocation, seeded replay, social differences, versioned saves, fish portability and bilingual catalog consistency.

Run the repeatable Chromium suite against a dev server or the served production build. Playwright remains a QA tool outside the deployment dependencies.

```sh
npm install --prefix /tmp/pond-browser --no-save playwright@1.58.2
/tmp/pond-browser/node_modules/.bin/playwright install chromium
QA_URL=http://localhost:5173/ \
PLAYWRIGHT_MODULE=/tmp/pond-browser/node_modules/playwright/index.mjs \
node scripts/browser-check.mjs
```

Use `CHROME_BIN` to select an installed Chromium binary and `QA_OUT` to change the capture directory. The script checks desktop, tablet and phone layouts, mouse and emulated touch drawing, exports, the lab, language switching, reload and sharing. It records a short WebM from the moving pond canvas and measures rendered frame throughput with 20 active fish. The browser test is an emulation of viewport and touch input. Keep screenshots and recordings out of the production branch.

Scientific constraints and sources are documented in [Behaviour](behaviour.md) and [Sources](sources.md).
