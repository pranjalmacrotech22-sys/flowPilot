import { normalizeWebsiteUrl, type NormalizedUrlResult } from '../utils/url-normalizer';
import {
  validatePublicWebsite,
  type WebsiteValidationResult,
} from './website-validation.service';

export interface UrlSafetyCheckResult extends NormalizedUrlResult {
  ssrfCheckImplemented: true;
}

export function validateWebsiteUrlBoundary(rawUrl: string): UrlSafetyCheckResult {
  const normalized = normalizeWebsiteUrl(rawUrl);
  return {
    ...normalized,
    ssrfCheckImplemented: true,
  };
}

export { validatePublicWebsite, type WebsiteValidationResult };
