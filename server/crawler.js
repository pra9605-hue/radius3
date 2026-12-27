import * as cheerio from 'cheerio';
import { computeCompleteness, computePersonas, normalizePhone } from './classifier.js';
import { safeFetchText, sanitizeHttpUrl } from './utils/netSafety.js';

const CRAWLER_UA = 'Radius3LocationExplorer/1.0 (+http://localhost:3001; polite civic lookup)';
const CRAWLER_TOKEN = 'radius3locationexplorer';

/**
 * Lightweight RFC-9309 robots.txt rule parser (wildcard + longest-match Allow/Disallow).
 */
export function parseRobotsTxt(text, userAgentToken = CRAWLER_TOKEN) {
  if (!text || typeof text !== 'string') return [];
  const groups = [];
  let currentAgents = [];
  let currentRules = [];
  let seenDirectiveInGroup = false;

  const flush = () => {
    if (currentAgents.length > 0 && currentRules.length > 0) {
      groups.push({ agents: currentAgents, rules: currentRules });
    }
    currentAgents = [];
    currentRules = [];
    seenDirectiveInGroup = false;
  };

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.split('#')[0].trim();
    if (!line) continue;
    const colon = line.indexOf(':');
    if (colon === -1) continue;
    const key = line.slice(0, colon).trim().toLowerCase();
    const val = line.slice(colon + 1).trim();

    if (key === 'user-agent') {
      if (seenDirectiveInGroup) flush();
      currentAgents.push(val.toLowerCase());
    } else if (key === 'allow' || key === 'disallow') {
      seenDirectiveInGroup = true;
      if (val !== '') {
        currentRules.push({ type: key, pattern: val });
      }
    }
  }
  flush();

  const target = userAgentToken.toLowerCase();
  const specific = groups.filter((g) => g.agents.some((a) => a !== '*' && target.includes(a)));
  const chosen = specific.length > 0 ? specific : groups.filter((g) => g.agents.includes('*'));
  return chosen.flatMap((g) => g.rules);
}

function robotsPatternToRegex(pattern) {
  const anchoredEnd = pattern.endsWith('$');
  const body = anchoredEnd ? pattern.slice(0, -1) : pattern;
  const escaped = body.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
  return new RegExp(`^${escaped}${anchoredEnd ? '$' : ''}`);
}

export function isAllowedByRobots(rules, pathAndQuery = '/') {
  if (!rules || rules.length === 0) return true;
  let bestMatch = null;

  for (const rule of rules) {
    try {
      const rx = robotsPatternToRegex(rule.pattern);
      if (rx.test(pathAndQuery)) {
        if (
          !bestMatch ||
          rule.pattern.length > bestMatch.pattern.length ||
          (rule.pattern.length === bestMatch.pattern.length && rule.type === 'allow')
        ) {
          bestMatch = rule;
        }
      }
    } catch {
      // Ignore malformed pattern
    }
  }

  return !bestMatch || bestMatch.type === 'allow';
}

function detectBotChallenge(status, html) {
  if (status === 403 || status === 429 || status === 503) {
    return true;
  }
  if (!html) return false;
  const lower = html.slice(0, 12000).toLowerCase();
  return (
    lower.includes('cf-browser-verification') ||
    lower.includes('just a moment...') ||
    lower.includes('attention required! | cloudflare') ||
    lower.includes('verify you are human') ||
    lower.includes('g-recaptcha') ||
    lower.includes('hcaptcha.com/1/api.js') ||
    lower.includes('challenges.cloudflare.com/turnstile')
  );
}

function flattenJsonLdNodes(parsed) {
  const nodes = [];
  const visit = (item) => {
    if (!item || typeof item !== 'object') return;
    if (Array.isArray(item)) {
      item.forEach(visit);
      return;
    }
    nodes.push(item);
    if (Array.isArray(item['@graph'])) visit(item['@graph']);
  };
  visit(parsed);
  return nodes;
}

