import { describe, expect, it } from 'vitest';
import { JOB_PRIORITIES } from '../src/constants/domain';
import {
  canActivateWebsite,
  canAddWebsite,
  canGenerateAIRecommendations,
  canSetAuditSchedule,
  getJobPriority,
  getMinimumScheduleInterval,
  getPlanLimits,
  resolveEffectivePlan,
} from '../src/services/plan-policy.service';

describe('Centralized subscription plan policy', () => {
  it('defines exact assignment limits with serializable unlimited value', () => {
    expect(getPlanLimits('free')).toMatchObject({
      maxWebsites: 5,
      minAuditIntervalMinutes: 1440,
      aiRecommendationsEnabled: true,
      priorityQueue: false,
      jobPriority: JOB_PRIORITIES.STANDARD,
    });
    expect(getPlanLimits('pro')).toMatchObject({
      maxWebsites: 10,
      minAuditIntervalMinutes: 60,
      aiRecommendationsEnabled: true,
      priorityQueue: false,
      jobPriority: JOB_PRIORITIES.STANDARD,
    });
    expect(getPlanLimits('business')).toMatchObject({
      maxWebsites: null,
      minAuditIntervalMinutes: 15,
      aiRecommendationsEnabled: true,
      priorityQueue: true,
      jobPriority: JOB_PRIORITIES.PRIORITY,
    });
  });

  it('enforces website limits across Free, Pro, and Business plans', () => {
    expect(canAddWebsite('free', 0)).toBe(true);
    expect(canAddWebsite('free', 4)).toBe(true);
    expect(canAddWebsite('free', 5)).toBe(false);
    expect(canActivateWebsite('free', 5)).toBe(false);

    expect(canAddWebsite('pro', 9)).toBe(true);
    expect(canAddWebsite('pro', 10)).toBe(false);
    expect(canActivateWebsite('pro', 10)).toBe(false);

    expect(canAddWebsite('business', 0)).toBe(true);
    expect(canAddWebsite('business', 500)).toBe(true);
  });

  it('enforces minimum audit schedule intervals per plan', () => {
    expect(getMinimumScheduleInterval('free')).toBe(1440);
    expect(canSetAuditSchedule('free', 60)).toBe(false);
    expect(canSetAuditSchedule('free', 1439)).toBe(false);
    expect(canSetAuditSchedule('free', 1440)).toBe(true);

    expect(getMinimumScheduleInterval('pro')).toBe(60);
    expect(canSetAuditSchedule('pro', 15)).toBe(false);
    expect(canSetAuditSchedule('pro', 59)).toBe(false);
    expect(canSetAuditSchedule('pro', 60)).toBe(true);

    expect(getMinimumScheduleInterval('business')).toBe(15);
    expect(canSetAuditSchedule('business', 14)).toBe(false);
    expect(canSetAuditSchedule('business', 15)).toBe(true);
    expect(canSetAuditSchedule('business', 0)).toBe(false);
    expect(canSetAuditSchedule('business', 15.5)).toBe(false);
  });

  it('controls AI recommendation eligibility and Business queue priority', () => {
    expect(canGenerateAIRecommendations('free')).toBe(true);
    expect(canGenerateAIRecommendations('pro')).toBe(true);
    expect(canGenerateAIRecommendations('business')).toBe(true);

    expect(getJobPriority('free')).toBe(JOB_PRIORITIES.STANDARD);
    expect(getJobPriority('pro')).toBe(JOB_PRIORITIES.STANDARD);
    expect(getJobPriority('business')).toBe(JOB_PRIORITIES.PRIORITY);
    expect(getJobPriority('business')).toBeGreaterThan(getJobPriority('pro'));
  });

  it('falls back to free plan when paid subscription is not active', () => {
    expect(resolveEffectivePlan('business', 'active')).toBe('business');
    expect(resolveEffectivePlan('business', 'past_due')).toBe('free');
    expect(resolveEffectivePlan('pro', 'cancelled')).toBe('free');
    expect(resolveEffectivePlan('pro', 'expired')).toBe('free');
    expect(resolveEffectivePlan('pro', 'pending')).toBe('free');
  });
});
