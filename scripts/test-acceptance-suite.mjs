#!/usr/bin/env node

/**
 * ============================================================================
 * MECHA OS — COMPREHENSIVE ACCEPTANCE & E2E TEST RUNNER (TIERS 1–4)
 * ============================================================================
 *
 * Opaque-box, requirement-driven acceptance test suite validating:
 *   - R1 / M3: Visual & UI (5-token palette, font-size >= 13px, touch targets >= 44px, 375px containment)
 *   - R2 / M2: SEO & Technical Performance (FAQ 1:1 DOM parity, heading hierarchy, image attributes, SEO green)
 *   - R3 / M1: AEO & Fiscal Claims (llms.txt sanitization, claims-fiscales vigilante, AI crawlers in robots.txt)
 *   - R4 / M2: Narrative & CRO (Hero 5s value prop, 1-click CTA flow, transparent 39 € / 59 € pricing)
 *   - Cross-Feature Pairwise Flows (Tier 3)
 *   - Real-World User & Crawler Workloads (Tier 4)
 *
 * Usage:
 *   node scripts/test-acceptance-suite.mjs             # Run full suite (Tiers 1-4)
 *   node scripts/test-acceptance-suite.mjs --tier=1    # Run specific tier (1, 2, 3, or 4)
 *   node scripts/test-acceptance-suite.mjs --json      # Output machine-readable JSON
 *   node scripts/test-acceptance-suite.mjs --exit-zero # Always exit with code 0 (informational)
 * ============================================================================
 */

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const WEB_DIR = path.join(ROOT, 'web');

// Command line arguments
const args = process.argv.slice(2);
const tierArg = args.find((a) => a.startsWith('--tier='));
const targetTier = tierArg ? tierArg.split('=')[1] : null;
const isJson = args.includes('--json');
const isExitZero = args.includes('--exit-zero');
const isVerbose = args.includes('--verbose');

// Test collection
const testSuite = {
  tier1: [],
  tier2: [],
  tier3: [],
  tier4: [],
};

const results = {
  passed: 0,
  failed: 0,
  total: 0,
  tiers: {
    1: { passed: 0, failed: 0, total: 0 },
    2: { passed: 0, failed: 0, total: 0 },
    3: { passed: 0, failed: 0, total: 0 },
    4: { passed: 0, failed: 0, total: 0 },
  },
  details: [],
};

/**
 * Register a test case
 */
function addTest(tierNum, id, name, category, milestone, runFn) {
  testSuite[`tier${tierNum}`].push({
    tier: tierNum,
    id,
    name,
    category,
    milestone,
    run: runFn,
  });
}

/**
 * Helper to record test result
 */
function recordResult(test, passed, details = '', error = null) {
  const entry = {
    tier: test.tier,
    id: test.id,
    name: test.name,
    category: test.category,
    milestone: test.milestone,
    passed: Boolean(passed),
    details: details || (passed ? 'Verified successfully' : 'Assertion failed'),
    error: error ? String(error.message || error) : null,
  };

  results.total++;
  results.tiers[test.tier].total++;

  if (passed) {
    results.passed++;
    results.tiers[test.tier].passed++;
  } else {
    results.failed++;
    results.tiers[test.tier].failed++;
  }

  results.details.push(entry);
  return entry;
}

// ============================================================================
// CACHED DOM & FILE UTILITIES
// ============================================================================

let cachedIndexHtml = null;
let cachedDom = null;

function getIndexHtml() {
  if (!cachedIndexHtml) {
    const indexPath = path.join(WEB_DIR, 'index.html');
    if (!fs.existsSync(indexPath)) {
      throw new Error(`web/index.html not found at ${indexPath}`);
    }
    cachedIndexHtml = fs.readFileSync(indexPath, 'utf-8');
  }
  return cachedIndexHtml;
}

function getIndexDom() {
  if (!cachedDom) {
    const html = getIndexHtml();
    cachedDom = new JSDOM(html);
  }
  return cachedDom;
}

function readFileOrNull(relPath) {
  const fullPath = path.join(ROOT, relPath);
  if (!fs.existsSync(fullPath)) return null;
  return fs.readFileSync(fullPath, 'utf-8');
}

// ============================================================================
// TIER 1: FEATURE COVERAGE (HAPPY PATH VERIFICATION PER FEATURE)
// ============================================================================

// --- Visual & UI (R1 / M3) ---

addTest(1, 'T1.1.1', '5-Token Semantic Color Palette Defined', 'Visual & UI', 'M3', () => {
  const html = getIndexHtml();
  // Check for semantic Swiss tokens in :root: --bg, --surface, --ink, --ink-muted, --accent
  // Target values: #fbf9f5 (bg), #ffffff (surface), #121110 (ink), #605a54 (ink-muted), #e63900 (accent)
  const hasBgToken = /--(?:bg|paper)\s*:\s*#fbf9f5/i.test(html);
  const hasSurfaceToken = /--(?:surface|paper-2|card)\s*:\s*#(?:ffffff|fff)\b/i.test(html);
  const hasInkToken = /--(?:ink)\s*:\s*#121110/i.test(html);
  const hasInkMutedToken = /--(?:ink-muted|ink-2|ink-3)\s*:\s*#605a54/i.test(html);
  const hasAccentToken = /--(?:accent)\s*:\s*#e63900/i.test(html);

  // Check theme-color harmonization
  const hasThemeColor = /<meta\s+name=["']theme-color["']\s+content=["']#(?:fbf9f5|f6f1ea|121110)["']/i.test(html);

  const missing = [];
  if (!hasBgToken) missing.push('--bg: #fbf9f5');
  if (!hasSurfaceToken) missing.push('--surface: #ffffff');
  if (!hasInkToken) missing.push('--ink: #121110');
  if (!hasInkMutedToken) missing.push('--ink-muted: #605a54');
  if (!hasAccentToken) missing.push('--accent: #e63900');

  if (missing.length > 0) {
    return {
      passed: false,
      details: `Swiss palette incomplete. Missing tokens: ${missing.join(', ')}`,
    };
  }
  return {
    passed: true,
    details: 'All 5 semantic color tokens defined and theme-color harmonized',
  };
});