function collectNames(val, out) {
  if (!val) return;
  if (typeof val === 'string') {
    const clean = val.replace(/\s+/g, ' ').trim();
    if (clean.length >= 2 && clean.length <= 55) out.push(clean);
    return;
  }
  if (Array.isArray(val)) {
    for (const item of val.slice(0, 12)) collectNames(item, out);
    return;
  }
  if (typeof val === 'object') {
    if (val.name) collectNames(val.name, out);
    if (val.hasMenuItem) collectNames(val.hasMenuItem, out);
    if (val.hasMenuSection) collectNames(val.hasMenuSection, out);
    if (val.itemOffered) collectNames(val.itemOffered, out);
    if (val.offers) collectNames(val.offers, out);
  }
}

function cleanProductPhrase(str) {
  const s = String(str || '')
    .replace(/\s+/g, ' ')
    .replace(/^[\-•*·\d.)\s]+/, '')
    .trim();
  if (s.length < 3 || s.length > 48) return null;
  if (/^(home|about|contact|menu|order|login|sign in|cart|privacy|terms|copyright|read more|learn more|view all|facebook|instagram|twitter|youtube|whatsapp|gallery|blog|careers|faq|directions|call now|book now)$/i.test(s)) {
    return null;
  }
  if (/^https?:\/\//i.test(s) || /@/.test(s)) return null;
  return s;
}

/**
 * Extracts real structured data (rating, phone, email, WhatsApp, products/menu, hours, description, image)
 * from an HTML page using Cheerio.
 */
