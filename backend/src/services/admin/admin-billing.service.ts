import type { FilterQuery, Types } from 'mongoose';
import type {
  PaymentTransactionStatus,
  SubscriptionPlan,
  SubscriptionStatus,
} from '../../constants/domain';
import {
  PaymentTransaction,
  Subscription,
  User,
  type IPaymentTransaction,
  type ISubscription,
} from '../../models';
import { AppError } from '../../utils/app-error';
import { resolveEffectivePlan } from '../plan-policy.service';

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export interface ListAdminSubscriptionsParams {
  page: number;
  limit: number;
  plan?: SubscriptionPlan;
  status?: SubscriptionStatus;
  search?: string;
}

export async function listAdminSubscriptions(params: ListAdminSubscriptionsParams) {
  const filter: FilterQuery<ISubscription> = {};
  if (params.plan) {
    filter.plan = params.plan;
  }
  if (params.status) {
    filter.status = params.status;
  }
  if (params.search) {
    const safePattern = new RegExp(escapeRegex(params.search), 'i');
    const matchedUsers = await User.find({
      $or: [{ name: safePattern }, { email: safePattern }],
    })
      .select('_id')
      .limit(200)
      .lean();
    filter.userId = { $in: matchedUsers.map((u) => u._id) };
  }

  const skip = (params.page - 1) * params.limit;
  const [items, total] = await Promise.all([
    Subscription.find(filter)
      .sort({ updatedAt: -1 })
      .skip(skip)
      .limit(params.limit)
      .populate('userId', 'name email status')
      .lean(),
    Subscription.countDocuments(filter),
  ]);

  return {
    items: items.map((sub) => {
      const user = sub.userId as unknown as {
        _id: Types.ObjectId;
        name: string;
        email: string;
        status: string;
      } | null;
      return {
        id: sub._id.toString(),
        user: user
          ? {
              id: user._id.toString(),
              name: user.name,
              email: user.email,
              status: user.status,
            }
          : null,
        plan: sub.plan,
        effectivePlan: resolveEffectivePlan(sub.plan, sub.status),
        status: sub.status,
        provider: sub.provider,
        currentPeriodStart: sub.currentPeriodStart,
        currentPeriodEnd: sub.currentPeriodEnd,
        cancelAtPeriodEnd: sub.cancelAtPeriodEnd,
        cancelledAt: sub.cancelledAt,
        createdAt: sub.createdAt,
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

export async function getAdminSubscriptionDetail(subscriptionId: string) {
  const sub = await Subscription.findById(subscriptionId)
    .populate('userId', 'name email status role')
    .lean();
  if (!sub) {
    throw AppError.notFound('Subscription not found');
  }

  const payments = await PaymentTransaction.find({ subscriptionId: sub._id })
    .sort({ createdAt: -1 })
    .limit(20)
    .select('provider providerPaymentId amount currency status failureReason paidAt createdAt')
    .lean();

  const user = sub.userId as unknown as {
    _id: Types.ObjectId;
    name: string;
    email: string;
    status: string;
    role: string;
  } | null;

  return {
    subscription: {
      id: sub._id.toString(),
      user: user
        ? {
            id: user._id.toString(),
            name: user.name,
            email: user.email,
            status: user.status,
            role: user.role,
          }
        : null,
      plan: sub.plan,
      effectivePlan: resolveEffectivePlan(sub.plan, sub.status),
      status: sub.status,
      provider: sub.provider,
      currentPeriodStart: sub.currentPeriodStart,
      currentPeriodEnd: sub.currentPeriodEnd,
      cancelAtPeriodEnd: sub.cancelAtPeriodEnd,
      cancelledAt: sub.cancelledAt,
      lastProviderEventAt: sub.lastProviderEventAt,
      createdAt: sub.createdAt,
      updatedAt: sub.updatedAt,
    },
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
  };
}

export interface ListAdminPaymentsParams {
  page: number;
  limit: number;
  status?: PaymentTransactionStatus;
  search?: string;
  days?: number;
}

export async function listAdminPayments(params: ListAdminPaymentsParams) {
  const filter: FilterQuery<IPaymentTransaction> = {};
  if (params.status) {
    filter.status = params.status;
  }
  if (params.days) {
    filter.createdAt = {
      $gte: new Date(Date.now() - params.days * 86_400_000),
    };
  }
  if (params.search) {
    const safePattern = new RegExp(escapeRegex(params.search), 'i');
    const matchedUsers = await User.find({
      $or: [{ name: safePattern }, { email: safePattern }],
    })
      .select('_id')
      .limit(200)
      .lean();
    filter.$or = [
      { providerPaymentId: safePattern },
      { providerOrderId: safePattern },
      { userId: { $in: matchedUsers.map((u) => u._id) } },
    ];
  }

  const skip = (params.page - 1) * params.limit;
  const [items, total] = await Promise.all([
    PaymentTransaction.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(params.limit)
      .populate('userId', 'name email')
      .populate('subscriptionId', 'plan status')
      .lean(),
    PaymentTransaction.countDocuments(filter),
  ]);

  return {
    isTestMode: true,
    items: items.map((p) => {
      const user = p.userId as unknown as {
        _id: Types.ObjectId;
        name: string;
        email: string;
      } | null;
      const sub = p.subscriptionId as unknown as {
        _id: Types.ObjectId;
        plan: string;
        status: string;
      } | null;
      return {
        id: p._id.toString(),
        user: user
          ? { id: user._id.toString(), name: user.name, email: user.email }
          : null,
        subscriptionPlan: sub?.plan ?? null,
        provider: p.provider,
        providerPaymentId: p.providerPaymentId,
        amount: p.amount,
        currency: p.currency,
        status: p.status,
        failureReason: p.failureReason,
        paidAt: p.paidAt,
        createdAt: p.createdAt,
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
