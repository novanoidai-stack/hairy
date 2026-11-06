# TEST INFRA: Mecha OS — Rediseño Minimalista, SEO Técnico y Blindaje AEO

## 1. Test Strategy & Philosophy
The Mecha OS Acceptance & E2E Test Infrastructure provides an **opaque-box, requirement-driven, zero-dependency** validation suite for the minimalist Swiss redesign, technical SEO / Schema.org hardening, and AEO fiscal claims protection.

The testing philosophy enforces rigorous verification of observable user behaviors, DOM contracts, crawler access policies, design system token containment, and legal truthfulness without coupling tests to ephemeral internal implementations.

### Core Testing Pillars:
1. **Opaque-Box Verification**: Every test validates observable system properties: rendered DOM elements, computed/inline CSS styles, HTTP header/meta contracts, robots.txt directives, Schema.org microdata, and machine-readable LLM knowledge manifests (`llms.txt`).
2. **Deterministic & Isolated Execution**: Tests do not rely on uncontrolled external network state or non-deterministic timers. Sub-second execution speed is achieved using Node.js native ESM, `jsdom`, and targeted child process static analyzers.
3. **Progressive Testability & Milestone Mapping**: Each test is explicitly tagged with its owning milestone (`[M1]`, `[M2]`, `[M3]`, `[M4]`) and requirement category (`Visual & UI`, `SEO & Performance`, `AEO & Fiscal Claims`, `Narrative & CRO`). The test runner identifies which criteria are fulfilled and diagnoses exactly what work remains.
4. **4-Tier Test Pyramid**:
   - **Tier 1: Feature Coverage** (15 test cases covering all requirements R1, R2, R3, R4)
   - **Tier 2: Boundary & Corner Cases** (10 test cases covering typography floors, touch target areas, viewport stress, and regex fuzzing)
   - **Tier 3: Cross-Feature Interactions** (6 pairwise integration flows verifying interface contracts between modules)
   - **Tier 4: Real-World Workloads** (3 comprehensive end-to-end user, AI agent, and search crawler journeys)

---

## 2. Feature Inventory & Coverage Matrix

| Requirement | Feature Description | Milestone | Tier 1 (Coverage) | Tier 2 (Boundaries) | Tier 3 (Interactions) | Tier 4 (Workloads) | Status |
|:---|:---|:---:|:---:|:---:|:---:|:---:|:---:|
| **R1 (Visual & UI)** | 5-Token Palette (`#fbf9f5`, `#ffffff`, `#121110`, `#605a54`, `#e63900`), Typography floor >= 13px (badges >= 11px), Touch targets >= 44x44px, Mobile 375px containment (0px overflow). | M3 | 4 cases (`T1.1.1` - `T1.1.4`) | 4 cases (`T2.1.1` - `T2.1.4`) | 1 flow (`T3.4.1`) | 1 journey (`T4.1.1`) | **SPECIFIED** |
| **R2 (SEO & Schema)** | 1:1 match of 16 JSON-LD FAQ questions in visible DOM, single H1 + strict H2/H3 hierarchy (0 H4), non-LCP image lazy loading + width/height + alt, OpenGraph & Twitter 1200x630 tags, `npm run test:seo` green (20/20). | M2 / M4 | 5 cases (`T1.2.1` - `T1.2.5`) | 3 cases (`T2.2.1` - `T2.2.3`) | 2 flows (`T3.1.1`, `T3.5.1`) | 1 journey (`T4.3.1`) | **SPECIFIED** |
| **R3 (AEO & Fiscal)** | Sanitization of false claims in `llms.txt` and `llms-full.txt` (no "remisión automática", "homologado", "QR Hacienda"), `claims-fiscales.mjs` vigilante execution, authorization of 5 AI crawlers in `web/robots.txt`. | M1 | 3 cases (`T1.3.1` - `T1.3.3`) | 2 cases (`T2.3.1`, `T2.3.2`) | 2 flows (`T3.2.1`, `T3.6.1`) | 1 journey (`T4.2.1`) | **SPECIFIED** |
| **R4 (Narrative & CRO)**| Hero 5-second value proposition ("La única agenda que gestiona tiempos de tinte..."), single dominant 1-click CTA flow to `/acceso.html#signup`, transparent pricing (39 € / 59 € sin comisiones) above fold. | M2 | 3 cases (`T1.4.1` - `T1.4.3`) | 1 case (`T2.4.1`) | 1 flow (`T3.3.1`) | Combined (`T4.1.1`) | **SPECIFIED** |
| **TOTALS** | **Comprehensive Acceptance Suite** | **M1–M4** | **15 cases** | **10 cases** | **6 flows** | **3 journeys** | **34 TESTS** |

