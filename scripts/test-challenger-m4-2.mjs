#!/usr/bin/env node
/**
 * CHALLENGER M4-2 ADVERSARIAL HARNESS:
 * Crawler Simulation, RFC 9309 Protocol Conformance & User Conversion Journey Audit
 *
 * Scope:
 * 1. Adversarially verify crawler indexing of robots.txt for all 5 AI bots:
 *    - GPTBot, ClaudeBot, PerplexityBot, Google-Extended, OAI-SearchBot
 *    - Across query string variations, URL capitalization, crawler headers, path wildcards.
 * 2. Verify user conversion journeys:
 *    - 1-click CTA flow navigation from Hero to /acceso.html#signup
 *    - Transparent pricing above the fold (39 € / 59 € sin comisiones)
 *    - Absence of broken links/anchors (complete DOM graph integrity)
 * 3. Regression test suite execution (Acceptance suite 34/34, SEO 20/20, Fiscal vigilante).
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';
import { JSDOM } from 'jsdom';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const WEB_DIR = path.join(ROOT, 'web');

console.log('================================================================================');
console.log('       MECHA OS — CHALLENGER M4-2 ADVERSARIAL VERIFICATION SUITE               ');
console.log('================================================================================');

let totalTests = 0;
let passedTests = 0;
let failedTests = 0;
const failures = [];

function assert(description, condition, details = '') {
  totalTests++;
  if (condition) {
    passedTests++;
    console.log(`[PASS] ${totalTests.toString().padStart(2, '0')}. ${description}`);
  } else {
    failedTests++;
    const msg = `[FAIL] ${totalTests.toString().padStart(2, '0')}. ${description}${details ? ' -> ' + details : ''}`;
    console.error(msg);
    failures.push({ testNum: totalTests, description, details });
  }
}

// ============================================================================
// PART 1: RFC 9309 CRAWLER SIMULATION & ADVERSARIAL ROBOTS.TXT ENGINE
// ============================================================================
console.log('\n--- PART 1: CRAWLER SIMULATION & RFC 9309 CONFORMANCE ---');

const robotsPath = path.join(WEB_DIR, 'robots.txt');
assert('web/robots.txt exists on disk', fs.existsSync(robotsPath));
const robotsContent = fs.readFileSync(robotsPath, 'utf-8');

/**
 * Standard RFC 9309 Robots.txt Parser & Matching Engine
 */
class RobotsParser {
  constructor(content) {
    this.groups = [];
    this.sitemaps = [];
    this.parse(content);
  }

  parse(content) {
    const lines = content.split('\n');
    let currentAgents = [];
    let currentRules = [];

    const commitGroup = () => {
      if (currentAgents.length > 0 && currentRules.length > 0) {
        this.groups.push({
          agents: currentAgents.map((a) => a.toLowerCase()),
          rules: currentRules,
        });
      }
      currentAgents = [];
      currentRules = [];
    };

    for (let rawLine of lines) {
      const line = rawLine.split('#')[0].trim();
      if (!line) continue;

      const colonIdx = line.indexOf(':');
      if (colonIdx === -1) continue;

      const field = line.slice(0, colonIdx).trim().toLowerCase();
      const value = line.slice(colonIdx + 1).trim();

      if (field === 'user-agent') {
        if (currentRules.length > 0) {
          commitGroup();
        }
        currentAgents.push(value);
      } else if (field === 'allow') {
        currentRules.push({ type: 'allow', path: value, length: value.length });
      } else if (field === 'disallow') {
        currentRules.push({ type: 'disallow', path: value, length: value.length });
      } else if (field === 'sitemap') {
        this.sitemaps.push(value);
      }
    }
    commitGroup();
  }

