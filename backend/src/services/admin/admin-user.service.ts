import type { FilterQuery } from 'mongoose';
import type {
  SubscriptionPlan,
  UserRole,
  UserStatus,
} from '../../constants/domain';
import { HTTP_STATUS } from '../../constants/http';
import {
  AIRecommendation,
  AdminActivity,
  AuditRun,
  PaymentTransaction,
  RefreshSession,
  Subscription,
  User,
  Website,
  type IUser,
} from '../../models';
import { AppError } from '../../utils/app-error';
import { resolveEffectivePlan } from '../plan-policy.service';
import { recordAdminActivity } from './admin-activity.service';

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export interface ListAdminUsersParams {
  page: number;
  limit: number;
  search?: string;
  status?: UserStatus;
  role?: UserRole;
  plan?: SubscriptionPlan;
  sortBy: 'createdAt' | 'name' | 'email' | 'lastLoginAt';
  sortDir: 'asc' | 'desc';
}

export async function listAdminUsers(params: ListAdminUsersParams) {
  const filter: FilterQuery<IUser> = {};

  if (params.status) {
    filter.status = params.status;
  }
  if (params.role) {
    filter.role = params.role;
  }
  if (params.search) {
    const safePattern = new RegExp(escapeRegex(params.search), 'i');
    filter.$or = [{ name: safePattern }, { email: safePattern }];
  }

  if (params.plan) {
    const matchingSubs = await Subscription.find({ plan: params.plan })
      .select('userId')
      .limit(1000)
      .lean();
    filter._id = { $in: matchingSubs.map((s) => s.userId) };
  }

  const sortDirection = params.sortDir === 'asc' ? 1 : -1;
  const sortObj: Record<string, 1 | -1> = { [params.sortBy]: sortDirection };
  const skip = (params.page - 1) * params.limit;

  const [users, total] = await Promise.all([
    User.find(filter)
      .select('name email role status emailVerified lastLoginAt createdAt updatedAt')
      .sort(sortObj)
      .skip(skip)
      .limit(params.limit)
      .lean(),
    User.countDocuments(filter),
  ]);

  const userIds = users.map((u) => u._id);
  const [subscriptions, websiteCounts] = await Promise.all([
    Subscription.find({ userId: { $in: userIds } })
      .select('userId plan status provider cancelAtPeriodEnd currentPeriodEnd')
      .lean(),
    Website.aggregate<{ _id: string; total: number; active: number }>([
      { $match: { userId: { $in: userIds }, deletedAt: null } },
      {
        $group: {
          _id: '$userId',
          total: { $sum: 1 },
          active: {
            $sum: { $cond: [{ $eq: ['$status', 'active'] }, 1, 0] },
          },
        },
      },
    ]),
  ]);

  const subMap = new Map(subscriptions.map((s) => [s.userId.toString(), s]));
  const siteMap = new Map(
    websiteCounts.map((c) => [c._id.toString(), { total: c.total, active: c.active }]),
  );

  return {
    items: users.map((user) => {
      const id = user._id.toString();
      const sub = subMap.get(id);
      const counts = siteMap.get(id) ?? { total: 0, active: 0 };
      const effectivePlan = sub
        ? resolveEffectivePlan(sub.plan, sub.status)
        : 'free';

      return {
        id,
        name: user.name,
        email: user.email,
        role: user.role,
        status: user.status,
        emailVerified: user.emailVerified,
        subscriptionPlan: sub?.plan ?? 'free',
        subscriptionStatus: sub?.status ?? 'active',
        effectivePlan,
        websiteCount: counts.total,
        activeWebsiteCount: counts.active,
        lastLoginAt: user.lastLoginAt,
        createdAt: user.createdAt,
      };
    }),
    pagination: {
      page: params.page,
      limit: params.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / params.limit)),
    },
  };
}

