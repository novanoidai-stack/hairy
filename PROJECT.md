# Project: Mecha OS — Rediseño Minimalista, SEO Técnico y Blindaje AEO

## Architecture
- **Web Frontend**: Static HTML/CSS/Vanilla JS architecture in `web/index.html`.
- **Design System Tokens**: 5-token Swiss minimalist palette (`--bg`, `--surface`, `--ink`, `--ink-muted`, `--accent`) harmonized with client portal tokens (`#f6f1ea` in `lib/portalTokens.ts` and `web/salones.html`).
- **Structured Data / Schema.org**: JSON-LD microdata (`SoftwareApplication`, `Organization`, `HairSalon`, `FAQPage`) rendered in `<head>` and strictly paired 1:1 with visible DOM elements (`<section id="faq">`).
- **AEO & LLM Discovery**: Machine-readable context files (`web/llms.txt`, `web/llms-full.txt` and root mirrors) and crawler access policy in `web/robots.txt`.
- **Fiscal Truthfulness Vigilante**: `scripts/vigilantes/claims-fiscales.mjs` verifying compliance with Ley Antifraude 11/2021, RD 1007/2023 (modalidad local, encadenamiento SHA-256), and RDL 15/2025.
- **E2E Testing Suite**: `scripts/test-e2e-seo.mjs` and supplemental test harnesses executing automated verification across Tiers 1–4.

## Feature Inventory
Every feature from the Survey phase appears here with its assigned milestone. No feature is left unassigned.
| # | Feature | Description | Milestone | Source |
|---|---------|-------------|-----------|--------|
| 1 | 5-Token Semantic Palette | Consolidate 19 variables & 73 hex colors into 5 core tokens (`#fbf9f5`, `#ffffff`, `#121110`, `#605a54`, `#e63900`). Eradicate multi-stop gradients & glowing shadows. Harmonize theme-color with `#fbf9f5`. | M3 | Survey Explorer 1 / R1 |
| 2 | Typography Floor (>=13px) | Eliminate 122 occurrences of font-size < 13px across all body, paragraph, and heading text. Allow badges >= 11px uppercase with positive tracking. | M3 | Survey Explorer 1 / R1 |
| 3 | Touch Targets (>=44px) | Ensure all mobile interactive controls (`.theme-toggle-btn`, `.mnav-toggle`, `.mnav-cerrar`, `#accesoModalX`, `#btnChispaAudio`, footer links) are >= 44x44px on 375px viewport. | M3 | Survey Explorer 1 / R1 |
| 4 | Mobile Viewport Containment | Maintain `scrollWidth === clientWidth === 375px` (0px overflow) across the entire document height. | M3 | Survey Explorer 1 / R1 |
| 5 | FAQPage DOM 1:1 Parity | Render all 16 JSON-LD FAQ questions and answers in a visible `<section id="faq">` with accessible `<details>` accordion in `web/index.html`. | M2 | Survey Explorer 2 / R2 |
| 6 | Semantic Heading Hierarchy | Enforce single H1, followed strictly by H2 and H3 without level skipping. Normalize footer columns and dialog headings. | M2 | Survey Explorer 2 / R2 |
| 7 | Image Dimensions & Lazy Loading | Add explicit `loading="lazy"` to below-fold images (`line 2521`), add descriptive `alt` text to Chispa images, protect CLS with `width`/`height`. | M2 | Survey Explorer 2 / R2 |
| 8 | OpenGraph & Twitter Card Dimensions | Declare `og:image:width="1200"`, `og:image:height="630"`, `og:image:type`, `og:image:alt`, `twitter:image:alt`. | M2 | Survey Explorer 2 / R2 |
| 9 | SEO E2E Suite Green (20/20) | Ensure `npm run test:seo` passes 20/20 green tests throughout and after all changes. | M4 | Survey Explorer 2 / R2 |
| 10 | Fiscal Claims Sanitization in LLM Manifests | Eradicate claims of "remisión automática a la AEAT", "código QR de verificación de Hacienda", and "homologado por la AEAT" in `web/llms.txt`, `web/llms-full.txt`, `llms.txt`, and `llms-full.txt`. Align with RD 1007/2023 local tamper-evident SHA-256 log and RDL 15/2025. | M1 | Survey Explorer 3 / R3 |
| 11 | Vigilante Blind Spot Remediation & CLI Runner | Add `web/llms.txt` and `web/llms-full.txt` to `SUPERFICIES_VIVAS` in `scripts/vigilantes/claims-fiscales.mjs` and add direct CLI execution block (`node scripts/vigilantes/claims-fiscales.mjs`). | M1 | Survey Explorer 3 / R3 |
| 12 | AI Crawlers Configuration in Robots.txt | Authorize `GPTBot`, `ClaudeBot`, `PerplexityBot`, `Google-Extended`, and `OAI-SearchBot` in `web/robots.txt`. | M1 | Survey Explorer 3 / R3 |
| 13 | Hero 5-Second Narrative & Value Prop | Update Hero H1 and subhead to: "La única agenda que gestiona tiempos de tinte y reserva por WhatsApp sin que tu clienta instale nada". | M2 | Survey Explorer 3 / R4 |
| 14 | 1-Click CTA & Conversion Clarity | Unify Hero actions into a single dominant CTA to `/acceso.html#signup` without competing pathways. | M2 | Survey Explorer 3 / R4 |
| 15 | Transparent Pricing Above the Fold | State transparent pricing (39 € / 59 € sin comisiones de intermediación) directly in above-the-fold Hero microcopy. | M2 | Survey Explorer 3 / R4 |
| 16 | Comprehensive E2E Verification Suite | Build and execute independent opaque-box test runner validating all criteria across Tiers 1-4, followed by adversarial Tier 5 validation. | E2E-Track / M4 | Survey All / AC |