---

## 3. Test Architecture & Runner Setup

### Test Execution Engine
- **Primary Acceptance Test Runner**: `scripts/test-acceptance-suite.mjs`
- **Existing Baseline Test Runners**:
  - `npm run test:seo` (`scripts/test-e2e-seo.mjs` - 20/20 green SEO tests)
  - `node scripts/vigilantes/claims-fiscales.mjs` (Fiscal truthfulness static analyzer)
- **CLI Commands**:
  - `node scripts/test-acceptance-suite.mjs` (Run full 34-test suite across Tiers 1–4)
  - `node scripts/test-acceptance-suite.mjs --tier=1` (Execute Tier 1 only)
  - `node scripts/test-acceptance-suite.mjs --tier=2` (Execute Tier 2 only)
  - `node scripts/test-acceptance-suite.mjs --tier=3` (Execute Tier 3 only)
  - `node scripts/test-acceptance-suite.mjs --tier=4` (Execute Tier 4 only)
  - `node scripts/test-acceptance-suite.mjs --exit-zero` (Informational mode, exits with code 0)
  - `node scripts/test-acceptance-suite.mjs --json` (Outputs machine-readable JSON)
  - `node scripts/test-acceptance-suite.mjs --verbose` (Outputs detailed diagnostic logs)

### Pass / Fail Semantics
- **Exit Code 0**: 100% of executed tests passed, zero assertion errors, zero unhandled exceptions.
- **Exit Code 1**: Any test failure, assertion mismatch, or unhandled rejection (unless `--exit-zero` flag is passed).

### Directory & File Layout
```
/home/carketes/Dev/Hairy/
├── TEST_INFRA.md                          # Test strategy, architecture, and feature checklist (this document)
├── TEST_READY.md                          # Acceptance readiness certification & execution instructions
├── scripts/
│   ├── test-acceptance-suite.mjs          # Primary Acceptance & E2E runner (Tiers 1-4)
│   ├── test-e2e-seo.mjs                   # 20-test baseline technical SEO suite
│   └── vigilantes/
│       └── claims-fiscales.mjs            # Static analyzer enforcing fiscal claims honesty
└── web/
    ├── index.html                         # Target landing page
    ├── robots.txt                         # AI & Search crawler policy
    ├── llms.txt                           # Concise AEO knowledge manifest
    └── llms-full.txt                      # Comprehensive AEO knowledge manifest
```

---

## 4. Detailed Specification of Test Tiers

### 4.1 Tier 1: Feature Coverage (15 Tests)

#### Visual & UI (R1 / M3)
- `T1.1.1`: **5-Token Semantic Color Palette Defined**
  - *Input*: `web/index.html` CSS `:root` block and `<meta name="theme-color">`.
  - *Authoritative Source*: `ORIGINAL_REQUEST.md` R1 (`#fbf9f5`, `#ffffff`, `#121110`, `#605a54`, `#e63900`).
  - *Assertion*: Validates that semantic variables `--bg`, `--surface`, `--ink`, `--ink-muted`, and `--accent` match the Swiss color specifications and theme-color matches `#fbf9f5`.
- `T1.1.2`: **Typography Minimum Size Floor (>=13px, Badges >=11px)**
  - *Input*: All style blocks and inline style attributes in `web/index.html`.
  - *Authoritative Source*: `ORIGINAL_REQUEST.md` R1.
  - *Assertion*: Scans all `font-size` declarations; enforces that no body/heading text drops below 13px, with uppercase tracked badges allowing a minimum of 11px.
- `T1.1.3`: **Mobile Interactive Touch Targets (>=44x44px)**
  - *Input*: Interactive elements (`.theme-toggle-btn`, `.mnav-toggle`, `.mnav-cerrar`, `#accesoModalX`, `#btnChispaAudio`, primary navigation links).
  - *Authoritative Source*: `ORIGINAL_REQUEST.md` R1 (Apple HIG & WCAG AAA touch target floor).
  - *Assertion*: Verifies that bounding box dimensions and padding guarantee at least 44x44px on mobile viewports.
