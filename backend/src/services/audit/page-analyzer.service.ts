import * as cheerio from 'cheerio';
import type { IAuditedPage } from '../../models';
import type { FetchedPageData } from '../../types/audit.types';
import { extractStructuredData } from './analyzers/technical.analyzer';

export function buildAuditedPageSnapshot(
  page: FetchedPageData,
  linkStats: { totalInternalLinks: number; uniqueInternalLinks: number; brokenInternalLinks: number },
): IAuditedPage {
  const $ = cheerio.load(page.html);
  const title = $('title').first().text().trim() || null;
  const metaDescription =
    ($('meta[name="description"]').first().attr('content') ?? '').trim() || null;

  const h1Texts: string[] = [];
  $('h1').each((_i, el) => {
    const text = $(el).text().trim();
    if (text) h1Texts.push(text.slice(0, 120));
  });

  let skippedHeadingLevels = false;
  let lastLevel = 0;
  $('h1, h2, h3, h4, h5, h6').each((_i, el) => {
    const tag = el.tagName?.toLowerCase() ?? '';
    const level = Number(tag.slice(1));
    if (lastLevel > 0 && level > lastLevel + 1) {
      skippedHeadingLevels = true;
    }
    lastLevel = level;
  });

  let imageCount = 0;
  let missingAltCount = 0;
  $('img').each((_i, el) => {
    imageCount += 1;
    if ($(el).attr('alt') === undefined) {
      missingAltCount += 1;
    }
  });

  const sd = extractStructuredData(page.html);

  return {
    url: page.finalUrl,
    httpStatusCode: page.statusCode,
    isHttps: page.isHttps,
    responseTimeMs: page.responseTimeMs,
    pageSizeBytes: page.pageSizeBytes,
    title: title ? title.slice(0, 300) : null,
    metaDescription: metaDescription ? metaDescription.slice(0, 500) : null,
    headings: {
      h1Count: h1Texts.length,
      h2Count: $('h2').length,
      h3Count: $('h3').length,
      h1Texts: h1Texts.slice(0, 5),
      hasMultipleH1: h1Texts.length > 1,
      skippedHeadingLevels,
    },
    imageCount,
    missingAltCount,
    internalLinks: linkStats,
    structuredData: {
      hasJsonLd: sd.hasJsonLd,
      schemaTypes: sd.schemaTypes,
      hasErrors: sd.hasErrors,
    },
  };
}
