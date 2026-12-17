# E2E Test Suite Ready: Mecha OS

## 1. Test Runner & Execution Commands
- **Primary Acceptance & E2E Runner**: `node scripts/test-acceptance-suite.mjs`
- **Baseline Technical SEO Runner**: `npm run test:seo` (`node scripts/test-e2e-seo.mjs`)
- **Fiscal Truthfulness Vigilante**: `node scripts/vigilantes/claims-fiscales.mjs`
- **Execution Speed**: ~1.8s (sub-2-second deterministic execution using Node.js native ESM & JSDOM)
- **Suite Composition**: 34 tests across Tiers 1–4

### CLI Runner Flags
```bash
node scripts/test-acceptance-suite.mjs             # Run full suite (exits 1 on quality failure)
node scripts/test-acceptance-suite.mjs --tier=1    # Run Tier 1 only (Feature Coverage)
node scripts/test-acceptance-suite.mjs --tier=2    # Run Tier 2 only (Boundaries & Corners)
node scripts/test-acceptance-suite.mjs --tier=3    # Run Tier 3 only (Cross-Feature)
node scripts/test-acceptance-suite.mjs --tier=4    # Run Tier 4 only (Real-World Workloads)
node scripts/test-acceptance-suite.mjs --exit-zero # Informational progress mode (exits 0)
node scripts/test-acceptance-suite.mjs --json      # Clean machine-readable JSON output
node scripts/test-acceptance-suite.mjs --verbose   # Verbose assertion diagnostics
```

---

## 2. 4-Tier Test Coverage Summary

| Tier | Tier Name | Test Count | Passing | Failing | Pass Rate | Target Gate |
|:---|:---|:---:|:---:|:---:|:---:|:---:|
| **Tier 1** | Feature Coverage (R1, R2, R3, R4) | 15 | 6 | 9 | 40% | Acceptance Gate |
| **Tier 2** | Boundary & Corner Cases (Fuzzing, Floors) | 10 | 6 | 4 | 60% | Robustness Gate |
| **Tier 3** | Cross-Feature Interactions (Pairwise Flows) | 6 | 5 | 1 | 83% | Contract Gate |
| **Tier 4** | Real-World Workloads (User & Bot Journeys) | 3 | 1 | 2 | 33% | End-to-End Gate |
| **TOTAL** | **Comprehensive Acceptance Suite** | **34** | **18** | **16** | **53%** | **ACTIVE QUALITY GATE** |

*Note: Current baseline pass rate reflects active implementation in progress by Milestone Workers (M1, M2, M3).*

---

## 3. Requirement & Feature Checklist Matrix

