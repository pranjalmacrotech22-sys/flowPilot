import * as cheerio from 'cheerio';
import { CRAWL_DEFAULTS } from '../../constants/audit-rules';

const EXCLUDED_PATH_REGEX =
  /\/(logout|signout|login|signin|signup|register|cart|checkout|account|admin|wp-admin|api|auth)\b/i;

const BINARY_EXT_REGEX =
  /\.(pdf|zip|tar|gz|rar|png|jpe?g|gif|webp|svg|ico|mp4|webm|mov|mp3|wav|woff2?|ttf|eot|css|js|json|xml|csv)$/i;

const PRIORITY_KEYWORDS = ['about', 'service', 'product', 'pricing', 'feature', 'contact', 'blog', 'docs'];

export interface DiscoveredLinksResult {
  totalInternalLinks: number;
  uniqueInternalLinks: number;
  selectedUrls: string[];
}

export function discoverInternalLinks(
  html: string,
  baseUrl: string,
  options?: {
    maxAdditionalPages?: number;
    isAllowed?: (url: string) => boolean;
  },
): DiscoveredLinksResult {
  const maxAdditional = options?.maxAdditionalPages ?? CRAWL_DEFAULTS.MAX_INTERNAL_PAGES;
  const isAllowed = options?.isAllowed ?? (() => true);

  const originUrl = new URL(baseUrl);
  const rootNormalized = stripFragmentAndSlash(originUrl.toString());
  const $ = cheerio.load(html);

  let totalInternalLinks = 0;
  const uniqueSet = new Set<string>();

  $('a[href]').each((_idx, el) => {
    const rawHref = ($(el).attr('href') ?? '').trim();
    if (!rawHref || rawHref.startsWith('#')) return;
    if (/^(mailto|tel|javascript|data|blob):/i.test(rawHref)) return;

    let resolved: URL;
    try {
      resolved = new URL(rawHref, baseUrl);
    } catch {
      return;
    }

    if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') return;
    if (resolved.origin !== originUrl.origin) return;

    totalInternalLinks += 1;

    if (resolved.search.length > 0) return; // Avoid unbounded query parameter combinations
    if (EXCLUDED_PATH_REGEX.test(resolved.pathname)) return;
    if (BINARY_EXT_REGEX.test(resolved.pathname)) return;

    resolved.hash = '';
    const normalized = stripFragmentAndSlash(resolved.toString());
    if (normalized === rootNormalized) return;
    if (!isAllowed(normalized)) return;

    if (uniqueSet.size < CRAWL_DEFAULTS.MAX_DISCOVERED_LINKS) {
      uniqueSet.add(normalized);
    }
  });

  const sorted = Array.from(uniqueSet).sort((a, b) => {
    const scoreA = linkPriorityScore(a);
    const scoreB = linkPriorityScore(b);
    if (scoreA !== scoreB) return scoreB - scoreA;
    return a.localeCompare(b);
  });

  return {
    totalInternalLinks,
    uniqueInternalLinks: uniqueSet.size,
    selectedUrls: sorted.slice(0, maxAdditional),
  };
}

function linkPriorityScore(url: string): number {
  const path = new URL(url).pathname.toLowerCase();
  const depth = path.split('/').filter(Boolean).length;
  let score = Math.max(0, 5 - depth);
  if (PRIORITY_KEYWORDS.some((kw) => path.includes(kw))) {
    score += 10;
  }
  return score;
}

function stripFragmentAndSlash(url: string): string {
  const u = new URL(url);
  u.hash = '';
  if (u.pathname.length > 1 && u.pathname.endsWith('/')) {
    u.pathname = u.pathname.replace(/\/+$/, '');
  }
  const str = u.toString();
  if (u.pathname === '/' && !u.search && str.endsWith('/')) {
    return str.slice(0, -1);
  }
  return str;
}