- `T1.1.4`: **Mobile Viewport Containment (375px, No Overflow)**
  - *Input*: Viewport meta tag and container layout constraints in `web/index.html`.
  - *Authoritative Source*: `ORIGINAL_REQUEST.md` R1 (`scrollWidth === clientWidth`).
  - *Assertion*: Verifies `width=device-width` meta, presence of `overflow-x: hidden` / `max-width: 100%`, and absence of unconstrained wide containers.

#### SEO & Performance (R2 / M2 & M4)
- `T1.2.1`: **FAQPage Schema 1:1 Parity in Visible DOM**
  - *Input*: JSON-LD `FAQPage` block and visible DOM in `web/index.html`.
  - *Authoritative Source*: Google Search Central Guidelines & `ORIGINAL_REQUEST.md` R2.
  - *Assertion*: Extracts all 16 questions declared in microdata; verifies that each question exists verbatim (or normalized) in rendered DOM elements (e.g. `<section id="faq">` accordion).
- `T1.2.2`: **Semantic Heading Hierarchy (Single H1, No Level Skipping, No H4)**
  - *Input*: Document headings (`h1` through `h6`) in `web/index.html`.
  - *Authoritative Source*: W3C Semantic HTML5 & `ORIGINAL_REQUEST.md` R2.
  - *Assertion*: Verifies exactly 1 `H1`, followed by `H2` and `H3` without level skipping; asserts 0 occurrences of `H4`, `H5`, or `H6`.
- `T1.2.3`: **Non-LCP Image Lazy Loading, Explicit Dimensions & Descriptive Alt**
  - *Input*: All `<img>` elements in `web/index.html`.
  - *Authoritative Source*: Web Vitals (CLS < 0.05) & `ORIGINAL_REQUEST.md` R2.
  - *Assertion*: Verifies explicit `width` and `height`, descriptive non-empty `alt`, and `loading="lazy"` on all below-the-fold images.
- `T1.2.4`: **OpenGraph & Twitter Card Dimensions & Alt Metas**
  - *Input*: `<head>` social meta tags.
  - *Authoritative Source*: `PROJECT.md` Feature 8.
  - *Assertion*: Verifies presence of `og:image:width="1200"`, `og:image:height="630"`, `og:image:type`, `og:image:alt`, and `twitter:image:alt`.
- `T1.2.5`: **Baseline SEO Test Suite Passing (npm run test:seo)**
  - *Input*: Execution of `scripts/test-e2e-seo.mjs`.
  - *Authoritative Source*: `ORIGINAL_REQUEST.md` R2.
  - *Assertion*: Verifies exit code 0 and 20/20 tests passing in green.

#### AEO & Fiscal Claims (R3 / M1)
- `T1.3.1`: **Fiscal Claims Sanitization in llms.txt & llms-full.txt**
  - *Input*: `web/llms.txt`, `web/llms-full.txt`, `llms.txt`, `llms-full.txt`.
  - *Authoritative Source*: Ley 11/2021, RD 1007/2023, RDL 15/2025 & `ORIGINAL_REQUEST.md` R3.
  - *Assertion*: Verifies 0 occurrences of prohibited promises ("remisión automática a la AEAT", "homologado por la AEAT", "código QR de verificación de Hacienda").
- `T1.3.2`: **Fiscal Vigilante Execution (claims-fiscales.mjs)**
  - *Input*: Execution of `scripts/vigilantes/claims-fiscales.mjs`.
  - *Authoritative Source*: `PROJECT.md` Feature 11.
  - *Assertion*: Verifies exit code 0, 0 blocking violations, and inclusion of `web/llms.txt` in `SUPERFICIES_VIVAS`.
- `T1.3.3`: **AI Crawlers Authorization in robots.txt**
  - *Input*: Directives in `web/robots.txt`.
  - *Authoritative Source*: `ORIGINAL_REQUEST.md` R3.
  - *Assertion*: Verifies explicit `User-agent` authorization (`Allow: /`) for `GPTBot`, `ClaudeBot`, `PerplexityBot`, `Google-Extended`, and `OAI-SearchBot`.

#### Narrative & CRO (R4 / M2)
- `T1.4.1`: **Hero 5-Second Narrative & Value Proposition**
  - *Input*: Hero section text content in `web/index.html`.
  - *Authoritative Source*: `ORIGINAL_REQUEST.md` R4.
  - *Assertion*: Verifies presence of exact value proposition: "La única agenda que gestiona tiempos de tinte y reserva por WhatsApp sin que tu clienta instale nada".
- `T1.4.2`: **Single Dominant 1-Click CTA Flow to Signup**
  - *Input*: Action links in Hero area.
  - *Authoritative Source*: `ORIGINAL_REQUEST.md` R4.
  - *Assertion*: Verifies single dominant conversion CTA linking directly to `/acceso.html#signup`.