export function extractPageData(html, baseUrl) {
  const $ = cheerio.load(html);

  let rating = null;
  let reviewCount = null;
  let phone = null;
  let email = null;
  let whatsapp = null;
  let description = null;
  let priceRange = null;
  let openingHours = null;
  let imageUrl = null;
  const products = [];

  // 1. JSON-LD Schema.org extraction
  $('script[type="application/ld+json"]').each((_, el) => {
    const raw = $(el).html();
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw.trim());
      const nodes = flattenJsonLdNodes(parsed);
      for (const node of nodes) {
        if (!rating && node.aggregateRating && typeof node.aggregateRating === 'object') {
          const rVal = Number(node.aggregateRating.ratingValue);
          const best = Number(node.aggregateRating.bestRating || 5);
          if (!Number.isNaN(rVal) && rVal > 0 && best > 0) {
            // Normalize to 5-star scale if site reports e.g. out of 10
            const normalized = best > 5 ? (rVal / best) * 5 : rVal;
            if (normalized >= 1 && normalized <= 5) {
              rating = Number(normalized.toFixed(1));
              const rc = Number(node.aggregateRating.reviewCount ?? node.aggregateRating.ratingCount);
              if (!Number.isNaN(rc) && rc > 0) reviewCount = Math.round(rc);
            }
          }
        }
        if (!phone && node.telephone) {
          phone = normalizePhone(Array.isArray(node.telephone) ? node.telephone[0] : String(node.telephone));
        }
        if (!email && node.email) {
          const match = String(node.email).replace(/^mailto:/i, '').match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
          if (match) email = match[0].toLowerCase();
        }
        if (!priceRange && typeof node.priceRange === 'string') {
          priceRange = node.priceRange.trim().slice(0, 24);
        }
        if (!description && typeof node.description === 'string') {
          const d = node.description.replace(/\s+/g, ' ').trim();
          if (d.length >= 20) description = d.slice(0, 240);
        }
        if (!openingHours && node.openingHours) {
          openingHours = Array.isArray(node.openingHours)
            ? node.openingHours.slice(0, 3).join('; ')
            : String(node.openingHours).slice(0, 100);
        }
        if (!imageUrl && node.image) {
          const candidate = Array.isArray(node.image)
            ? (typeof node.image[0] === 'string' ? node.image[0] : node.image[0]?.url)
            : typeof node.image === 'string'
              ? node.image
              : node.image?.url;
          if (candidate) {
            try {
              imageUrl = sanitizeHttpUrl(new URL(candidate, baseUrl).toString());
            } catch {
              imageUrl = null;
            }
          }
        }

        if (node.servesCuisine) collectNames(node.servesCuisine, products);
        if (node.hasMenu) collectNames(node.hasMenu, products);
        if (node.makesOffer) collectNames(node.makesOffer, products);
        if (node.amenityFeature) collectNames(node.amenityFeature, products);
        const typeStr = String(node['@type'] || '');
        if (/Product|MenuItem|Offer/i.test(typeStr) && node.name) {
          collectNames(node.name, products);
        }
      }
    } catch {
      // Ignore malformed JSON-LD block
    }
  });

  // 2. Links: tel:, mailto:, WhatsApp
  if (!phone) {
    $('a[href^="tel:"]').each((_, el) => {
      if (phone) return;
      const candidate = normalizePhone($(el).attr('href'));
      if (candidate) phone = candidate;
    });
  }
  if (!email) {
    $('a[href^="mailto:"]').each((_, el) => {
      if (email) return;
      const href = ($(el).attr('href') || '').replace(/^mailto:/i, '').split('?')[0];
      const match = href.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
      if (match && !/example\.com|sentry\.io|wixpress/i.test(match[0])) {
        email = match[0].toLowerCase();
      }
    });
  }
  $('a[href*="wa.me"], a[href*="api.whatsapp.com"]').each((_, el) => {
    if (whatsapp) return;
    const safe = sanitizeHttpUrl($(el).attr('href'));
    if (safe) whatsapp = safe;
  });

  // 3. Meta tags & OG data
  if (!description) {
    const metaDesc =
      $('meta[property="og:description"]').attr('content') ||
      $('meta[name="description"]').attr('content') ||
      '';
    const cleaned = metaDesc.replace(/\s+/g, ' ').trim();
    if (cleaned.length >= 20) description = cleaned.slice(0, 240);
  }
  if (!imageUrl) {
    const ogImg = $('meta[property="og:image"]').attr('content');
    if (ogImg) {
      try {
        imageUrl = sanitizeHttpUrl(new URL(ogImg, baseUrl).toString());
      } catch {
        imageUrl = null;
      }
    }
  }

  // 4. Visible text phone fallback (strict international/local format to avoid fake digit strings)
  $('script, style, noscript, svg').remove();
  const visibleText = $('body').text().replace(/\s+/g, ' ').slice(0, 30000);
  if (!phone) {
    const phoneMatch = visibleText.match(/(?:\+\d{1,3}[\s.-]?)?(?:\(\d{2,5}\)[\s.-]?)?\d{3,5}[\s.-]\d{3,5}(?:[\s.-]\d{2,4})?/);
    if (phoneMatch) {
      const candidate = normalizePhone(phoneMatch[0]);
      if (candidate && !/20\d{2}[-.\s]20\d{2}/.test(candidate)) {
        phone = candidate;
      }
    }
  }
  if (!email) {
    const emailMatch = visibleText.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
    if (emailMatch && !/example\.com|domain\.com|sentry\.io|wixpress|schema\.org/i.test(emailMatch[0])) {
      email = emailMatch[0].toLowerCase();
    }
  }

  // 5. Menu / products / rooms / water offerings heuristic from relevant sections
  if (products.length < 8) {
    const seenSel = 'section, div, ul';
    $(seenSel).each((_, el) => {
      if (products.length >= 12) return;
      const ident = `${$(el).attr('id') || ''} ${$(el).attr('class') || ''}`.toLowerCase();
      if (!/(menu|product|offering|room|suite|amenit|service|package|jar|water|special)/.test(ident)) return;
      $(el)
        .find('h3, h4, li, .item-name, .menu-item')
        .slice(0, 12)
        .each((__, child) => {
          if (products.length >= 12) return;
          const phrase = cleanProductPhrase($(child).text());
          if (phrase) products.push(phrase);
        });
    });
  }

  const dedupedProducts = [];
  const lowerSeen = new Set();
  for (const p of products) {
    const clean = cleanProductPhrase(p);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!lowerSeen.has(key)) {
      lowerSeen.add(key);
      dedupedProducts.push(clean);
    }
    if (dedupedProducts.length >= 12) break;
  }

  return {
    rating,
    ratingSource: rating !== null ? 'schema.org' : null,
    reviewCount,
    phone,
    email,
    whatsapp,
    description,
    priceRange,
    openingHours,
    imageUrl,
    products: dedupedProducts,
  };
}