export async function getAdminUserDetail(userId: string) {
  const user = await User.findById(userId)
    .select('name email role status emailVerified lastLoginAt createdAt updatedAt')
    .lean();

  if (!user) {
    throw AppError.notFound('User not found');
  }

  const [
    subscription,
    websites,
    recentAudits,
    payments,
    auditCounts,
    aiGenerationCount,
    activity,
  ] = await Promise.all([
    Subscription.findOne({ userId: user._id })
      .select(
        'plan status provider currentPeriodStart currentPeriodEnd cancelAtPeriodEnd cancelledAt createdAt updatedAt',
      )
      .lean(),
    Website.find({ userId: user._id, deletedAt: null })
      .sort({ createdAt: -1 })
      .limit(20)
      .select('name hostname status pauseReason scheduleIntervalMinutes latestOverallScore lastAuditAt nextAuditAt')
      .lean(),
    AuditRun.find({ userId: user._id })
      .sort({ createdAt: -1 })
      .limit(15)
      .select('websiteId status trigger scheduledFor startedAt completedAt durationMs attemptCount errorCode errorMessage')
      .lean(),
    PaymentTransaction.find({ userId: user._id })
      .sort({ createdAt: -1 })
      .limit(15)
      .select('provider providerPaymentId providerOrderId amount currency status failureReason paidAt createdAt')
      .lean(),
    AuditRun.aggregate<{ _id: string; count: number }>([
      { $match: { userId: user._id } },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
    AIRecommendation.countDocuments({ userId: user._id }),
    AdminActivity.find({ targetType: 'user', targetId: user._id.toString() })
      .sort({ createdAt: -1 })
      .limit(15)
      .populate('actorUserId', 'name email')
      .lean(),
  ]);

  const auditMap = new Map(auditCounts.map((c) => [c._id, c.count]));
  const effectivePlan = subscription
    ? resolveEffectivePlan(subscription.plan, subscription.status)
    : 'free';

  return {
    user: {
      id: user._id.toString(),
      name: user.name,
      email: user.email,
      role: user.role,
      status: user.status,
      emailVerified: user.emailVerified,
      lastLoginAt: user.lastLoginAt,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    },
    subscription: subscription
      ? {
          id: subscription._id.toString(),
          plan: subscription.plan,
          effectivePlan,
          status: subscription.status,
          provider: subscription.provider,
          currentPeriodStart: subscription.currentPeriodStart,
          currentPeriodEnd: subscription.currentPeriodEnd,
          cancelAtPeriodEnd: subscription.cancelAtPeriodEnd,
          cancelledAt: subscription.cancelledAt,
          recurringBillingActive:
            subscription.plan !== 'free' &&
            subscription.status === 'active' &&
            !subscription.cancelAtPeriodEnd &&
            subscription.provider !== 'none',
        }
      : {
          id: null,
          plan: 'free' as const,
          effectivePlan: 'free' as const,
          status: 'active' as const,
          provider: 'none' as const,
          currentPeriodStart: null,
          currentPeriodEnd: null,
          cancelAtPeriodEnd: false,
          cancelledAt: null,
          recurringBillingActive: false,
        },
    counts: {
      totalWebsites: websites.length,
      activeWebsites: websites.filter((w) => w.status === 'active').length,
      completedAudits: auditMap.get('completed') ?? 0,
      failedAudits: auditMap.get('failed') ?? 0,
      queuedAudits: auditMap.get('queued') ?? 0,
      aiGenerations: aiGenerationCount,
    },
    websites: websites.map((w) => ({
      id: w._id.toString(),
      name: w.name,
      hostname: w.hostname,
      status: w.status,
      pauseReason: w.pauseReason,
      scheduleIntervalMinutes: w.scheduleIntervalMinutes,
      latestOverallScore: w.latestOverallScore,
      lastAuditAt: w.lastAuditAt,
      nextAuditAt: w.nextAuditAt,
    })),
    payments: payments.map((p) => ({
      id: p._id.toString(),
      provider: p.provider,
      providerPaymentId: p.providerPaymentId,
      amount: p.amount,
      currency: p.currency,
      status: p.status,
      failureReason: p.failureReason,
      paidAt: p.paidAt,
      createdAt: p.createdAt,
    })),
    recentAudits: recentAudits.map((a) => ({
      id: a._id.toString(),
      websiteId: a.websiteId.toString(),
      status: a.status,
      trigger: a.trigger,
      scheduledFor: a.scheduledFor,
      startedAt: a.startedAt,
      completedAt: a.completedAt,
      durationMs: a.durationMs,
      attemptCount: a.attemptCount,
      errorCode: a.errorCode,
      errorMessage: a.errorMessage,
    })),
    activity: activity.map((item) => {
      const actor = item.actorUserId as unknown as {
        _id: { toString(): string };
        name: string;
        email: string;
      } | null;
      return {
        id: item._id.toString(),
        action: item.action,
        reason: item.reason,
        outcome: item.outcome,
        actor: actor ? { name: actor.name, email: actor.email } : null,
        createdAt: item.createdAt,
      };
    }),
  };
}

export interface UpdateAdminUserStatusInput {
  actorUserId: string;
  targetUserId: string;
  status: UserStatus;
  reason?: string;
  requestId?: string | null;
}

export async function updateAdminUserStatus(input: UpdateAdminUserStatusInput) {
  if (input.actorUserId === input.targetUserId && input.status === 'disabled') {
    throw AppError.badRequest(
      'You cannot disable your own administrator account.',
    );
  }

  const target = await User.findById(input.targetUserId).select('name email role status');
  if (!target) {
    throw AppError.notFound('User not found');
  }

  // Idempotent: if already at requested status, return current state safely
  if (target.status === input.status) {
    return {
      user: {
        id: target._id.toString(),
        name: target.name,
        email: target.email,
        role: target.role,
        status: target.status,
      },
      changed: false,
      revokedSessions: 0,
      cancelledQueuedAudits: 0,
    };
  }

  // Protect last active administrator
  if (target.role === 'admin' && input.status === 'disabled') {
    const activeAdminCount = await User.countDocuments({
      role: 'admin',
      status: 'active',
    });
    if (activeAdminCount <= 1) {
      throw new AppError(
        'Cannot disable the last active administrator account.',
        HTTP_STATUS.CONFLICT,
        'CONFLICT',
      );
    }
  }

  const updated = await User.findOneAndUpdate(
    { _id: target._id, status: target.status },
    { $set: { status: input.status } },
    { new: true },
  ).select('name email role status');

  if (!updated) {
    throw new AppError(
      'User status was modified concurrently. Please retry.',
      HTTP_STATUS.CONFLICT,
      'CONFLICT',
    );
  }

  let revokedSessions = 0;
  let cancelledQueuedAudits = 0;
  const now = new Date();

  if (input.status === 'disabled') {
    // Revoke all active refresh sessions immediately
    const sessionResult = await RefreshSession.updateMany(
      { userId: target._id, revokedAt: null },
      { $set: { revokedAt: now } },
    );
    revokedSessions = sessionResult.modifiedCount;

    // Cancel queued audit runs so workers won't start new work for this user
    const auditResult = await AuditRun.updateMany(
      { userId: target._id, status: 'queued' },
      {
        $set: {
          status: 'cancelled',
          nextRetryAt: null,
          errorCode: 'ACCOUNT_DISABLED',
          errorMessage: 'Cancelled because account was disabled by an administrator.',
        },
      },
    );
    cancelledQueuedAudits = auditResult.modifiedCount;
  } else {
    // On re-enable, preserve manual and plan_limit pauses; only make eligible active sites
    // schedulable if their nextAuditAt is missing
    await Website.updateMany(
      {
        userId: target._id,
        deletedAt: null,
        status: 'active',
        nextAuditAt: null,
      },
      { $set: { nextAuditAt: now } },
    );
  }

  const sub = await Subscription.findOne({ userId: target._id })
    .select('plan status provider cancelAtPeriodEnd')
    .lean();
  const recurringBillingActive = Boolean(
    sub &&
      sub.plan !== 'free' &&
      sub.status === 'active' &&
      !sub.cancelAtPeriodEnd &&
      sub.provider !== 'none',
  );

  await recordAdminActivity({
    actorUserId: input.actorUserId,
    action: input.status === 'disabled' ? 'USER_DISABLED' : 'USER_ENABLED',
    targetType: 'user',
    targetId: target._id.toString(),
    reason: input.reason ?? null,
    requestId: input.requestId ?? null,
    safeMetadata: {
      targetEmail: target.email,
      previousStatus: target.status,
      newStatus: input.status,
      revokedSessions,
      cancelledQueuedAudits,
      recurringBillingActive,
    },
    outcome: 'success',
  });

  return {
    user: {
      id: updated._id.toString(),
      name: updated.name,
      email: updated.email,
      role: updated.role,
      status: updated.status,
    },
    changed: true,
    revokedSessions,
    cancelledQueuedAudits,
    recurringBillingActive,
  };
}
