import type {
  AIRecommendationCategory,
  EffortLevel,
  PriorityLevel,
} from '../constants/domain';
import type { IAIUsageMetadata } from '../models/ai-recommendation.model';

export interface SanitizedIssue {
  code: string;
  category: string;
  severity: string;
  title: string;
  evidence: string | null;
  affectedPageUrl: string | null;
}

export interface SanitizedAuditInput {
  auditedUrl: string;
  overallScore: number;
  categoryScores: {
    seo: number;
    performance: number;
    accessibility: number;
    technicalHealth: number;
  };
  pagesAudited: number;
  pageSummaries: Array<{
    url: string;
    statusCode: number;
    responseTimeMs: number;
    pageSizeKb: number;
    title: string | null;
    metaDescriptionPresent: boolean;
    h1Count: number;
    missingAltCount: number;
    schemaTypes: string[];
  }>;
  robotsTxtPresent: boolean;
  sitemapXmlPresent: boolean;
  issues: SanitizedIssue[];
  limitations: string[];
  validIssueCodes: string[];
  validPageUrls: string[];
  inputHash: string;
}

export interface ValidatedAIRecommendationItem {
  category: AIRecommendationCategory;
  priority: PriorityLevel;
  title: string;
  explanation: string;
  suggestedFix: string;
  expectedBenefit: string;
  effort: EffortLevel;
  relatedIssueCodes: string[];
}

export interface ValidatedAIOutput {
  summary: string;
  quickWins: string[];
  recommendations: ValidatedAIRecommendationItem[];
}

export interface AIProviderResponse {
  rawText: string;
  provider: string;
  model: string;
  usageMetadata: IAIUsageMetadata | null;
}

export interface AIProvider {
  readonly name: 'gemini' | 'groq';
  readonly model: string;
  generate(params: {
    systemPrompt: string;
    userPrompt: string;
    timeoutMs: number;
    maxOutputTokens: number;
  }): Promise<AIProviderResponse>;
}