## Milestones
| # | Name | Scope | Dependencies | Status |
|---|------|-------|-------------|--------|
| M1 | AEO Hardening, Fiscal Claims & Crawler Policy | Features 10, 11, 12 (`web/llms.txt`, `web/llms-full.txt`, root mirrors, `scripts/vigilantes/claims-fiscales.mjs`, `web/robots.txt`) | none | DONE |
| M2 | Technical SEO, Schema.org DOM & Narrative Clarity | Features 5, 6, 7, 8, 13, 14, 15 (`web/index.html` content, Hero narrative, 1-click CTA, transparent pricing, `<section id="faq">`, headings, images, OpenGraph) | none | DONE |
| M3 | Visual Detoxification & Swiss Editorial Design System | Features 1, 2, 3, 4 (`web/index.html` styles, 5-token palette, typography >= 13px, touch targets >= 44px, 375px overflow) | M2 | DONE |
| M4 | Final Acceptance & Adversarial Hardening | Features 9, 16 (Full verification against all acceptance criteria, 20/20 SEO tests, vigilante passing, Playwright mobile audit, Tier 5 adversarial checks) | M1, M2, M3 | IN_PROGRESS |

## Interface Contracts
### M1 (Fiscal & AEO) ↔ M2 (Content & FAQ)
- The 16 FAQ items rendered in `web/index.html` (M2) must use the exact vetted answers from `web/index.html` JSON-LD which already conform to the fiscal rules verified in M1 (specifically Q12 explicitly disclaims automated AEAT transmission).
- Neither M1 nor M2 shall introduce forbidden expressions into any live surface.

### M2 (Content & FAQ) ↔ M3 (Visual Styling)
- M2 introduces the structural `<section id="faq">` and normalizes heading tags (`H1`, `H2`, `H3`).
- M3 applies the 5-token Swiss design system, typography floor (>=13px), and mobile touch targets (>=44px) across all elements, including the newly added FAQ accordion and Hero CTA container.
- M3 must preserve all element IDs and semantic anchors (`#precios`, `#faq`, `#heroCta`, `#accesoModalX`, etc.).

## Code Layout
- `web/index.html`: Main landing page (HTML structure owned by M2, CSS tokens and styles owned by M3).
- `web/llms.txt`, `web/llms-full.txt`: AEO knowledge manifests (owned by M1).
- `llms.txt`, `llms-full.txt`: Root mirrors of AEO manifests (owned by M1).
- `web/robots.txt`: Search and AI crawler access policies (owned by M1).
- `scripts/vigilantes/claims-fiscales.mjs`: Fiscal compliance static analyzer (owned by M1).
- `scripts/test-e2e-seo.mjs`: Existing 20-test SEO test runner (protected, read by M4).
- `scripts/test-acceptance-suite.mjs`: E2E Acceptance & Adversarial test runner (created by E2E Testing Track).