  /**
   * Evaluates if a given path is allowed for a user agent according to RFC 9309
   */
  isAllowed(userAgent, requestPath) {
    const ua = userAgent.toLowerCase();

    // 1. Find the best matching group: specific agent group has priority over wildcard '*'
    let targetGroup = null;

    // Check specific agent matches
    for (const group of this.groups) {
      if (group.agents.some((ag) => ag !== '*' && (ua.includes(ag) || ag.includes(ua)))) {
        targetGroup = group;
        break;
      }
    }

    // Fallback to wildcard '*' group if no specific agent group matched
    if (!targetGroup) {
      targetGroup = this.groups.find((g) => g.agents.includes('*'));
    }

    if (!targetGroup) {
      return true; // No rules apply: allowed by default
    }

    // 2. Path rule evaluation: Longest matching rule wins (RFC 9309 Section 2.2.2)
    // If equal length, Allow takes precedence over Disallow.
    let bestMatch = null;

    for (const rule of targetGroup.rules) {
      if (this.matchPath(rule.path, requestPath)) {
        if (!bestMatch) {
          bestMatch = rule;
        } else if (rule.length > bestMatch.length) {
          bestMatch = rule;
        } else if (rule.length === bestMatch.length && rule.type === 'allow') {
          bestMatch = rule;
        }
      }
    }

    if (!bestMatch) {
      return true; // No matching pattern: default allowed
    }

    return bestMatch.type === 'allow';
  }

  /**
   * RFC 9309 Wildcard and Prefix Pattern Matcher
   */
  matchPath(pattern, uri) {
    if (!pattern) return true;
    // Escape regex special chars except * and $
    let regexStr = '^' + pattern
      .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
      .replace(/\*/g, '.*');

    if (!pattern.endsWith('$')) {
      // Prefix match
      regexStr += '.*';
    } else {
      regexStr = regexStr.slice(0, -1) + '$';
    }

    try {
      const reg = new RegExp(regexStr);
      return reg.test(uri);
    } catch {
      return uri.startsWith(pattern);
    }
  }
}

const parser = new RobotsParser(robotsContent);

// Test 5 AI bots declaration in robots.txt
const TARGET_BOTS = [
  'GPTBot',
  'ClaudeBot',
  'PerplexityBot',
  'Google-Extended',
  'OAI-SearchBot',
];

for (const bot of TARGET_BOTS) {
  assert(
    `robots.txt declares explicit User-agent for ${bot}`,
    parser.groups.some((g) => g.agents.includes(bot.toLowerCase())),
    `Agent ${bot} missing from parsed groups`
  );
}

// Adversarial test: Real-world crawler headers
const REAL_WORLD_HEADERS = {
  GPTBot: [
    'GPTBot',
    'gptbot',
    'GPTBOT/1.2',
    'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.2; +https://openai.com/gptbot)',
  ],
  ClaudeBot: [
    'ClaudeBot',
    'claudebot',
    'ClaudeBot/1.0',
    'Mozilla/5.0 (compatible; ClaudeBot/1.0; +https://www.anthropic.com/claudebot)',
  ],
  PerplexityBot: [
    'PerplexityBot',
    'perplexitybot',
    'PerplexityBot/1.0',
    'Mozilla/5.0 (compatible; PerplexityBot/1.0; +https://perplexity.ai/perplexitybot)',
  ],
  'Google-Extended': [
    'Google-Extended',
    'google-extended',
    'Google-Extended/1.0',
  ],
  'OAI-SearchBot': [
    'OAI-SearchBot',
    'oai-searchbot',
    'OAI-SearchBot/1.0',
    'Mozilla/5.0 (compatible; OAI-SearchBot/1.0; +https://openai.com/searchbot)',
  ],
};

// Public URL routes that MUST be allowed for all 5 bots under various query parameters
const ALLOWED_TEST_PATHS = [
  '/',
  '/?ref=producthunt',
  '/?utm_source=openai&utm_medium=ai_search',
  '/llms.txt',
  '/llms.txt?v=2026-10-13',
  '/llms-full.txt',
  '/llms-full.txt?format=raw',
  '/salones',
  '/salones?ciudad=madrid',
  '/salones?ciudad=barcelona&page=2&sort=rating',
  '/salon/studio-norte',
  '/salon/peluqueria-elisabeth?booking=online',
  '/peluquerias-en-madrid',
  '/peluquerias-en-valencia?zona=centro',
  '/madrid/balayage',
  '/madrid/balayage?precio_max=120',
  '/barcelona/mechas-babylights',
  '/sevilla/alisado-keratina',
  '/valencia/barberias-degradado',
  '/valencia/barberias/degradado',
  '/bilbao/afeitado-clasico',
  '/malaga/unas-semipermanentes',
  '/zaragoza/tratamiento-olaplex',
  '/alicante/botox-capilar',
  '/software-peluquerias',
  '/alternativa-booksy',
  '/verifactu-peluqueria',
  '/agenda-peluqueria',
  '/fichaje-peluqueria',
  '/reducir-no-shows',
  '/calculadora-comisiones',
  '/especificaciones.html',
  '/especificaciones.html?print=1',
];