| Feature | Description | Milestone | Tier 1 | Tier 2 | Tier 3 | Tier 4 | Current Status |
|:---|:---|:---:|:---:|:---:|:---:|:---:|:---:|
| **F1: 5-Token Palette** | Consolidate variables into 5 Swiss tokens (`#fbf9f5`, `#ffffff`, `#121110`, `#605a54`, `#e63900`) | M3 | `T1.1.1` [FAIL] | `T2.1.1` [FAIL] | `T3.4.1` [PASS] | `T4.1.1` [FAIL] | Awaiting M3 |
| **F2: Typography Floor** | Enforce font-size >= 13px (badges >= 11px uppercase with positive tracking) | M3 | `T1.1.2` [FAIL] | `T2.1.2` [PASS] | `T3.4.1` [PASS] | `T4.1.1` [FAIL] | Awaiting M3 |
| **F3: Touch Targets** | Ensure interactive controls (`.theme-toggle-btn`, `.mnav-toggle`, `.mnav-cerrar`, `#accesoModalX`, `#btnChispaAudio`) >= 44x44px | M3 | `T1.1.3` [FAIL] | `T2.1.3` [FAIL] | - | - | Awaiting M3 |
| **F4: Viewport Containment** | Ensure mobile 375px containment (0px horizontal overflow, `scrollWidth === clientWidth`) | M3 | `T1.1.4` [PASS] | `T2.1.4` [PASS] | - | `T4.1.1` [FAIL] | Viewport set, awaits content |
| **F5: FAQ 1:1 Parity** | 1:1 match of all 16 JSON-LD FAQ questions in visible DOM (`<section id="faq">`) | M2 | `T1.2.1` [FAIL] | `T2.2.1` [PASS] | `T3.1.1` [PASS] | `T4.3.1` [FAIL] | Awaiting M2 |
| **F6: Heading Hierarchy** | Single H1, strict H2/H3 hierarchy, 0 level skipping, eliminate 3 footer H4s | M2 | `T1.2.2` [FAIL] | `T2.2.2` [PASS] | - | `T4.3.1` [FAIL] | Awaiting M2 |
| **F7: Image Optimization** | Non-LCP images have `loading="lazy"`, explicit `width`/`height`, and descriptive `alt` | M2 | `T1.2.3` [FAIL] | `T2.2.3` [PASS] | - | `T4.3.1` [FAIL] | Awaiting M2 |
| **F8: OpenGraph Dimensions** | Declare `og:image:width="1200"`, `og:image:height="630"`, `og:image:type`, `og:image:alt`, `twitter:image:alt` | M2 | `T1.2.4` [FAIL] | - | `T3.5.1` [PASS] | - | Awaiting M2 |
| **F9: Baseline SEO Green** | `npm run test:seo` executes 20/20 green tests | M4 | `T1.2.5` [PASS] | - | `T3.6.1` [PASS] | `T4.3.1` [FAIL] | **VERIFIED GREEN (20/20)** |
| **F10: Fiscal Manifests** | Sanitize false claims ("remisión automática", "homologado", "QR Hacienda") in `llms.txt` & mirrors | M1 | `T1.3.1` [PASS] | `T2.3.1` [FAIL] | `T3.2.1` [PASS] | `T4.2.1` [PASS] | Core sanitized; regex fuzzing flagged variant |
| **F11: Vigilante CLI** | `claims-fiscales.mjs` executes with exit code 0 and covers `web/llms.txt` | M1 | `T1.3.2` [PASS] | - | `T3.6.1` [PASS] | `T4.2.1` [PASS] | **VERIFIED GREEN** |
| **F12: AI Crawlers** | Authorize `GPTBot`, `ClaudeBot`, `PerplexityBot`, `Google-Extended`, and `OAI-SearchBot` in `robots.txt` | M1 | `T1.3.3` [PASS] | `T2.3.2` [PASS] | `T3.2.1` [PASS] | `T4.2.1` [PASS] | **VERIFIED GREEN** |
| **F13: Hero Value Prop** | Hero communicates 5-second value proposition ("La única agenda que gestiona tiempos de tinte...") | M2 | `T1.4.1` [FAIL] | - | `T3.3.1` [FAIL] | `T4.1.1` [FAIL] | Awaiting M2 |
| **F14: 1-Click CTA Flow** | Dominant CTA directs unauthenticated users to `/acceso.html#signup` | M2 | `T1.4.2` [PASS] | `T2.4.1` [FAIL] | `T3.3.1` [FAIL] | `T4.1.1` [FAIL] | Anchor fragment check flagged `/acceso.html` |
| **F15: Transparent Pricing** | Transparent pricing (39 € / 59 € sin comisiones) stated above the fold | M2 | `T1.4.3` [FAIL] | - | `T3.3.1` [FAIL] | `T4.1.1` [FAIL] | Awaiting M2 |
| **F16: Acceptance Suite** | 34-test comprehensive opaque-box acceptance suite covering Tiers 1-4 | E2E | `T1.*` (15) | `T2.*` (10) | `T3.*` (6) | `T4.*` (3) | **FULLY OPERATIONAL** |

---

## 4. Test Suite Artifacts
- **Test Strategy & Architecture**: `/home/carketes/Dev/Hairy/TEST_INFRA.md`
- **Master Acceptance Test Runner**: `/home/carketes/Dev/Hairy/scripts/test-acceptance-suite.mjs`
- **Baseline SEO Suite**: `/home/carketes/Dev/Hairy/scripts/test-e2e-seo.mjs`
- **Fiscal Vigilante**: `/home/carketes/Dev/Hairy/scripts/vigilantes/claims-fiscales.mjs`
- **Readiness Publication**: `/home/carketes/Dev/Hairy/TEST_READY.md` (this document)
- **Handoff Report**: `/home/carketes/Dev/Hairy/.agents/teamwork/test_writer_e2e/handoff.md`