- `T1.4.3`: **Transparent Pricing Above the Fold (39 € / 59 €)**
  - *Input*: Hero area microcopy and badge elements.
  - *Authoritative Source*: `ORIGINAL_REQUEST.md` R4.
  - *Assertion*: Verifies transparent prices (39 € / 59 €) and explicit "sin comisiones" statement rendered above the fold.

---

### 4.2 Tier 2: Boundary & Corner Cases (10 Tests)
- `T2.1.1`: **CSS Token Isolation: No Rogue Palette Sprawl** — Fuzzes styles for non-token hex colors; enforces palette isolation.
- `T2.1.2`: **Typography Sub-Pixel & Rem Floor Boundary (<13px Guard)** — Checks for fractional rem values (e.g. `0.75rem`) that equate to <13px.
- `T2.1.3`: **Modal & Audio Toggle Touch Area Boundary (44px Minimum)** — Verifies that close buttons and media toggles do not collapse below 44x44px.
- `T2.1.4`: **Mobile Layout Stress Boundary (No Hardcoded 375px+ Widths)** — Detects unconstrained fixed-width containers prone to horizontal overflow at 375px.
- `T2.2.1`: **FAQ DOM Question Matching: Normalization & Punctuation Invariance** — Tests matching resilience against inverted question marks (`¿`), spaces, and accents.
- `T2.2.2`: **Heading Sequence Level Skipping Boundary (Strict Hierarchy)** — Strict top-down sequence traversal checking that no `H3` appears before `H2` and no heading appears before `H1`.
- `T2.2.3`: **Hero / LCP Image Exemption Boundary (Never Lazy-Loaded)** — Asserts that above-the-fold hero image does not carry `loading="lazy"`.
- `T2.3.1`: **AEO Prohibited Fiscal Claims Regex Fuzzing Across Variants** — Adversarially scans manifests against case/accent/punctuation permutations of prohibited claims.
- `T2.3.2`: **Robots.txt Directive Parsing Boundary (Case & Whitespace)** — Validates parser resilience against varied casing and trailing whitespace.
- `T2.4.1`: **Hero CTA URL Anchor & Routing Boundary** — Ensures signup links include the required `#signup` anchor fragment.

---

### 4.3 Tier 3: Cross-Feature Interactions (6 Flows)
- `T3.1.1`: **FAQ Schema Parity ↔ Fiscal Integrity Contract** — Verifies that both visible and JSON-LD FAQ items disclaim automated AEAT sending (specifically Q12).
- `T3.2.1`: **Robots.txt AI Crawlers ↔ Knowledge Manifests (AEO Integration)** — Verifies crawler access to `/llms.txt` and identity between `web/` and root mirrors.
- `T3.3.1`: **Hero Narrative ↔ Transparent Pricing ↔ 1-Click CTA (CRO Funnel)** — Validates that value prop, transparent pricing, and 1-click CTA form an unbroken conversion block.
- `T3.4.1`: **Visual 5-Token Palette ↔ DOM Typography Floor & Touch Targets** — Enforces that newly added components (e.g. FAQ accordion) inherit design system token and typography rules.
- `T3.5.1`: **Technical SEO Metas ↔ OpenGraph & Twitter Cards Parity** — Validates canonical URL, OpenGraph URL, and Twitter image parity.
- `T3.6.1`: **Vigilante Static Analysis ↔ SEO Test Runner Coexistence** — Validates that `claims-fiscales.mjs` and `scripts/test-e2e-seo.mjs` run cleanly in sequence without state collision.

---

### 4.4 Tier 4: Real-World Workloads (3 Journeys)
- `T4.1.1`: **Simulated Mobile Visitor Journey (375px Viewport Audit)** — End-to-end simulation of a mobile salon owner arriving on a 375px screen, reading the hero value proposition, inspecting transparent pricing, navigating the FAQ accordion without horizontal overflow, and clicking the 1-click CTA.
- `T4.2.1`: **Autonomous AI Search Engine Discovery Journey (AEO Bot Audit)** — Simulates an AI bot (`OAI-SearchBot`, `GPTBot`, `ClaudeBot`) inspecting `robots.txt`, fetching `llms.txt`, and validating local SHA-256 tamper-evident log description (RD 1007/2023) with zero false fiscal claims.
- `T4.3.1`: **Comprehensive Technical Search Engine Crawler & Schema Audit** — Simulates a Google search crawler parsing semantic headings, validating Schema.org types (`WebSite`, `SoftwareApplication`, `FAQPage`, `HowTo`, `BreadcrumbList`), checking image optimization, and executing `npm run test:seo`.