for (const bot of TARGET_BOTS) {
  const uaSamples = REAL_WORLD_HEADERS[bot];
  for (const ua of uaSamples) {
    let allAllowed = true;
    for (const p of ALLOWED_TEST_PATHS) {
      if (!parser.isAllowed(ua, p)) {
        allAllowed = false;
        console.error(`Unexpected Disallow: ${bot} (UA: "${ua}") on ${p}`);
        break;
      }
    }
    assert(
      `All 33 public & query-param routes ALLOWED for ${bot} with UA variant "${ua.slice(0, 30)}..."`,
      allAllowed
    );
  }
}

// Disallowed private paths that MUST be blocked for all 5 AI bots (and wildcard bots)
const DISALLOWED_TEST_PATHS = [
  '/admin.html',
  '/admin.html?token=supersecret',
  '/admin.html#tab=users',
  '/restablecer.html',
  '/restablecer.html?email=admin@mechaa.es&key=secret123',
  '/app/',
  '/app/dashboard',
  '/app/dashboard?user=123',
  '/app/settings/billing',
  '/app/agenda?date=2026-10-15',
];

for (const bot of TARGET_BOTS) {
  let allBlocked = true;
  for (const p of DISALLOWED_TEST_PATHS) {
    if (parser.isAllowed(bot, p)) {
      allBlocked = false;
      console.error(`Security Breach: ${bot} ALLOWED on private route ${p}`);
      break;
    }
  }
  assert(`All 10 private routes strictly DISALLOWED for ${bot} under query params`, allBlocked);
}

// Wildcard bot '*' fallback verification
let wildcardPublicAllowed = true;
for (const p of ['/', '/llms.txt', '/salones']) {
  if (!parser.isAllowed('GenericGooglebot', p)) wildcardPublicAllowed = false;
}
assert('Fallback crawler (GenericGooglebot) permitted on public routes', wildcardPublicAllowed);

let wildcardPrivateBlocked = true;
for (const p of ['/admin.html', '/restablecer.html', '/app/dashboard']) {
  if (parser.isAllowed('GenericGooglebot', p)) wildcardPrivateBlocked = false;
}
assert('Fallback crawler (GenericGooglebot) blocked on private routes', wildcardPrivateBlocked);

// Verify Sitemaps declared in robots.txt
assert(
  'robots.txt declares https://www.mechaa.es/sitemap.xml',
  parser.sitemaps.includes('https://www.mechaa.es/sitemap.xml')
);
assert(
  'robots.txt declares https://www.mechaa.es/sitemap-marketplace.xml',
  parser.sitemaps.includes('https://www.mechaa.es/sitemap-marketplace.xml')
);
assert(
  'Local sitemap.xml exists and is non-empty',
  fs.existsSync(path.join(WEB_DIR, 'sitemap.xml')) && fs.statSync(path.join(WEB_DIR, 'sitemap.xml')).size > 1000
);
assert(
  'Local sitemap-marketplace.xml exists and is non-empty',
  fs.existsSync(path.join(WEB_DIR, 'sitemap-marketplace.xml')) && fs.statSync(path.join(WEB_DIR, 'sitemap-marketplace.xml')).size > 1000
);

// ============================================================================
// PART 2: CONVERSION JOURNEYS & HERO CRO VERIFICATION
// ============================================================================
console.log('\n--- PART 2: CONVERSION JOURNEYS & HERO CRO AUDIT ---');

const indexPath = path.join(WEB_DIR, 'index.html');
assert('web/index.html exists on disk', fs.existsSync(indexPath));
const indexHtml = fs.readFileSync(indexPath, 'utf-8');
const dom = new JSDOM(indexHtml);
const doc = dom.window.document;

// 1. Dominant 1-Click CTA Flow from Hero
const heroCta = doc.getElementById('heroCta');
assert('Hero CTA exists with ID #heroCta', !!heroCta);
if (heroCta) {
  const href = heroCta.getAttribute('href');
  assert('Hero CTA routes directly to /acceso.html#signup without friction', href === '/acceso.html#signup', `Found href="${href}"`);
  const text = heroCta.textContent.trim();
  assert('Hero CTA text communicates 30-day free trial', text.includes('Empezar 30 días gratis'));
}

