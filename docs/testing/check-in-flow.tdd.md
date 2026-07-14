# Check-in Flow TDD Evidence

## Source Plan

Journeys were derived from the requested self check-in kiosk flow and the generated homepage reference image.

## User Journeys

- As a kiosk user, I want to start from a bright passport/ID welcome screen, so that I can quickly begin check-in.
- As a kiosk user, I want to scan a document and review identity data, so that I can confirm the system read the right person.
- As a kiosk user, I want to confirm check-in and see a completion code, so that I know the process is finished.
- As a kiosk user, I want language, help, and accessibility entry points, so that I can complete the flow with support.

## RED Evidence

Command:

```bash
npm test
```

Result:

```text
FAIL src/app/App.test.tsx
Error: Failed to resolve import "./App" from "src/app/App.test.tsx".
```

The failing test referenced the missing React app entry point before production implementation existed.

## GREEN Evidence

Command:

```bash
npm test
```

Result:

```text
Test Files  1 passed (1)
Tests       5 passed (5)
```

## Homepage Image #1 Alignment Update

Additional RED expectation was added for the homepage reference details:

- No English eyebrow above `自助報到`
- Passport includes `.passport-globe` and `.passport-chip`
- Progress flow includes three `.progress-arrow` separators

RED result:

```text
FAIL src/app/App.test.tsx
expected document not to contain element, found <p class="eyebrow">Smart Border Check-in</p>
```

GREEN result:

```text
Test Files  1 passed (1)
Tests       5 passed (5)
```

## Test Specification

| # | What is guaranteed | Test file or command | Test type | Result |
|---|--------------------|----------------------|-----------|--------|
| 1 | Welcome screen renders title, subtitle, scan panel, start button, utility buttons, and four progress steps | `src/app/App.test.tsx` | Component | PASS |
| 2 | User can move through scan, review, confirm, and complete states | `src/app/App.test.tsx` | Component interaction | PASS |
| 3 | Utility pages open from the welcome screen and return home | `src/app/App.test.tsx` | Component interaction | PASS |
| 4 | User can cancel or rescan during the check-in flow | `src/app/App.test.tsx` | Component interaction | PASS |
| 5 | Full browser journey completes from welcome to completion code | `e2e/check-in-flow.spec.ts` | E2E | PASS |

## Validation

```bash
npm run test:coverage
```

```text
All files: 97.53% statements, 92.18% branches, 93.1% functions, 97.53% lines
```

```bash
npm run build
```

```text
✓ built in 1.75s
```

```bash
npm run lint
```

```text
Found 0 warnings and 0 errors.
```

```bash
npm run e2e
```

```text
1 passed
```

## Browser QA

Playwright smoke screenshots were captured:

- `test-results/visual/welcome-390x844.png`
- `test-results/visual/complete-390x844.png`
- `test-results/visual/welcome-768x1024.png`
- `test-results/visual/welcome-image1-match-v2-390x844.png`

Result:

```text
consoleErrors=0
failedRequests=0
docHeight=844
viewportHeight=844
```

No visual baseline exists yet, so visual regression comparison is inconclusive. Manual screenshot inspection found no obvious text overlap, horizontal overflow, or vertical scroll at 390px width after the Image #1 alignment update.

## Exact Reference Image Homepage Update

The homepage was changed from a CSS recreation to the actual uploaded `image.png` asset copied to `public/home-reference.png`. The page now renders that image directly and overlays:

- A scanning light animation aligned with the scan beam in the reference image.
- Four transparent accessible hit areas: `開始報到`, `語言`, `協助`, `無障礙`.
- Screen-reader-only text for the title, subtitle, scan label, and four flow steps.

Additional RED expectation:

```text
Unable to find an accessible element with the role "img" and name "自助報到首頁畫面"
```

GREEN result:

```text
Test Files  1 passed (1)
Tests       5 passed (5)
```

Latest validation:

```text
npm run lint              PASS, 0 warnings and 0 errors
npm run build             PASS
npm run test:coverage     PASS, 93.03% statements, 90.9% branches, 89.65% functions
npm run e2e               PASS, 1 passed
```

Latest screenshots:

- `test-results/visual/home-reference-animated-390x844.png`
- `test-results/visual/home-reference-animated-474x844.png`

Browser QA result:

```text
imageSrc=/home-reference.png
docHeight=844
viewportHeight=844
consoleErrors=0
failedRequests=0
```

## Image Homepage Revert And Fixed UI Redesign

The image-based homepage was reverted. The homepage is again built from React/CSS components and no longer uses `public/home-reference.png` or transparent image hit areas.

New guarantees added to `src/app/App.test.tsx`:

- The welcome screen renders inside the shared `.kiosk-screen`.
- `.reference-home-screen`, `.reference-home-image`, and `.welcome-hotspot` do not exist.
- The homepage contains real UI elements for the passport, chip, scan beam, buttons, and flow labels.

RED result:

```text
expect(received).toBeInTheDocument()
received value must be an HTMLElement or an SVGElement
```

This confirmed the welcome page was bypassing the shared fixed kiosk shell.

GREEN result:

```text
Test Files  1 passed (1)
Tests       5 passed (5)
```

Latest validation:

```text
npm test              PASS, 5 tests
npm run lint          PASS, 0 warnings and 0 errors
npm run build         PASS
npm run test:coverage PASS, 93.01% statements, 90.62% branches, 89.65% functions
npm run e2e           PASS, 1 passed
```

Latest Browser QA:

```text
screenWidth=474
screenHeight=844
hasReferenceImage=false
hasScanBeam=true
docWidth=474
docHeight=844
consoleErrors=0
failedRequests=0
```

Latest screenshot:

- `test-results/visual/fixed-no-blue-home-v2-474x844.png`