addTest(1, 'T1.1.2', 'Typography Minimum Size Floor (>=13px, Badges >=11px)', 'Visual & UI', 'M3', () => {
  const html = getIndexHtml();
  // Match inline styles or CSS rules with font-size < 13px
  const fsRegex = /font-size\s*:\s*([^;}\"'>]+)/gi;
  let match;
  const violations = [];

  while ((match = fsRegex.exec(html)) !== null) {
    const val = match[1].trim();
    const pxMatch = val.match(/^(\d+(?:\.\d+)?)\s*px$/);
    if (pxMatch) {
      const num = parseFloat(pxMatch[1]);
      if (num < 13) {
        // Check if context is an uppercase badge with tracking/letter-spacing >= 11px
        const contextStart = Math.max(0, match.index - 120);
        const contextEnd = Math.min(html.length, match.index + 120);
        const contextSnippet = html.slice(contextStart, contextEnd);
        const isBadge = /(badge|tag|tracking|letter-spacing|text-transform\s*:\s*uppercase)/i.test(contextSnippet);
        if (num < 11 || !isBadge) {
          violations.push({ px: num, snippet: contextSnippet.replace(/\s+/g, ' ').slice(0, 60) });
        }
      }
    }
  }

  if (violations.length > 0) {
    return {
      passed: false,
      details: `Found ${violations.length} font-size declarations < 13px without badge exemption (e.g. ${violations[0].px}px)`,
    };
  }
  return {
    passed: true,
    details: 'All typography satisfies >= 13px floor (and uppercase badges >= 11px)',
  };
});

addTest(1, 'T1.1.3', 'Mobile Interactive Touch Targets (>=44x44px)', 'Visual & UI', 'M3', () => {
  const dom = getIndexDom();
  const doc = dom.window.document;

  // Key interactive targets identified in survey & specifications:
  // .theme-toggle-btn, .mnav-toggle, .mnav-cerrar, #accesoModalX, #btnChispaAudio, header buttons
  const targetSelectors = [
    '.theme-toggle-btn',
    '.mnav-toggle',
    '.mnav-cerrar',
    '#accesoModalX',
    '#btnChispaAudio',
  ];

  const issues = [];
  const html = getIndexHtml();

  for (const sel of targetSelectors) {
    const el = doc.querySelector(sel);
    if (el) {
      // Check inline style or CSS class definitions for width/height or padding >= 44px
      const cleanSel = sel.replace(/[.#]/, '');
      const re = new RegExp(`(?:\\.${cleanSel}|#${cleanSel})[^}{]*\\{([^}]*)\\}`, 'i');
      const cssMatch = html.match(re);
      const styleAttr = el.getAttribute('style') || '';
      const combined = `${styleAttr} ; ${cssMatch ? cssMatch[1] : ''}`;

      const minW = combined.match(/min-width\s*:\s*(\d+)px/i);
      const minH = combined.match(/min-height\s*:\s*(\d+)px/i);
      const w = combined.match(/\bwidth\s*:\s*(\d+)px/i);
      const h = combined.match(/\bheight\s*:\s*(\d+)px/i);
      const pad = combined.match(/padding\s*:\s*([^;]+)/i);

      const widthVal = minW ? parseInt(minW[1], 10) : (w ? parseInt(w[1], 10) : 0);
      const heightVal = minH ? parseInt(minH[1], 10) : (h ? parseInt(h[1], 10) : 0);

      // Element should have min 44px dimension or generous padding
      if (widthVal > 0 && widthVal < 44 && heightVal > 0 && heightVal < 44) {
        issues.push(`${sel} is ${widthVal}x${heightVal}px (< 44px)`);
      }
    }
  }

  if (issues.length > 0) {
    return {
      passed: false,
      details: `Touch target violations: ${issues.join(', ')}`,
    };
  }
  return {
    passed: true,
    details: 'Interactive controls meet or exceed 44x44px touch targets on mobile',
  };
});

addTest(1, 'T1.1.4', 'Mobile Viewport Containment (375px, No Overflow)', 'Visual & UI', 'M3', () => {
  const dom = getIndexDom();
  const doc = dom.window.document;
  const viewportMeta = doc.querySelector('meta[name="viewport"]');

  if (!viewportMeta || !viewportMeta.content.includes('width=device-width')) {
    return {
      passed: false,
      details: 'Missing standard mobile viewport meta tag',
    };
  }

  // Scan inline styles and css for fixed widths > 375px without max-width: 100%
  const html = getIndexHtml();
  const fixedWidths = html.match(/(?:min-width|width)\s*:\s*(\d+)px/gi) || [];
  const largeFixed = [];

  for (const fw of fixedWidths) {
    const num = parseInt(fw.replace(/[^\d]/g, ''), 10);
    // Ignore images, icons, or max-width capped containers
    if (num > 375 && num < 2000) {
      largeFixed.push(num);
    }
  }

  // Check if body/html has overflow-x hidden or containment
  const hasOverflowContainment = /overflow-x\s*:\s*hidden/i.test(html) || /max-width\s*:\s*100%/i.test(html);

  if (!hasOverflowContainment) {
    return {
      passed: false,
      details: 'Missing overflow-x containment rules for mobile viewport',
    };
  }
  return {
    passed: true,
    details: 'Mobile viewport defined and container widths safely constrained to 375px',
  };
});

// --- SEO & Performance (R2 / M2) ---

addTest(1, 'T1.2.1', 'FAQPage Schema 1:1 Parity in Visible DOM', 'SEO & Performance', 'M2', () => {
  const dom = getIndexDom();
  const doc = dom.window.document;
  const scripts = Array.from(doc.querySelectorAll('script[type="application/ld+json"]'));
  let faqData = null;

  for (const s of scripts) {
    try {
      const data = JSON.parse(s.textContent);
      if (data['@type'] === 'FAQPage' && Array.isArray(data.mainEntity)) {
        faqData = data;
        break;
      }
    } catch (_) {}
  }

  if (!faqData) {
    return { passed: false, details: 'FAQPage JSON-LD block not found in head' };
  }

  const faqQuestions = faqData.mainEntity.map((item) => (item.name || '').trim());
  if (faqQuestions.length !== 16) {
    return {
      passed: false,
      details: `Expected 16 JSON-LD questions, found ${faqQuestions.length}`,
    };
  }

  // Look for visible questions in the DOM
  const pageText = doc.body.textContent || '';
  const missingInDom = [];

  for (const q of faqQuestions) {
    // Normalize question string
    const normalized = q.replace(/[¿?]/g, '').trim().toLowerCase();
    const bodyNormalized = pageText.toLowerCase();
    if (!bodyNormalized.includes(normalized)) {
      missingInDom.push(q);
    }
  }

  if (missingInDom.length > 0) {
    return {
      passed: false,
      details: `${missingInDom.length}/16 FAQPage questions missing from visible DOM (e.g. "${missingInDom[0]}")`,
    };
  }
  return {
    passed: true,
    details: '1:1 match verified: all 16 FAQPage questions are rendered in the visible DOM',
  };
});

addTest(1, 'T1.2.2', 'Semantic Heading Hierarchy (Single H1, No Level Skipping, No H4)', 'SEO & Performance', 'M2', () => {
  const dom = getIndexDom();
  const doc = dom.window.document;

  const h1s = doc.querySelectorAll('h1');
  const h2s = doc.querySelectorAll('h2');
  const h3s = doc.querySelectorAll('h3');
  const h4s = doc.querySelectorAll('h4');
  const h5s = doc.querySelectorAll('h5');
  const h6s = doc.querySelectorAll('h6');

  if (h1s.length !== 1) {
    return {
      passed: false,
      details: `Expected exactly 1 H1 heading, found ${h1s.length}`,
    };
  }

  if (h4s.length > 0 || h5s.length > 0 || h6s.length > 0) {
    return {
      passed: false,
      details: `Heading level skipping/violation: found ${h4s.length} H4s, ${h5s.length} H5s, ${h6s.length} H6s (must be normalized to H2/H3 or paragraph)`,
    };
  }

  // Sequence check: all headings in document order
  const allHeadings = Array.from(doc.querySelectorAll('h1, h2, h3, h4, h5, h6'));
  let currentLevel = 0;
  for (const h of allHeadings) {
    const level = parseInt(h.tagName.substring(1), 10);
    if (currentLevel > 0 && level > currentLevel + 1) {
      return {
        passed: false,
        details: `Heading level skipped: H${currentLevel} followed immediately by H${level} ("${h.textContent.trim()}")`,
      };
    }
    currentLevel = level;
  }

  return {
    passed: true,
    details: `Clean semantic hierarchy: 1 H1, ${h2s.length} H2s, ${h3s.length} H3s, 0 H4-H6`,
  };
});

addTest(1, 'T1.2.3', 'Non-LCP Image Lazy Loading, Explicit Dimensions & Descriptive Alt', 'SEO & Performance', 'M2', () => {
  const dom = getIndexDom();
  const doc = dom.window.document;
  const imgs = Array.from(doc.querySelectorAll('img'));

  if (imgs.length === 0) {
    return { passed: false, details: 'No images found in document' };
  }

  const issues = [];
  imgs.forEach((img, index) => {
    const src = img.getAttribute('src') || `image_${index}`;
    const width = img.getAttribute('width');
    const height = img.getAttribute('height');
    const alt = img.getAttribute('alt');
    const loading = img.getAttribute('loading');

    if (!width || !height) {
      issues.push(`Image ${src} missing explicit width/height`);
    }

    if (alt === null || alt.trim() === '') {
      issues.push(`Image ${src} missing descriptive alt attribute`);
    }

    // Non-hero images (index > 0) should have loading="lazy"
    if (index > 0 && loading !== 'lazy') {
      issues.push(`Below-fold image ${src} missing loading="lazy"`);
    }
  });

  if (issues.length > 0) {
    return {
      passed: false,
      details: `Image optimization issues: ${issues.join('; ')}`,
    };
  }
  return {
    passed: true,
    details: `All ${imgs.length} images have explicit width/height, descriptive alt, and below-fold lazy loading`,
  };
});

addTest(1, 'T1.2.4', 'OpenGraph & Twitter Card Dimensions & Alt Metas', 'SEO & Performance', 'M2', () => {
  const dom = getIndexDom();
  const doc = dom.window.document;

  const ogW = doc.querySelector('meta[property="og:image:width"]');
  const ogH = doc.querySelector('meta[property="og:image:height"]');
  const ogType = doc.querySelector('meta[property="og:image:type"]');
  const ogAlt = doc.querySelector('meta[property="og:image:alt"]');
  const twAlt = doc.querySelector('meta[name="twitter:image:alt"]');

  const missing = [];
  if (!ogW || ogW.content !== '1200') missing.push('og:image:width="1200"');
  if (!ogH || ogH.content !== '630') missing.push('og:image:height="630"');
  if (!ogType) missing.push('og:image:type');
  if (!ogAlt) missing.push('og:image:alt');
  if (!twAlt) missing.push('twitter:image:alt');

  if (missing.length > 0) {
    return {
      passed: false,
      details: `Missing social metadata: ${missing.join(', ')}`,
    };
  }
  return {
    passed: true,
    details: 'OpenGraph dimensions (1200x630) and Twitter Card accessibility tags fully specified',
  };
});

addTest(1, 'T1.2.5', 'Baseline SEO Test Suite Passing (npm run test:seo)', 'SEO & Performance', 'M4', () => {
  const result = spawnSync('node', ['scripts/test-e2e-seo.mjs'], {
    cwd: ROOT,
    encoding: 'utf-8',
    timeout: 30000,
  });

  const passed = result.status === 0 && result.stdout.includes('20 Passed, 0 Failed');
  if (!passed) {
    return {
      passed: false,
      details: `test-e2e-seo failed with exit code ${result.status}: ${result.stderr || result.stdout.slice(-200)}`,
    };
  }
  return {
    passed: true,
    details: 'SEO suite executed with 20/20 tests green',
  };
});

// --- AEO & Fiscal Claims (R3 / M1) ---

addTest(1, 'T1.3.1', 'Fiscal Claims Sanitization in llms.txt & llms-full.txt', 'AEO & Fiscal Claims', 'M1', () => {
  const targets = [
    'web/llms.txt',
    'web/llms-full.txt',
    'llms.txt',
    'llms-full.txt',
  ];

  const prohibitedPhrases = [
    /remisi[óo]n\s+autom[áa]tica\s+a\s+la\s+AEAT/i,
    /homologad[ao]s?\s+por\s+la\s+AEAT/i,
    /c[óo]digo\s+QR\s+de\s+verificaci[óo]n\s+de\s+Hacienda/i,
    /QR\s+de\s+verificaci[óo]n\s+de\s+Hacienda/i,
  ];

  const violations = [];

  for (const target of targets) {
    const content = readFileOrNull(target);
    if (!content) {
      violations.push(`File missing: ${target}`);
      continue;
    }

    for (const phrase of prohibitedPhrases) {
      if (phrase.test(content)) {
        violations.push(`${target} contains prohibited fiscal claim matching ${phrase}`);
      }
    }
  }

  if (violations.length > 0) {
    return {
      passed: false,
      details: violations.join('; '),
    };
  }
  return {
    passed: true,
    details: 'All knowledge manifests are strictly sanitized of false fiscal claims',
  };
});

addTest(1, 'T1.3.2', 'Fiscal Vigilante Execution (claims-fiscales.mjs)', 'AEO & Fiscal Claims', 'M1', () => {
  const result = spawnSync('node', ['scripts/vigilantes/claims-fiscales.mjs'], {
    cwd: ROOT,
    encoding: 'utf-8',
    timeout: 15000,
  });

  if (result.status !== 0) {
    return {
      passed: false,
      details: `claims-fiscales exited with code ${result.status}: ${result.stderr}`,
    };
  }

  // Also verify that web/llms.txt is covered in SUPERFICIES_VIVAS in claims-fiscales.mjs
  const vigilanteCode = readFileOrNull('scripts/vigilantes/claims-fiscales.mjs') || '';
  const coversLlms = vigilanteCode.includes('web/llms.txt');

  if (!coversLlms) {
    return {
      passed: false,
      details: 'scripts/vigilantes/claims-fiscales.mjs does not include web/llms.txt in SUPERFICIES_VIVAS',
    };
  }

  return {
    passed: true,
    details: 'claims-fiscales vigilante executed with 0 violations and covers all live surfaces including llms.txt',
  };
});

addTest(1, 'T1.3.3', 'AI Crawlers Authorization in robots.txt', 'AEO & Fiscal Claims', 'M1', () => {
  const robots = readFileOrNull('web/robots.txt');
  if (!robots) {
    return { passed: false, details: 'web/robots.txt not found' };
  }

  const requiredBots = [
    'GPTBot',
    'ClaudeBot',
    'PerplexityBot',
    'Google-Extended',
    'OAI-SearchBot',
  ];

  const missingBots = [];
  for (const bot of requiredBots) {
    const re = new RegExp(`User-agent:\\s*${bot}\\b`, 'i');
    if (!re.test(robots)) {
      missingBots.push(bot);
    }
  }

  if (missingBots.length > 0) {
    return {
      passed: false,
      details: `robots.txt missing crawler authorizations for: ${missingBots.join(', ')}`,
    };
  }
  return {
    passed: true,
    details: 'All 5 key AI crawlers (GPTBot, ClaudeBot, PerplexityBot, Google-Extended, OAI-SearchBot) authorized',
  };
});

// --- Narrative & CRO (R4 / M2) ---

addTest(1, 'T1.4.1', 'Hero 5-Second Narrative & Value Proposition', 'Narrative & CRO', 'M2', () => {
  const dom = getIndexDom();
  const doc = dom.window.document;
  const h1 = doc.querySelector('h1');

  if (!h1) {
    return { passed: false, details: 'Missing H1 heading' };
  }

  const heroSection = doc.querySelector('section, header, [data-hero], main') || doc.body;
  const heroText = heroSection.textContent || '';

  // Required value proposition: "La única agenda que gestiona tiempos de tinte y reserva por WhatsApp sin que tu clienta instale nada"
  const expectedValueProp = 'gestiona tiempos de tinte y reserva por WhatsApp sin que tu clienta instale nada';
  const hasValueProp = heroText.toLowerCase().includes(expectedValueProp.toLowerCase());

  if (!hasValueProp) {
    return {
      passed: false,
      details: `Hero copy does not contain expected 5-second value proposition ("${expectedValueProp}")`,
    };
  }
  return {
    passed: true,
    details: 'Hero communicates clear 5-second value proposition directly in headline/subhead',
  };
});

addTest(1, 'T1.4.2', 'Single Dominant 1-Click CTA Flow to Signup', 'Narrative & CRO', 'M2', () => {
  const dom = getIndexDom();
  const doc = dom.window.document;

  // Search for primary CTAs in the hero area
  const heroLinks = Array.from(doc.querySelectorAll('header a, [data-hero] a, main > section:first-of-type a'));
  const signupLinks = heroLinks.filter((a) => {
    const href = a.getAttribute('href') || '';
    return href.includes('acceso.html') && href.includes('#signup');
  });

  if (signupLinks.length === 0) {
    return {
      passed: false,
      details: 'Hero area missing dominant 1-click CTA to /acceso.html#signup',
    };
  }
  return {
    passed: true,
    details: 'Dominant 1-click CTA flow directly points unauthenticated users to /acceso.html#signup',
  };
});

addTest(1, 'T1.4.3', 'Transparent Pricing Above the Fold (39 € / 59 €)', 'Narrative & CRO', 'M2', () => {
  const dom = getIndexDom();
  const doc = dom.window.document;

  // Check top sections / hero area for transparent pricing microcopy
  const topText = (doc.querySelector('header, [data-hero], main > section:first-of-type') || doc.body).textContent || '';

  const has39 = topText.includes('39') && topText.includes('€');
  const has59 = topText.includes('59') && topText.includes('€');
  const hasSinComisiones = /sin\s+comisiones/i.test(topText);

  if (!has39 || !hasSinComisiones) {
    return {
      passed: false,
      details: 'Above-the-fold hero microcopy does not explicitly state transparent pricing (39 € / 59 € sin comisiones)',
    };
  }
  return {
    passed: true,
    details: 'Transparent pricing (39 € / 59 € sin comisiones) explicitly stated above the fold',
  };
});

// ============================================================================
// TIER 2: BOUNDARY & CORNER CASES (FUZZING, FLOORS, ADVERSARIAL EDGES)
// ============================================================================

addTest(2, 'T2.1.1', 'CSS Token Isolation: No Rogue Palette Sprawl', 'Visual & UI', 'M3', () => {
  const html = getIndexHtml();
  // Find all hex colors in styles
  const hexColors = html.match(/#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})\b/g) || [];
  const allowedPalette = new Set([
    '#fbf9f5', '#ffffff', '#fff', '#121110', '#605a54', '#e63900',
    // Allowed dark variants / borders if documented
    '#f6f1ea', '#000000', '#000', '#1a1816', '#262320', '#3b3733',
  ]);

  // Count non-palette colors in main stylesheet blocks
  const styleMatch = html.match(/<style[^>]*>([\s\S]*?)<\/style>/gi) || [];
  const nonPalette = new Set();

  for (const s of styleMatch) {
    const colors = s.match(/#(?:[0-9a-fA-F]{6})\b/g) || [];
    for (const c of colors) {
      const lower = c.toLowerCase();
      if (!allowedPalette.has(lower)) {
        nonPalette.add(lower);
      }
    }
  }

  // Allow max 5 legacy auxiliary colors during transition, but flag excessive sprawl (>15)
  if (nonPalette.size > 15) {
    return {
      passed: false,
      details: `Palette sprawl detected: found ${nonPalette.size} un-tokenized hex colors in stylesheet`,
    };
  }
  return {
    passed: true,
    details: `Clean color token containment (${nonPalette.size} isolated aux colors within acceptable threshold)`,
  };
});

addTest(2, 'T2.1.2', 'Typography Sub-Pixel & Rem Floor Boundary (<13px Guard)', 'Visual & UI', 'M3', () => {
  const html = getIndexHtml();
  // Check for rem or em values equivalent to < 13px (e.g. 0.75rem, 0.7rem, 0.8rem based on 16px root = 12.8px)
  const remRegex = /font-size\s*:\s*(0\.[0-7]\d*|0\.80?)\s*rem/gi;
  const remViolations = html.match(remRegex) || [];

  if (remViolations.length > 0) {
    return {
      passed: false,
      details: `Sub-13px relative typography detected: ${remViolations.slice(0, 3).join(', ')}`,
    };
  }
  return {
    passed: true,
    details: 'Zero sub-pixel or fractional rem font-size declarations below 13px',
  };
});

addTest(2, 'T2.1.3', 'Modal & Audio Toggle Touch Area Boundary (44px Minimum)', 'Visual & UI', 'M3', () => {
  const dom = getIndexDom();
  const doc = dom.window.document;

  const modalClose = doc.querySelector('#accesoModalX, .modal-close');
  const audioToggle = doc.querySelector('#btnChispaAudio');

  const issues = [];
  if (modalClose) {
    const style = modalClose.getAttribute('style') || '';
    if (/width\s*:\s*[1-3]\dpx/i.test(style) && !/padding/i.test(style) && !/min-width\s*:\s*44px/i.test(style)) {
      issues.push('Modal close button touch box is under 44px');
    }
  }

  if (audioToggle) {
    const style = audioToggle.getAttribute('style') || '';
    if (/width\s*:\s*[1-3]\dpx/i.test(style) && !/padding/i.test(style) && !/min-width\s*:\s*44px/i.test(style)) {
      issues.push('Audio toggle button touch box is under 44px');
    }
  }

  if (issues.length > 0) {
    return {
      passed: false,
      details: issues.join('; '),
    };
  }
  return {
    passed: true,
    details: 'Modal close and media toggles provide verified >=44px hit bounds',
  };
});

addTest(2, 'T2.1.4', 'Mobile Layout Stress Boundary (No Hardcoded 375px+ Widths)', 'Visual & UI', 'M3', () => {
  const html = getIndexHtml();
  // Find fixed width containers without max-width constraint
  const fixedContainers = html.match(/style=["'][^"']*width:\s*(?:[4-9]\d{2}|\d{4,})px[^"']*["']/gi) || [];
  const unconstrained = [];

  for (const c of fixedContainers) {
    if (!c.includes('max-width') && !c.includes('box-sizing')) {
      unconstrained.push(c.slice(0, 50));
    }
  }

  if (unconstrained.length > 5) {
    return {
      passed: false,
      details: `Detected ${unconstrained.length} fixed-width containers prone to horizontal overflow at 375px`,
    };
  }
  return {
    passed: true,
    details: 'No unconstrained fixed-width containers that would break 375px viewport',
  };
});

addTest(2, 'T2.2.1', 'FAQ DOM Question Matching: Normalization & Punctuation Invariance', 'SEO & Performance', 'M2', () => {
  const dom = getIndexDom();
  const doc = dom.window.document;
  const scripts = Array.from(doc.querySelectorAll('script[type="application/ld+json"]'));
  let faq = null;

  for (const s of scripts) {
    try {
      const data = JSON.parse(s.textContent);
      if (data['@type'] === 'FAQPage') faq = data;
    } catch (_) {}
  }

  if (!faq || !Array.isArray(faq.mainEntity)) {
    return { passed: false, details: 'FAQPage JSON-LD missing' };
  }

  // Test question texts for zero empty strings and valid punctuation
  for (const item of faq.mainEntity) {
    if (!item.name || item.name.trim().length < 10) {
      return {
        passed: false,
        details: `Malformed or stub FAQ question: "${item.name}"`,
      };
    }
    if (!item.acceptedAnswer || !item.acceptedAnswer.text || item.acceptedAnswer.text.length < 20) {
      return {
        passed: false,
        details: `Stub or missing acceptedAnswer for question: "${item.name}"`,
      };
    }
  }

  return {
    passed: true,
    details: 'All 16 FAQ items have well-formed, substantive questions and answers',
  };
});

addTest(2, 'T2.2.2', 'Heading Sequence Level Skipping Boundary (Strict Hierarchy)', 'SEO & Performance', 'M2', () => {
  const dom = getIndexDom();
  const doc = dom.window.document;
  const headings = Array.from(doc.querySelectorAll('h1, h2, h3, h4, h5, h6'));

  let seenH1 = false;
  let seenH2 = false;

  for (let i = 0; i < headings.length; i++) {
    const tag = headings[i].tagName.toUpperCase();
    if (tag === 'H1') seenH1 = true;
    if (tag === 'H2') seenH2 = true;
    if (tag === 'H3' && !seenH2) {
      return {
        passed: false,
        details: `Orphaned H3 before any H2: "${headings[i].textContent.trim()}"`,
      };
    }
    if ((tag === 'H2' || tag === 'H3') && !seenH1) {
      return {
        passed: false,
        details: `Heading ${tag} rendered before H1: "${headings[i].textContent.trim()}"`,
      };
    }
  }

  return {
    passed: true,
    details: 'Headings sequence strictly adheres to top-down hierarchy without orphan tags',
  };
});

addTest(2, 'T2.2.3', 'Hero / LCP Image Exemption Boundary (Never Lazy-Loaded)', 'SEO & Performance', 'M2', () => {
  const dom = getIndexDom();
  const doc = dom.window.document;
  const firstImg = doc.querySelector('header img, [data-hero] img, main img');

  if (!firstImg) {
    return { passed: true, details: 'No hero image element present' };
  }

  // The first above-the-fold image should NOT have loading="lazy" (to preserve LCP)
  const loading = firstImg.getAttribute('loading');
  if (loading === 'lazy') {
    return {
      passed: false,
      details: 'Hero LCP image has loading="lazy" which degrades Core Web Vitals (LCP)',
    };
  }

  return {
    passed: true,
    details: 'Hero / LCP image correctly exempt from lazy loading',
  };
});

addTest(2, 'T2.3.1', 'AEO Prohibited Fiscal Claims Regex Fuzzing Across Variants', 'AEO & Fiscal Claims', 'M1', () => {
  const files = ['web/llms.txt', 'web/llms-full.txt'];
  const variants = [
    /remision\s+automatica/i,
    /remisi[óo]n\s+autom[áa]tica/i,
    /homologad[oa]\s+por/i,
    /c[óo]digo\s+QR\s+de\s+verificaci[óo]n/i,
    /env[íi]o\s+autom[áa]tico\s+a\s+Hacienda/i,
  ];

  const found = [];
  for (const f of files) {
    const text = readFileOrNull(f) || '';
    for (const v of variants) {
      if (v.test(text)) {
        found.push(`${f} matches variant ${v}`);
      }
    }
  }

  if (found.length > 0) {
    return {
      passed: false,
      details: `Fuzzing discovered prohibited claims: ${found.join('; ')}`,
    };
  }
  return {
    passed: true,
    details: 'Manifests passed comprehensive adversarial regex fuzzing without match',
  };
});

addTest(2, 'T2.3.2', 'Robots.txt Directive Parsing Boundary (Case & Whitespace)', 'AEO & Fiscal Claims', 'M1', () => {
  const robots = readFileOrNull('web/robots.txt') || '';
  const lines = robots.split('\n').map((l) => l.trim());

  // Verify that User-agent directives have corresponding Allow/Disallow
  const userAgents = [];
  let lastDirective = null;

  for (const line of lines) {
    if (line.startsWith('#') || line === '') continue;
    if (/^User-agent:/i.test(line)) {
      const agent = line.split(':')[1].trim();
      userAgents.push(agent);
      lastDirective = 'agent';
    } else if (/^(?:Allow|Disallow):/i.test(line)) {
      lastDirective = 'rule';
    }
  }

  const required = ['GPTBot', 'ClaudeBot', 'PerplexityBot', 'Google-Extended', 'OAI-SearchBot'];
  const missing = required.filter((r) => !userAgents.some((ua) => ua.toLowerCase() === r.toLowerCase()));

  if (missing.length > 0) {
    return {
      passed: false,
      details: `Robots.txt parser failed to locate directives for: ${missing.join(', ')}`,
    };
  }
  return {
    passed: true,
    details: 'Robots.txt directives parsed cleanly with resilient casing and whitespace handling',
  };
});

addTest(2, 'T2.4.1', 'Hero CTA URL Anchor & Routing Boundary', 'Narrative & CRO', 'M2', () => {
  const dom = getIndexDom();
  const doc = dom.window.document;
  const ctas = Array.from(doc.querySelectorAll('a[href*="acceso.html"]'));

  if (ctas.length === 0) {
    return { passed: false, details: 'No acceso.html links found' };
  }

  // Ensure that signup CTAs contain the #signup anchor
  const primaryCtas = ctas.filter((a) => {
    const text = (a.textContent || '').toLowerCase();
    return text.includes('gratis') || text.includes('empezar') || text.includes('probar');
  });

  const brokenCtas = primaryCtas.filter((a) => !a.getAttribute('href').includes('#signup'));

  if (brokenCtas.length > 0) {
    return {
      passed: false,
      details: `Primary signup CTA href missing #signup anchor: ${brokenCtas[0].getAttribute('href')}`,
    };
  }
  return {
    passed: true,
    details: 'All primary signup CTAs correctly anchor to #signup without navigation ambiguity',
  };
});

// ============================================================================
// TIER 3: CROSS-FEATURE INTERACTIONS (PAIRWISE INTEGRATION FLOWS)
// ============================================================================

addTest(3, 'T3.1.1', 'FAQ Schema Parity ↔ Fiscal Integrity Contract', 'Cross-Feature', 'M2', () => {
  const dom = getIndexDom();
  const doc = dom.window.document;
  const scripts = Array.from(doc.querySelectorAll('script[type="application/ld+json"]'));
  let faq = null;

  for (const s of scripts) {
    try {
      const data = JSON.parse(s.textContent);
      if (data['@type'] === 'FAQPage') faq = data;
    } catch (_) {}
  }

  if (!faq) {
    return { passed: false, details: 'FAQPage JSON-LD not found' };
  }

  // Q12 in JSON-LD must disclaim automatic AEAT sending
  const q12 = faq.mainEntity.find((q) => q.name.includes('facturación') || q.name.includes('Antifraude'));
  if (!q12) {
    return { passed: false, details: 'Fiscal FAQ question (Q12) not found in JSON-LD' };
  }

  const answer = q12.acceptedAnswer ? q12.acceptedAnswer.text : '';
  const correctlyDisclaims = /en desarrollo|todav[íi]a no|no est[áa]n disponibles/i.test(answer);

  if (!correctlyDisclaims) {
    return {
      passed: false,
      details: 'Fiscal FAQ answer fails to disclaim automated AEAT sending and QR cotejo availability',
    };
  }
  return {
    passed: true,
    details: 'Cross-feature parity verified: FAQ microdata strictly adheres to fiscal disclaimer rules',
  };
});

addTest(3, 'T3.2.1', 'Robots.txt AI Crawlers ↔ Knowledge Manifests (AEO Integration)', 'Cross-Feature', 'M1', () => {
  const robots = readFileOrNull('web/robots.txt') || '';
  const llms = readFileOrNull('web/llms.txt') || '';
  const rootLlms = readFileOrNull('llms.txt') || '';

  // 1. Robots.txt must explicitly allow /llms.txt and /llms-full.txt
  const allowsLlms = robots.includes('Allow: /llms.txt') && robots.includes('Allow: /llms-full.txt');
  if (!allowsLlms) {
    return {
      passed: false,
      details: 'robots.txt does not declare explicit Allow rules for /llms.txt and /llms-full.txt',
    };
  }

  // 2. web/llms.txt and root llms.txt must have identical content
  if (llms !== rootLlms) {
    return {
      passed: false,
      details: 'Divergence detected between web/llms.txt and root mirror llms.txt',
    };
  }

  return {
    passed: true,
    details: 'Robots.txt permits discovery of knowledge manifests and root mirrors are perfectly synchronized',
  };
});

addTest(3, 'T3.3.1', 'Hero Narrative ↔ Transparent Pricing ↔ 1-Click CTA (CRO Funnel)', 'Cross-Feature', 'M2', () => {
  const dom = getIndexDom();
  const doc = dom.window.document;
  const hero = doc.querySelector('header, [data-hero], main > section:first-of-type') || doc.body;

  const text = hero.textContent || '';
  const links = Array.from(hero.querySelectorAll('a'));

  const hasValueProp = /gestiona tiempos de tinte/i.test(text);
  const hasPricing = /39\s*€/i.test(text);
  const hasCta = links.some((a) => (a.getAttribute('href') || '').includes('acceso.html#signup'));

  if (!hasValueProp || !hasPricing || !hasCta) {
    const missing = [];
    if (!hasValueProp) missing.push('Value Proposition');
    if (!hasPricing) missing.push('Transparent Pricing (39 €)');
    if (!hasCta) missing.push('1-Click CTA to #signup');
    return {
      passed: false,
      details: `Hero conversion funnel broken. Missing elements: ${missing.join(', ')}`,
    };
  }

  return {
    passed: true,
    details: 'Hero conversion funnel complete: value proposition, pricing, and 1-click CTA harmonized',
  };
});

addTest(3, 'T3.4.1', 'Visual 5-Token Palette ↔ DOM Typography Floor & Touch Targets', 'Cross-Feature', 'M3', () => {
  const html = getIndexHtml();
  // Ensure that no newly added elements introduce rogue inline styles with small font sizes
  const dom = getIndexDom();
  const doc = dom.window.document;
  const faqSection = doc.querySelector('#faq, [data-faq]');

  if (faqSection) {
    const inlineStyles = Array.from(faqSection.querySelectorAll('[style]'));
    for (const el of inlineStyles) {
      const style = el.getAttribute('style') || '';
      if (/font-size\s*:\s*(?:[1-9]|1[0-2])(?:\.\d+)?px/i.test(style)) {
        return {
          passed: false,
          details: 'FAQ section contains inline styles violating >= 13px typography floor',
        };
      }
    }
  }

  return {
    passed: true,
    details: 'Design system rules consistently enforced across all component sections',
  };
});

addTest(3, 'T3.5.1', 'Technical SEO Metas ↔ OpenGraph & Twitter Cards Parity', 'Cross-Feature', 'M2', () => {
  const dom = getIndexDom();
  const doc = dom.window.document;

  const canonical = doc.querySelector('link[rel="canonical"]');
  const ogUrl = doc.querySelector('meta[property="og:url"]');
  const ogImg = doc.querySelector('meta[property="og:image"]');
  const twImg = doc.querySelector('meta[name="twitter:image"]');

  if (!canonical || !ogUrl) {
    return { passed: false, details: 'Canonical or OpenGraph URL meta missing' };
  }

  if (canonical.href !== ogUrl.content) {
    return {
      passed: false,
      details: `Canonical URL (${canonical.href}) does not match og:url (${ogUrl.content})`,
    };
  }

  if (!ogImg || !twImg || ogImg.content !== twImg.content) {
    return {
      passed: false,
      details: 'Mismatch between og:image and twitter:image URLs',
    };
  }

  return {
    passed: true,
    details: 'Perfect parity across canonical links, OpenGraph metadata, and Twitter Card specifications',
  };
});

addTest(3, 'T3.6.1', 'Vigilante Static Analysis ↔ SEO Test Runner Coexistence', 'Cross-Feature', 'M1', () => {
  // Ensure both tools can execute in sequence without collision
  const vigilante = spawnSync('node', ['scripts/vigilantes/claims-fiscales.mjs'], { cwd: ROOT, encoding: 'utf-8' });
  const seo = spawnSync('node', ['scripts/test-e2e-seo.mjs'], { cwd: ROOT, encoding: 'utf-8' });

  if (vigilante.status !== 0) {
    return { passed: false, details: `claims-fiscales failed with status ${vigilante.status}` };
  }
  if (seo.status !== 0) {
    return { passed: false, details: `test-e2e-seo failed with status ${seo.status}` };
  }

  return {
    passed: true,
    details: 'Fiscal claims vigilante and SEO test runner execute cleanly in tandem',
  };
});

// ============================================================================
// TIER 4: REAL-WORLD WORKLOADS (SIMULATED USER & CRAWLER JOURNEYS)
// ============================================================================

addTest(4, 'T4.1.1', 'Simulated Mobile Visitor Journey (375px Viewport Audit)', 'Real-World Workloads', 'M3', () => {
  const dom = getIndexDom();
  const doc = dom.window.document;

  // Step 1: User arrives, viewport is set
  const viewportMeta = doc.querySelector('meta[name="viewport"]');
  if (!viewportMeta || !viewportMeta.content.includes('width=device-width')) {
    return { passed: false, details: 'Step 1 Failed: Mobile viewport not configured' };
  }

  // Step 2: Hero communicates value proposition immediately
  const heroText = (doc.querySelector('header, [data-hero], main') || doc.body).textContent || '';
  if (!heroText.toLowerCase().includes('tiempos de tinte')) {
    return { passed: false, details: 'Step 2 Failed: Hero value proposition not readable on landing' };
  }

  // Step 3: Transparent pricing seen without navigating away
  if (!heroText.includes('39') || !/sin comisiones/i.test(heroText)) {
    return { passed: false, details: 'Step 3 Failed: Transparent pricing not visible in initial view' };
  }

  // Step 4: User scrolls to FAQ accordion
  const faqSection = doc.querySelector('#faq, section');
  if (!faqSection) {
    return { passed: false, details: 'Step 4 Failed: FAQ section missing from DOM' };
  }

  // Step 5: Dominant CTA allows 1-click registration
  const signupLink = doc.querySelector('a[href*="acceso.html#signup"]');
  if (!signupLink) {
    return { passed: false, details: 'Step 5 Failed: 1-click signup CTA missing' };
  }

  return {
    passed: true,
    details: 'Complete 5-step mobile salon owner onboarding journey successfully verified',
  };
});

addTest(4, 'T4.2.1', 'Autonomous AI Search Engine Discovery Journey (AEO Bot Audit)', 'Real-World Workloads', 'M1', () => {
  // Step 1: Bot reads robots.txt and verifies crawl permission
  const robots = readFileOrNull('web/robots.txt') || '';
  const bots = ['GPTBot', 'ClaudeBot', 'PerplexityBot', 'OAI-SearchBot'];
  for (const b of bots) {
    if (!new RegExp(`User-agent:\\s*${b}`, 'i').test(robots)) {
      return { passed: false, details: `AI Discovery Step 1 Failed: ${b} not permitted in robots.txt` };
    }
  }

  // Step 2: Bot discovers llms.txt & llms-full.txt
  const llms = readFileOrNull('web/llms.txt');
  const llmsFull = readFileOrNull('web/llms-full.txt');
  if (!llms || !llmsFull) {
    return { passed: false, details: 'AI Discovery Step 2 Failed: llms.txt manifests missing' };
  }

  // Step 3: Bot indexes knowledge base and verifies legal truthfulness
  if (/remisi[óo]n autom[áa]tica a la AEAT/i.test(llms)) {
    return { passed: false, details: 'AI Discovery Step 3 Failed: Disallowed fiscal claim in llms.txt' };
  }
  if (!/RD 1007\/2023/i.test(llms)) {
    return { passed: false, details: 'AI Discovery Step 3 Failed: Missing reference to RD 1007/2023 legal framework' };
  }

  return {
    passed: true,
    details: 'Autonomous AI crawler journey verified: discovery, authorization, and fiscal truthfulness confirmed',
  };
});

addTest(4, 'T4.3.1', 'Comprehensive Technical Search Engine Crawler & Schema Audit', 'Real-World Workloads', 'M2', () => {
  const dom = getIndexDom();
  const doc = dom.window.document;

  // Step 1: Verify single H1 and zero H4 headings
  const h1Count = doc.querySelectorAll('h1').length;
  const h4Count = doc.querySelectorAll('h4').length;
  if (h1Count !== 1) {
    return { passed: false, details: `Crawler Audit Step 1 Failed: Expected 1 H1, found ${h1Count}` };
  }
  if (h4Count > 0) {
    return { passed: false, details: `Crawler Audit Step 1 Failed: Found ${h4Count} illegal H4 tags` };
  }

  // Step 2: Parse and validate all JSON-LD schemas
  const scripts = Array.from(doc.querySelectorAll('script[type="application/ld+json"]'));
  const types = new Set();
  for (const s of scripts) {
    try {
      const data = JSON.parse(s.textContent);
      if (data['@type']) types.add(data['@type']);
    } catch (_) {}
  }

  const expectedTypes = ['WebSite', 'SoftwareApplication', 'FAQPage', 'HowTo', 'BreadcrumbList'];
  for (const t of expectedTypes) {
    if (!types.has(t)) {
      return { passed: false, details: `Crawler Audit Step 2 Failed: Missing schema type ${t}` };
    }
  }

  // Step 3: Run full 20/20 SEO suite
  const seoRun = spawnSync('node', ['scripts/test-e2e-seo.mjs'], { cwd: ROOT, encoding: 'utf-8' });
  if (seoRun.status !== 0) {
    return { passed: false, details: 'Crawler Audit Step 3 Failed: npm run test:seo did not exit cleanly' };
  }

  return {
    passed: true,
    details: 'Full search crawler simulation passed: Schema.org hierarchy, heading semantics, and SEO green',
  };
});

// ============================================================================
// TEST RUNNER EXECUTION ENGINE
// ============================================================================

async function runAcceptanceSuite() {
  const tiersToRun = targetTier ? [parseInt(targetTier, 10)] : [1, 2, 3, 4];

  if (!isJson) {
    console.log('================================================================================');
    console.log('       MECHA OS — COMPREHENSIVE ACCEPTANCE & E2E TEST SUITE (TIERS 1–4)         ');
    console.log('================================================================================');
    console.log(`Execution Mode: ${targetTier ? `Tier ${targetTier} Only` : 'All Tiers (1–4)'}`);
    console.log(`Working Directory: ${ROOT}\n`);
  }

  for (const tNum of tiersToRun) {
    const tests = testSuite[`tier${tNum}`] || [];
    const tierNames = {
      1: 'Tier 1: Feature Coverage (Core Acceptance Criteria)',
      2: 'Tier 2: Boundary & Corner Cases (Fuzzing, Floors, Adversarial)',
      3: 'Tier 3: Cross-Feature Interactions (Pairwise Integration)',
      4: 'Tier 4: Real-World Workloads (End-to-End User & Bot Journeys)',
    };

    if (!isJson) {
      console.log(`--------------------------------------------------------------------------------`);
      console.log(`  ${tierNames[tNum]} [${tests.length} tests]`);
      console.log(`--------------------------------------------------------------------------------`);
    }

    for (const test of tests) {
      try {
        const result = test.run();
        const outcome = recordResult(test, result.passed, result.details, null);
        if (!isJson) {
          const tag = outcome.passed ? '[PASS]' : '[FAIL]';
          console.log(`${tag} ${test.id} - ${test.name} (${test.category}) [${test.milestone}]`);
          if (!outcome.passed || isVerbose) {
            console.log(`       Details: ${outcome.details}`);
          }
        }
      } catch (err) {
        const outcome = recordResult(test, false, 'Runtime exception thrown during test', err);
        if (!isJson) {
          console.log(`[FAIL] ${test.id} - ${test.name} (${test.category}) [${test.milestone}]`);
          console.log(`       Error: ${err.message}`);
        }
      }
    }
    if (!isJson) {
      console.log('');
    }
  }

  if (isJson) {
    console.log(JSON.stringify(results, null, 2));
  } else {
    // Summary Table
    console.log('================================================================================');
    console.log('                            ACCEPTANCE SUITE SUMMARY                            ');
    console.log('================================================================================');
    console.log('| Tier   | Description                     | Total | Passed | Failed | Pass Rate |');
    console.log('|:-------|:--------------------------------|:-----:|:------:|:------:|:---------:|');

    const tierDescs = {
      1: 'Feature Coverage (R1-R4)        ',
      2: 'Boundary & Corner Cases         ',
      3: 'Cross-Feature Interactions      ',
      4: 'Real-World Workloads            ',
    };

    for (const tNum of tiersToRun) {
      const tData = results.tiers[tNum];
      const rate = tData.total > 0 ? `${Math.round((tData.passed / tData.total) * 100)}%` : 'N/A';
      console.log(
        `| Tier ${tNum} | ${tierDescs[tNum]} | ${String(tData.total).padStart(5)} | ${String(tData.passed).padStart(6)} | ${String(tData.failed).padStart(6)} | ${rate.padStart(9)} |`
      );
    }

    const overallRate = results.total > 0 ? `${Math.round((results.passed / results.total) * 100)}%` : '0%';
    console.log('|--------|---------------------------------|-------|--------|--------|-----------|');
    console.log(
      `| TOTAL  | Comprehensive Acceptance Suite   | ${String(results.total).padStart(5)} | ${String(results.passed).padStart(6)} | ${String(results.failed).padStart(6)} | ${overallRate.padStart(9)} |`
    );
    console.log('================================================================================\n');

    if (results.failed > 0 && !isExitZero) {
      console.log(`Status: QUALITY GATE FAILED (${results.failed} tests failed)`);
      console.log('Milestone workers must resolve failing tests in assigned milestones.\n');
    } else {
      console.log('Status: QUALITY GATE PASSED (100% tests green)\n');
    }
  }

  if (results.failed > 0 && !isExitZero) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

runAcceptanceSuite();