---

## 5. Expected Output Derivation & Authoritative Sources

| Test ID | Expected Value | Authoritative Source | Derivation Method |
|:---|:---|:---|:---|
| `T1.1.1` | Palette tokens `#fbf9f5`, `#ffffff`, `#121110`, `#605a54`, `#e63900` | `ORIGINAL_REQUEST.md` R1 | Direct CSS token extraction from R1 specification |
| `T1.1.2` | font-size >= 13px (badges >= 11px uppercase) | `ORIGINAL_REQUEST.md` R1 | AST/regex inspection of inline & stylesheet font sizes |
| `T1.1.3` | Interactive hit box >= 44x44px | `ORIGINAL_REQUEST.md` R1, Apple HIG & WCAG AAA | CSS dimension and padding threshold analysis |
| `T1.1.4` | Viewport containment (375px) | `ORIGINAL_REQUEST.md` R1 | Mobile layout constraint analysis |
| `T1.2.1` | 16/16 JSON-LD FAQ questions visible in DOM | `ORIGINAL_REQUEST.md` R2, Google Search Central | Extraction of `FAQPage` JSON-LD matched against visible DOM text |
| `T1.2.2` | 1 H1, valid H2/H3, 0 H4-H6 | `ORIGINAL_REQUEST.md` R2, W3C HTML5 Specification | Heading tree traversal and count verification |
| `T1.2.3` | Non-LCP images have `loading="lazy"`, `width`, `height`, `alt` | `ORIGINAL_REQUEST.md` R2, Core Web Vitals CLS < 0.05 | DOM attribute inspection on `<img>` elements |
| `T1.2.4` | `og:image:width="1200"`, `og:image:height="630"`, `og:image:alt` | `PROJECT.md` Feature 8, OpenGraph Protocol | `<head>` meta attribute inspection |
| `T1.2.5` | 20/20 green tests in `npm run test:seo` | `ORIGINAL_REQUEST.md` R2 | Execution of `scripts/test-e2e-seo.mjs` capturing exit code and output |
| `T1.3.1` | Zero occurrences of prohibited claims | `ORIGINAL_REQUEST.md` R3, RD 1007/2023, RDL 15/2025 | Static analysis of `llms.txt`, `llms-full.txt` |
| `T1.3.2` | Exit code 0, 0 violations in `claims-fiscales.mjs` | `PROJECT.md` Feature 11 | Execution of `scripts/vigilantes/claims-fiscales.mjs` |
| `T1.3.3` | `GPTBot`, `ClaudeBot`, `PerplexityBot`, `Google-Extended`, `OAI-SearchBot` allowed | `ORIGINAL_REQUEST.md` R3 | Parsing of `web/robots.txt` User-agent blocks |
| `T1.4.1` | Hero communicates 5-second value prop | `ORIGINAL_REQUEST.md` R4 | DOM text extraction in Hero section |
| `T1.4.2` | Dominant CTA links to `/acceso.html#signup` | `ORIGINAL_REQUEST.md` R4 | Anchor href attribute inspection |
| `T1.4.3` | Transparent pricing 39 € / 59 € sin comisiones above fold | `ORIGINAL_REQUEST.md` R4 | Hero microcopy text extraction |

---

## 6. Execution Instructions & Environment Prerequisites

### Prerequisites
- Node.js >= 20.12 (Native ESM and `fs` support)
- Local repository dependencies installed (`node_modules` containing `jsdom`)

### Running the Suite
```bash
# Execute full acceptance suite (Tiers 1-4)
node scripts/test-acceptance-suite.mjs

# Execute Tier 1 only (Feature Coverage)
node scripts/test-acceptance-suite.mjs --tier=1

# Execute Tier 2 only (Boundaries & Corner Cases)
node scripts/test-acceptance-suite.mjs --tier=2

# Execute Tier 3 only (Cross-Feature Interactions)
node scripts/test-acceptance-suite.mjs --tier=3

# Execute Tier 4 only (Real-World Workloads)
node scripts/test-acceptance-suite.mjs --tier=4

# Run with informational exit code 0
node scripts/test-acceptance-suite.mjs --exit-zero

# Output JSON report
node scripts/test-acceptance-suite.mjs --json
```
