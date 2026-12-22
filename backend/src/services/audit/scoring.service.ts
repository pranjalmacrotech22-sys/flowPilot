import { CATEGORY_WEIGHTS } from '../../constants/audit-rules';
import type { IssueCategory } from '../../constants/domain';
import type { RuleEvaluation } from '../../types/audit.types';

export interface ScoreSummary {
  overallScore: number;
  categoryScores: {
    seo: number;
    performance: number;
    accessibility: number;
    technicalHealth: number;
  };
  rulesMeasured: number;
}

function computeCategoryScore(evaluations: RuleEvaluation[], category: IssueCategory): number {
  const applicable = evaluations.filter(
    (e) =>
      e.category === category &&
      e.outcome !== 'not_applicable' &&
      e.outcome !== 'not_measured',
  );

  const totalWeight = applicable.reduce((sum, e) => sum + e.weight, 0);
  if (totalWeight <= 0) {
    return 100;
  }

  const earnedWeight = applicable.reduce((sum, e) => sum + e.earnedWeight, 0);
  return Math.max(0, Math.min(100, Math.round((earnedWeight / totalWeight) * 100)));
}

export function calculateDeterministicScores(evaluations: RuleEvaluation[]): ScoreSummary {
  const seo = computeCategoryScore(evaluations, 'seo');
  const performance = computeCategoryScore(evaluations, 'performance');
  const accessibility = computeCategoryScore(evaluations, 'accessibility');
  const technicalHealth = computeCategoryScore(evaluations, 'technical');

  const overallScore = Math.max(
    0,
    Math.min(
      100,
      Math.round(
        seo * CATEGORY_WEIGHTS.seo +
          performance * CATEGORY_WEIGHTS.performance +
          accessibility * CATEGORY_WEIGHTS.accessibility +
          technicalHealth * CATEGORY_WEIGHTS.technical,
      ),
    ),
  );

  const rulesMeasured = evaluations.filter(
    (e) => e.outcome !== 'not_applicable' && e.outcome !== 'not_measured',
  ).length;

  return {
    overallScore,
    categoryScores: {
      seo,
      performance,
      accessibility,
      technicalHealth,
    },
    rulesMeasured,
  };
}