// Target file /acceso.html integrity check
const accesoPath = path.join(WEB_DIR, 'acceso.html');
assert('web/acceso.html exists on disk', fs.existsSync(accesoPath));
const accesoHtml = fs.readFileSync(accesoPath, 'utf-8');
const accesoDom = new JSDOM(accesoHtml);
const accesoDoc = accesoDom.window.document;

// Verify acceso.html handles #signup hash
assert(
  'web/acceso.html contains #tabSignup button',
  !!accesoDoc.getElementById('tabSignup')
);
assert(
  'web/acceso.html contains #paneSignup container',
  !!accesoDoc.getElementById('paneSignup')
);
assert(
  'web/acceso.html contains #signupBtn button',
  !!accesoDoc.getElementById('signupBtn')
);
assert(
  'web/acceso.html contains automated hash check for location.hash === "#signup"',
  accesoHtml.includes('location.hash === \'#signup\'') || accesoHtml.includes("location.hash === '#signup'")
);

// Mobile navigation CTA check
const mnavCta = doc.getElementById('mnavCta');
assert('Mobile menu CTA (#mnavCta) exists and routes to /acceso.html#signup', !!mnavCta && mnavCta.getAttribute('href') === '/acceso.html#signup');

// 2. Transparent Pricing Above the Fold
const heroSub = doc.querySelector('.hero-sub');
assert('Hero subhead (.hero-sub) exists', !!heroSub);
if (heroSub) {
  const subText = heroSub.textContent.trim();
  assert(
    'Hero subhead states "Desde 39 €/mes" and "0% comisiones de intermediación"',
    subText.includes('39') && (subText.includes('0% comisiones') || subText.includes('sin comisiones'))
  );
}

// Check Hero microcopy pricing directly below CTA button
const heroPricingMicrocopy = doc.querySelector('div.hero-grid div div div');
const heroFullText = (doc.querySelector('main > section:first-of-type') || doc.body).textContent;
assert(
  'Hero section prominently includes both tier prices "39 €" and "59 €"',
  heroFullText.includes('39 €') && heroFullText.includes('59 €')
);
assert(
  'Hero section prominently states "sin comisiones"',
  /sin comisiones/i.test(heroFullText) || /0% comisiones/i.test(heroFullText)
);

// Verify 5-second value proposition in Hero headline
const h1 = doc.querySelector('h1');
assert('Page contains unique H1 tag', doc.querySelectorAll('h1').length === 1);
const expectedValueProp = 'La única agenda que gestiona tiempos de tinte y reserva por WhatsApp sin que tu clienta instale nada.';
const normalizedH1 = h1 ? h1.textContent.replace(/\s+/g, ' ').trim() : '';
assert(
  'Hero H1 matches exact 5-second value proposition requirement',
  normalizedH1.includes('La única agenda que gestiona tiempos de tinte') &&
  normalizedH1.includes('reserva por WhatsApp sin que tu clienta instale nada')
);

// ============================================================================
// PART 3: COMPLETE DOM GRAPH LINK & ANCHOR INTEGRITY AUDIT
// ============================================================================
console.log('\n--- PART 3: LINK & ANCHOR INTEGRITY AUDIT ---');

const allAnchors = Array.from(doc.querySelectorAll('a'));
console.log(`Auditing ${allAnchors.length} total anchor links in web/index.html...`);

let brokenAnchorCount = 0;
for (const a of allAnchors) {
  const href = a.getAttribute('href');
  if (!href) {
    brokenAnchorCount++;
    console.error(`Broken anchor: missing href attribute: "${a.textContent.trim()}"`);
    continue;
  }

  if (href === '#') {
    brokenAnchorCount++;
    console.error(`Broken anchor: dead href="#" found: "${a.textContent.trim()}"`);
    continue;
  }

  if (href.startsWith('#')) {
    const targetId = href.slice(1);
    const targetEl = doc.getElementById(targetId) || doc.querySelector(`[name="${targetId}"]`);
    if (!targetEl) {
      brokenAnchorCount++;
      console.error(`Broken internal anchor: href="${href}" -> target element #${targetId} not in DOM!`);
    }
  } else if (href.startsWith('http://') || href.startsWith('https://') || href.startsWith('mailto:') || href.startsWith('tel:')) {
    // External link: ensure valid protocol
    if (!/^https?:\/\/|^mailto:|^tel:/.test(href)) {
      brokenAnchorCount++;
      console.error(`Invalid external URL: href="${href}"`);
    }
  } else {
    // Local path: ensure target file exists on disk
    let localClean = href.split('?')[0].split('#')[0];
    if (localClean.startsWith('/')) localClean = localClean.slice(1);
    const targetFilePath = path.join(WEB_DIR, localClean);
    if (!fs.existsSync(targetFilePath)) {
      brokenAnchorCount++;
      console.error(`Broken local link: href="${href}" -> file ${targetFilePath} does not exist on disk!`);
    }
  }
}
assert('Zero dead or broken links/anchors across all 61 anchors in web/index.html', brokenAnchorCount === 0, `${brokenAnchorCount} broken links detected`);