/**
 * Selects a balanced priority batch of places with websites to crawl first.
 */
function selectCrawlTargets(places, maxSites) {
  const candidates = places.filter((p) => Boolean(p.website));
  if (candidates.length <= maxSites) return candidates;

  // Score by missing useful info + closeness, ensuring food/stay/water each get slots
  const scoreTarget = (p) => {
    let s = 0;
    if (!p.phone) s += 20;
    if (p.rating === null) s += 18;
    if (!p.email) s += 8;
    if ((p.products || []).length <= 1) s += 16;
    // Strong proximity bias so the nearest venues users inspect first are enriched
    s += Math.max(0, 40 - Math.round(p.distanceM / 75));
    return s;
  };

  const buckets = {
    water: candidates.filter((p) => p.category === 'water').sort((a, b) => scoreTarget(b) - scoreTarget(a)),
    stay: candidates.filter((p) => p.category === 'stay').sort((a, b) => scoreTarget(b) - scoreTarget(a)),
    food: candidates.filter((p) => p.category === 'food').sort((a, b) => scoreTarget(b) - scoreTarget(a)),
  };

  const picked = [];
  const pickedIds = new Set();
  const pickRoundRobin = (order) => {
    let added = true;
    while (picked.length < maxSites && added) {
      added = false;
      for (const cat of order) {
        if (picked.length >= maxSites) break;
        const next = buckets[cat].find((p) => !pickedIds.has(p.uid));
        if (next) {
          picked.push(next);
          pickedIds.add(next.uid);
          added = true;
        }
      }
    }
  };
  pickRoundRobin(['water', 'stay', 'food']);
  return picked;
}

/**
 * Politely crawls official venue websites (respecting robots.txt, SSRF defenses, timeouts, and bot walls).
 */
export async function crawlVenues(places, options = {}, onProgress = () => {}) {
  const maxSites = Math.min(40, Math.max(0, Number(options.maxSites ?? process.env.MAX_CRAWL_SITES ?? 24)));
  const timeoutMs = Math.min(10000, Math.max(1500, Number(options.timeoutMs ?? process.env.CRAWL_TIMEOUT_MS ?? 4500)));
  const concurrency = Math.min(6, Math.max(1, Number(options.concurrency ?? 4)));

  const robotsCache = new Map();
  const targets = selectCrawlTargets(places, maxSites);
  const targetSet = new Set(targets.map((t) => t.uid));

  // Mark uncrawled excess sites transparently
  for (const p of places) {
    if (p.website && !targetSet.has(p.uid)) {
      p.crawlStatus = 'skipped_cap';
      p.crawlNote = `Beyond per-search crawl limit (${maxSites} websites)`;
    }
  }

  let completed = 0;
  let enriched = 0;
  let blocked = 0;
  let robotsDisallowed = 0;
  let errors = 0;

  async function getRobotsRules(origin) {
    if (robotsCache.has(origin)) return robotsCache.get(origin);
    let rules = [];
    try {
      const res = await safeFetchText(`${origin}/robots.txt`, {
        timeoutMs: 2500,
        maxBytes: 120_000,
        headers: { 'User-Agent': CRAWLER_UA },
      });
      if (res.ok && res.text) {
        rules = parseRobotsTxt(res.text, CRAWLER_TOKEN);
      }
    } catch {
      rules = [];
    }
    robotsCache.set(origin, rules);
    return rules;
  }

  async function crawlOne(place) {
    let host = place.website;
    try {
      const parsed = new URL(place.website);
      host = parsed.hostname;
      const rules = await getRobotsRules(parsed.origin);
      const pathAndQuery = `${parsed.pathname || '/'}${parsed.search || ''}`;

      if (!isAllowedByRobots(rules, pathAndQuery)) {
        place.crawlStatus = 'robots_disallowed';
        place.crawlNote = 'Skipped per site robots.txt policy';
        robotsDisallowed++;
        return { host, status: 'robots_disallowed', message: `Skipped ${host} (robots.txt)` };
      }

      const res = await safeFetchText(place.website, {
        timeoutMs,
        maxBytes: 3_000_000,
        acceptHtmlOnly: true,
        headers: {
          'User-Agent': CRAWLER_UA,
          Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5',
        },
      });

      if (detectBotChallenge(res.status, res.text)) {
        place.crawlStatus = 'blocked_or_challenge';
        place.crawlNote = `Site returned HTTP ${res.status} or bot protection; kept OSM data`;
        blocked++;
        return { host, status: 'blocked_or_challenge', message: `Skipped ${host} (HTTP ${res.status}/protection)` };
      }

      if (!res.ok || !res.text) {
        place.crawlStatus = 'error';
        place.crawlNote = res.error || `HTTP ${res.status}`;
        errors++;
        return { host, status: 'error', message: `Failed ${host} (${place.crawlNote})` };
      }

      const extracted = extractPageData(res.text, res.finalUrl || place.website);
      let fieldsAdded = 0;

      if (extracted.rating !== null && place.rating === null) {
        place.rating = extracted.rating;
        place.ratingSource = extracted.ratingSource;
        place.reviewCount = extracted.reviewCount;
        fieldsAdded++;
      }
      if (extracted.phone && !place.phone) {
        place.phone = extracted.phone;
        fieldsAdded++;
      }
      if (extracted.email && !place.email) {
        place.email = extracted.email;
        fieldsAdded++;
      }
      if (extracted.whatsapp && !place.whatsapp) {
        place.whatsapp = extracted.whatsapp;
        fieldsAdded++;
      }
      if (extracted.description && !place.description) {
        place.description = extracted.description;
        fieldsAdded++;
      }
      if (extracted.priceRange && !place.priceRange) {
        place.priceRange = extracted.priceRange;
        fieldsAdded++;
      }
      if (extracted.openingHours && !place.openingHours) {
        place.openingHours = extracted.openingHours;
        fieldsAdded++;
      }
      if (extracted.imageUrl && !place.imageUrl) {
        place.imageUrl = extracted.imageUrl;
      }
      if (extracted.products.length > 0) {
        const merged = [...new Set([...(place.products || []), ...extracted.products])].slice(0, 14);
        if (merged.length > (place.products || []).length) fieldsAdded++;
        place.products = merged;
      }

      if (!place.sources.includes('Official Website')) {
        place.sources.push('Official Website');
      }
      place.crawledAt = new Date().toISOString();

      const updatedPersonas = computePersonas(place);
      place.personas = updatedPersonas.personas;
      place.personaReasons = updatedPersonas.personaReasons;
      place.completenessScore = computeCompleteness(place);

      if (fieldsAdded > 0) {
        place.crawlStatus = 'enriched';
        place.crawlNote = `Enriched +${fieldsAdded} field${fieldsAdded > 1 ? 's' : ''} from website`;
        enriched++;
        return { host, status: 'enriched', message: `Enriched ${place.name} (+${fieldsAdded} from ${host})` };
      } else {
        place.crawlStatus = 'crawled_no_extra';
        place.crawlNote = 'Website crawled; no additional structured contact/rating fields found';
        return { host, status: 'crawled_no_extra', message: `Checked ${host} (no extra structured fields)` };
      }
    } catch (err) {
      place.crawlStatus = 'error';
      place.crawlNote = err.name === 'AbortError' ? 'Website timed out' : err.message;
      errors++;
      return { host, status: 'error', message: `Skipped ${host} (${place.crawlNote})` };
    }
  }

  let cursor = 0;
  const worker = async () => {
    while (cursor < targets.length) {
      const idx = cursor++;
      const place = targets[idx];
      const result = await crawlOne(place);
      completed++;
      onProgress({
        completed,
        total: targets.length,
        enriched,
        blocked,
        robotsDisallowed,
        errors,
        placeName: place.name,
        host: result.host,
        status: result.status,
        message: result.message,
      });
    }
  };

  if (targets.length > 0) {
    await Promise.all(Array.from({ length: Math.min(concurrency, targets.length) }, () => worker()));
  }

  return {
    totalCandidatesWithWebsite: places.filter((p) => Boolean(p.website)).length,
    targeted: targets.length,
    completed,
    enriched,
    blocked,
    robotsDisallowed,
    errors,
  };
}