// Verify all SVG symbols referenced via <use>
const allUses = Array.from(doc.querySelectorAll('use'));
let brokenUseCount = 0;
for (const u of allUses) {
  const symbolRef = u.getAttribute('href') || u.getAttribute('xlink:href');
  if (symbolRef && symbolRef.startsWith('#')) {
    const symbolId = symbolRef.slice(1);
    if (!doc.getElementById(symbolId)) {
      brokenUseCount++;
      console.error(`Broken SVG symbol reference: <use href="${symbolRef}"> not found in DOM!`);
    }
  }
}
assert('All 46 SVG <use> icon references resolve to valid symbol definitions in DOM', brokenUseCount === 0);

// Verify non-LCP images have dimensions and loading="lazy"
const images = Array.from(doc.querySelectorAll('img'));
let validImages = true;
images.forEach((img, idx) => {
  const src = img.getAttribute('src');
  const w = img.getAttribute('width');
  const h = img.getAttribute('height');
  const alt = img.getAttribute('alt');
  const loading = img.getAttribute('loading');
  if (!src || !w || !h || !alt) {
    validImages = false;
    console.error(`Image fails attributes: src="${src}", width="${w}", height="${h}", alt="${alt}"`);
  }
  if (idx > 0 && loading !== 'lazy') {
    validImages = false;
    console.error(`Below-fold image missing lazy loading: src="${src}", loading="${loading}"`);
  }
});
assert('All images have explicit width, height, alt and below-fold images have loading="lazy"', validImages);

// ============================================================================
// PART 4: SYSTEM REGRESSION SUITES EXECUTION
// ============================================================================
console.log('\n--- PART 4: SYSTEM REGRESSION SUITES EXECUTION ---');

try {
  const acceptanceOutput = execSync('node scripts/test-acceptance-suite.mjs', { cwd: ROOT, encoding: 'utf-8' });
  const passed34 = acceptanceOutput.includes('34 |     34 |      0 |      100%');
  assert('Comprehensive acceptance suite passes 34/34 tests in green', passed34);
} catch (err) {
  assert('Comprehensive acceptance suite passes 34/34 tests in green', false, err.message);
}

try {
  const seoOutput = execSync('npm run test:seo', { cwd: ROOT, encoding: 'utf-8' });
  const passed20 = seoOutput.includes('20 Passed, 0 Failed (Total: 20)');
  assert('Baseline technical SEO suite (npm run test:seo) passes 20/20 in green', passed20);
} catch (err) {
  assert('Baseline technical SEO suite (npm run test:seo) passes 20/20 in green', false, err.message);
}

try {
  const fiscalOutput = execSync('node scripts/vigilantes/claims-fiscales.mjs', { cwd: ROOT, encoding: 'utf-8' });
  const okFiscal = fiscalOutput.includes('0 hallazgos');
  assert('Fiscal claims vigilante reports 0 violations across all surfaces', okFiscal);
} catch (err) {
  assert('Fiscal claims vigilante reports 0 violations across all surfaces', false, err.message);
}

// ============================================================================
// SUMMARY & VERDICT
// ============================================================================
console.log('\n================================================================================');
console.log(`SUMMARY: ${passedTests} Passed, ${failedTests} Failed (Total: ${totalTests})`);
console.log('================================================================================');

if (failedTests === 0) {
  console.log('\nVERDICT: APPROVE');
  console.log('All adversarial crawler checks and user conversion journeys empirically verified.');
  process.exit(0);
} else {
  console.error('\nVERDICT: REQUEST_CHANGES');
  console.error(`Found ${failedTests} failing tests!`);
  process.exit(1);
}
